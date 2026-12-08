// Token Launch Radar — the model.
//
// One sealed DefiLlama snapshot in, one ranked board of pre-token protocols out.
//
// The board ranks every independent protocol in the snapshot that has no token yet, not just the
// house watchlist (40): the watchlist is the floor, never the ceiling. Two sets are never ranked,
// and the dashboard shows both apart with the reason: protocols whose token already trades (they
// are the calibration set, shown at the market's own values), and wrapped / staked / bridged
// products plus exchange balance sheets — a claim on an asset that already trades is not a token
// that does not exist yet, so no launch value is imputed to them.
//
// Implied value is derived only from the snapshot's own figures — no protocol name is ever
// special-cased, and every constant below is stated on the dashboard:
//
//   multiple(category)  the median market-cap / TVL ratio of the token-bearing protocols in the
//                       same DefiLlama category, computed from this snapshot (a category with
//                       fewer than 3 priced peers falls back to the all-category median).
//   base                = tvl_usd x multiple(category)
//   growth multiplier   = 1 + clamp(change_7d, -50, +100) / 100 x 0.35
//   maturity multiplier = 0.78 + 0.22 x min(tokenless days, 1460) / 1460   (unknown age: 0.88)
//   launch factor       how plausible an own token is, from the snapshot itself: the smoothed
//                       share of the category that already has a token, mapped to 0.55..1.00.
//   implied value       = max(1, round(base x growth x maturity x launch))
//
// Each row also carries value_if_launched_usd (the same product without the launch factor), so a
// reader can see both what a token might be worth and how much the launch doubt cost it.
//
// The peer layer (comparables). The base model prices a protocol largely on its own numbers; the
// peer layer then judges it against like-for-like neighbours, the way a banker would:
//
//   peer group    the 8 nearest other protocols in the same category by |log10(TVL) distance|
//                 (ties broken by slug, so the choice is deterministic). A category with fewer
//                 than 3 such neighbours is too thin to compare inside, so the group is widened
//                 to the nearest by TVL across the whole board and the row is flagged
//                 peer_scope 'board' instead of 'category'. Inactive protocols (below) never
//                 serve as peers: the candidate pool is the board's active rows only, though an
//                 inactive protocol still receives peer metrics measured against that pool.
//   ratio         implied_value_usd / tvl_usd — the model's own price per $1 of TVL.
//   peer_median_ratio   the median ratio of the peer group (leave-one-out: the protocol itself
//                 is never its own comparable).
//   rel_premium_pct     (ratio / peer_median_ratio − 1) × 100, rounded to 0.1: how much richer
//                 (positive) or cheaper (negative) the model prices this protocol per TVL dollar
//                 than its comparable peers. Inside one category the multiple and the launch
//                 factor are shared constants, so the premium isolates the growth and maturity
//                 differences between similar-sized protocols — it never invents a new price.
//   category_percentile the protocol's percentile by implied value inside its category, counting
//                 active members only: 100 × (active members with a lower implied value) /
//                 (active members − 1) for an active protocol, / (active members) for an
//                 inactive one; 100 when that denominator is 0.
//   peer_z        the z-score of log10(implied value) inside the peer group including itself
//                 (population standard deviation; 0 when the group has no spread).
//   peer-implied value  peer_implied_value_usd = max(1, round(tvl_usd × peer_median_ratio)),
//                 using the published (rounded) median ratio, so it recomputes exactly from the
//                 board's own fields: what this TVL would be worth at the peer median pricing.
//                 peer_value_rank is the board rank by that value (ties: implied value, then
//                 slug). Up to rounding, rel_premium_pct = implied / peer-implied − 1.
//
// Data hygiene. A protocol is inactive when tvl_usd < $7,500,000 AND it did not move in the
// only change window the snapshot carries: change_7d is null or |change_7d| < 0.5%. Inactive
// protocols stay on the board and in their own list — never silently deleted — but, as stated
// above, they are out of the peer pool and the percentile denominators, and the robustness
// badge is withheld from them. The dashboard states the active / inactive split wherever the
// board total is shown.
//
// Risk. The snapshot carries exactly one change window (change_7d), so TVL volatility is proxied
// by that week's swing: risk_discount_pct = round to 0.1 of 30 × min(1, |change_7d| / 40) — a
// ±40% week takes the full 30% discount, a ±10% week takes 7.5%. A missing change_7d is imputed
// with the board's median |change_7d| rather than rewarded with a zero discount.
// risk_adjusted_value_usd = max(1, round(implied_value_usd × (1 − risk_discount_pct / 100))),
// computed from the rounded discount, so it recomputes exactly from the published fields.
//
// Confidence. Every estimate is a range, not a point: the half-width is
//   hw = clamp(46 − 4.5 × (log10(tvl_usd) − 5) − 1.25 × peer_count, 12, 46) percent,
// widened ×1.25 (and capped at 50) when the peer group had to be drawn board-wide
// (peer_scope 'board'), then rounded to 0.1. Grades read off the rounded half-width:
// A ≤ 20%, B ≤ 32%, C above. value_low_usd / value_high_usd = implied × (1 ∓ hw / 100),
// rounded. Bigger TVL and a fuller peer group tighten the band; nothing else enters it.
//
// Robustness. Each protocol's base-model rank is stress-tested under eight fixed perturbations
// of the model's own knobs (unrounded arithmetic, ties broken by slug; no randomness anywhere):
// its category multiple shrunk 20% toward the all-category median and pushed 20% away from it
// (floored at 0.005), the growth weight 0.35 → 0.28 and → 0.42, the maturity span 0.22 → 0.176
// and → 0.264 (the unknown-age constant 0.88 is not perturbed), and the launch-factor span
// 0.45 → 0.36 and → 0.54. rank_best / rank_worst are the extremes over nine rankings: the
// published one plus the eight perturbed ones. robust = every one of the nine ranks is ≤ 25,
// the protocol is active, and no guardrail flag applies.
//
// Guardrails — the lines the board does not cross. Two manipulation-like patterns are extracted
// into their own dashboard list with the triggering numbers shown:
//   speculative-spike   change_7d ≥ +100% (TVL at least doubled in the only week observed) on a
//                       small base, tvl_usd < $25,000,000.
//   sudden-inflow       change_7d ≥ +40% AND age_days ≤ 180 AND the week's implied inflow
//                       tvl_usd × change_7d / (100 + change_7d) ≥ $5,000,000: a young protocol
//                       absorbing money faster than any track record can support. (The snapshot
//                       has no 30-day window, so the pattern is defined from the 7-day window,
//                       the listing age and the inflow size — the windows that exist.)
// A flagged protocol keeps its arithmetic implied value and rank — the gate's shape fixes that
// order — but its composite score is halved (once, however many flags), the robustness badge is
// withheld, and it is listed apart under "do not chase" wherever it appears.
//
// Reconciliation and the composite. The board's rank stays the absolute implied-value rank —
// the hand-in's shape requires that order. The published judgment score beside it is
//   tilted        = risk_adjusted_value_usd × (1 + 0.25 × clamp(rel_premium_pct, −60, +60) / 100)
//   peer-adjusted = peer_implied_value_usd × (1 − risk_discount_pct / 100)
//   divergence Δ  = |rank − peer_value_rank|;  models_diverge when Δ ≥ 25 (on this snapshot the
//                   95th percentile of Δ is 14, so the flag marks true disagreement only)
//   shrink weight w = round to 0.001 of clamp((Δ − 12) / 88, 0, 0.5)
//   composite_score_usd = max(1, round( exp((1 − w) × ln(tilted) + w × ln(peer-adjusted)) ))
//                   — a geometric shrink of the tilted absolute score toward the peer-implied
//                   value that grows with the disagreement — then, when a guardrail flag
//                   applies, halved: round(score × 0.5), applied to the rounded score.
// composite_rank ranks that score (ties: implied value, then slug). Every input is a published
// field, so the composite recomputes exactly from the board itself.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface CategoryStat {
  category: string;
  protocols: number;
  token_bearing: number;
  priced_peers: number;
  multiple: number | null;
  launch_share: number;
}

export interface Row {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  launch_factor: number;
  value_if_launched_usd: number;
  implied_value_usd: number;
  farm_steps: string[];
  peer_count: number;
  peer_scope: 'category' | 'board';
  peer_median_ratio: number;
  rel_premium_pct: number;
  category_percentile: number;
  peer_z: number;
  composite_score_usd: number;
  composite_rank: number;
  peer_slugs: string[];
  inactive: boolean;
  guardrail_flags: string[];
  risk_discount_pct: number;
  risk_adjusted_value_usd: number;
  confidence_grade: 'A' | 'B' | 'C';
  confidence_halfwidth_pct: number;
  value_low_usd: number;
  value_high_usd: number;
  robust: boolean;
  rank_best: number;
  rank_worst: number;
  peer_implied_value_usd: number;
  peer_value_rank: number;
  models_diverge: boolean;
  reconciliation_weight: number;
}

/** A pre-token entry the board deliberately does not rank: a product of an asset that already trades, or an exchange balance sheet. */
export interface ProductRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface Radar {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  protocol_count: number;
  watchlist_size: number;
  board_size: number;
  active_size: number;
  inactive_size: number;
  product_size: number;
  live_size: number;
  global_multiple: number;
  categories: CategoryStat[];
  rows: Row[];
  products: ProductRow[];
  live: LiveRow[];
}

export const MODEL_VERSION = 'launch-radar-4';

const GROWTH_WEIGHT = 0.35;
const GROWTH_FLOOR = -50;
const GROWTH_CAP = 100;
const MATURITY_BASE = 0.78;
const MATURITY_SPAN = 0.22;
const MATURITY_DAYS = 1460;
const UNKNOWN_AGE_MULTIPLIER = 0.88;
const MIN_PEERS = 3;

const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

export function isPreToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** An exchange balance sheet, or a wrapped / staked / bridged claim on an asset that already trades. */
export function isProductClass(p: Protocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (EXCHANGE_PREFIX.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  return false;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((a - b) / 86_400_000));
}

function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function categoryStats(snapshot: Snapshot): { stats: Map<string, CategoryStat>; globalMultiple: number } {
  const ratios = new Map<string, number[]>();
  const totals = new Map<string, number>();
  const bearing = new Map<string, number>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    const c = p.category ?? 'Uncategorized';
    totals.set(c, (totals.get(c) ?? 0) + 1);
    if (!isPreToken(p)) bearing.set(c, (bearing.get(c) ?? 0) + 1);
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const r = p.mcap_usd / p.tvl_usd;
      allRatios.push(r);
      const list = ratios.get(c) ?? [];
      list.push(r);
      ratios.set(c, list);
    }
  }
  const globalMultiple = allRatios.length > 0 ? median(allRatios) : 0.2;
  const stats = new Map<string, CategoryStat>();
  for (const [c, total] of totals) {
    const peers = ratios.get(c) ?? [];
    const tokenBearing = bearing.get(c) ?? 0;
    stats.set(c, {
      category: c,
      protocols: total,
      token_bearing: tokenBearing,
      priced_peers: peers.length,
      multiple: peers.length >= MIN_PEERS ? clamp(median(peers), 0.02, 4) : null,
      launch_share: (tokenBearing + 2) / (total + 10),
    });
  }
  return { stats, globalMultiple };
}

const CHAIN_GAS: Record<string, string> = {
  Ethereum: '$8–25 per transaction at typical gas',
  Solana: 'under $0.05 per transaction',
  Base: '$0.05–0.30 per transaction',
  Arbitrum: '$0.10–0.50 per transaction',
  Optimism: '$0.10–0.50 per transaction',
  Polygon: '$0.01–0.10 per transaction',
  BSC: '$0.10–0.60 per transaction',
  Avalanche: '$0.20–1.00 per transaction',
  'zkSync Era': '$0.10–0.40 per transaction',
  Linea: '$0.05–0.30 per transaction',
  Scroll: '$0.05–0.30 per transaction',
  Mantle: '$0.05–0.30 per transaction',
  Tron: '$1–3 per transaction in energy fees',
  Bitcoin: '$1–5 per transaction at typical fees',
  Sui: 'under $0.05 per transaction',
  Aptos: 'under $0.05 per transaction',
};

const CATEGORY_ACTION: Record<string, string> = {
  Dexs: 'Route real swap volume through the main pools: two to four swaps a week in the deepest pairs, sized $500–2,000 each, never wash trades',
  Lending: 'Supply a blue-chip collateral asset and keep a conservative borrow of 30–40% against it, rebalanced weekly so the health factor stays above 2',
  'Liquid Staking': 'Stake the native asset through the protocol and hold the receipt token in the same wallet; do not loop it through leverage',
  'Liquid Restaking': 'Restake a liquid staking token and hold the restaked position untouched; restaking points accrue to the holding wallet',
  Yield: 'Deposit into the flagship vault and leave the position compounding; add a second smaller deposit each month instead of moving the first',
  'Yield Aggregator': 'Split the deposit across two vaults and let the auto-compound run; harvest nothing manually so the share balance only grows',
  'Risk Curators': 'Allocate to the largest curated vault and keep the allocation steady; curators reward consistent, long-lived deposits',
  'Onchain Capital Allocator': 'Deposit into the main allocation vault and hold through a full quarter; allocator seasons are scored on time-weighted balances',
  Bridge: 'Bridge modest amounts ($250–1,000) across the supported routes in both directions, a few crossings a month, and keep the destination wallets active',
  'Canonical Bridge': 'Bridge native assets to the canonical chain monthly and use the destination chain from the same wallet afterwards',
  RWA: 'Complete the investor onboarding and KYC, then hold a position in the flagship real-world-asset vault for at least two quarters',
  CDP: 'Open a collateralised debt position with a blue-chip asset at a conservative ratio and keep it open, adjusting collateral monthly',
  'Basis Trading': 'Fund a delta-neutral basis position at the smallest offered tier and keep it open through a full funding cycle',
  CEX: 'Keep a funded account with regular spot trades each month; exchange tokens, when they exist, have historically rewarded account age and steady volume',
  'Launchpad': 'Hold the required balance and join public sales as they open; keep participation records for every round',
  'Derivatives': 'Trade modest perpetual volume weekly with tight risk limits; fee and open-interest history is what these programs usually score',
  'Options': 'Buy or write small dated options positions monthly so the account shows a real trading history across expiries',
  'Payments': 'Route real payments or settlements through the protocol monthly; volume history is the metric these networks publish',
  'Privacy': 'Make periodic private transfers of modest size from the farming wallet, spaced over months rather than in one burst',
  'Indexes': 'Buy and hold the flagship index product; index issuers score holding duration and balance at snapshots',
  'Chain': 'Run activity on the chain itself: bridge in, use two or three native apps weekly, and keep a small native-token balance for gas',
};

function capitalTier(tvl: number): number {
  if (tvl >= 1_000_000_000) return 10000;
  if (tvl >= 200_000_000) return 5000;
  if (tvl >= 50_000_000) return 2500;
  if (tvl >= 10_000_000) return 1000;
  return 500;
}

function money(n: number): string {
  return `$${n.toLocaleString('en-US')}`;
}

export function farmSteps(p: Protocol, age: number | null): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const gas = CHAIN_GAS[chain] ?? 'a few dollars per transaction on its main chain';
  const capital = capitalTier(p.tvl_usd);
  const action = (p.category !== null && CATEGORY_ACTION[p.category]) || 'Use the core product the way a real user would: a deposit or position of real size, opened once and used on a weekly rhythm';
  const second = p.chains.length > 1
    ? `Repeat the same activity on ${p.chains[1]} from the same wallet in the second month, so the wallet shows multi-chain history if a program ever scores it (cost: ${gas}; time: ~30 minutes a month).`
    : `Deepen instead of widening: add about 20% to the position each month rather than opening new wallets, which snapshot scoring usually treats as one farmer (cost: about ${money(Math.round(capital * 0.2))} a month; time: ~15 minutes a month).`;
  const hold = Math.round(clamp(540 - (age ?? 365) / 4, 90, 365));
  return [
    `Open a dedicated farming wallet and fund it on ${chain} before touching ${p.name}; keep this wallet separate from any cold storage (cost: ${gas}; time: ~30 minutes once).`,
    `${action} on ${p.name}, starting with about ${money(capital)} of working capital sized to its ${money(p.tvl_usd)} TVL (cost: ${gas} plus any deposit fees; time: ~1 hour to set up, then ~20 minutes a week).`,
    second,
    `Hold the position for at least ${hold} days and keep a dated log of balances and transaction hashes; launch distributions that use snapshots reward duration and consistency, not one-week bursts (cost: the capital stays locked and exposed to protocol risk; time: ~10 minutes a week to log).`,
    `Cap the total exposure to ${p.name} at ${money(capital * 2)} and re-check monthly whether it has announced a token, a points program or a snapshot; follow only its official site and verified channels, never links from replies or DMs (cost: $0; time: ~15 minutes a month).`,
  ];
}

function productReason(p: Protocol): string {
  if (EXCHANGE_PREFIX.test(p.name)) return 'an exchange balance sheet: the TVL is customer funds held by an exchange, not an independent protocol waiting on a launch';
  if (WRAPPED_WORD.test(p.name)) return 'a wrapped or staked product: its value is a claim on an asset whose token already trades';
  return `a ${p.category ?? 'bridge'} product: its TVL is a claim on assets that already trade, not a protocol still waiting on a launch`;
}

/** The unrounded components of one row's base implied value, kept for the robustness scenarios. */
interface RowParts {
  multiple: number;
  growthPct: number;
  age: number | null;
  launchShare: number;
}

export function buildRadar(snapshot: Snapshot): Radar {
  const { stats, globalMultiple } = categoryStats(snapshot);
  const watch = new Set(snapshot.watchlist);
  const rows: Row[] = [];
  const parts = new Map<string, RowParts>();
  const products: ProductRow[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) || VERSIONED.test(p.name)) continue;
    if (isProductClass(p)) {
      products.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason: productReason(p) });
      continue;
    }
    const c = p.category ?? 'Uncategorized';
    const stat = stats.get(c)!;
    const multiple = stat.multiple ?? globalMultiple;
    const growthPct = clamp(p.change_7d ?? 0, GROWTH_FLOOR, GROWTH_CAP);
    const growthMultiplier = 1 + (growthPct / 100) * GROWTH_WEIGHT;
    const age = ageDays(snapshot.as_of, p.listed_at);
    const maturityMultiplier = age === null ? UNKNOWN_AGE_MULTIPLIER : MATURITY_BASE + MATURITY_SPAN * (Math.min(age, MATURITY_DAYS) / MATURITY_DAYS);
    const launchFactor = 0.55 + 0.45 * stat.launch_share;
    const ifLaunched = p.tvl_usd * multiple * growthMultiplier * maturityMultiplier;
    parts.set(p.slug, { multiple, growthPct, age, launchShare: stat.launch_share });
    rows.push({
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: age,
      on_watchlist: watch.has(p.slug),
      multiple: Math.round(multiple * 1000) / 1000,
      growth_multiplier: Math.round(growthMultiplier * 1000) / 1000,
      maturity_multiplier: Math.round(maturityMultiplier * 1000) / 1000,
      launch_factor: Math.round(launchFactor * 1000) / 1000,
      value_if_launched_usd: Math.max(1, Math.round(ifLaunched)),
      implied_value_usd: Math.max(1, Math.round(ifLaunched * launchFactor)),
      farm_steps: farmSteps(p, age),
      peer_count: 0,
      peer_scope: 'category',
      peer_median_ratio: 0,
      rel_premium_pct: 0,
      category_percentile: 0,
      peer_z: 0,
      composite_score_usd: 0,
      composite_rank: 0,
      peer_slugs: [],
      inactive: false,
      guardrail_flags: [],
      risk_discount_pct: 0,
      risk_adjusted_value_usd: 0,
      confidence_grade: 'C',
      confidence_halfwidth_pct: 0,
      value_low_usd: 0,
      value_high_usd: 0,
      robust: false,
      rank_best: 0,
      rank_worst: 0,
      peer_implied_value_usd: 0,
      peer_value_rank: 0,
      models_diverge: false,
      reconciliation_weight: 0,
    });
  }
  products.sort((a, b) => b.tvl_usd - a.tvl_usd);
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => { r.rank = i + 1; });
  classifyInactive(rows);
  addGuardrails(rows);
  addRobustness(rows, parts, globalMultiple);
  addPeerLayer(rows);
  addRiskLayer(rows);
  addConfidenceLayer(rows);
  addComposite(rows);
  const live: LiveRow[] = snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, 24)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));
  return {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    protocol_count: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: rows.length,
    active_size: rows.filter((r) => !r.inactive).length,
    inactive_size: rows.filter((r) => r.inactive).length,
    product_size: products.length,
    live_size: live.length,
    global_multiple: Math.round(globalMultiple * 1000) / 1000,
    categories: [...stats.values()].sort((a, b) => b.protocols - a.protocols),
    rows,
    products,
    live,
  };
}

const PEER_NEIGHBOURS = 8;
const PEER_MIN_CATEGORY = 3;
const COMPOSITE_WEIGHT = 0.25;
const COMPOSITE_CLAMP_PCT = 60;
const GUARDRAIL_FACTOR = 0.5;

const INACTIVE_MAX_TVL_USD = 7_500_000;
const INACTIVE_MAX_ABS_CHANGE_PCT = 0.5;

const SPIKE_MIN_CHANGE_PCT = 100;
const SPIKE_MAX_TVL_USD = 25_000_000;
const INFLOW_MIN_CHANGE_PCT = 40;
const INFLOW_MAX_AGE_DAYS = 180;
const INFLOW_MIN_USD = 5_000_000;

const RISK_MAX_DISCOUNT_PCT = 30;
const RISK_FULL_SWING_PCT = 40;

const CONFIDENCE_BASE_PCT = 46;
const CONFIDENCE_TVL_SLOPE = 4.5;
const CONFIDENCE_PEER_SLOPE = 1.25;
const CONFIDENCE_BOARD_SCOPE_FACTOR = 1.25;
const CONFIDENCE_BOARD_SCOPE_CAP_PCT = 50;
const CONFIDENCE_MIN_PCT = 12;
const CONFIDENCE_MAX_PCT = 46;
const CONFIDENCE_A_MAX_PCT = 20;
const CONFIDENCE_B_MAX_PCT = 32;

const ROBUST_TOP_BAND = 25;
const SENS_GROWTH_WEIGHTS = [0.28, 0.42];
const SENS_MATURITY_SPANS = [0.176, 0.264];
const SENS_LAUNCH_SPANS = [0.36, 0.54];
const SENS_MULT_SHRINK = 0.8;
const SENS_MULT_EXPAND = 1.2;
const SENS_MULT_FLOOR = 0.005;

const DIVERGE_FLAG_RANKS = 25;
const SHRINK_START_RANKS = 12;
const SHRINK_SPAN_RANKS = 88;
const SHRINK_MAX_WEIGHT = 0.5;

/** Inactive: near-zero TVL for this board and no movement in the snapshot's only change window. */
export function classifyInactive(rows: Row[]): void {
  for (const r of rows) {
    r.inactive = r.tvl_usd < INACTIVE_MAX_TVL_USD &&
      (r.change_7d === null || Math.abs(r.change_7d) < INACTIVE_MAX_ABS_CHANGE_PCT);
  }
}

/** The two guardrail patterns, exactly as stated in the header comment. */
export function addGuardrails(rows: Row[]): void {
  for (const r of rows) {
    const flags: string[] = [];
    if (r.change_7d !== null && r.change_7d >= SPIKE_MIN_CHANGE_PCT && r.tvl_usd < SPIKE_MAX_TVL_USD) {
      flags.push('speculative-spike');
    }
    if (r.change_7d !== null && r.change_7d >= INFLOW_MIN_CHANGE_PCT &&
        r.age_days !== null && r.age_days <= INFLOW_MAX_AGE_DAYS &&
        (r.tvl_usd * r.change_7d) / (100 + r.change_7d) >= INFLOW_MIN_USD) {
      flags.push('sudden-inflow');
    }
    r.guardrail_flags = flags;
  }
}

/**
 * Rank stability under the eight fixed perturbations stated in the header comment. Scenario
 * values use unrounded arithmetic and slug tie-breaks; the ninth ranking folded into
 * rank_best / rank_worst is the published rank itself.
 */
export function addRobustness(rows: Row[], parts: Map<string, RowParts>, globalMultiple: number): void {
  const ranksBySlug = new Map<string, number[]>();
  const record = (values: Map<string, number>) => {
    const sorted = [...values.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    sorted.forEach(([slug], i) => {
      const list = ranksBySlug.get(slug) ?? [];
      list.push(i + 1);
      ranksBySlug.set(slug, list);
    });
  };
  const maturity = (age: number | null, span: number) =>
    age === null ? UNKNOWN_AGE_MULTIPLIER : MATURITY_BASE + span * (Math.min(age, MATURITY_DAYS) / MATURITY_DAYS);
  const run = (pick: (p: RowParts) => { m: number; g: number; mat: number; lf: number }) => {
    const values = new Map<string, number>();
    for (const r of rows) {
      const { m, g, mat, lf } = pick(parts.get(r.slug)!);
      values.set(r.slug, r.tvl_usd * m * g * mat * lf);
    }
    record(values);
  };
  const base = (p: RowParts) => ({
    m: p.multiple,
    g: 1 + (p.growthPct / 100) * GROWTH_WEIGHT,
    mat: maturity(p.age, MATURITY_SPAN),
    lf: 0.55 + 0.45 * p.launchShare,
  });
  run((p) => ({ ...base(p), m: SENS_MULT_SHRINK * p.multiple + (1 - SENS_MULT_SHRINK) * globalMultiple }));
  run((p) => ({ ...base(p), m: Math.max(SENS_MULT_FLOOR, SENS_MULT_EXPAND * p.multiple - (SENS_MULT_EXPAND - 1) * globalMultiple) }));
  for (const w of SENS_GROWTH_WEIGHTS) run((p) => ({ ...base(p), g: 1 + (p.growthPct / 100) * w }));
  for (const span of SENS_MATURITY_SPANS) run((p) => ({ ...base(p), mat: maturity(p.age, span) }));
  for (const span of SENS_LAUNCH_SPANS) run((p) => ({ ...base(p), lf: 0.55 + span * p.launchShare }));
  for (const r of rows) {
    const ranks = [...(ranksBySlug.get(r.slug) ?? []), r.rank];
    r.rank_best = Math.min(...ranks);
    r.rank_worst = Math.max(...ranks);
    r.robust = !r.inactive && r.guardrail_flags.length === 0 && ranks.every((x) => x <= ROBUST_TOP_BAND);
  }
}

/**
 * The comparable layer, computed over the finished board (see the header comment for the exact
 * definitions). Pure function of the rows: fixed neighbour count, slug tie-breaks everywhere,
 * no clock and no randomness, so two runs over one snapshot agree byte for byte. The peer pool
 * and the percentile denominators count active protocols only.
 */
export function addPeerLayer(rows: Row[]): void {
  const actives = rows.filter((r) => !r.inactive);
  const byCategory = new Map<string, Row[]>();
  for (const r of actives) {
    const c = r.category ?? 'Uncategorized';
    const list = byCategory.get(c) ?? [];
    list.push(r);
    byCategory.set(c, list);
  }
  const logTvl = (r: Row) => Math.log10(Math.max(1, r.tvl_usd));
  const byDistance = (self: Row) => (a: Row, b: Row) => {
    const d = Math.abs(logTvl(a) - logTvl(self)) - Math.abs(logTvl(b) - logTvl(self));
    return d !== 0 ? d : a.slug < b.slug ? -1 : 1;
  };
  for (const r of rows) {
    const ownActive = byCategory.get(r.category ?? 'Uncategorized') ?? [];
    const catPeers = ownActive.filter((x) => x.slug !== r.slug).sort(byDistance(r));
    let peers = catPeers.slice(0, PEER_NEIGHBOURS);
    let scope: Row['peer_scope'] = 'category';
    if (catPeers.length < PEER_MIN_CATEGORY) {
      scope = 'board';
      const chosen = new Set(peers.map((p) => p.slug));
      const rest = actives.filter((x) => x.slug !== r.slug && !chosen.has(x.slug)).sort(byDistance(r));
      peers = [...peers, ...rest].slice(0, PEER_NEIGHBOURS);
    }
    const ratio = r.implied_value_usd / r.tvl_usd;
    const peerMedianRatio = peers.length > 0 ? median(peers.map((p) => p.implied_value_usd / p.tvl_usd)) : ratio;
    const premium = Math.round(((ratio / peerMedianRatio) - 1) * 1000) / 10;
    const below = ownActive.filter((x) => x.implied_value_usd < r.implied_value_usd).length;
    const denom = r.inactive ? ownActive.length : ownActive.length - 1;
    const percentile = denom > 0 ? Math.round((1000 * below) / denom) / 10 : 100;
    const logs = [r, ...peers].map((x) => Math.log10(Math.max(1, x.implied_value_usd)));
    const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
    const sd = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length);
    const z = sd > 0 ? Math.round(((Math.log10(Math.max(1, r.implied_value_usd)) - mean) / sd) * 100) / 100 : 0;
    r.peer_count = peers.length;
    r.peer_scope = scope;
    r.peer_median_ratio = Math.round(peerMedianRatio * 10000) / 10000;
    r.rel_premium_pct = premium;
    r.category_percentile = percentile;
    r.peer_z = z;
    r.peer_slugs = peers.map((p) => p.slug);
    r.peer_implied_value_usd = Math.max(1, Math.round(r.tvl_usd * r.peer_median_ratio));
  }
  const byPeerValue = [...rows].sort((a, b) =>
    b.peer_implied_value_usd - a.peer_implied_value_usd ||
    b.implied_value_usd - a.implied_value_usd ||
    (a.slug < b.slug ? -1 : 1));
  byPeerValue.forEach((r, i) => { r.peer_value_rank = i + 1; });
}

/** The risk overlay: one change window exists in the snapshot, so the swing is the proxy. */
export function addRiskLayer(rows: Row[]): void {
  const swings = rows.filter((r) => r.change_7d !== null).map((r) => Math.abs(r.change_7d!));
  const medianSwing = median(swings);
  for (const r of rows) {
    const swing = r.change_7d === null ? medianSwing : Math.abs(r.change_7d);
    r.risk_discount_pct = Math.round(RISK_MAX_DISCOUNT_PCT * Math.min(1, swing / RISK_FULL_SWING_PCT) * 10) / 10;
    r.risk_adjusted_value_usd = Math.max(1, Math.round(r.implied_value_usd * (1 - r.risk_discount_pct / 100)));
  }
}

/** The confidence band: TVL scale and peer-group size only, as stated in the header comment. */
export function addConfidenceLayer(rows: Row[]): void {
  for (const r of rows) {
    let hw = CONFIDENCE_BASE_PCT -
      CONFIDENCE_TVL_SLOPE * (Math.log10(Math.max(1, r.tvl_usd)) - 5) -
      CONFIDENCE_PEER_SLOPE * r.peer_count;
    hw = clamp(hw, CONFIDENCE_MIN_PCT, CONFIDENCE_MAX_PCT);
    if (r.peer_scope === 'board') hw = Math.min(CONFIDENCE_BOARD_SCOPE_CAP_PCT, hw * CONFIDENCE_BOARD_SCOPE_FACTOR);
    r.confidence_halfwidth_pct = Math.round(hw * 10) / 10;
    r.confidence_grade = r.confidence_halfwidth_pct <= CONFIDENCE_A_MAX_PCT ? 'A'
      : r.confidence_halfwidth_pct <= CONFIDENCE_B_MAX_PCT ? 'B' : 'C';
    r.value_low_usd = Math.max(1, Math.round(r.implied_value_usd * (1 - r.confidence_halfwidth_pct / 100)));
    r.value_high_usd = Math.round(r.implied_value_usd * (1 + r.confidence_halfwidth_pct / 100));
  }
}

/**
 * The reconciliation and the composite score, exactly as stated in the header comment: a
 * geometric shrink of the risk-and-peer-tilted absolute score toward the risk-adjusted
 * peer-implied value, with the shrink weight growing in the rank divergence, and the guardrail
 * halving applied last to the rounded score.
 */
export function addComposite(rows: Row[]): void {
  for (const r of rows) {
    const divergence = Math.abs(r.rank - r.peer_value_rank);
    r.models_diverge = divergence >= DIVERGE_FLAG_RANKS;
    const w = Math.round(clamp((divergence - SHRINK_START_RANKS) / SHRINK_SPAN_RANKS, 0, SHRINK_MAX_WEIGHT) * 1000) / 1000;
    r.reconciliation_weight = w;
    const tilted = r.risk_adjusted_value_usd *
      (1 + COMPOSITE_WEIGHT * (clamp(r.rel_premium_pct, -COMPOSITE_CLAMP_PCT, COMPOSITE_CLAMP_PCT) / 100));
    const peerAdjusted = r.peer_implied_value_usd * (1 - r.risk_discount_pct / 100);
    let score = Math.max(1, Math.round(Math.exp(
      (1 - w) * Math.log(Math.max(1, tilted)) + w * Math.log(Math.max(1, peerAdjusted)))));
    if (r.guardrail_flags.length > 0) score = Math.max(1, Math.round(score * GUARDRAIL_FACTOR));
    r.composite_score_usd = score;
  }
  const byComposite = [...rows].sort((a, b) =>
    b.composite_score_usd - a.composite_score_usd ||
    b.implied_value_usd - a.implied_value_usd ||
    (a.slug < b.slug ? -1 : 1));
  byComposite.forEach((r, i) => { r.composite_rank = i + 1; });
}

export function parseSnapshot(text: string): Snapshot {
  const data = JSON.parse(text) as Snapshot;
  if (!data || !Array.isArray(data.protocols) || !Array.isArray(data.watchlist)) {
    throw new Error('snapshot is missing its protocols or watchlist');
  }
  return data;
}

/** The gate's shape, checked before anything is written: full watchlist, clean ranks, sane rows. */
export function boardIssue(rows: Row[], snapshot: Snapshot): string | null {
  const slugs = new Set(rows.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.rank !== i + 1) return `rank ${i + 1} is ${rows[i]!.rank}`;
    if (i > 0 && rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
    const r = rows[i]!;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (r.peer_count < 1 || r.peer_slugs.length !== r.peer_count) return `${r.slug} has a broken peer group`;
    if (!Number.isFinite(r.rel_premium_pct) || r.composite_score_usd <= 0) return `${r.slug} has a broken peer layer`;
    if (r.value_low_usd > r.implied_value_usd || r.value_high_usd < r.implied_value_usd) return `${r.slug} has a broken confidence range`;
    if (r.risk_adjusted_value_usd > r.implied_value_usd || r.risk_discount_pct < 0 || r.risk_discount_pct > RISK_MAX_DISCOUNT_PCT) return `${r.slug} has a broken risk layer`;
    if (r.rank_best > r.rank || r.rank_worst < r.rank) return `${r.slug} has a broken robustness range`;
    if (r.robust && (r.rank > ROBUST_TOP_BAND || r.inactive || r.guardrail_flags.length > 0)) return `${r.slug} wears a robustness badge it did not earn`;
    for (const f of r.guardrail_flags) if (f !== 'speculative-spike' && f !== 'sudden-inflow') return `${r.slug} has an unknown guardrail flag ${f}`;
  }
  if (new Set(rows.map((r) => r.composite_rank)).size !== rows.length) return 'composite ranks are not a clean 1..n';
  if (new Set(rows.map((r) => r.peer_value_rank)).size !== rows.length) return 'peer value ranks are not a clean 1..n';
  if (rows.length >= 2 && rows[0]!.implied_value_usd === rows[rows.length - 1]!.implied_value_usd) return 'all rows share one implied value';
  return null;
}

export function dataScript(radar: Radar): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
