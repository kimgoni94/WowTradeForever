import { sparkline, panelsChart, direction } from './charts.js';

const DATA = 'data';
const PAGE = 50;
const LS = { house: 'wfah.house', favs: 'wfah.favs', recipes: 'wfah.recipes', liquid: 'wfah.liquid' };
const HOUR = 3600_000;

// ───────────────────────── 유틸 ─────────────────────────

const $ = (sel) => document.querySelector(sel);

// 선 아이콘 (Lucide 계열 모양, 24×24). 고정 문자열만 쓰므로 innerHTML이 안전합니다.
const ICONS = {
  hot: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  rising: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  spike: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  deals: '<path d="M12 2H2v10l9.29 9.29a2.41 2.41 0 0 0 3.42 0l6.58-6.58a2.41 2.41 0 0 0 0-3.42L12 2z"/><path d="M7 7h.01"/>',
  falling: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
  all: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  craft: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M16 14v4M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M8 18h.01M12 18h.01"/>',
  warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  scroll: '<path d="M15 12h-5M15 8h-5M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>',
};

function icon(name, cls = 'ico') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] ?? '';
  return svg;
}

/** DOM 생성 도우미. 문자열 자식은 텍스트 노드로 들어가므로(API 데이터 포함) 안전합니다. */
function h(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}

async function fetchJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${url}`), { status: res.status });
  return res.json();
}

const fmtNum = (v, d = 0) => (v == null ? '—' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: d }));

function moneyParts(c) {
  c = Math.round(c);
  return { g: Math.floor(c / 10000), s: Math.floor((c % 10000) / 100), k: c % 100 };
}

/** 구리 → "12골 34실" 같은 텍스트 */
function moneyText(c, axis = false) {
  if (c == null) return '—';
  const { g, s, k } = moneyParts(c);
  if (axis) {
    if (g >= 10000) return `${fmtNum(g / 10000, 1)}만골`;
    if (g >= 1) return `${fmtNum(c / 10000, g >= 100 ? 0 : 1)}골`;
    return `${fmtNum(c / 100, 0)}실`;
  }
  if (g >= 1000) return `${fmtNum(g)}골`;
  if (g > 0) return s ? `${g}골 ${s}실` : `${g}골`;
  if (s > 0) return k ? `${s}실 ${k}코` : `${s}실`;
  return `${k}코`;
}

/** 구리 → 금/은/동 동전 표시 */
function money(c) {
  if (c == null) return h('span', { class: 'muted' }, '—');
  const { g, s, k } = moneyParts(c);
  const coin = (cls) => h('span', { class: `c ${cls}`, 'aria-hidden': 'true' });
  const out = h('span', { class: 'money', title: moneyText(c) });
  if (g >= 1000) out.append(fmtNum(g), coin('g'));
  else if (g > 0) out.append(String(g), coin('g'), String(s).padStart(2, '0'), coin('s'));
  else if (s > 0) out.append(String(s), coin('s'), String(k).padStart(2, '0'), coin('k'));
  else out.append(String(k), coin('k'));
  out.setAttribute('aria-label', moneyText(c));
  return out;
}

/** 변화율. 상승=빨강▲, 하락=파랑▼ */
function pct(v, suffix = '') {
  if (v == null) return h('span', { class: 'muted' }, '—');
  const cls = v > 0.005 ? 'up' : v < -0.005 ? 'down' : 'flat';
  const arrow = cls === 'up' ? '▲ ' : cls === 'down' ? '▼ ' : '';
  return h('span', { class: `pct ${cls}` }, `${arrow}${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%${suffix}`);
}

function timeAgo(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const hh = Math.round(m / 60);
  if (hh < 48) return `${hh}시간 전`;
  return `${Math.round(hh / 24)}일 전`;
}

const fmtTime = (ts, withDate = true) =>
  new Date(ts).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul', month: withDate ? 'numeric' : undefined, day: withDate ? 'numeric' : undefined,
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
const fmtDay = (ts) => new Date(ts).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' });

const confLabel = (r2) => (r2 == null ? '—' : r2 >= 0.8 ? '높음' : r2 >= 0.5 ? '보통' : '낮음');

// ───────────────────────── 상태 ─────────────────────────

const st = {
  meta: null,
  house: null,
  summary: null,
  items: [],
  byId: new Map(),
  tab: 'hot',
  tag: 'prof', // prof = 장비를 뺀 전문기술 아이템 전체
  q: '',
  liquid: localStorage.getItem(LS.liquid) !== '0',
  sort: null,
  limit: PAGE,
  favs: new Set(JSON.parse(localStorage.getItem(LS.favs) || '[]')),
  histCache: new Map(),
  baseRecipes: [],
  customRecipes: JSON.parse(localStorage.getItem(LS.recipes) || '[]'),
};

const displayName = (i) => i?.name ?? `아이템 #${i?.id}`;
// 수집 첫날은 판매 기록이 부족하므로 "등록 건수 3건 이상"도 거래가 있는 것으로 봄
const youngHouse = () => st.summary.snapshotAt - st.summary.trackingSince < 24 * HOUR;
const hasSales = () => st.items.some((i) => i.sold24 > 0);
const isLiquid = (i) => i.soldDay >= 1 || i.sold24 >= 1 || st.favs.has(i.id) || (youngHouse() && i.n >= 3);
const listingValue = (i) => (i.mkt ?? i.min ?? 0) * i.qty;
// 상점에 바로 팔아도 15% 이상, 10실버 이상 남는 매물만 "상점가↓"로 표시
const vendorSnipe = (i) => i.min != null && i.sell > 0 && i.min <= i.sell * 0.85 && i.sell - i.min >= 1000;
/** 개당 차익: 기준가에 되팔 때(수수료 차감)와 상점에 팔 때 중 큰 값 */
const resaleProfit = (i) => {
  const viaAH = i.min != null && i.ref != null ? i.ref * (1 - st.house.cut) - i.min : null;
  const viaVendor = vendorSnipe(i) ? i.sell - i.min : null;
  if (viaAH == null) return viaVendor;
  return viaVendor == null ? viaAH : Math.max(viaAH, viaVendor);
};

// ───────────────────────── 보기(탭) 정의 ─────────────────────────

const COLS = {
  item: { label: '아이템', key: 'name', render: (i) => itemCell(i) },
  min: { label: '최저가', key: 'min', render: (i) => money(i.min) },
  mkt: { label: '시세', key: 'mkt', title: '가장 싼 15% 물량의 평균 개당 가격', render: (i) => money(i.mkt) },
  chg24: { label: '24시간', key: 'chg24', title: '24시간 전 시세 대비', render: (i) => pct(i.chg24) },
  chg7: { label: '7일', key: 'chg7', title: '7일 전 시세 대비', render: (i) => pct(i.chg7) },
  trend: {
    label: '일평균 추세', key: 'trend', title: '최근 시세 흐름의 하루 평균 변화율 (* = 아직 시간별 데이터로 계산)',
    render: (i) => h('span', {}, pct(i.trend, '/일'), i.tb === 'h' ? h('span', { class: 'muted' }, '*') : null),
  },
  conf: { label: '신뢰도', key: 'r2', title: '추세선이 실제 시세와 얼마나 잘 맞는지 (흔들림이 적을수록 높음)', render: (i) => confLabel(i.r2), cls: 'hide-sm' },
  sold24: { label: '24시간 판매', key: 'sold24', title: '추정 판매 개수', render: (i) => fmtNum(i.sold24) },
  soldG24: { label: '24시간 거래액', key: 'soldG24', title: '추정 판매 개수 × 시세', render: (i) => money(i.soldG24) },
  soldDay: { label: '하루 판매', key: 'soldDay', title: '최근 7일 하루 평균 추정 판매 개수', render: (i) => fmtNum(i.soldDay, 1) },
  qty: { label: '매물 수량', key: 'qty', render: (i) => fmtNum(i.qty), cls: 'hide-sm' },
  qchg24: { label: '매물 변화', key: 'qchg24', title: '24시간 전 대비 등록 수량 변화 (줄면 물량이 빠지는 중)', render: (i) => (i.qchg24 == null ? '—' : `${i.qchg24 > 0 ? '+' : ''}${(i.qchg24 * 100).toFixed(0)}%`), cls: 'hide-sm' },
  ref: { label: '기준가', key: 'ref', title: '최근 7일 시세 중앙값', render: (i) => money(i.ref) },
  deal: { label: '기준가 대비', key: 'deal', render: (i) => h('span', {}, pct(i.deal), vendorSnipe(i) ? h('span', { class: 'badge warn' }, '상점가↓') : null) },
  profit: { label: '되팔기 차익/개', key: '_profit', title: '기준가에 다시 팔 때(경매장 수수료 차감) 또는 상점에 팔 때의 개당 차익 중 큰 값', render: (i) => money(resaleProfit(i)) },
  spark: { label: '추이', sortable: false, render: (i) => sparkCell(i) },
};

const VIEWS = {
  hot: {
    label: '인기 판매',
    desc: '최근 24시간 동안 거래액(추정)이 가장 큰 아이템입니다. 꾸준히 팔리는 물건이라 재료를 모아 팔거나 제작해서 팔기 좋은 후보입니다.',
    filter: (i) => i.sold24 > 0,
    sort: ['soldG24', -1],
    cols: ['item', 'mkt', 'chg24', 'sold24', 'soldG24', 'qty', 'spark'],
  },
  rising: {
    label: '꾸준한 상승',
    desc: '시세가 하루 평균 1% 이상, 흔들림 없이 꾸준히 오르는 아이템입니다. 미리 재료를 확보해두거나 판매 시점을 늦추면 유리합니다.',
    filter: (i) => i.trend >= 0.01 && i.r2 >= 0.5,
    sort: ['_rise', -1],
    cols: ['item', 'mkt', 'trend', 'chg7', 'conf', 'soldDay', 'spark'],
  },
  spike: {
    label: '24시간 급등',
    desc: '하루 사이 시세가 15% 이상 뛴 아이템입니다. 갑자기 수요가 몰린 경우가 많아, 가지고 있다면 지금 팔 타이밍일 수 있습니다.',
    filter: (i) => i.chg24 >= 0.15,
    sort: ['chg24', -1],
    cols: ['item', 'mkt', 'chg24', 'qchg24', 'sold24', 'qty', 'spark'],
  },
  deals: {
    label: '싸게 나온 매물',
    desc: '최저가가 최근 7일 기준가보다 20% 이상 싼 매물, 또는 상점 판매가보다 싼 매물입니다. 사서 기준가 근처로 다시 올리면 차익을 노릴 수 있습니다.',
    filter: (i) => (i.deal != null && i.deal <= -0.2) || vendorSnipe(i),
    sort: ['deal', 1],
    cols: ['item', 'min', 'ref', 'deal', 'profit', 'soldDay', 'spark'],
  },
  falling: {
    label: '하락 중',
    desc: '시세가 꾸준히 내려가는 아이템입니다. 재고가 있다면 더 떨어지기 전에 정리하고, 재료로 쓴다면 조금 기다렸다 사는 편이 낫습니다.',
    filter: (i) => i.trend <= -0.01 && i.r2 >= 0.5,
    sort: ['trend', 1],
    cols: ['item', 'mkt', 'trend', 'chg7', 'conf', 'soldDay', 'spark'],
  },
  all: {
    label: '전체',
    desc: '추적 중인 모든 아이템입니다. 열 제목을 눌러 정렬할 수 있습니다.',
    filter: () => true,
    sort: ['soldG24', -1],
    cols: ['item', 'min', 'mkt', 'chg24', 'chg7', 'trend', 'soldDay', 'qty', 'spark'],
  },
  craft: {
    label: '제작 계산기',
    desc: '재료를 경매장 시세로 사서 만들어 팔 때의 이익입니다 (판매 수수료 차감). 레시피는 직접 추가할 수 있습니다.',
  },
};

function sortValue(i, key) {
  if (key === '_rise') return i.trend != null ? i.trend * (i.r2 ?? 0) : null;
  if (key === '_profit') return resaleProfit(i);
  if (key === 'name') return displayName(i);
  return i[key];
}

function sortList(list, [key, dir]) {
  return [...list].sort((a, b) => {
    const va = sortValue(a, key);
    const vb = sortValue(b, key);
    let c;
    if (va == null && vb == null) c = 0;
    else if (va == null) return 1;
    else if (vb == null) return -1;
    else if (typeof va === 'string') c = va.localeCompare(vb, 'ko') * dir;
    else c = (va - vb) * dir;
    // 값이 같으면(예: 판매 기록이 아직 없을 때) 매물 총액이 큰 순
    return c || listingValue(b) - listingValue(a);
  });
}

function baseItems({ ignoreLiquid = false } = {}) {
  let list = st.items;
  if (st.tag === 'fav') list = list.filter((i) => st.favs.has(i.id));
  else if (st.tag === 'prof') list = list.filter((i) => !i.tags.includes('gear'));
  else if (st.tag !== 'all') list = list.filter((i) => i.tags.includes(st.tag));
  if (st.q) {
    const q = st.q.trim().toLowerCase();
    list = list.filter((i) => displayName(i).toLowerCase().includes(q) || String(i.id) === q);
  }
  if (st.liquid && !ignoreLiquid) list = list.filter(isLiquid);
  return list;
}

// ───────────────────────── 셀 ─────────────────────────

function iconImg(i, cls = 'icon') {
  const img = h('img', { class: cls, alt: '', loading: 'lazy', width: 28, height: 28 });
  if (i?.icon) {
    img.src = i.icon.startsWith('http') ? i.icon : `${st.meta.iconBase}${i.icon}.jpg`;
    img.addEventListener('error', () => img.removeAttribute('src'), { once: true });
  }
  return img;
}

function itemCell(i) {
  const tags = i.tags.filter((t) => t !== 'other').map((t) => st.meta.tags[t] ?? t);
  return h(
    'div',
    { class: 'item-cell' },
    iconImg(i, `icon qb${i.q}`),
    h(
      'div',
      {},
      h('span', { class: `item-name q${i.q}` }, displayName(i)),
      st.favs.has(i.id) ? h('span', { class: 'fav', 'aria-label': '관심 아이템' }, '★') : null,
      i.qty === 0 ? h('span', { class: 'badge' }, '매진') : null,
      h('span', { class: 'item-meta' }, [tags.slice(0, 3).join(' · '), i.sub].filter(Boolean).join(' — ') || ' ')
    )
  );
}

function sparkCell(i) {
  const vals = i.spark ?? [];
  const label = `${i.sk === 'd' ? '최근 14일' : '최근 48시간'} 시세 추이: ${direction(vals) === 'up' ? '상승' : direction(vals) === 'down' ? '하락' : '보합'}`;
  return h('span', { title: label }, sparkline(vals, { label }));
}

// ───────────────────────── 렌더링 ─────────────────────────

function renderHouseSelect() {
  const sel = $('#house');
  sel.replaceChildren(
    ...st.meta.houses.map((hs) =>
      h('option', { value: hs.id, selected: hs.id === st.house?.id }, `${hs.label} (매물 ${fmtNum(hs.auctions)}건)`)
    )
  );
}

function renderFreshness() {
  const el = $('#freshness');
  const ts = st.summary.snapshotAt;
  const stale = Date.now() - ts > 3 * HOUR;
  el.className = `freshness${stale ? ' stale' : ''}`;
  el.textContent = `스냅샷 ${fmtTime(ts)} (${timeAgo(ts)})${stale ? ' · 수집이 늦어지고 있어요' : ''}`;
}

function renderBanner() {
  const msgs = [];
  if (st.meta.sample) msgs.push(['warn', '지금 보이는 것은 가상의 샘플 데이터입니다. 실제 와우 포에버 시세가 아닙니다.']);
  const trackedH = (st.summary.snapshotAt - st.summary.trackingSince) / HOUR;
  if (trackedH < 72) {
    msgs.push([
      'clock',
      `이 경매장은 데이터를 모은 지 ${Math.max(1, Math.round(trackedH))}시간째입니다. 판매량·7일 변화·추세는 데이터가 며칠 쌓일수록 정확해집니다.`,
    ]);
  }
  if (st.summary.salesNote) msgs.push(['info', st.summary.salesNote]);
  const b = $('#banner');
  b.hidden = msgs.length === 0;
  b.replaceChildren(...msgs.map(([kind, m]) => h('div', { class: `msg msg-${kind}` }, icon(kind), h('span', {}, m))));
}

/** 헤더 아래 전광판: 거래가 있는 아이템 중 24시간 변동이 큰 순서 */
function renderTicker() {
  const host = $('#ticker');
  const movers = st.items
    .filter((i) => i.chg24 != null && Math.abs(i.chg24) >= 0.005 && i.mkt != null && isLiquid(i) && !i.tags.includes('gear'))
    .sort((a, b) => Math.abs(b.chg24) - Math.abs(a.chg24))
    .slice(0, 16);
  host.hidden = movers.length < 4;
  if (host.hidden) return;
  const entry = (i, copy) =>
    h('button', { class: 'tick', type: 'button', tabindex: copy ? -1 : null, onclick: () => openDetail(i) },
      h('span', { class: `tick-name q${i.q}` }, displayName(i)),
      h('span', { class: 'tick-price' }, moneyText(i.mkt)),
      pct(i.chg24));
  const group = (copy) => h('div', { class: 'ticker-group', 'aria-hidden': copy ? 'true' : null }, movers.map((i) => entry(i, copy)));
  const track = h('div', { class: 'ticker-track', style: `--dur:${movers.length * 4.5}s` }, group(false), group(true));
  host.replaceChildren(
    h('div', { class: 'ticker-label' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), '24시간 변동'),
    h('div', { class: 'ticker-viewport' }, track)
  );
}

function renderChips() {
  const counts = new Map();
  for (const i of st.items) for (const t of i.tags) counts.set(t, (counts.get(t) || 0) + 1);
  const tags = Object.entries(st.meta.tags).filter(([k]) => counts.get(k));
  const chip = (key, label) =>
    h('button', {
      class: 'chip', type: 'button', 'aria-pressed': String(st.tag === key),
      onclick: () => { st.tag = key; st.limit = PAGE; render(); },
    }, label);
  $('#chips').replaceChildren(
    chip('prof', '전문기술 전체'),
    ...tags.map(([k, label]) => chip(k, label)),
    chip('all', '모든 아이템'),
    chip('fav', `★ 관심 ${st.favs.size || ''}`.trim())
  );
}

function renderTiles() {
  const list = baseItems({ ignoreLiquid: true });
  const totalG = list.reduce((t, i) => t + (i.soldG24 || 0), 0);
  const top = sortList(list.filter((i) => i.soldG24 > 0), ['soldG24', -1])[0];
  const riser = sortList(list.filter((i) => isLiquid(i) && VIEWS.rising.filter(i)), ['_rise', -1])[0];
  const deal = sortList(list.filter((i) => isLiquid(i) && i.deal != null && i.deal <= -0.2), ['deal', 1])[0];

  const label = (kind, text) => h('div', { class: 'label' }, icon(kind), text);
  const itemTile = (kind, text, i, delta) =>
    h('div', { class: `tile tile-${kind}` },
      label(kind, text),
      i
        ? h('button', { class: 'linklike', type: 'button', onclick: () => openDetail(i) },
            iconImg(i, `icon qb${i.q}`),
            h('span', { class: `value item q${i.q}` }, displayName(i)))
        : h('div', { class: 'value item muted' }, '아직 없음'),
      h('div', { class: 'delta' }, i ? delta(i) : '데이터가 더 쌓이면 표시됩니다'));

  $('#tiles').replaceChildren(
    h('div', { class: 'tile hero' },
      label('scroll', '24시간 추정 거래액'),
      h('div', { class: 'value' }, hasSales() ? moneyText(totalG) : '집계 중'),
      h('div', { class: 'delta' }, `아이템 ${fmtNum(list.length)}종 · 매물 ${fmtNum(list.reduce((t, i) => t + i.qty, 0))}개`)),
    itemTile('hot', '가장 많이 팔리는 아이템', top, (i) => h('span', {}, `24시간 ${fmtNum(i.sold24)}개 · `, moneyText(i.soldG24))),
    itemTile('rising', '가장 꾸준히 오르는 아이템', riser, (i) => h('span', {}, pct(i.trend, '/일'), ` · 7일 `, pct(i.chg7))),
    itemTile('deals', '가장 싸게 나온 매물', deal, (i) => h('span', {}, '기준가 대비 ', pct(i.deal), ` · 최저가 ${moneyText(i.min)}`))
  );
}

function renderTabs() {
  const base = baseItems();
  $('#tabs').replaceChildren(
    ...Object.entries(VIEWS).map(([key, v]) =>
      h('button', {
        class: 'tab', role: 'tab', type: 'button', 'aria-selected': String(st.tab === key),
        onclick: () => { st.tab = key; st.sort = null; st.limit = PAGE; render(); },
      },
      icon(key),
      v.label,
      v.filter ? h('span', { class: 'count' }, fmtNum(base.filter(v.filter).length)) : null)
    )
  );
  $('#view-desc').textContent = VIEWS[st.tab].desc;
}

function renderTable() {
  const view = VIEWS[st.tab];
  const base = baseItems();
  const sortSpec = st.sort ?? view.sort;
  const list = sortList(base.filter(view.filter), sortSpec);
  const host = $('#view');

  if (!list.length) {
    const hidden = st.liquid ? baseItems({ ignoreLiquid: true }).filter(view.filter).length : 0;
    host.replaceChildren(
      h('div', { class: 'table-wrap' },
        h('div', { class: 'empty' },
          h('p', {}, '조건에 맞는 아이템이 없습니다.'),
          !hasSales() ? h('p', {}, '판매량은 두 번째 수집부터 계산됩니다. 1~2시간 뒤에 다시 확인해 주세요.') : null,
          hidden ? h('p', {}, `"거래 적은 아이템 숨기기"를 끄면 ${hidden}개가 더 보입니다.`) : null,
          st.tab !== 'hot' && st.tab !== 'all' ? h('p', { class: 'muted' }, '추세·급등·매수 기회는 시세 기록이 쌓여야 계산됩니다.') : null))
    );
    return;
  }

  const head = h('tr', {},
    ...view.cols.map((c) => {
      const col = COLS[c];
      const key = col.key;
      const active = key && sortSpec[0] === key;
      const content = col.sortable === false || !key
        ? col.label
        : h('button', {
            type: 'button',
            onclick: () => {
              st.sort = [key, active ? -sortSpec[1] : key === 'name' ? 1 : -1];
              render();
            },
          }, col.label, active ? h('span', { class: 'arrow' }, sortSpec[1] > 0 ? '▲' : '▼') : null);
      return h('th', {
        scope: 'col', class: col.cls, title: col.title,
        'aria-sort': active ? (sortSpec[1] > 0 ? 'ascending' : 'descending') : null,
      }, content);
    }));

  const rows = list.slice(0, st.limit).map((i) =>
    h('tr', {
      tabindex: 0,
      onclick: () => openDetail(i),
      onkeydown: (e) => { if (e.key === 'Enter') openDetail(i); },
    },
    ...view.cols.map((c) => h('td', { class: [COLS[c].cls, c === 'spark' ? 'spark-cell' : null].filter(Boolean).join(' ') || null }, COLS[c].render(i))))
  );

  host.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'grid' }, h('thead', {}, head), h('tbody', {}, rows))));
  if (list.length > st.limit) {
    host.append(
      h('button', { class: 'btn more', type: 'button', onclick: () => { st.limit += PAGE; render(); } },
        `더 보기 (${fmtNum(list.length - st.limit)}개 남음)`)
    );
  }
}

function render() {
  renderChips();
  renderTiles();
  renderTabs();
  if (st.tab === 'craft') renderCraft();
  else renderTable();
  syncHash();
}

// ───────────────────────── 상세 ─────────────────────────

async function getHistory(id) {
  const shard = id % st.meta.shards;
  const key = `${st.house.id}/${shard}`;
  if (!st.histCache.has(key)) {
    st.histCache.set(key, fetchJSON(`${DATA}/houses/${st.house.id}/hist/${shard}.json?v=${st.summary.snapshotAt}`).catch(() => ({ items: {} })));
  }
  const data = await st.histCache.get(key);
  return data.items?.[id] ?? { h: [], d: [] };
}

function adviceFor(i) {
  const cut = st.house.cut;
  const out = [];
  if (i.mkt != null) {
    out.push(`지금 시세로 1개 팔면 수수료 ${Math.round(cut * 100)}%를 빼고 약 ${moneyText(i.mkt * (1 - cut))}을 받습니다.`);
  }
  if (i.soldDay >= 1) out.push(`하루 평균 약 ${fmtNum(i.soldDay, 1)}개가 팔리는 것으로 추정됩니다.`);
  else out.push('거래가 드문 아이템이라 올려도 바로 팔리지 않을 수 있습니다.');
  if (i.trend != null && i.r2 >= 0.5 && Math.abs(i.trend) >= 0.01) {
    out.push(
      i.trend > 0
        ? `시세가 하루 평균 ${(i.trend * 100).toFixed(1)}%씩 꾸준히 오르고 있습니다 (신뢰도 ${confLabel(i.r2)}).`
        : `시세가 하루 평균 ${(-i.trend * 100).toFixed(1)}%씩 내려가고 있습니다 (신뢰도 ${confLabel(i.r2)}).`
    );
  }
  const profit = resaleProfit(i);
  if (i.deal != null && i.deal <= -0.2 && profit > 0) {
    out.push(`현재 최저가가 기준가보다 ${(-i.deal * 100).toFixed(0)}% 쌉니다. 사서 기준가에 다시 올리면 개당 약 ${moneyText(profit)} 차익이 예상됩니다.`);
  }
  if (vendorSnipe(i)) out.push(`최저가가 상점 판매가(${moneyText(i.sell)})보다 쌉니다. 사서 상점에 팔기만 해도 이득입니다.`);
  return out;
}

async function openDetail(i) {
  const dlg = $('#detail');
  const link = st.meta.itemLink ? st.meta.itemLink.replace('{id}', i.id) : null;
  const favBtn = h('button', { class: 'btn', type: 'button' });
  const setFav = () => { favBtn.textContent = st.favs.has(i.id) ? '★ 관심 해제' : '☆ 관심 추가'; };
  setFav();
  favBtn.addEventListener('click', () => {
    if (st.favs.has(i.id)) st.favs.delete(i.id);
    else st.favs.add(i.id);
    localStorage.setItem(LS.favs, JSON.stringify([...st.favs]));
    setFav();
    render();
  });

  const tile = (label, value, delta) =>
    h('div', { class: 'tile' }, h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), delta ? h('div', { class: 'delta' }, delta) : null);

  const chartHost = h('div', { class: 'chart-card' });
  const tableHost = h('div', { class: 'data-table', hidden: true });
  const rangeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': '기간' });
  const tableBtn = h('button', { class: 'btn small', type: 'button' }, '표로 보기');

  dlg.replaceChildren(
    h('div', { class: 'detail-head' },
      iconImg(i, `icon lg qb${i.q}`),
      h('div', {},
        h('h2', { id: 'detail-title', class: `q${i.q}` }, displayName(i)),
        h('div', { class: 'tagline' },
          ...i.tags.map((t) => h('span', { class: 'badge' }, st.meta.tags[t] ?? t)),
          i.sub ? h('span', { class: 'badge' }, i.sub) : null,
          h('span', { class: 'badge' }, `#${i.id}`))),
      h('div', { class: 'spacer' }),
      favBtn,
      link ? h('a', { class: 'btn', href: link, target: '_blank', rel: 'noopener' }, '와우헤드 ↗') : null,
      h('button', { class: 'btn ghost close', type: 'button', 'aria-label': '닫기', onclick: () => dlg.close() }, '×')),
    h('div', { class: 'detail-body' },
      h('div', { class: 'tiles' },
        tile('시세', money(i.mkt), h('span', {}, '24시간 ', pct(i.chg24))),
        tile('최저가', money(i.min), i.ref ? h('span', {}, '기준가 ', moneyText(i.ref)) : null),
        tile('7일 변화', pct(i.chg7), h('span', {}, '추세 ', pct(i.trend, '/일'))),
        tile('하루 판매(추정)', `${fmtNum(i.soldDay, 1)}개`, `24시간 ${fmtNum(i.sold24)}개`),
        tile('매물', `${fmtNum(i.qty)}개`, `${fmtNum(i.n)}건 등록`)),
      h('div', { class: 'tip' },
        h('div', { class: 'tip-title' }, icon('scroll'), '거래 조언'),
        h('ul', {}, ...adviceFor(i).map((t) => h('li', {}, t)))),
      h('div', { class: 'chart-toolbar' }, rangeSeg, tableBtn),
      chartHost,
      tableHost)
  );
  if (!dlg.open) dlg.showModal();

  const hist = await getHistory(i.id);
  let range = hist.d.length >= 5 ? 'd' : 'h';
  let showTable = false;

  const draw = () => {
    const pts = range === 'h' ? hist.h : hist.d;
    const xs = pts.map((p) => (range === 'h' ? p[0] * HOUR : p[0] * 24 * HOUR - 9 * HOUR));
    rangeSeg.replaceChildren(
      ...[['h', '최근 72시간 (시간별)'], ['d', '최근 60일 (일별)']].map(([k, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(range === k), onclick: () => { range = k; draw(); } }, label))
    );
    if (pts.length < 2) {
      chartHost.replaceChildren(h('div', { class: 'empty' }, '아직 그래프를 그릴 만큼 기록이 없습니다. 다음 수집 이후 다시 확인해 주세요.'));
      tableHost.replaceChildren();
      return;
    }
    const legend = h('div', { class: 'legend' },
      ...[['시세', 'var(--series-1)', false], ['최저가', 'var(--series-2)', false], ['추정 판매량', 'var(--series-3)', true], ['매물 수량', 'var(--series-7)', false]].map(
        ([n, c, box]) => h('span', {}, h('span', { class: `key${box ? ' box' : ''}`, style: `background:${c}` }), n)));
    const plot = h('div', { style: 'position:relative' });
    chartHost.replaceChildren(legend, plot);
    panelsChart(plot, {
      xs,
      xFormat: (t) => (range === 'h' ? fmtTime(t) : fmtDay(t)),
      xTitle: (t) => (range === 'h' ? fmtTime(t) : `${fmtDay(t)} (일 평균)`),
      label: `${displayName(i)} 시세 차트`,
      panels: [
        {
          title: '가격 (개당)', height: 170, type: 'line', yFormat: (v, axis) => moneyText(v, axis),
          series: [
            { name: '시세', color: 'var(--series-1)', values: pts.map((p) => p[2]) },
            { name: '최저가', color: 'var(--series-2)', values: pts.map((p) => p[1]) },
          ],
        },
        {
          title: range === 'h' ? '추정 판매량 (시간당)' : '추정 판매량 (하루)', height: 80, type: 'bar',
          yFormat: (v) => `${fmtNum(v)}개`,
          series: [{ name: '추정 판매량', color: 'var(--series-3)', values: pts.map((p) => p[4]) }],
        },
        {
          title: range === 'h' ? '매물 수량' : '매물 수량 (하루 평균)', height: 70, type: 'line', zero: true,
          yFormat: (v) => `${fmtNum(v)}개`,
          series: [{ name: '매물 수량', color: 'var(--series-7)', values: pts.map((p) => p[3]) }],
        },
      ],
    });
    tableHost.hidden = !showTable;
    tableBtn.textContent = showTable ? '표 숨기기' : '표로 보기';
    if (showTable) {
      tableHost.replaceChildren(
        h('div', { class: 'table-wrap' },
          h('table', { class: 'grid' },
            h('thead', {}, h('tr', {}, ...['시각', '최저가', '시세', '매물 수량', '추정 판매'].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', {},
              [...pts].reverse().map((p, k) =>
                h('tr', {},
                  h('td', {}, range === 'h' ? fmtTime(xs[xs.length - 1 - k]) : fmtDay(xs[xs.length - 1 - k])),
                  h('td', {}, money(p[1])), h('td', {}, money(p[2])), h('td', {}, fmtNum(p[3])), h('td', {}, fmtNum(p[4]))))))))
      ;
    }
  };
  tableBtn.onclick = () => { showTable = !showTable; draw(); };
  dlg._redraw = draw;
  draw();
}

// ───────────────────────── 제작 계산기 ─────────────────────────

const priceOf = (id) => {
  const i = st.byId.get(id);
  return i?.mkt ?? i?.min ?? null;
};

function evalRecipe(r) {
  let cost = r.extra || 0;
  const missing = [];
  for (const g of r.reagents) {
    const p = priceOf(g.id);
    if (p == null) missing.push(g);
    else cost += p * g.qty;
  }
  const pp = priceOf(r.product.id);
  const revenue = pp == null ? null : pp * r.product.qty * (1 - st.house.cut);
  const profit = missing.length || revenue == null ? null : revenue - cost;
  return { cost, revenue, profit, margin: profit != null && cost > 0 ? profit / cost : null, missing, product: st.byId.get(r.product.id) };
}

function itemLabel(id, fallback) {
  const i = st.byId.get(id);
  return i ? displayName(i) : fallback ?? `아이템 #${id}`;
}

function renderCraft() {
  const host = $('#view');
  const all = [...st.baseRecipes.map((r) => ({ ...r, custom: false })), ...st.customRecipes.map((r, idx) => ({ ...r, custom: true, idx }))];
  const filtered = all.filter((r) => {
    if (st.tag === 'all' || st.tag === 'prof' || st.tag === 'fav') return true;
    return r.profession === st.tag || st.byId.get(r.product.id)?.tags.includes(st.tag);
  });
  const rows = filtered.map((r) => ({ r, e: evalRecipe(r) }));
  rows.sort((a, b) => (b.e.profit ?? -Infinity) - (a.e.profit ?? -Infinity));

  const table = h('div', { class: 'table-wrap' },
    h('table', { class: 'grid' },
      h('thead', {}, h('tr', {}, ...['레시피', '재료 (개당 시세)', '재료비', '판매 수령액', '이익', '이익률', '제작품 하루 판매', ''].map((t, k) => h('th', { scope: 'col', class: k === 1 ? 'left' : null }, t)))),
      h('tbody', {},
        rows.map(({ r, e }) =>
          h('tr', { tabindex: e.product ? 0 : null, onclick: () => e.product && openDetail(e.product) },
            h('td', {},
              h('div', { class: 'item-cell' },
                iconImg(e.product, `icon qb${e.product?.q ?? 1}`),
                h('div', {},
                  h('span', { class: `item-name q${e.product?.q ?? 1}` }, `${itemLabel(r.product.id, r.product.name)}${r.product.qty > 1 ? ` ×${r.product.qty}` : ''}`),
                  h('span', { class: 'item-meta' }, [st.meta.tags[r.profession], r.note, r.custom ? '내 레시피' : null].filter(Boolean).join(' · ') || ' ')))),
            h('td', { class: 'reagents-cell' },
              h('div', { class: 'reagents' },
                r.reagents.map((g) => {
                  const p = priceOf(g.id);
                  return h('div', {}, `${itemLabel(g.id, g.name)} ×${g.qty} `, p == null ? h('span', { class: 'badge warn' }, '매물 없음') : `(${moneyText(p)})`);
                }),
                r.extra ? h('div', {}, `추가 비용 ${moneyText(r.extra)}`) : null)),
            h('td', {}, e.missing.length ? h('span', { class: 'muted' }, '—') : money(e.cost)),
            h('td', {}, e.revenue == null ? h('span', { class: 'badge warn' }, '매물 없음') : money(e.revenue)),
            h('td', {}, e.profit == null ? h('span', { class: 'muted' }, '계산 불가') : h('span', { class: `pct ${e.profit >= 0 ? 'up' : 'down'}` }, e.profit < 0 ? '−' : '+', money(Math.abs(e.profit)))),
            h('td', {}, e.margin == null ? '—' : pct(e.margin)),
            h('td', {}, e.product ? `${fmtNum(e.product.soldDay, 1)}개` : '—'),
            h('td', {},
              r.custom
                ? h('button', {
                    class: 'btn small', type: 'button',
                    onclick: (ev) => {
                      ev.stopPropagation();
                      st.customRecipes.splice(r.idx, 1);
                      localStorage.setItem(LS.recipes, JSON.stringify(st.customRecipes));
                      render();
                    },
                  }, '삭제')
                : null))))));

  host.replaceChildren(
    h('div', { class: 'craft-head' },
      h('span', { class: 'muted' }, `판매 수령액 = 제작품 시세 × (1 − 수수료 ${Math.round(st.house.cut * 100)}%). 재료는 경매장 시세로 산다고 가정합니다. 직접 캔 재료라면 재료비만큼이 그 재료를 파는 대신 얻는 가치입니다.`),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { form.hidden = !form.hidden; } }, '+ 레시피 추가')),
    (form = recipeForm()),
    rows.length ? table : h('div', { class: 'table-wrap' }, h('div', { class: 'empty' }, '이 전문기술의 레시피가 없습니다. 레시피를 추가해 보세요.'))
  );
}
let form;

function recipeForm() {
  const listId = 'item-options';
  const datalist = h('datalist', { id: listId },
    sortList(st.items, ['name', 1]).map((i) => h('option', { value: `${displayName(i)} (#${i.id})` })));
  const parseId = (v) => Number(/#(\d+)\)?\s*$/.exec(v)?.[1] ?? (/^\d+$/.test(v.trim()) ? v.trim() : NaN));

  const name = h('input', { type: 'text', placeholder: '비워두면 제작품 이름 사용' });
  const product = h('input', { type: 'text', list: listId, placeholder: '아이템 이름으로 검색' });
  const productQty = h('input', { type: 'number', min: 1, value: 1 });
  const extra = h('input', { type: 'number', min: 0, step: 0.01, value: 0 });
  const reagentsBox = h('div', {});
  const addReagent = () =>
    reagentsBox.append(
      h('div', { class: 'form-row' },
        h('label', {}, '재료'),
        h('input', { type: 'text', list: listId, placeholder: '재료 검색', class: 'r-item' }),
        h('input', { type: 'number', min: 1, value: 1, class: 'r-qty', 'aria-label': '수량' }),
        h('button', { class: 'btn small', type: 'button', onclick: (e) => e.target.closest('.form-row').remove() }, '빼기')));
  addReagent();
  const msg = h('p', { class: 'form-hint' }, '경매장에 매물이 있는 아이템만 목록에 나옵니다. 아이템 ID(숫자)를 직접 넣어도 됩니다.');

  const save = () => {
    const pid = parseId(product.value);
    const reagents = [...reagentsBox.querySelectorAll('.form-row')]
      .map((row) => ({ id: parseId(row.querySelector('.r-item').value), qty: Number(row.querySelector('.r-qty').value) || 1 }))
      .filter((g) => g.id);
    if (!pid || !reagents.length) {
      msg.textContent = '제작품과 재료를 1개 이상 목록에서 골라 주세요.';
      return;
    }
    const p = st.byId.get(pid);
    st.customRecipes.push({
      name: name.value.trim() || itemLabel(pid),
      profession: p?.tags?.[0] ?? 'other',
      product: { id: pid, qty: Number(productQty.value) || 1, name: itemLabel(pid) },
      reagents: reagents.map((g) => ({ ...g, name: itemLabel(g.id) })),
      extra: Math.round((Number(extra.value) || 0) * 10000),
    });
    localStorage.setItem(LS.recipes, JSON.stringify(st.customRecipes));
    render();
  };

  return h('div', { class: 'form-card', hidden: true },
    h('h3', {}, '내 레시피 추가 (이 브라우저에 저장)'),
    datalist,
    h('div', { class: 'form-row' }, h('label', {}, '이름'), name),
    h('div', { class: 'form-row' }, h('label', {}, '제작품'), product, productQty),
    reagentsBox,
    h('div', { class: 'form-row' },
      h('button', { class: 'btn small', type: 'button', onclick: addReagent }, '+ 재료 추가'),
      h('label', { style: 'margin-left:12px' }, '추가 비용(골드)'), extra),
    h('div', { class: 'form-row' }, h('button', { class: 'btn primary', type: 'button', onclick: save }, '저장')),
    msg);
}

// ───────────────────────── 주소(해시) 동기화 ─────────────────────────

function syncHash() {
  const p = new URLSearchParams({ h: st.house.id, t: st.tab });
  if (st.tag !== 'prof') p.set('g', st.tag);
  history.replaceState(null, '', `#${p}`);
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  return { house: Number(p.get('h')) || null, tab: p.get('t'), tag: p.get('g') };
}

// ───────────────────────── 시작 ─────────────────────────

async function loadHouse(id) {
  st.house = st.meta.houses.find((x) => x.id === id) ?? st.meta.houses[0];
  localStorage.setItem(LS.house, st.house.id);
  st.summary = await fetchJSON(`${DATA}/houses/${st.house.id}/summary.json?v=${st.house.lastTs}`);
  st.items = st.summary.items;
  st.byId = new Map(st.items.map((i) => [i.id, i]));
  st.histCache.clear();
  st.limit = PAGE;
  renderHouseSelect();
  renderFreshness();
  renderBanner();
  renderTicker();
  render();
  document.body.classList.add('ready');
}

function showSetup(err) {
  $('main').replaceChildren(
    h('div', { class: 'setup' },
      h('h2', {}, '아직 수집된 데이터가 없습니다'),
      h('p', {}, 'GitHub Actions가 처음 실행되면 자동으로 채워집니다. 설정 방법은 저장소의 README를 참고하세요.'),
      h('ol', {},
        h('li', {}, 'develop.battle.net에서 API 클라이언트를 만들고 Client ID / Secret을 발급받습니다.'),
        h('li', {}, '저장소 Settings → Secrets and variables → Actions에 BLIZZARD_CLIENT_ID, BLIZZARD_CLIENT_SECRET을 등록합니다.'),
        h('li', {}, 'Settings → Pages에서 Source를 "GitHub Actions"로 바꿉니다.'),
        h('li', {}, 'Actions 탭에서 "경매장 수집" 워크플로를 한 번 수동 실행(Run workflow)합니다.')),
      h('p', { class: 'muted' }, `(${err.message})`))
  );
  document.body.classList.add('ready');
}

async function init() {
  try {
    st.meta = await fetchJSON(`${DATA}/houses.json?v=${Math.floor(Date.now() / 300000)}`);
    if (!st.meta.houses?.length) throw new Error('매물이 있는 경매장이 아직 없습니다');
  } catch (err) {
    showSetup(err);
    return;
  }
  try {
    st.baseRecipes = (await fetchJSON('recipes.json')).recipes ?? [];
  } catch {
    st.baseRecipes = [];
  }

  const hs = readHash();
  if (hs.tab && VIEWS[hs.tab]) st.tab = hs.tab;
  if (hs.tag) st.tag = hs.tag;

  $('#house').addEventListener('change', (e) => loadHouse(Number(e.target.value)));
  $('#search').addEventListener('input', (e) => { st.q = e.target.value; st.limit = PAGE; render(); });
  const liquid = $('#liquid');
  liquid.checked = st.liquid;
  liquid.addEventListener('change', () => {
    st.liquid = liquid.checked;
    localStorage.setItem(LS.liquid, st.liquid ? '1' : '0');
    render();
  });
  const dlg = $('#detail');
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  let t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => dlg.open && dlg._redraw?.(), 150);
  });
  setInterval(() => st.summary && renderFreshness(), 60_000);

  await loadHouse(hs.house ?? (Number(localStorage.getItem(LS.house)) || st.meta.houses[0].id));
}

init();
