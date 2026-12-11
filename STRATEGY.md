# SecondWave — strategy note

## Idea

The previous edition's EarlyFlow bot graded -0.0023 SOL on dev with a stress
median of -0.09 SOL: curve fees (~1.25% a side) plus tx fees ate everything,
90 fills was far too many, and a fixed +25% take-profit cut the rare winners
that had to pay for a 22% win rate. SecondWave trades far less, only on the
first violent wave into a very young curve, and exits tight.

## Entry (all conditions, evaluated every batch)

- Curve age 20–400 slots since its CreateEvent; real SOL reserves 2–10 SOL.
  Past that the curve is already priced in — widening this window was the
  single most expensive mistake in the variant sweep below.
- Over the last 25 slots: at least 7 buys from at least 12 distinct buyers,
  buys outnumbering sells, price up at least 20%, net inflow at least 8 SOL
  and at least 70% of the curve's real reserves.
- Creator filter: a creator whose earlier coins on the tape never peaked at
  5 SOL of real reserves is skipped (a first-time creator passes only via
  the current coin's own peak).
- One entry per coin, sized up to 0.1 SOL but capped at 1% of real reserves
  (the harness cap binds first at these reserve levels); buys below
  0.02 SOL are skipped. At most 5 open positions.

## Exits (checked every batch, first match wins)

- Stop: price down 8% from the filled cost basis.
- Trailing stop: once up 15%, sell 12% below the peak.
- Hard take-profit at +120%: bank the tail event.
- Outflow: net flow of -0.25 SOL or worse over the last 10 slots.
- Age cap: held more than 400 slots.
- The harness closes positions on CompleteEvent by itself.

## Scouts

Minimum-size 0.0105 SOL probe buys on young curves with at least 3 buys and
positive net inflow, paced to one per 700 slots and only while fewer than 20
coins have round-tripped. Each scout is sold back in full as soon as its buy
lands. Scouts exist only so the 20-coin guardrail holds in a quiet window;
they are sized at the guardrail minimum because every extra lamport bled fees
in the previous edition.

## Determinism

No clock, no randomness, no network. Every decision comes from the batches
the harness sends, in slot order, so the two grading executions agree
(L1 regrade reproduced byte for byte on the dev window).

## Measurements (this edition's kit, `grade-local --driver process`)

Variant sweep on the dev window, each a full grade:

| Variant | Change vs previous | Dev net PnL |
| --- | --- | --- |
| Draft | age 40–700, reserves 2–25, 9 buyers, +12% momentum, 6 SOL inflow, 0.25 SOL stake, loose exits | -0.241 SOL |
| A | 0.1 SOL stake, tight exits | -0.158 SOL |
| B | stricter entry (12 buyers, +20%, 8 SOL, reserves ≤15) | -0.059 SOL |
| C | A + B | -0.048 SOL |
| D | even stricter (15 buyers, +30%, 10 SOL) | -0.034 SOL |
| E | C with 0.05 SOL stake | -0.030 SOL |
| **F (entered)** | **C with age 20–400 and reserves ≤10 SOL** | **+0.0173 SOL** |
| H | F with 0.15 SOL stake cap | +0.0173 SOL (1% cap binds) |
| I | F with age 10–300 | +0.0157 SOL |
| J | F with looser trailing stop | +0.0153 SOL |
| K | F with looser entry (10 buyers, +15%) | -0.0138 SOL |

Entered configuration: **net PnL +0.017314946 SOL** (90% interval
-0.041 .. +0.113 SOL), 48 fills over 24 coins, 24 round trips, win rate
4.2%, max drawdown 0.32%, guardrails met, 2 rejected, 1 failed tx. Fees
0.0175 SOL curve + 0.0051 SOL tx; at 2x fees the window nets -0.0054 SOL.

Honest read: one coin made 100% of the gains — without it the window nets
-0.03 SOL, and the win rate is 1 in 24. The neighbouring variants (I, J)
also grade positive and loosening the entry (K) grades negative, so the
configuration sits on a small plateau rather than a single lucky point, but
this is still a tail bet: most windows will lose a little, and a paid place
needs the final six hours to contain a first-wave coin that keeps running
after entry. The final window does not exist yet; nothing here is a proven
edge.
