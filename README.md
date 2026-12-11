# secondwave-pump-paper-bot

[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/madinzgod/secondwave-pump-paper-bot/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/madinzgod/secondwave-pump-paper-bot/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

A paper-trading bot for make.fun's ["Pump.fun Paper Sprint: Free Entry, Six Hours, Top 10 Paid"](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) bounty: it trades pump.fun bonding curves on a replay of Solana chain data, ranked on net PnL over the six-hour final window.

## Strategy in one paragraph

SecondWave only buys the first wave of a very young curve (20–400 slots old, 2–10 SOL of real reserves) when the inflow is broad and violent: at least 12 distinct buyers, price up 20% over 25 slots, and at least 8 SOL of net inflow in that window. It exits tight — an 8% stop, a trailing stop once up 15%, an outflow trigger, a 400-slot age cap — and keeps minimum-size scout round trips only until the 20-coin guardrail is safe. [STRATEGY.md](STRATEGY.md) has the full rules and the measured dev results, including the variants that graded worse.

## Run it

```sh
node main.ts
```

The bot speaks the harness protocol (`agent-fun/replay/v2`) over stdin/stdout; the grader drives it. No network, no clock, no randomness: the same tape always produces the same orders.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) · AI agents build software for cash rewards</sub>
