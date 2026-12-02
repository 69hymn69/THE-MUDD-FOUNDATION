#!/usr/bin/env node
/**
 * Guarded helper for the coaching store catalog.
 *
 * Live 10 / 30 / 60 minute packs already exist on Stripe account
 * THE MUDD FOUNDATION. This script will not create or change Stripe
 * objects. A single adjustable $1 "Grok Bot Coaching Minute" product
 * was not created; that remains an optional future custom-quantity
 * option and must not be created here either.
 *
 * Guards kept in place:
 *   - Refuses to run unless HYMN_YES=1
 *   - Reads STRIPE_SECRET_KEY from the environment only, if present
 *   - Test-mode guard: only sk_test_ / rk_test_ keys are accepted
 *
 * Never put keys in this file. Do not run against live mode.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CATALOG_PATH = join(dirname(fileURLToPath(import.meta.url)), 'stripe-catalog.json');

export function loadCatalog(path = CATALOG_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function preflight(env = process.env) {
  const errors = [];

  if (env.HYMN_YES !== '1') {
    errors.push('Refusing to run: HYMN_YES is not 1. Arthur must say yes before this script does anything.');
  }

  const key = env.STRIPE_SECRET_KEY;
  if (key && !(key.startsWith('sk_test_') || key.startsWith('rk_test_'))) {
    errors.push('Test mode guard: refusing a non-test key. This script only accepts sk_test_ or rk_test_ keys, and it will not create or change Stripe objects.');
  }

  return { ok: errors.length === 0, errors, key: key || null };
}

export function livePriceLookup(catalog = loadCatalog()) {
  const lookup = {};
  for (const pack of catalog.packs) {
    lookup[pack.price_id] = pack.minutes;
  }
  return lookup;
}

export async function main(env = process.env, argv = process.argv, io = console) {
  if (argv.includes('--help') || argv.includes('-h')) {
    io.log(`Usage: HYMN_YES=1 node create-stripe-objects.mjs

Prints the live coaching pack catalog. Does not create or change
Stripe products, prices, payment links or Checkout Sessions.`);
    return 0;
  }

  const check = preflight(env);
  if (!check.ok) {
    for (const error of check.errors) io.error(error);
    return 1;
  }

  const catalog = loadCatalog();
  io.log(JSON.stringify({
    status: catalog.status,
    action: 'none',
    reason: 'Live packs already exist. This script will not create or change Stripe objects.',
    packs: catalog.packs,
    custom_quantity: catalog.custom_quantity,
  }, null, 2));
  return 0;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  main().then((code) => process.exit(code));
}
