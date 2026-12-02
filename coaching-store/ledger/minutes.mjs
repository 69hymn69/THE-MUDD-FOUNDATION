/**
 * JSON-file prepaid minute ledger.
 * Credit is idempotent per Stripe Checkout Session id.
 * Debit never takes the balance below zero.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

function emptyLedger() {
  return { customers: {}, creditsBySession: {} };
}

function normalizeEmail(email) {
  if (typeof email !== 'string' || !email.trim()) {
    throw new Error('customerEmail is required');
  }
  return email.trim().toLowerCase();
}

function assertMinutes(minutes) {
  if (!Number.isInteger(minutes) || minutes <= 0) {
    throw new Error('minutes must be a positive integer');
  }
  return minutes;
}

export function createLedger(filePath) {
  if (!filePath) throw new Error('ledger filePath is required');

  const read = () => {
    try {
      return JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (err) {
      if (err && err.code === 'ENOENT') return emptyLedger();
      throw err;
    }
  };

  const write = (data) => {
    mkdirSync(dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`);
    renameSync(tempPath, filePath);
  };

  const ensureCustomer = (data, email) => {
    if (!data.customers[email]) {
      data.customers[email] = { minutes: 0, entries: [] };
    }
    return data.customers[email];
  };

  return {
    credit(customerEmail, minutes, stripeSessionId) {
      const email = normalizeEmail(customerEmail);
      const amount = assertMinutes(minutes);
      if (typeof stripeSessionId !== 'string' || !stripeSessionId.trim()) {
        throw new Error('stripeSessionId is required');
      }
      const sessionId = stripeSessionId.trim();
      const data = read();

      const existing = data.creditsBySession[sessionId];
      if (existing) {
        return {
          ok: true,
          duplicate: true,
          credited: 0,
          minutes: existing.minutes,
          balance: data.customers[existing.email]?.minutes ?? 0,
          customerEmail: existing.email,
          stripeSessionId: sessionId,
        };
      }

      const customer = ensureCustomer(data, email);
      customer.minutes += amount;
      customer.entries.push({
        type: 'credit',
        minutes: amount,
        stripeSessionId: sessionId,
        at: new Date().toISOString(),
      });
      data.creditsBySession[sessionId] = { email, minutes: amount };

      write(data);
      return {
        ok: true,
        duplicate: false,
        credited: amount,
        minutes: amount,
        balance: customer.minutes,
        customerEmail: email,
        stripeSessionId: sessionId,
        needsTopUp: customer.minutes === 0,
      };
    },

    debit(customerEmail, minutes, sessionNote) {
      const email = normalizeEmail(customerEmail);
      const amount = assertMinutes(minutes);
      const data = read();
      const customer = ensureCustomer(data, email);

      if (customer.minutes < amount) {
        return {
          ok: false,
          reason: 'insufficient_minutes',
          requested: amount,
          debited: 0,
          balance: customer.minutes,
          needsTopUp: customer.minutes === 0,
          sessionNote: sessionNote ?? null,
        };
      }

      customer.minutes -= amount;
      customer.entries.push({
        type: 'debit',
        minutes: amount,
        sessionNote: sessionNote ?? null,
        at: new Date().toISOString(),
      });
      write(data);
      return {
        ok: true,
        debited: amount,
        balance: customer.minutes,
        needsTopUp: customer.minutes === 0,
        sessionNote: sessionNote ?? null,
      };
    },

    balance(customerEmail) {
      const email = normalizeEmail(customerEmail);
      const data = read();
      const minutes = data.customers[email]?.minutes ?? 0;
      return {
        customerEmail: email,
        balance: minutes,
        needsTopUp: minutes === 0,
      };
    },
  };
}
