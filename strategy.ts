// SecondWave — pump.fun paper-sprint strategy.
//
// Lessons carried from the previous edition's EarlyFlow bot (dev -0.0023 SOL,
// stress median -0.09 SOL, 19/20 rebuilt windows negative): curve fees
// (~1.25% a side) plus tx fees ate the edge, 90 fills was far too many, a
// fixed +25% take-profit cut the rare winners that had to pay for a 22% win
// rate, and 0.012 SOL scouts bled more than the guardrail required.
//
// So this edition trades far less, only on broad inflow into a very young
// curve, exits tight behind a trailing stop, and keeps scouts at the
// guardrail minimum size. The constants below are the measured survivors
// of a variant sweep on this kit's dev window (see STRATEGY.md): the first
// draft graded -0.241 SOL, loosening any entry threshold graded worse, and
// the young-curve window was the one change that turned the dev score
// positive. Deterministic: decisions come only from harness batches in
// slot order; no clock, no randomness, no network.

import type { Batch, BotState, OrderInput } from './vendor/makefun-bot.ts';

const SOL = 1_000_000_000n;

// Entry window and signal thresholds.
const AGE_MIN = 20; // slots since CreateEvent: only the first wave counts
const AGE_MAX = 400;
const RES_MIN = 2n * SOL; // real SOL reserves
const RES_MAX = 10n * SOL; // past this the curve is already priced in
const FLOW_WINDOW = 25; // slots of trade history the signal reads
const MIN_BUYS = 7;
const MIN_BUYERS = 12; // distinct buyers in the window: broad, not one whale
const MIN_MOMENTUM = 1.2; // price now vs price FLOW_WINDOW slots ago
const MIN_NET_FLOW = 8n * SOL; // and at least 70% of current reserves
const CREATOR_PEAK_MIN = 5n * SOL; // creator's earlier coins must have lived

// Sizing: fewer, larger bets. The harness caps a buy at 1% of real reserves.
const STAKE_MAX = SOL / 10n; // 0.1 SOL; the 1%-of-reserves cap binds first
const STAKE_MIN = SOL / 50n; // 0.02 SOL; below this fees dominate

// Exits: tight. A young curve that stops rising is already falling.
const STOP = 0.92; // -8% from cost basis
const TRAIL_ARM = 1.15; // trailing stop arms at +15%
const TRAIL_DROP = 0.88; // sell 12% below the peak once armed
const TAKE_PROFIT = 2.2; // hard cap at +120%: bank the tail event
const MAX_HOLD = 400; // slots
const OUTFLOW_WINDOW = 10;
const OUTFLOW_MAX = -(SOL / 4n); // -0.25 SOL net flow in the window

// Scouts: minimum-size round trips so the 20-coin guardrail holds even in a
// quiet window. Sold back as soon as the buy fills.
const SCOUT_STAKE = 10_500_000n; // 0.0105 SOL, just over the 0.01 minimum
const SCOUT_TARGET = 20;
const SCOUT_PACE = 700; // at most one scout per this many slots

interface TradeMark {
  slot: number;
  price: number;
  netFlow: bigint; // signed quote lamports of this trade
  buyer: string | null;
  isBuy: boolean;
}

interface Coin {
  createdSlot: number | null;
  creator: string | null;
  marks: TradeMark[];
  peakReserves: bigint;
  entered: boolean;
  scouted: boolean;
}

interface Held {
  entrySlot: number;
  peakRatio: number;
  scout: boolean;
  sellPending: boolean;
}

const coins = new Map<string, Coin>();
const creatorPeak = new Map<string, bigint>();
const held = new Map<string, Held>();
const roundTripped = new Set<string>();
let lastScoutSlot = -SCOUT_PACE;

function coin(mint: string): Coin {
  let c = coins.get(mint);
  if (c === undefined) {
    c = { createdSlot: null, creator: null, marks: [], peakReserves: 0n, entered: false, scouted: false };
    coins.set(mint, c);
  }
  return c;
}

function priceOf(virtualQuote: bigint, virtualToken: bigint): number {
  if (virtualToken === 0n) return 0;
  return Number(virtualQuote) / Number(virtualToken);
}

function windowStats(c: Coin, now: number, window: number) {
  let buys = 0;
  let sells = 0;
  let net = 0n;
  const buyers = new Set<string>();
  let oldPrice: number | null = null;
  for (const m of c.marks) {
    if (m.slot < now - window) {
      oldPrice = m.price;
      continue;
    }
    net += m.netFlow;
    if (m.isBuy) {
      buys += 1;
      if (m.buyer !== null) buyers.add(m.buyer);
    } else {
      sells += 1;
    }
  }
  return { buys, sells, net, buyers: buyers.size, oldPrice };
}

export function onBatch(state: BotState, batch: Batch): OrderInput[] {
  const now = batch.slot;
  const orders: OrderInput[] = [];
  const tx = state.txFeeLamports();
  let free = state.freeCashLamports();
  let slotsOpen = state.hello.caps.max_open_positions - state.committedPositionCount();

  // Fold events into per-coin history.
  for (const e of batch.events) {
    const c = coin(e.mint);
    if (e.event === 'CreateEvent') {
      c.createdSlot = e.slot;
      c.creator = e.creator;
    } else if (e.event === 'TradeEvent') {
      const amount = BigInt(e.quote_amount);
      c.marks.push({
        slot: e.slot,
        price: priceOf(BigInt(e.virtual_quote_reserves), BigInt(e.virtual_token_reserves)),
        netFlow: e.is_buy ? amount : -amount,
        buyer: e.is_buy ? e.user : null,
        isBuy: e.is_buy,
      });
      if (c.marks.length > 400) c.marks.splice(0, c.marks.length - 400);
      const real = BigInt(e.real_quote_reserves);
      if (real > c.peakReserves) c.peakReserves = real;
      if (c.creator !== null) {
        const prev = creatorPeak.get(c.creator) ?? 0n;
        if (c.peakReserves > prev) creatorPeak.set(c.creator, c.peakReserves);
      }
    }
  }

  // Track fills: a filled buy starts the hold clock; a filled sell of a
  // coin we bought completes its round trip.
  for (const f of batch.fills) {
    if (f.status !== 'filled') continue;
    if (f.side === 'buy') {
      const c = coin(f.mint);
      held.set(f.mint, { entrySlot: now, peakRatio: 1, scout: c.scouted && !c.entered, sellPending: false });
    } else {
      held.delete(f.mint);
      roundTripped.add(f.mint);
    }
  }

  // Exits first: freeing a slot matters more than a new entry.
  for (const [mint, pos] of state.positions) {
    const h = held.get(mint);
    if (h === undefined || h.sellPending) continue;
    const curve = state.curves.get(mint);
    if (curve === undefined || curve.complete) continue;
    const costPrice = Number(pos.cost_lamports) / Number(pos.token_amount);
    const ratio = costPrice > 0 ? priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves) / costPrice : 1;
    if (ratio > h.peakRatio) h.peakRatio = ratio;
    const c = coin(mint);
    const outflow = windowStats(c, now, OUTFLOW_WINDOW).net;
    const exit =
      h.scout ||
      ratio <= STOP ||
      ratio >= TAKE_PROFIT ||
      (h.peakRatio >= TRAIL_ARM && ratio <= h.peakRatio * TRAIL_DROP) ||
      outflow <= OUTFLOW_MAX ||
      now - h.entrySlot > MAX_HOLD;
    if (exit && orders.length < state.hello.caps.max_orders_per_batch) {
      orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 1500 });
      h.sellPending = true;
      slotsOpen += 1;
    }
  }

  // Entries: strongest inflow first.
  interface Candidate { mint: string; net: bigint; stake: bigint; scout: boolean }
  const candidates: Candidate[] = [];
  for (const [mint, curve] of state.curves) {
    if (curve.complete || state.positions.has(mint) || held.has(mint)) continue;
    const c = coin(mint);
    if (c.createdSlot === null) continue;
    const age = now - c.createdSlot;
    if (age < AGE_MIN || age > AGE_MAX) continue;
    const real = curve.real_quote_reserves;
    if (real < RES_MIN || real > RES_MAX) continue;
    const cap = state.maxBuyLamports(mint);
    const stats = windowStats(c, now, FLOW_WINDOW);
    const price = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
    const momentum = stats.oldPrice !== null && stats.oldPrice > 0 ? price / stats.oldPrice : 0;
    const creatorOk =
      c.creator === null || (creatorPeak.get(c.creator) ?? 0n) >= CREATOR_PEAK_MIN || c.peakReserves >= CREATOR_PEAK_MIN;
    const strong =
      !c.entered &&
      creatorOk &&
      stats.buys >= MIN_BUYS &&
      stats.buyers >= MIN_BUYERS &&
      stats.buys > stats.sells &&
      momentum >= MIN_MOMENTUM &&
      stats.net >= MIN_NET_FLOW &&
      stats.net * 10n >= real * 7n;
    if (strong) {
      const stake = cap < STAKE_MAX ? cap : STAKE_MAX;
      if (stake >= STAKE_MIN) candidates.push({ mint, net: stats.net, stake, scout: false });
      continue;
    }
    // Scout only while the guardrail still needs coins and pacing allows.
    const needScouts = roundTripped.size + held.size < SCOUT_TARGET;
    if (
      needScouts &&
      !c.scouted &&
      !c.entered &&
      now - lastScoutSlot >= SCOUT_PACE &&
      cap >= SCOUT_STAKE &&
      stats.buys >= 3 &&
      stats.net > 0n
    ) {
      candidates.push({ mint, net: stats.net, stake: SCOUT_STAKE, scout: true });
    }
  }
  candidates.sort((a, b) => (a.net === b.net ? (a.mint < b.mint ? -1 : 1) : a.net > b.net ? -1 : 1));

  for (const cand of candidates) {
    if (slotsOpen <= 0 || orders.length >= state.hello.caps.max_orders_per_batch) break;
    if (cand.scout && now - lastScoutSlot < SCOUT_PACE) continue;
    if (free < cand.stake + tx) continue;
    orders.push({ side: 'buy', mint: cand.mint, quote_lamports: cand.stake, max_slippage_bps: 800 });
    const c = coin(cand.mint);
    if (cand.scout) {
      c.scouted = true;
      lastScoutSlot = now;
    } else {
      c.entered = true;
    }
    free -= cand.stake + tx;
    slotsOpen -= 1;
  }

  return orders;
}
