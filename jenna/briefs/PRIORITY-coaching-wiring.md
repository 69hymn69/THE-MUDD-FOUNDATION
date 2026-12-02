# PRIORITY brief: coaching store wiring
Dec 2, 11:06 AM ET. Ordered by Arthur (Hymn).

Checkout is PAUSED. The three pack payment links are deactivated, not deleted. Products, links and repo code stay intact.

## Wire three things
1. Stripe payments -> minute balances (seconds; 100 cents = 60 seconds).
2. Balances -> the server session timer.
3. Stopping a session -> billing halts instantly.

## Before anything is called live
- All five sandbox tests pass:
  1. $10 pack credits exactly 10 minutes.
  2. A $30 authorization with 12 minutes of session captures exactly $12.
  3. Stopping a session halts billing instantly.
  4. Duplicate webhooks never create duplicate credits or charges.
  5. Disconnecting or hitting the cap ends billable time.
- One complete customer journey demonstrated end to end: pay, see balance, start, stop, correct charge.

Revenue is secondary to trust. Demolish nothing. Sandbox first. No live changes without Arthur's yes.
See also briefs/coaching-metering-path-one.md.
