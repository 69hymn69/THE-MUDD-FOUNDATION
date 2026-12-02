import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { livePriceLookup, loadCatalog, main, preflight } from './create-stripe-objects.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'create-stripe-objects.mjs');

test('catalog lists the three live $1/min packs and no custom-quantity product', () => {
  const catalog = loadCatalog();
  assert.equal(catalog.status, 'live');
  assert.equal(catalog.rate, '1_usd_per_minute');
  assert.equal(catalog.packs.length, 3);
  assert.deepEqual(catalog.packs.map((pack) => [pack.minutes, pack.amount_usd, pack.price_id, pack.product_id, pack.payment_link]), [
    [10, 10, 'price_1UiFvZDaQQ6jeNtmCigBRitV', 'prod_VjjOJd7f7ImF13', 'https://buy.stripe.com/fZubJ1dRjaf0a9B32reUU00'],
    [30, 30, 'price_1UiFvfDaQQ6jeNtmQAzMlTWh', 'prod_VjjOhvCGMhsQRR', 'https://buy.stripe.com/5kQ4gz14xdrcepRfPdeUU01'],
    [60, 60, 'price_1UiFvhDaQQ6jeNtmS2uqBBS8', 'prod_VjjOKQuWXMy8gw', 'https://buy.stripe.com/eVqfZh8wZ4UGa9BfPdeUU02'],
  ]);
  for (const pack of catalog.packs) {
    assert.equal(pack.minutes, pack.amount_usd);
  }
  assert.equal(catalog.custom_quantity.status, 'not_created');
  assert.deepEqual(livePriceLookup(catalog), {
    price_1UiFvZDaQQ6jeNtmCigBRitV: 10,
    price_1UiFvfDaQQ6jeNtmQAzMlTWh: 30,
    price_1UiFvhDaQQ6jeNtmS2uqBBS8: 60,
  });
});

test('preflight refuses to run without HYMN_YES and refuses a live key', () => {
  const noYes = preflight({});
  assert.equal(noYes.ok, false);
  assert.match(noYes.errors.join('\n'), /HYMN_YES/);

  const liveKey = preflight({ HYMN_YES: '1', STRIPE_SECRET_KEY: 'sk_live_example' });
  assert.equal(liveKey.ok, false);
  assert.match(liveKey.errors.join('\n'), /Test mode guard/);

  const ok = preflight({ HYMN_YES: '1' });
  assert.equal(ok.ok, true);
});

test('script exits 1 without doing work when HYMN_YES is unset', () => {
  const result = spawnSync(process.execPath, [script], {
    env: { ...process.env, HYMN_YES: '', STRIPE_SECRET_KEY: 'sk_test_example' },
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /HYMN_YES/);
});

test('even with HYMN_YES, main only reports live packs and does not create objects', async () => {
  const lines = [];
  const code = await main({ HYMN_YES: '1' }, ['node', script], { log: (msg) => lines.push(msg), error: () => {} });
  assert.equal(code, 0);
  const body = JSON.parse(lines.join('\n'));
  assert.equal(body.action, 'none');
  assert.equal(body.status, 'live');
  assert.equal(body.packs.length, 3);
  assert.match(body.reason, /will not create or change/);
});
