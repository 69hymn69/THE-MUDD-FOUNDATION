/**
 * Webhook sketch: verify Stripe signatures, then credit prepaid minutes
 * when a Checkout Session is paid for a live coaching pack.
 *
 * Minutes are taken from price metadata.minutes when present, otherwise
 * from a lookup of the three live price IDs in stripe-catalog.json.
 * Line item quantity multiplies the pack size (a quantity of 2 of the
 * 10-minute pack credits 20 minutes).
 *
 * Fulfillment listens for both checkout.session.completed and
 * checkout.session.async_payment_succeeded, and only credits when
 * payment_status is "paid". The ledger is idempotent per session id,
 * so a retry or a second event will not double-credit.
 *
 * STRIPE_WEBHOOK_SECRET must come from the environment, never from a file
 * in this repo. The raw request body has to be passed in unchanged.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Stripe from 'stripe';

const PAID_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
]);

const DEFAULT_CATALOG_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'stripe-catalog.json');

export function loadCatalog(path = DEFAULT_CATALOG_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function priceIdFromItem(item) {
  const price = item?.price;
  if (typeof price === 'string') return price;
  return price?.id || item?.price_id || null;
}

export function minutesForLineItem(item, catalog = loadCatalog()) {
  const quantity = item.quantity || 1;
  const price = item.price;
  const metaRaw = typeof price === 'object' && price?.metadata?.minutes;
  const metaMinutes = Number(metaRaw);
  if (Number.isInteger(metaMinutes) && metaMinutes > 0) {
    return metaMinutes * quantity;
  }

  const priceId = priceIdFromItem(item);
  const pack = catalog.packs.find((entry) => entry.price_id === priceId);
  if (pack) return pack.minutes * quantity;
  return null;
}

export function minutesFromLineItems(lineItems, catalog = loadCatalog()) {
  const items = lineItems?.data || lineItems || [];
  let total = 0;
  for (const item of items) {
    const minutes = minutesForLineItem(item, catalog);
    if (!minutes) return { ok: false, reason: 'unknown_price', price_id: priceIdFromItem(item) };
    total += minutes;
  }
  if (!total) return { ok: false, reason: 'missing_quantity' };
  return { ok: true, minutes: total };
}

export function verifyEvent(rawBody, signature, webhookSecret, stripe = Stripe) {
  if (!webhookSecret) {
    throw new Error('STRIPE_WEBHOOK_SECRET is missing');
  }
  if (!signature) {
    throw new Error('Stripe-Signature header is missing');
  }
  return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
}

function emailFromSession(session) {
  return session?.customer_details?.email || session?.customer_email || null;
}

export async function handlePaidCheckout(event, {
  ledger,
  retrieveLineItems,
  catalog = loadCatalog(),
} = {}) {
  if (!PAID_EVENTS.has(event.type)) {
    return { ok: true, ignored: true, type: event.type };
  }

  const session = event.data.object;
  if (session.payment_status !== 'paid') {
    return {
      ok: true,
      ignored: true,
      reason: 'not_paid',
      payment_status: session.payment_status,
      stripeSessionId: session.id,
    };
  }

  const email = emailFromSession(session);
  if (!email) {
    return { ok: false, reason: 'missing_email', stripeSessionId: session.id };
  }

  let lineItems = session.line_items;
  if (!lineItems && retrieveLineItems) {
    lineItems = await retrieveLineItems(session.id);
  }

  const resolved = minutesFromLineItems(lineItems, catalog);
  if (!resolved.ok) {
    return { ok: false, ...resolved, stripeSessionId: session.id, customerEmail: email };
  }

  const minutes = resolved.minutes;
  const amountTotal = session.amount_total;
  if (typeof amountTotal === 'number' && amountTotal !== minutes * 100) {
    return {
      ok: false,
      reason: 'amount_mismatch',
      expected_unit_amount_times_quantity: minutes * 100,
      amount_total: amountTotal,
      stripeSessionId: session.id,
      customerEmail: email,
    };
  }

  const credited = ledger.credit(email, minutes, session.id);
  return { ok: true, eventType: event.type, ...credited };
}

export function createWebhookHandler({ ledger, webhookSecret, retrieveLineItems, catalog, stripe = Stripe }) {
  const packs = catalog || loadCatalog();
  return async function handle(rawBody, signature) {
    const event = verifyEvent(rawBody, signature, webhookSecret, stripe);
    return handlePaidCheckout(event, { ledger, retrieveLineItems, catalog: packs });
  };
}
