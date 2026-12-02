import { strict as assert } from 'node:assert';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Stripe from 'stripe';
import { createLedger } from './minutes.mjs';
import {
  createWebhookHandler,
  handlePaidCheckout,
  loadCatalog,
  minutesForLineItem,
} from './webhook.mjs';

const PRICE_10 = 'price_1UiFvZDaQQ6jeNtmCigBRitV';
const PRICE_30 = 'price_1UiFvfDaQQ6jeNtmQAzMlTWh';
const PRICE_60 = 'price_1UiFvhDaQQ6jeNtmS2uqBBS8';

function tempLedger() {
  const dir = mkdtempSync(join(tmpdir(), 'coaching-webhook-'));
  return createLedger(join(dir, 'minutes-ledger.json'));
}

function paidSession({
  id = 'cs_test_paid',
  priceId = PRICE_30,
  quantity = 1,
  minutes = 30,
  email = 'kim@example.com',
  metadataMinutes,
} = {}) {
  const price = { id: priceId };
  if (metadataMinutes != null) price.metadata = { minutes: String(metadataMinutes) };
  return {
    id,
    payment_status: 'paid',
    customer_details: { email },
    amount_total: minutes * 100,
    line_items: { data: [{ quantity, price, amount_total: minutes * 100 }] },
  };
}

test('price ID lookup credits 10, 30 and 60 minutes for the live packs', async () => {
  const ledger = tempLedger();
  const catalog = loadCatalog();
  assert.equal(minutesForLineItem({ quantity: 1, price: { id: PRICE_10 } }, catalog), 10);
  assert.equal(minutesForLineItem({ quantity: 1, price: PRICE_30 }, catalog), 30);
  assert.equal(minutesForLineItem({ quantity: 1, price: { id: PRICE_60 } }, catalog), 60);

  const ten = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: paidSession({ id: 'cs_test_10', priceId: PRICE_10, minutes: 10, email: 'a@example.com' }) },
  }, { ledger, catalog });
  assert.equal(ten.credited, 10);
  assert.equal(ten.balance, 10);

  const thirty = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: paidSession({ id: 'cs_test_30', priceId: PRICE_30, minutes: 30, email: 'a@example.com' }) },
  }, { ledger, catalog });
  assert.equal(thirty.credited, 30);
  assert.equal(thirty.balance, 40);

  const sixty = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: paidSession({ id: 'cs_test_60', priceId: PRICE_60, minutes: 60, email: 'a@example.com' }) },
  }, { ledger, catalog });
  assert.equal(sixty.credited, 60);
  assert.equal(sixty.balance, 100);
});

test('metadata.minutes wins, quantity multiplies, unknown prices are refused', async () => {
  const ledger = tempLedger();
  const catalog = loadCatalog();

  const fromMeta = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: paidSession({ id: 'cs_test_meta', priceId: 'price_custom_future', metadataMinutes: 15, minutes: 15, email: 'lee@example.com' }) },
  }, { ledger, catalog });
  assert.equal(fromMeta.credited, 15);

  const doubled = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: paidSession({ id: 'cs_test_qty', priceId: PRICE_10, quantity: 2, minutes: 20, email: 'lee@example.com' }) },
  }, { ledger, catalog });
  assert.equal(doubled.credited, 20);
  assert.equal(doubled.balance, 35);

  const unknown = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: paidSession({ id: 'cs_test_unknown', priceId: 'price_not_a_pack', minutes: 10, email: 'lee@example.com' }) },
  }, { ledger, catalog });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.reason, 'unknown_price');
  assert.equal(ledger.balance('lee@example.com').balance, 35);
});

test('verified checkout.session.completed credits pack minutes once', async () => {
  const ledger = tempLedger();
  const secret = 'whsec_test_secret_for_unit_tests';
  const payload = JSON.stringify({
    id: 'evt_test_1',
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: paidSession({ quantity: 1, priceId: PRICE_30, minutes: 30 }) },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  const handle = createWebhookHandler({ ledger, webhookSecret: secret });

  const first = await handle(payload, signature);
  assert.equal(first.ok, true);
  assert.equal(first.credited, 30);
  assert.equal(first.balance, 30);

  const second = await handle(payload, signature);
  assert.equal(second.duplicate, true);
  assert.equal(ledger.balance('kim@example.com').balance, 30);
});

test('rejects a bad signature and skips unpaid sessions', async () => {
  const ledger = tempLedger();
  const secret = 'whsec_test_secret_for_unit_tests';
  const handle = createWebhookHandler({ ledger, webhookSecret: secret });
  await assert.rejects(() => handle('{"id":"evt_forged"}', 't=1,v1=deadbeef'), /No signatures found|signature/i);

  const unpaid = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_unpaid', payment_status: 'unpaid', customer_details: { email: 'a@b.com' }, line_items: { data: [{ quantity: 1, price: { id: PRICE_10 } }] } } },
  }, { ledger });
  assert.equal(unpaid.ignored, true);
  assert.equal(unpaid.reason, 'not_paid');
  assert.equal(ledger.balance('a@b.com').balance, 0);
});

test('async payment success credits, and amount mismatches are refused', async () => {
  const ledger = tempLedger();
  const ok = await handlePaidCheckout({
    type: 'checkout.session.async_payment_succeeded',
    data: { object: paidSession({ id: 'cs_test_async', priceId: PRICE_10, minutes: 10, email: 'lee@example.com' }) },
  }, { ledger });
  assert.equal(ok.credited, 10);
  assert.equal(ok.balance, 10);

  const mismatch = await handlePaidCheckout({
    type: 'checkout.session.completed',
    data: { object: { ...paidSession({ id: 'cs_test_bad', priceId: PRICE_10, minutes: 10, email: 'lee@example.com' }), amount_total: 500 } },
  }, { ledger });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, 'amount_mismatch');
  assert.equal(ledger.balance('lee@example.com').balance, 10);
});
