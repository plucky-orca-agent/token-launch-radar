// Token Launch Radar — the page. Everything renders from window.RADAR (../data.js), which main.ts
// writes from the same board as board.json: no fetch, no network, the page works from the files
// beside it. Filters and sorting are live; every row opens a detail view with its own model
// arithmetic drawn as a waterfall and its farm plan as numbered steps.

const R = window.RADAR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function money(n) {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n}`;
}
const full = (n) => (n === null || n === undefined ? '—' : `$${Math.round(n).toLocaleString('en-US')}`);
const pct = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${Math.round(n * 100) / 100}%`);
const ageText = (d) => (d === null || d === undefined ? 'unknown' : d >= 730 ? `${(d / 365.25).toFixed(1)} yrs` : `${d} days`);
const sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/* ---------- masthead: coverage line + stat cards ---------- */
$('coverage-line').textContent =
  `${R.board_size} independent pre-token protocols ranked from ${R.protocol_count} in the snapshot — ` +
  `all ${R.watchlist_size} of the house watchlist included — with ${R.product_size} wrapped and exchange ` +
  `products set aside and the already-trading set shown only as calibration.`;
$('source-line').textContent = `Snapshot: ${R.source} · as of ${R.as_of} · model ${R.model_version}`;
$('global-multiple').textContent = R.global_multiple.toFixed(3);

{
  const totalImplied = sum(R.rows, (r) => r.implied_value_usd);
  const totalTvl = sum(R.rows, (r) => r.tvl_usd);
  const medImplied = median(R.rows.map((r) => r.implied_value_usd));
  const growing = R.rows.filter((r) => (r.change_7d ?? 0) > 0).length;
  const card = (label, value, sub) =>
    `<div class="stat-card"><p class="stat-label">${label}</p><p class="stat-value">${value}</p><p class="stat-sub">${sub}</p></div>`;
  $('stats-band').innerHTML =
    card('Protocols ranked', `${R.board_size}`, `of ${R.protocol_count} in the snapshot · ${R.product_size} set aside as products`) +
    card('Combined implied value', `<em>${money(totalImplied)}</em>`, `median protocol ${money(medImplied)} · top 10 hold ${money(sum(R.rows.slice(0, 10), (r) => r.implied_value_usd))}`) +
    card('Combined TVL tracked', money(totalTvl), `${growing} of ${R.board_size} grew in the last 7 days`) +
    card('House watchlist', `${R.watchlist_size} <em>/ ${R.watchlist_size}</em>`, 'every watchlist protocol is on the board — the floor, fully covered');
}

/* ---------- charts: top 10, category totals, distribution ---------- */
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

/* ---------- filters ---------- */
const state = { q: '', category: '', chain: '', watch: false, mintvl: 0, quick: 'all', sort: 'rank', selected: null };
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
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    growth: (a, b) => (b.change_7d ?? -1e9) - (a.change_7d ?? -1e9),
    age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
    multiple: (a, b) => b.multiple - a.multiple,
  };
  return rows.sort(by[state.sort]);
}

function render() {
  const rows = visible();
  $('board-count').textContent = `${rows.length} of ${R.board_size} shown`;
  $('board-summary').innerHTML = rows.length === 0
    ? 'No protocol matches these filters — loosen one and the board refills.'
    : `Showing <strong>${rows.length}</strong> protocols · combined implied <strong>${money(sum(rows, (r) => r.implied_value_usd))}</strong> · ` +
      `combined TVL <strong>${money(sum(rows, (r) => r.tvl_usd))}</strong> · median implied <strong>${money(median(rows.map((r) => r.implied_value_usd)))}</strong> · ` +
      `${rows.filter((r) => r.on_watchlist).length} on the house watchlist`;
  const vals = rows.map((r) => Math.log10(Math.max(1, r.implied_value_usd)));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const barW = (v) => (hi === lo ? 100 : 10 + 90 * ((Math.log10(Math.max(1, v)) - lo) / (hi - lo)));
  $('board-body').innerHTML = rows.map((r) => `
    <tr data-slug="${esc(r.slug)}" class="${state.selected === r.slug ? 'selected' : ''}">
      <td class="rank-cell">${r.rank <= 3 ? `<span class="rank-medal rank-${r.rank}">${r.rank}</span>` : r.rank}</td>
      <td><span class="name-cell">${esc(r.name)}</span>${r.on_watchlist ? '<span class="badge">WATCHLIST</span>' : ''}<span class="slug">${esc(r.slug)}</span></td>
      <td><span class="cat-chip">${esc(r.category ?? 'Uncategorized')}</span></td>
      <td class="chains">${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</td>
      <td class="num">${money(r.tvl_usd)}</td>
      <td class="num">${r.change_7d === null ? '—' : `<span class="pct-pill ${r.change_7d >= 0 ? 'pos' : 'neg'}">${pct(r.change_7d)}</span>`}</td>
      <td class="num">${ageText(r.age_days)}</td>
      <td class="num"><span class="implied">${money(r.implied_value_usd)}</span><span class="value-bar"><i style="width:${barW(r.implied_value_usd)}%"></i></span></td>
      <td class="num">${money(r.value_if_launched_usd)}</td>
    </tr>`).join('');
  for (const tr of $('board-body').querySelectorAll('tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug, false));
  }
}

/* ---------- detail view ---------- */
function openDetail(slug, scroll) {
  const r = R.rows.find((x) => x.slug === slug);
  if (!r) return;
  state.selected = slug;
  render();
  const catRows = R.rows.filter((x) => (x.category ?? 'Uncategorized') === (r.category ?? 'Uncategorized'));
  const catRank = catRows.filter((x) => x.rank < r.rank).length + 1;
  const topPct = Math.max(1, Math.ceil((r.rank / R.board_size) * 100));
  const discount = Math.round((1 - r.implied_value_usd / r.value_if_launched_usd) * 100);

  // Waterfall: the model's own arithmetic as running values, log-scaled bars.
  const steps = [
    { label: `<b>TVL</b> (snapshot)`, value: r.tvl_usd, factor: null },
    { label: `× category multiple`, value: r.tvl_usd * r.multiple, factor: r.multiple.toFixed(3) },
    { label: `× growth (7d ${pct(r.change_7d)})`, value: r.tvl_usd * r.multiple * r.growth_multiplier, factor: r.growth_multiplier.toFixed(3) },
    { label: `× maturity (tokenless ${ageText(r.age_days)})`, value: r.value_if_launched_usd, factor: r.maturity_multiplier.toFixed(3) },
    { label: `× launch factor`, value: r.implied_value_usd, factor: r.launch_factor.toFixed(3), final: true },
  ];
  const logMax = Math.log10(Math.max(...steps.map((s) => s.value), 10));
  const wf = steps.map((s, i) => `
    <div class="wf-row ${s.final ? 'final' : ''}">
      <span class="wf-label">${i === 3 ? '= value if launched' : s.label}${s.factor ? ` · <b>${s.factor}</b>` : ''}</span>
      <span class="wf-track"><span class="wf-fill" style="display:block;width:${Math.max(2, (Math.log10(Math.max(1, s.value)) / logMax) * 100)}%"></span></span>
      <span class="wf-val">${full(s.value)}</span>
    </div>`).join('');

  const d = $('detail');
  d.hidden = false;
  d.innerHTML = `
    <div class="detail-head">
      <span class="detail-rank">#${r.rank}</span>
      <h2 id="detail-h">${esc(r.name)}${r.on_watchlist ? '<span class="badge">WATCHLIST</span>' : ''}</h2>
      <button class="close-btn" id="detail-close">Close</button>
      <span class="detail-meta">${esc(r.slug)} · ${esc(r.category ?? 'Uncategorized')} · ${esc(r.chains.join(', ') || 'no chains recorded')} · listed ${esc(r.listed_at ?? 'unknown')}</span>
    </div>
    <div class="detail-stats">
      <div class="dstat"><p class="stat-label">Implied value</p><p class="stat-value"><em>${full(r.implied_value_usd)}</em></p><p class="stat-sub">rank #${r.rank} of ${R.board_size} · top ${topPct}% of the board</p></div>
      <div class="dstat"><p class="stat-label">Value if launched</p><p class="stat-value">${full(r.value_if_launched_usd)}</p><p class="stat-sub">the launch factor takes ${discount}% off</p></div>
      <div class="dstat"><p class="stat-label">TVL · 7d</p><p class="stat-value">${money(r.tvl_usd)} <span class="${r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'}" style="font-size:15px">${pct(r.change_7d)}</span></p><p class="stat-sub">across ${r.chains.length} chain${r.chains.length === 1 ? '' : 's'}</p></div>
      <div class="dstat"><p class="stat-label">In its category</p><p class="stat-value">#${catRank} of ${catRows.length}</p><p class="stat-sub">tokenless ${ageText(r.age_days)} · multiple ${r.multiple.toFixed(3)}×</p></div>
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
  if (scroll) d.scrollIntoView();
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
