import { strict as assert } from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createLedger } from './minutes.mjs';

function tempLedger() {
  const dir = mkdtempSync(join(tmpdir(), 'coaching-ledger-'));
  return createLedger(join(dir, 'minutes-ledger.json'));
}

test('credit adds minutes and is idempotent per Stripe session id', () => {
  const ledger = tempLedger();
  const first = ledger.credit('Ava@Example.com', 30, 'cs_test_abc');
  assert.equal(first.ok, true);
  assert.equal(first.duplicate, false);
  assert.equal(first.credited, 30);
  assert.equal(first.balance, 30);
  assert.equal(first.customerEmail, 'ava@example.com');

  const again = ledger.credit('Ava@Example.com', 30, 'cs_test_abc');
  assert.equal(again.duplicate, true);
  assert.equal(again.credited, 0);
  assert.equal(again.balance, 30);
  assert.equal(ledger.balance('ava@example.com').balance, 30);

  const secondPack = ledger.credit('ava@example.com', 10, 'cs_test_def');
  assert.equal(secondPack.balance, 40);
});

test('debit never goes negative and flags needsTopUp at zero', () => {
  const ledger = tempLedger();
  assert.equal(ledger.balance('pat@example.com').needsTopUp, true);

  ledger.credit('pat@example.com', 10, 'cs_test_ten');
  const failed = ledger.debit('pat@example.com', 15, 'session too long');
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'insufficient_minutes');
  assert.equal(failed.debited, 0);
  assert.equal(failed.balance, 10);
  assert.equal(failed.needsTopUp, false);

  const mid = ledger.debit('pat@example.com', 4, 'first call');
  assert.equal(mid.ok, true);
  assert.equal(mid.balance, 6);
  assert.equal(mid.needsTopUp, false);

  const last = ledger.debit('pat@example.com', 6, 'used the rest');
  assert.equal(last.ok, true);
  assert.equal(last.balance, 0);
  assert.equal(last.needsTopUp, true);
  assert.equal(ledger.balance('pat@example.com').needsTopUp, true);
});
