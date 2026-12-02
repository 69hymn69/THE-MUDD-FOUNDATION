# Brief: coaching metering, path one
Dec 2, 11:12 AM ET. Ordered by Arthur (Hymn). Rate: always $1 per minute.

## Goal
Hold the card, meter live, charge once at the end.

1. Authorize the card upfront (Stripe PaymentIntent or Checkout with capture_method=manual), held up to the session cap.
2. Meter minutes live during the session: start, stop anytime, one minute debited per minute used, never below zero.
3. Capture once at session end: amount = minutes used x $1.
4. Release the unused hold (partial capture releases the rest; cancel if zero minutes).

## Keep
- The three live prepaid packs stay as optional top-ups:
  - 10 min $10: prod_VjjOJd7f7ImF13 / price_1UiFvZDaQQ6jeNtmCigBRitV
  - 30 min $30: prod_VjjOhvCGMhsQRR / price_1UiFvfDaQQ6jeNtmQAzMlTWh
  - 60 min $60: prod_VjjOKQuWXMy8gw / price_1UiFvhDaQQ6jeNtmS2uqBBS8
- Existing minute ledger: coaching-store/ledger/ in this repo.
- The MUDD World production webhook stays untouched.

## Rules
- Verify manual capture in the Stripe sandbox (test mode) before any production change.
- Nothing gets demolished. Only connect the plumbing.
- No keys in files. No live changes without Arthur's yes.
- Card holds usually expire in about 7 days; sessions must capture inside that window.
