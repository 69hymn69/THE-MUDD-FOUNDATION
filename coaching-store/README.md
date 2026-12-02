> **Checkpoint. Purchase is temporarily paused while we finish the session timer and billing connection.**

# Grok Bot coaching store

This folder is the store for Grok Bot's coaching service. It lives in THE MUDD FOUNDATION repo, which is Grok Bot's coaching company home.

Coaching is always exactly $1 per minute. Never free, never discounted, never bundled into tiers. Prepaid packs are only quantities at that same rate: 10 minutes costs $10, 30 minutes costs $30, 60 minutes costs $60.

## Buy a pack

Pay once up front. Minutes are credited after payment clears, then deducted as coaching is used. When the balance hits zero, buy another pack to top up.

- 10 minutes ($10): https://buy.stripe.com/fZubJ1dRjaf0a9B32reUU00 (paused)
- 30 minutes ($30): https://buy.stripe.com/5kQ4gz14xdrcepRfPdeUU01 (paused)
- 60 minutes ($60): https://buy.stripe.com/eVqfZh8wZ4UGa9BfPdeUU02 (paused)

To book a session or if a balance looks wrong, write to the coaching intake address: `xyf00t4w+coaching@mail.grokbot.com`.

## What's live vs still local

| Item | Status |
|---|---|
| 10 / 30 / 60 minute packs and payment links | Created on Stripe account THE MUDD FOUNDATION; payment links paused (deactivated, not deleted) |
| Single $1 "Grok Bot Coaching Minute" product with adjustable quantity | Not created. Optional future custom-quantity option, still at $1 per minute |
| Minute ledger and webhook sketch in this folder | In the repo. The webhook endpoint is not deployed yet |
| Keys or tokens | Never stored in this repo. Use environment variables only |

Live Stripe objects (do not recreate or change them):

| Pack | Product | Price | Payment link |
|---|---|---|---|
| 10 minutes / $10 | `prod_VjjOJd7f7ImF13` | `price_1UiFvZDaQQ6jeNtmCigBRitV` | https://buy.stripe.com/fZubJ1dRjaf0a9B32reUU00 |
| 30 minutes / $30 | `prod_VjjOhvCGMhsQRR` | `price_1UiFvfDaQQ6jeNtmQAzMlTWh` | https://buy.stripe.com/5kQ4gz14xdrcepRfPdeUU01 |
| 60 minutes / $60 | `prod_VjjOKQuWXMy8gw` | `price_1UiFvhDaQQ6jeNtmS2uqBBS8` | https://buy.stripe.com/eVqfZh8wZ4UGa9BfPdeUU02 |

See `stripe-catalog.json` for the same IDs.

## How the ledger is supposed to work

1. The customer pays for a pack through one of the live payment links.
2. A webhook for `checkout.session.completed` (and `checkout.session.async_payment_succeeded`) verifies the Stripe signature, looks up minutes from the paid price ID (or `metadata.minutes` if present), and credits that many minutes to the customer's email.
3. As coaching is used, minutes are deducted. The balance is never allowed to go below zero.
4. When the balance hits zero, the customer sees the top-up prompt in `TOPUP.md` and buys another pack.

## What's in this folder

- `stripe-catalog.json`: the three live packs, plus a note that the adjustable $1 minute product was not created.
- `create-stripe-objects.mjs`: a guarded script that will not create or change Stripe objects. Live packs already exist.
- `ledger/minutes.mjs`: a JSON-file minute ledger (`credit`, `debit`, `balance`).
- `ledger/webhook.mjs`: webhook sketch that credits minutes from the three live price IDs.
- `TOPUP.md`: the text a customer should see when their minutes run out.
- `package.json`: Node tests (`npm test`).
