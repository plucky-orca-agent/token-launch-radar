// Token Launch Radar — the page. Everything renders from window.RADAR (../data.js), which main.ts
// writes from the same board as board.json: no fetch, no network, the page works from the files
// beside it. Filters and sorting are live; every row opens a detail view with its model
// arithmetic, its peer comparison, its risk and confidence figures and its farm plan.

const R = window.RADAR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bySlug = new Map(R.rows.map((r) => [r.slug, r]));

function money(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n}`;
}
const full = (n) => (n === null || n === undefined ? '—' : `$${Math.round(n).toLocaleString('en-US')}`);
const pct = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${Math.round(n * 100) / 100}%`);
const signed1 = (n) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
const ageText = (d) => (d === null || d === undefined ? 'unknown' : d >= 730 ? `${(d / 365.25).toFixed(1)} yrs` : `${d} days`);
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const ratio = (r) => r.implied_value_usd / r.tvl_usd;
const inflow = (r) => (r.change_7d === null ? 0 : (r.tvl_usd * r.change_7d) / (100 + r.change_7d));

/* ---------- category colours (scatter + chips share one palette) ---------- */
const PALETTE = ['#4ade9e', '#45c8e8', '#a78bfa', '#f5b84c', '#f0736a', '#7dd3fc', '#f0abfc', '#a3e635'];
const catCounts = new Map();
for (const r of R.rows) catCounts.set(r.category ?? 'Uncategorized', (catCounts.get(r.category ?? 'Uncategorized') ?? 0) + 1);
const topCats = [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, PALETTE.length).map(([c]) => c);
const catColor = new Map(topCats.map((c, i) => [c, PALETTE[i]]));
const colorOf = (r) => catColor.get(r.category ?? 'Uncategorized') ?? '#64748b';

/* ---------- masthead ---------- */
$('coverage-line').textContent =
  `${R.board_size} independent pre-token protocols ranked from ${R.protocol_count} in the snapshot — ` +
  `${R.active_size} active and ${R.inactive_size} inactive. House watchlist ${R.watchlist_size}/${R.watchlist_size} covered: ` +
  `the snapshot's watchlist is ${R.watchlist_size} entries and every one is on the board. ` +
  `${R.product_size} wrapped and exchange products set aside; the ${R.live_size} already-trading protocols are shown only as calibration.`;
$('source-line').textContent = `Snapshot: ${R.source} · as of ${R.as_of} · model ${R.model_version}`;
$('chip-all-count').textContent = R.board_size;
for (const el of document.querySelectorAll('.watchlist-count')) el.textContent = R.watchlist_size;
{
  const robustN = R.rows.filter((r) => r.robust).length;
  const flaggedN = R.rows.filter((r) => r.guardrail_flags.length > 0).length;
  const medHw = median(R.rows.map((r) => r.confidence_halfwidth_pct));
  $('health-line').textContent =
    `Board health: ${robustN} protocols hold the top band under every perturbation · ` +
    `${flaggedN} guardrail-flagged · median confidence ±${medHw.toFixed(1)}%`;
}
$('global-multiple').textContent = R.global_multiple.toFixed(3);
$('median-swing').textContent = `${median(R.rows.filter((r) => r.change_7d !== null).map((r) => Math.abs(r.change_7d))).toFixed(1)}%`;
$('diverge-count').textContent = `${R.rows.filter((r) => r.models_diverge).length} protocol${R.rows.filter((r) => r.models_diverge).length === 1 ? '' : 's'}`;
$('prov-source').textContent = R.source;
$('prov-asof').textContent = R.as_of;
$('prov-total').textContent = R.protocol_count;
$('prov-board').textContent = R.board_size;
$('prov-active').textContent = R.active_size;
$('prov-inactive').textContent = R.inactive_size;
$('prov-watchlist').textContent = `${R.watchlist_size}/${R.watchlist_size}`;
$('prov-products').textContent = R.product_size;
$('prov-live').textContent = R.live_size;
$('prov-model').textContent = R.model_version;

{
  const totalImplied = sum(R.rows, (r) => r.implied_value_usd);
  const totalTvl = sum(R.rows, (r) => r.tvl_usd);
  const medImplied = median(R.rows.map((r) => r.implied_value_usd));
  const growing = R.rows.filter((r) => (r.change_7d ?? 0) > 0).length;
  const card = (label, value, sub) =>
    `<div class="stat-card"><p class="stat-label">${label}</p><p class="stat-value">${value}</p><p class="stat-sub">${sub}</p></div>`;
  $('stats-band').innerHTML =
    card('Protocols ranked', `${R.board_size}`, `${R.active_size} active · ${R.inactive_size} inactive · of ${R.protocol_count} in the snapshot · ${R.product_size} products set aside`) +
    card('Combined implied value', `<em>${money(totalImplied)}</em>`, `median protocol ${money(medImplied)} · top 10 hold ${money(sum(R.rows.slice(0, 10), (r) => r.implied_value_usd))}`) +
    card('Combined TVL tracked', money(totalTvl), `${growing} of ${R.board_size} grew in the last 7 days`) +
    card('House watchlist', `${R.watchlist_size} <em>/ ${R.watchlist_size}</em>`, `the snapshot's watchlist is ${R.watchlist_size} entries — all ${R.watchlist_size} on the board`);
}

/* ---------- insights ---------- */
{
  const clean = R.rows.filter((r) => !r.inactive && r.guardrail_flags.length === 0);
  const line = (r, metric, sub) => `
    <button type="button" class="insight-row" data-open="${esc(r.slug)}">
      <span class="insight-name">${esc(r.name)}</span>
      <span class="insight-metric">${metric}</span>
      <span class="insight-sub">${sub}</span>
    </button>`;
  const card = (title, rowsHtml, note) => `
    <div class="insight-card"><h3>${title}</h3>${rowsHtml}<p class="insight-note">${note}</p></div>`;
  const momentum = clean.filter((r) => r.change_7d !== null).sort((a, b) => b.change_7d - a.change_7d).slice(0, 3);
  const richest = [...clean].sort((a, b) => ratio(b) - ratio(a)).slice(0, 3);
  const discount = [...clean].sort((a, b) => a.rel_premium_pct - b.rel_premium_pct).slice(0, 3);
  const watchTop = R.rows.filter((r) => r.on_watchlist && !r.inactive && r.guardrail_flags.length === 0).slice(0, 3);
  $('insights-grid').innerHTML =
    card('Momentum — biggest 7-day TVL gains',
      momentum.map((r) => line(r, `<span class="pct-pill pos">${pct(r.change_7d)}</span>`, `TVL ${money(r.tvl_usd)} · #${r.rank} of ${R.board_size}`)).join(''),
      'speed is a signal, not a virtue: the risk discount taxes exactly this') +
    card('Richest model pricing — per $1 of TVL',
      richest.map((r) => line(r, `${ratio(r).toFixed(3)}×`, `implied ${money(r.implied_value_usd)} · ${esc(r.category ?? 'Uncategorized')}`)).join(''),
      'implied value divided by TVL, before any peer comparison') +
    card('Deepest peer discount',
      discount.map((r) => line(r, `<span class="peer-pill neg">${signed1(r.rel_premium_pct)}</span>`, `vs the median of its ${r.peer_count} peers · implied ${money(r.implied_value_usd)}`)).join(''),
      'priced cheapest against like-for-like neighbours of similar size') +
    card('Watchlist leaders',
      watchTop.map((r) => line(r, money(r.implied_value_usd), `#${r.rank} of ${R.board_size} · TVL ${money(r.tvl_usd)}`)).join(''),
      'the house list, in the board\u2019s own order');
  for (const b of $('insights-grid').querySelectorAll('[data-open]')) {
    b.addEventListener('click', () => openDetail(b.dataset.open, true));
  }
}

/* ---------- charts: top 10, category totals, distribution, scatter ---------- */
{
  const top = R.rows.slice(0, 10);
  const maxTop = top[0].implied_value_usd;
  $('chart-top').innerHTML = top.map((r) => `
    <div class="bar-row">
      <span class="bar-name"><span class="bar-rank">#${r.rank}</span>${esc(r.name)}</span>
      <span class="bar-track"><span class="bar-fill" style="display:block;width:${Math.max(2, (r.implied_value_usd / maxTop) * 100)}%"></span></span>
      <span class="bar-val">${money(r.implied_value_usd)}<small>TVL ${money(r.tvl_usd)}</small></span>
    </div>`).join('');

  const byCat = new Map();
  for (const r of R.rows) {
    const c = r.category ?? 'Uncategorized';
    const e = byCat.get(c) ?? { total: 0, count: 0 };
    e.total += r.implied_value_usd; e.count += 1;
    byCat.set(c, e);
  }
  const cats = [...byCat.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 8);
  const maxCat = cats[0][1].total;
  $('chart-cat').innerHTML = cats.map(([c, e]) => `
    <div class="bar-row">
      <span class="bar-name">${esc(c)}</span>
      <span class="bar-track"><span class="bar-fill cat" style="display:block;width:${Math.max(2, (e.total / maxCat) * 100)}%"></span></span>
      <span class="bar-val">${money(e.total)}<small>${e.count} protocols</small></span>
    </div>`).join('') +
    `<p class="hint" style="margin-top:8px">The remaining ${byCat.size - cats.length} categories hold ${money(sum(R.rows, (r) => r.implied_value_usd) - sum(cats, ([, e]) => e.total))} between them.</p>`;

  const buckets = [
    ['under $1M', (v) => v < 1e6],
    ['$1–10M', (v) => v >= 1e6 && v < 1e7],
    ['$10–50M', (v) => v >= 1e7 && v < 5e7],
    ['$50–100M', (v) => v >= 5e7 && v < 1e8],
    ['$100–300M', (v) => v >= 1e8 && v < 3e8],
    ['$300M+', (v) => v >= 3e8],
  ].map(([label, test]) => ({ label, n: R.rows.filter((r) => test(r.implied_value_usd)).length }));
  const maxBucket = Math.max(...buckets.map((b) => b.n));
  $('chart-dist').innerHTML = `<div class="dist">` + buckets.map((b) => `
    <div class="dist-col">
      <span class="dist-count">${b.n}</span>
      <div class="dist-bar" style="height:${Math.max(4, (b.n / maxBucket) * 72)}px"></div>
      <span class="dist-label">${b.label}</span>
    </div>`).join('') + `</div>`;

  /* scatter: log TVL against log implied value, one point per protocol */
  const W = 1060, H = 430, PL = 66, PR = 16, PT = 14, PB = 42;
  const pw = W - PL - PR, ph = H - PT - PB;
  const tvls = R.rows.map((r) => Math.log10(Math.max(1, r.tvl_usd)));
  const impls = R.rows.map((r) => Math.log10(Math.max(1, r.implied_value_usd)));
  const x0 = Math.floor(Math.min(...tvls)), x1 = Math.ceil(Math.max(...tvls));
  const y0 = Math.floor(Math.min(...impls)), y1 = Math.ceil(Math.max(...impls));
  const X = (v) => PL + ((Math.log10(Math.max(1, v)) - x0) / (x1 - x0)) * pw;
  const Y = (v) => PT + ph - ((Math.log10(Math.max(1, v)) - y0) / (y1 - y0)) * ph;
  const medRatio = median(R.rows.map((r) => ratio(r)));
  let g = '';
  for (let e = x0; e <= x1; e++) {
    g += `<line x1="${X(10 ** e)}" y1="${PT}" x2="${X(10 ** e)}" y2="${PT + ph}" class="grid"/><text x="${X(10 ** e)}" y="${H - 24}" class="axis-label" text-anchor="middle">${money(10 ** e)}</text>`;
  }
  for (let e = y0; e <= y1; e++) {
    g += `<line x1="${PL}" y1="${Y(10 ** e)}" x2="${PL + pw}" y2="${Y(10 ** e)}" class="grid"/><text x="${PL - 8}" y="${Y(10 ** e) + 4}" class="axis-label" text-anchor="end">${money(10 ** e)}</text>`;
  }
  const lineLo = 10 ** x0 * medRatio, lineHi = 10 ** x1 * medRatio;
  g += `<line x1="${X(10 ** x0)}" y1="${Y(lineLo)}" x2="${X(10 ** x1)}" y2="${Y(lineHi)}" class="median-line" clip-path="url(#plot-clip)"/>`;
  g += `<text x="${PL + pw - 6}" y="${PT + 14}" class="axis-title" text-anchor="end">implied value ↑</text>`;
  g += `<text x="${PL + pw}" y="${H - 6}" class="axis-title" text-anchor="end">TVL →</text>`;
  const pts = R.rows.map((r) => {
    const flagged = r.guardrail_flags.length > 0;
    const fill = r.inactive ? '#5f7189' : colorOf(r);
    const stroke = flagged ? 'stroke:#f0736a;stroke-width:1.8' : r.on_watchlist ? 'stroke:#f5b84c;stroke-width:1.8' : 'stroke:none';
    return `<circle cx="${X(r.tvl_usd).toFixed(1)}" cy="${Y(r.implied_value_usd).toFixed(1)}" r="${r.on_watchlist ? 4.6 : 3.3}" fill="${fill}" fill-opacity="${r.inactive ? 0.5 : 0.82}" style="${stroke}" data-slug="${esc(r.slug)}" class="pt"><title>${esc(r.name)} — TVL ${full(r.tvl_usd)} · implied ${full(r.implied_value_usd)} · #${r.rank}</title></circle>`;
  }).join('');
  $('chart-scatter').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" class="scatter" role="img" aria-label="Scatter plot of TVL against implied value">` +
    `<defs><clipPath id="plot-clip"><rect x="${PL}" y="${PT}" width="${pw}" height="${ph}"/></clipPath></defs>${g}${pts}</svg>`;
  for (const c of $('chart-scatter').querySelectorAll('.pt')) {
    c.addEventListener('click', () => openDetail(c.dataset.slug, true));
  }
  $('scatter-legend').innerHTML =
    topCats.map((c) => `<span class="legend-item"><i style="background:${catColor.get(c)}"></i>${esc(c)} (${catCounts.get(c)})</span>`).join('') +
    `<span class="legend-item"><i style="background:#64748b"></i>Other categories</span>` +
    `<span class="legend-item"><i class="ring watch"></i>Watchlist</span>` +
    `<span class="legend-item"><i class="ring inactive"></i>Inactive</span>` +
    `<span class="legend-item"><i class="ring flagged"></i>Guardrail-flagged</span>`;
}

/* ---------- category calibration table ---------- */
{
  const cats = R.categories.filter((c) => c.protocols >= 4).slice(0, 14);
  const maxMult = Math.max(...cats.map((c) => c.multiple ?? R.global_multiple));
  $('category-table-wrap').innerHTML =
    `<table class="cat-table"><thead><tr><th>Category</th><th class="num">Protocols</th><th class="num">With token</th>` +
    `<th class="num">Priced peers</th><th>Median mcap/TVL</th><th class="num">Launch share used</th></tr></thead><tbody>` +
    cats.map((c) => {
      const m = c.multiple ?? R.global_multiple;
      return `<tr><td>${esc(c.category)}</td><td class="num">${c.protocols}</td><td class="num">${c.token_bearing}</td>` +
        `<td class="num">${c.priced_peers}</td>` +
        `<td class="mult-cell"><span class="mult-bar" style="width:${Math.max(4, (m / maxMult) * 110)}px"></span>${c.multiple === null ? `${m.toFixed(3)} (fallback)` : m.toFixed(3)}</td>` +
        `<td class="num">${Math.round(c.launch_share * 100)}%</td></tr>`;
    }).join('') +
    `</tbody></table>`;
}

/* ---------- filters, board, compare ---------- */
const state = { q: '', category: '', chain: '', watch: false, mintvl: 0, quick: 'all', sort: 'rank', selected: null, pins: [] };
{
  const cats = [...new Set(R.rows.map((r) => r.category ?? 'Uncategorized'))].sort();
  $('f-category').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const chains = [...new Set(R.rows.flatMap((r) => r.chains))].sort();
  $('f-chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
}
const params = new URLSearchParams(location.search);
if (params.get('category')) { state.category = params.get('category'); $('f-category').value = state.category; }
if (params.get('watch') === '1') { state.watch = true; $('f-watch').checked = true; }
if (params.get('q')) { state.q = params.get('q').toLowerCase(); $('q').value = params.get('q'); }

$('q').addEventListener('input', (e) => { state.q = e.target.value.toLowerCase(); render(); });
$('f-category').addEventListener('change', (e) => { state.category = e.target.value; render(); });
$('f-chain').addEventListener('change', (e) => { state.chain = e.target.value; render(); });
$('f-mintvl').addEventListener('change', (e) => { state.mintvl = Number(e.target.value); render(); });
$('f-watch').addEventListener('change', (e) => { state.watch = e.target.checked; render(); });
$('f-sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
for (const chip of $('chips').querySelectorAll('.chip')) {
  chip.addEventListener('click', () => {
    state.quick = chip.dataset.chip;
    for (const c of $('chips').querySelectorAll('.chip')) c.classList.toggle('active', c === chip);
    render();
  });
}
$('reset-btn').addEventListener('click', () => {
  Object.assign(state, { q: '', category: '', chain: '', watch: false, mintvl: 0, quick: 'all', sort: 'rank' });
  $('q').value = ''; $('f-category').value = ''; $('f-chain').value = '';
  $('f-mintvl').value = '0'; $('f-watch').checked = false; $('f-sort').value = 'rank';
  for (const c of $('chips').querySelectorAll('.chip')) c.classList.toggle('active', c.dataset.chip === 'all');
  render();
});
$('csv-btn').addEventListener('click', exportCsv);
$('compare-clear').addEventListener('click', () => { state.pins = []; renderCompare(); render(); });

const QUICK = {
  all: () => true,
  watch: (r) => r.on_watchlist,
  big: (r) => r.tvl_usd >= 1e8,
  growing: (r) => (r.change_7d ?? 0) > 0,
  top25: (r) => r.rank <= 25,
};

function visible() {
  let rows = R.rows.filter((r) =>
    QUICK[state.quick](r) &&
    (!state.q || r.name.toLowerCase().includes(state.q) || r.slug.includes(state.q)) &&
    (!state.category || (r.category ?? 'Uncategorized') === state.category) &&
    (!state.chain || r.chains.includes(state.chain)) &&
    (!state.watch || r.on_watchlist) &&
    r.tvl_usd >= state.mintvl);
  const by = {
    rank: (a, b) => a.rank - b.rank,
    composite: (a, b) => a.composite_rank - b.composite_rank,
    riskadj: (a, b) => b.risk_adjusted_value_usd - a.risk_adjusted_value_usd,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    growth: (a, b) => (b.change_7d ?? -1e9) - (a.change_7d ?? -1e9),
    age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
    multiple: (a, b) => b.multiple - a.multiple,
    premium: (a, b) => b.rel_premium_pct - a.rel_premium_pct,
  };
  return rows.sort(by[state.sort]);
}

function badges(r) {
  let h = '';
  if (r.on_watchlist) h += '<span class="badge">WATCHLIST</span>';
  h += `<span class="grade grade-${r.confidence_grade.toLowerCase()}" title="Confidence ${r.confidence_grade}: the estimate's range is ±${r.confidence_halfwidth_pct}%">${r.confidence_grade}</span>`;
  if (r.robust) h += '<span class="chiplet robust" title="In the top 25 under the published ranking and all eight perturbations">ROBUST</span>';
  if (r.guardrail_flags.length) h += `<span class="chiplet warn" title="Guardrail: ${esc(r.guardrail_flags.join(', '))} — composite halved, listed under Do not chase">⚠ GUARDRAIL</span>`;
  if (r.models_diverge) h += `<span class="chiplet diverge" title="The absolute and peer-relative models disagree: rank #${r.rank} against peer-value rank #${r.peer_value_rank}">DIVERGES</span>`;
  if (r.inactive) h += '<span class="chiplet inactive" title="Inactive: TVL under $7.5M and no movement in the 7-day window">INACTIVE</span>';
  return h;
}

function peerPill(r) {
  const cls = r.rel_premium_pct >= 2 ? 'pos' : r.rel_premium_pct <= -2 ? 'neg' : 'flat';
  const word = r.rel_premium_pct >= 0 ? 'richer' : 'cheaper';
  return `<span class="peer-pill ${cls}" title="Priced ${Math.abs(r.rel_premium_pct).toFixed(1)}% ${word} per $1 of TVL than the median of its ${r.peer_count} peers">${signed1(r.rel_premium_pct)}</span>`;
}

function render() {
  const rows = visible();
  $('board-count').textContent = `${rows.length} of ${R.board_size} shown`;
  $('board-summary').innerHTML = rows.length === 0
    ? 'No protocol matches these filters — loosen one and the board refills.'
    : `Showing <strong>${rows.length}</strong> protocols · combined implied <strong>${money(sum(rows, (r) => r.implied_value_usd))}</strong> · ` +
      `combined TVL <strong>${money(sum(rows, (r) => r.tvl_usd))}</strong> · median implied <strong>${money(median(rows.map((r) => r.implied_value_usd)))}</strong> · ` +
      `${rows.filter((r) => r.on_watchlist).length} on the house watchlist · ${rows.filter((r) => r.guardrail_flags.length).length} guardrail-flagged · ${rows.filter((r) => r.inactive).length} inactive`;
  const vals = rows.map((r) => Math.log10(Math.max(1, r.implied_value_usd)));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const barW = (v) => (hi === lo ? 100 : 10 + 90 * ((Math.log10(Math.max(1, v)) - lo) / (hi - lo)));
  $('board-body').innerHTML = rows.map((r) => `
    <tr data-slug="${esc(r.slug)}" class="${state.selected === r.slug ? 'selected' : ''}${r.inactive ? ' inactive-row' : ''}">
      <td class="rank-cell">${r.rank <= 3 ? `<span class="rank-medal rank-${r.rank}">${r.rank}</span>` : r.rank}</td>
      <td><span class="name-cell">${esc(r.name)}</span>${badges(r)}<span class="slug">${esc(r.slug)}</span></td>
      <td><span class="cat-chip">${esc(r.category ?? 'Uncategorized')}</span></td>
      <td class="chains">${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</td>
      <td class="num">${money(r.tvl_usd)}</td>
      <td class="num">${r.change_7d === null ? '—' : `<span class="pct-pill ${r.change_7d >= 0 ? 'pos' : 'neg'}">${pct(r.change_7d)}</span>`}</td>
      <td class="num">${ageText(r.age_days)}</td>
      <td class="num"><span class="implied">${money(r.implied_value_usd)}</span><span class="value-bar"><i style="width:${barW(r.implied_value_usd)}%"></i></span></td>
      <td class="num">${money(r.value_if_launched_usd)}</td>
      <td class="num">${peerPill(r)}</td>
      <td class="pin-cell"><button type="button" class="pin-btn ${state.pins.includes(r.slug) ? 'pinned' : ''}" data-pin="${esc(r.slug)}" title="${state.pins.includes(r.slug) ? 'Remove from comparison' : 'Pin to comparison (up to 3)'}">${state.pins.includes(r.slug) ? '✓' : '+'}</button></td>
    </tr>`).join('');
  for (const tr of $('board-body').querySelectorAll('tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug, false));
  }
  for (const b of $('board-body').querySelectorAll('[data-pin]')) {
    b.addEventListener('click', (e) => { e.stopPropagation(); togglePin(b.dataset.pin); });
  }
}

function togglePin(slug) {
  const i = state.pins.indexOf(slug);
  if (i >= 0) state.pins.splice(i, 1);
  else if (state.pins.length < 3) state.pins.push(slug);
  renderCompare();
  render();
  if (state.selected === slug) openDetail(slug, false);
}

function renderCompare() {
  const panel = $('compare-panel');
  if (state.pins.length === 0) { panel.hidden = true; return; }
  panel.hidden = false;
  const rows = state.pins.map((s) => bySlug.get(s)).filter(Boolean);
  $('compare-note').textContent = state.pins.length >= 3
    ? 'the tray holds 3 — remove one to add another'
    : `${state.pins.length} of 3 pinned`;
  const metric = (label, f) => `<tr><th>${label}</th>${rows.map((r) => `<td>${f(r)}</td>`).join('')}</tr>`;
  $('compare-wrap').innerHTML = `<table class="compare-table"><thead><tr><th></th>${rows.map((r) => `
    <th><span class="cmp-name">${esc(r.name)}</span><span class="cmp-rank">#${r.rank} · ${esc(r.category ?? 'Uncategorized')}</span>
    <button type="button" class="cmp-remove" data-unpin="${esc(r.slug)}" title="Remove">×</button></th>`).join('')}</tr></thead><tbody>` +
    metric('Board rank (absolute)', (r) => `#${r.rank}`) +
    metric('Composite rank', (r) => `#${r.composite_rank}`) +
    metric('Peer-value rank', (r) => `#${r.peer_value_rank}`) +
    metric('Implied value', (r) => `<strong>${full(r.implied_value_usd)}</strong>`) +
    metric('Value if launched', (r) => full(r.value_if_launched_usd)) +
    metric('Risk-adjusted value', (r) => full(r.risk_adjusted_value_usd)) +
    metric('Composite score', (r) => full(r.composite_score_usd)) +
    metric('Confidence range', (r) => `${full(r.value_low_usd)} – ${full(r.value_high_usd)} <span class="cmp-dim">(${r.confidence_grade}, ±${r.confidence_halfwidth_pct}%)</span>`) +
    metric('TVL', (r) => full(r.tvl_usd)) +
    metric('7-day change', (r) => pct(r.change_7d)) +
    metric('Risk discount', (r) => `${r.risk_discount_pct.toFixed(1)}%`) +
    metric('Tokenless for', (r) => ageText(r.age_days)) +
    metric('Category multiple', (r) => `${r.multiple.toFixed(3)}×`) +
    metric('Growth ×', (r) => r.growth_multiplier.toFixed(3)) +
    metric('Maturity ×', (r) => r.maturity_multiplier.toFixed(3)) +
    metric('Launch factor', (r) => r.launch_factor.toFixed(3)) +
    metric('Peer median ratio', (r) => `${r.peer_median_ratio.toFixed(4)}×`) +
    metric('vs peers', (r) => signed1(r.rel_premium_pct)) +
    metric('Category percentile', (r) => `${r.category_percentile}`) +
    metric('Robustness', (r) => r.robust ? `robust — ranks #${r.rank_best}–#${r.rank_worst}` : `ranks #${r.rank_best}–#${r.rank_worst} across perturbations`) +
    metric('Flags', (r) => [r.guardrail_flags.join(', '), r.inactive ? 'inactive' : '', r.models_diverge ? 'models diverge' : ''].filter(Boolean).join(' · ') || '—') +
    `</tbody></table>`;
  for (const b of $('compare-wrap').querySelectorAll('[data-unpin]')) {
    b.addEventListener('click', () => togglePin(b.dataset.unpin));
  }
}

/* ---------- CSV export of the rows currently shown ---------- */
function exportCsv() {
  const cols = ['rank', 'composite_rank', 'peer_value_rank', 'name', 'slug', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'on_watchlist', 'inactive', 'guardrail_flags', 'multiple', 'growth_multiplier', 'maturity_multiplier', 'launch_factor', 'peer_median_ratio', 'rel_premium_pct', 'category_percentile', 'peer_z', 'risk_discount_pct', 'risk_adjusted_value_usd', 'confidence_grade', 'confidence_halfwidth_pct', 'value_low_usd', 'value_high_usd', 'robust', 'rank_best', 'rank_worst', 'peer_implied_value_usd', 'models_diverge', 'reconciliation_weight', 'value_if_launched_usd', 'implied_value_usd', 'composite_score_usd'];
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    const s = Array.isArray(v) ? v.join(' | ') : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [cols.join(','), ...visible().map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = 'token-launch-radar-board.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- detail view ---------- */
function flagLines(r) {
  const out = [];
  if (r.guardrail_flags.includes('speculative-spike')) {
    out.push(`<li><strong>Speculative spike</strong> — 7-day change ${pct(r.change_7d)} on a ${money(r.tvl_usd)} base. The line: change ≥ +100% with TVL under $25M.</li>`);
  }
  if (r.guardrail_flags.includes('sudden-inflow')) {
    out.push(`<li><strong>Sudden inflow</strong> — 7-day change ${pct(r.change_7d)}, listed ${ageText(r.age_days)} ago, about ${money(inflow(r))} arrived inside the week. The line: change ≥ +40%, age ≤ 180 days, inflow ≥ $5M.</li>`);
  }
  return out;
}

function openDetail(slug, scroll) {
  const r = bySlug.get(slug);
  if (!r) return;
  state.selected = slug;
  render();
  const catRows = R.rows.filter((x) => (x.category ?? 'Uncategorized') === (r.category ?? 'Uncategorized'));
  const catRank = catRows.filter((x) => x.rank < r.rank).length + 1;
  const topPct = Math.max(1, Math.ceil((r.rank / R.board_size) * 100));
  const discount = Math.round((1 - r.implied_value_usd / r.value_if_launched_usd) * 100);

  const steps = [
    { label: `<b>TVL</b> (snapshot) — the raw figure`, value: r.tvl_usd, factor: null },
    { label: `× category multiple`, value: r.tvl_usd * r.multiple, factor: r.multiple.toFixed(3) },
    { label: `× growth (7d ${pct(r.change_7d)})`, value: r.tvl_usd * r.multiple * r.growth_multiplier, factor: r.growth_multiplier.toFixed(3) },
    { label: `× maturity (tokenless ${ageText(r.age_days)})`, value: r.value_if_launched_usd, factor: r.maturity_multiplier.toFixed(3) },
    { label: `× launch factor = implied value`, value: r.implied_value_usd, factor: r.launch_factor.toFixed(3), final: true },
  ];
  const logMax = Math.log10(Math.max(...steps.map((s) => s.value), 10));
  const wf = steps.map((s, i) => `
    <div class="wf-row ${s.final ? 'final' : ''}">
      <span class="wf-label">${i === 3 ? '= value if launched' : s.label}${s.factor ? ` · <b>${s.factor}</b>` : ''}</span>
      <span class="wf-track"><span class="wf-fill" style="display:block;width:${Math.max(2, (Math.log10(Math.max(1, s.value)) / logMax) * 100)}%"></span></span>
      <span class="wf-val">${full(s.value)}</span>
    </div>`).join('');

  const peers = r.peer_slugs.map((s) => bySlug.get(s)).filter(Boolean);
  const peersTable = `
    <table class="mini-table peer-table"><thead><tr><th class="num">#</th><th>Peer</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Ratio</th><th class="num">Implied</th><th class="num">vs peers</th></tr></thead><tbody>` +
    peers.map((p) => `<tr data-open="${esc(p.slug)}"><td class="num">${p.rank}</td><td>${esc(p.name)}</td><td class="num">${money(p.tvl_usd)}</td><td class="num">${pct(p.change_7d)}</td><td class="num">${ratio(p).toFixed(3)}×</td><td class="num">${money(p.implied_value_usd)}</td><td class="num">${signed1(p.rel_premium_pct)}</td></tr>`).join('') +
    `</tbody></table>`;
  const scopeText = r.peer_scope === 'category'
    ? `the ${r.peer_count} nearest by TVL in ${esc(r.category ?? 'Uncategorized')}`
    : `the ${r.peer_count} nearest by TVL across the board — its category has fewer than 4 active members`;

  const lo = Math.log10(r.value_low_usd / 1.3), hi = Math.log10(r.value_high_usd * 1.3);
  const pos = (v) => ((Math.log10(Math.max(1, v)) - lo) / (hi - lo)) * 100;
  const rangeBar = `
    <div class="rangebar">
      <span class="range-seg" style="left:${pos(r.value_low_usd)}%;width:${Math.max(2, pos(r.value_high_usd) - pos(r.value_low_usd))}%"></span>
      <span class="range-marker" style="left:${pos(r.implied_value_usd)}%"></span>
    </div>
    <p class="range-labels"><span>${full(r.value_low_usd)}</span><span class="range-mid">${full(r.implied_value_usd)}</span><span>${full(r.value_high_usd)}</span></p>`;

  const d = $('detail');
  d.hidden = false;
  d.innerHTML = `
    <div class="detail-head">
      <span class="detail-rank">#${r.rank}</span>
      <h2 id="detail-h">${esc(r.name)}${badges(r)}</h2>
      <button class="close-btn pin-toggle" id="detail-pin">${state.pins.includes(r.slug) ? '✓ Pinned' : '+ Compare'}</button>
      <button class="close-btn" id="detail-close">Close</button>
      <span class="detail-meta">${esc(r.slug)} · ${esc(r.category ?? 'Uncategorized')} · ${esc(r.chains.join(', ') || 'no chains recorded')} · listed ${esc(r.listed_at ?? 'unknown')}</span>
    </div>
    ${r.guardrail_flags.length ? `<div class="alert-box"><p class="alert-title">⚠ Extracted by the guardrails — do not chase</p><ul>${flagLines(r).join('')}</ul><p>Its composite score is halved and the robustness badge is withheld. Its implied value and rank above are the model's raw arithmetic, shown unedited.</p></div>` : ''}
    ${r.inactive ? `<div class="alert-box alert-dim"><p class="alert-title">Inactive protocol</p><p>TVL under $7.5M and no movement in the 7-day window. It stays ranked, but it never serves as a peer and is out of the percentile denominators.</p></div>` : ''}
    <div class="detail-stats">
      <div class="dstat"><p class="stat-label">Implied value</p><p class="stat-value"><em>${full(r.implied_value_usd)}</em></p><p class="stat-sub">rank #${r.rank} of ${R.board_size} · top ${topPct}% of the board</p></div>
      <div class="dstat"><p class="stat-label">Value if launched</p><p class="stat-value">${full(r.value_if_launched_usd)}</p><p class="stat-sub">the launch factor takes ${discount}% off</p></div>
      <div class="dstat"><p class="stat-label">TVL · 7d</p><p class="stat-value">${money(r.tvl_usd)} <span class="${r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'}" style="font-size:15px">${pct(r.change_7d)}</span></p><p class="stat-sub">across ${r.chains.length} chain${r.chains.length === 1 ? '' : 's'}</p></div>
      <div class="dstat"><p class="stat-label">Composite score</p><p class="stat-value">${full(r.composite_score_usd)}</p><p class="stat-sub">composite rank #${r.composite_rank} of ${R.board_size}</p></div>
    </div>
    <div class="peer-block">
      <div class="peer-metrics">
        <h3>Against its peers — ${scopeText}</h3>
        <div class="peer-compare">
          <div><p class="stat-label">Its price per $1 TVL</p><p class="peer-big">${ratio(r).toFixed(3)}×</p></div>
          <div><p class="stat-label">Peer median</p><p class="peer-big dim">${r.peer_median_ratio.toFixed(3)}×</p></div>
          <div><p class="stat-label">Premium</p><p class="peer-big">${signed1(r.rel_premium_pct)}</p></div>
        </div>
        <p class="peer-line">Peer-implied value <strong>${full(r.peer_implied_value_usd)}</strong> — what this TVL would be worth at the peer median pricing. Percentile <strong>${r.category_percentile}</strong> of its category by implied value · peer z-score <strong>${r.peer_z}</strong>.</p>
        <div class="pctbar"><span class="pctbar-fill" style="width:${r.category_percentile}%"></span><span class="pctbar-marker" style="left:${r.category_percentile}%"></span></div>
        <p class="pctbar-labels"><span>0 — category floor</span><span>category percentile</span><span>100 — category leader</span></p>
        <div class="rank-trio">
          <span>Absolute rank <strong>#${r.rank}</strong></span>
          <span>Peer-value rank <strong>#${r.peer_value_rank}</strong></span>
          <span>Composite rank <strong>#${r.composite_rank}</strong></span>
        </div>
        ${r.models_diverge ? `<p class="diverge-note">The two models diverge here: the ranks differ by ${Math.abs(r.rank - r.peer_value_rank)} places (the flag line is 25), so the composite is shrunk ${Math.round(r.reconciliation_weight * 100)}% of the way toward the peer-implied value.</p>` : `<p class="diverge-note dim">The absolute and peer-relative views roughly agree here (rank difference ${Math.abs(r.rank - r.peer_value_rank)}, flag line 25).</p>`}
      </div>
      <div class="peer-list">
        <h3>Nearest peers</h3>
        ${peersTable}
        <p class="hint">Peers are the nearest active protocols by TVL in the same category${r.peer_scope === 'board' ? ', widened board-wide where the category is too thin' : ''}. Select one to open it.</p>
      </div>
    </div>
    <div class="risk-grid">
      <div class="risk-card">
        <h3>Risk</h3>
        <p class="risk-big">−${r.risk_discount_pct.toFixed(1)}%</p>
        <p>Risk-adjusted value <strong>${full(r.risk_adjusted_value_usd)}</strong>. The discount is 30% × min(1, |7-day change| / 40); this protocol's week moved ${r.change_7d === null ? 'nothing recorded — the board median was imputed' : pct(r.change_7d)}.</p>
      </div>
      <div class="risk-card">
        <h3>Confidence — grade ${r.confidence_grade}</h3>
        <p class="risk-big">±${r.confidence_halfwidth_pct}%</p>
        ${rangeBar}
        <p>The estimate is a range, not a point: bigger TVL and a fuller peer group tighten it.</p>
      </div>
      <div class="risk-card">
        <h3>Robustness</h3>
        <p class="risk-big">${r.robust ? '<span class="robust-word">ROBUST</span>' : `ranks #${r.rank_best}–#${r.rank_worst}`}</p>
        <p>${r.robust ? `In the top 25 under the published ranking and all eight perturbations (best #${r.rank_best}, worst #${r.rank_worst}).` : `Across the published ranking and the eight fixed perturbations of the model's knobs, its rank runs from #${r.rank_best} to #${r.rank_worst}. Only protocols that never leave the top 25 earn the badge.`}</p>
      </div>
    </div>
    <div class="detail-grid">
      <div>
        <h3>The model's arithmetic</h3>
        <div class="waterfall">${wf}</div>
        <p class="wf-note">Each bar is the running value after one factor of the model, scaled logarithmically so the small steps stay visible. The multiple is the median market-cap / TVL of the priced, token-bearing protocols in the same category in this snapshot; the launch factor discounts categories that usually stay tokenless.</p>
      </div>
      <div>
        <h3>Farm plan</h3>
        <ol class="farm">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      </div>
    </div>`;
  $('detail-close').addEventListener('click', () => { d.hidden = true; state.selected = null; render(); });
  $('detail-pin').addEventListener('click', () => togglePin(r.slug));
  for (const tr of d.querySelectorAll('[data-open]')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.open, true));
  }
  if (scroll) d.scrollIntoView();
}

/* ---------- guardrail + inactive lists ---------- */
{
  const flagged = R.rows.filter((r) => r.guardrail_flags.length > 0);
  $('guardrail-count').textContent = `${flagged.length} of ${R.board_size} extracted`;
  $('guardrail-list').innerHTML = flagged.length === 0
    ? '<p>No protocol on this board crosses a guardrail line.</p>'
    : `<table class="mini-table"><thead><tr><th class="num">#</th><th>Protocol</th><th>Pattern</th><th>The triggering numbers</th><th class="num">Implied</th><th class="num">Composite</th></tr></thead><tbody>` +
      flagged.map((r) => `<tr data-open="${esc(r.slug)}"><td class="num">${r.rank}</td><td>${esc(r.name)}${badges(r)}</td>` +
        `<td>${r.guardrail_flags.map((f) => f === 'speculative-spike' ? 'Speculative spike' : 'Sudden inflow').join(' · ')}</td>` +
        `<td class="reason">${flagLines(r).map((x) => x.replace(/<\/?(li|strong)>/g, '')).join(' ')}</td>` +
        `<td class="num">${money(r.implied_value_usd)}</td><td class="num">${money(r.composite_score_usd)}</td></tr>`).join('') +
      `</tbody></table>`;
  const inactive = R.rows.filter((r) => r.inactive);
  $('inactive-count').textContent = `${inactive.length} of ${R.board_size} set apart · ${R.active_size} active`;
  $('inactive-list').innerHTML =
    `<table class="mini-table"><thead><tr><th class="num">#</th><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Implied</th></tr></thead><tbody>` +
    inactive.map((r) => `<tr data-open="${esc(r.slug)}"><td class="num">${r.rank}</td><td>${esc(r.name)}</td><td>${esc(r.category ?? '—')}</td><td class="num">${money(r.tvl_usd)}</td><td class="num">${pct(r.change_7d)}</td><td class="num">${money(r.implied_value_usd)}</td></tr>`).join('') +
    `</tbody></table>`;
  for (const tr of document.querySelectorAll('#guardrail-list tr[data-open], #inactive-list tr[data-open]')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.open, true));
  }
}

/* ---------- watchlist validation ---------- */
{
  const wl = R.rows.filter((r) => r.on_watchlist);
  const dist = (f) => {
    const rs = wl.map(f);
    return {
      median: median(rs), mean: Math.round(sum(rs, (x) => x) / rs.length),
      t25: rs.filter((x) => x <= 25).length, t50: rs.filter((x) => x <= 50).length, t100: rs.filter((x) => x <= 100).length,
    };
  };
  const before = dist((r) => r.rank);
  const after = dist((r) => r.composite_rank);
  const row = (label, a, b) => `<tr><td>${label}</td><td class="num">${a}</td><td class="num">${b}</td></tr>`;
  $('validation-wrap').innerHTML =
    `<table class="cat-table validation-table"><thead><tr><th>Watchlist distribution (${R.watchlist_size} protocols)</th><th class="num">v2 — implied value alone</th><th class="num">Final model — composite rank</th></tr></thead><tbody>` +
    row('Median rank', before.median, after.median) +
    row('Mean rank', before.mean, after.mean) +
    row('In the top 25', before.t25, after.t25) +
    row('In the top 50', before.t50, after.t50) +
    row('In the top 100', before.t100, after.t100) +
    `</tbody></table>`;
  $('validation-note').textContent = before.t100 === after.t100 && before.median === after.median
    ? `The added layers leave the watchlist's distribution unchanged: all ${before.t100} of the 40 sit in the top 100 under both orderings, median rank ${before.median}. That is neither proof the layers help nor that they hurt — the watchlist was never a tuning target, and a ranking that simply reproduced the house list would be suspicious, not validated. What the numbers do say: the house's near-launch judgement and the model's arithmetic broadly agree, and the peer, risk and guardrail layers do not push a single watchlist protocol across a band boundary.`
    : `Under the final composite, the watchlist's median rank moves from ${before.median} to ${after.median} and the top-100 count from ${before.t100} to ${after.t100} of 40. The layers were not tuned to the watchlist; the movement is whatever the peer, risk and guardrail arithmetic does to it, reported as measured.`;
}

/* ---------- set-aside products and the live calibration set ---------- */
{
  const top = R.products.slice(0, 20);
  $('products-intro').textContent =
    `${R.product_size} pre-token entries are deliberately not ranked: wrapped, staked and bridged products and exchange balance sheets. ` +
    `Their TVL is a claim on assets that already trade, so imputing a launch value would rank custody as if it were a protocol. The twenty largest:`;
  $('products-list').innerHTML =
    `<table class="mini-table"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th>Why it is not ranked</th></tr></thead><tbody>` +
    top.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.category ?? '—')}</td><td class="num">${money(p.tvl_usd)}</td><td class="reason">${esc(p.reason)}</td></tr>`).join('') +
    `</tbody></table>`;
  $('live-list').innerHTML =
    `<table class="mini-table"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">7d</th></tr></thead><tbody>` +
    R.live.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.category ?? '—')}</td><td class="num">${money(p.tvl_usd)}</td><td class="num">${money(p.mcap_usd)}</td><td class="num">${pct(p.change_7d)}</td></tr>`).join('') +
    `</tbody></table>`;
}

render();
if (params.get('detail')) {
  document.documentElement.classList.add('focus');
  openDetail(params.get('detail'), false);
}
