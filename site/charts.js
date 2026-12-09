// 의존성 없는 SVG 차트: 표 안의 스파크라인 + 상세 화면의 다중 패널 시계열 차트
// (차트 규칙: 선 2px, 막대 ≤24px·윗모서리 4px 둥글게·2px 간격, 실선 헤어라인 격자, 이중 y축 금지 → 패널 분리)

const NS = 'http://www.w3.org/2000/svg';

function s(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function linePath(points) {
  // points: [x, y|null][] — null에서 선을 끊음
  let d = '';
  let pen = false;
  for (const [x, y] of points) {
    if (y == null) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** 추세 방향: 첫 값 대비 마지막 값 ±2% */
export function direction(values) {
  const v = values.filter((x) => x != null);
  if (v.length < 2) return 'flat';
  const r = v[v.length - 1] / v[0] - 1;
  return r > 0.02 ? 'up' : r < -0.02 ? 'down' : 'flat';
}

export function sparkline(values, { width = 112, height = 30, label = '' } = {}) {
  const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': label });
  const vals = values.filter((v) => v != null);
  if (vals.length < 2) {
    s('line', { x1: 4, x2: width - 4, y1: height / 2, y2: height / 2, stroke: 'var(--grid)', 'stroke-width': 1 }, svg);
    return svg;
  }
  const pad = 5;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || max * 0.05 || 1;
  const x = (i) => pad + (i / (values.length - 1)) * (width - pad * 2);
  const y = (v) => height - pad - ((v - min) / span) * (height - pad * 2);
  const color = `var(--${direction(values)})`;
  s('path', {
    d: linePath(values.map((v, i) => [x(i), v == null ? null : y(v)])),
    fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
  }, svg);
  let li = values.length - 1;
  while (values[li] == null) li--;
  s('circle', { cx: x(li), cy: y(values[li]), r: 4, fill: color, stroke: 'var(--surface-1)', 'stroke-width': 2 }, svg);
  return svg;
}

/** 깔끔한 눈금 간격으로 범위를 넓힌 축: { lo, hi, ticks } */
function niceDomain(min, max, count = 3) {
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((st) => st >= raw) ?? raw;
  const lo = Math.max(0, Math.floor(min / step) * step);
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step * 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks };
}

/**
 * 같은 x축(시간)을 공유하는 패널들을 위아래로 그립니다. 십자선과 툴팁은 모든 패널에 걸쳐 동작합니다.
 * opts = {
 *   xs: number[] (ms),
 *   xFormat(t) → 축 라벨, xTitle(t) → 툴팁 제목,
 *   panels: [{ title, height, type: 'line'|'bar', zero: bool, yFormat(v), series: [{ name, color, values }] }]
 * }
 */
export function panelsChart(host, opts) {
  host.replaceChildren();
  const width = Math.max(320, host.clientWidth || 640);
  const { xs, panels } = opts;
  const m = { l: 68, r: 18, top: 22, gap: 18, bottom: 26 };
  const plotW = width - m.l - m.r;
  const totalH = panels.reduce((t, p) => t + m.top + p.height + m.gap, 0) - m.gap + m.bottom;

  const svg = s('svg', {
    viewBox: `0 0 ${width} ${totalH}`, height: totalH, tabindex: 0, role: 'img',
    'aria-label': opts.label ?? '시세 차트. 좌우 화살표 키로 시점을 이동할 수 있습니다.',
  }, host);

  const t0 = xs[0];
  const t1 = xs[xs.length - 1];
  const xPos = (t) => m.l + (t1 === t0 ? plotW / 2 : ((t - t0) / (t1 - t0)) * plotW);
  const slot = xs.length > 1 ? plotW / xs.length : plotW;
  const barW = Math.max(1, Math.min(24, slot - 2));

  const layouts = [];
  let top = 0;
  for (const p of panels) {
    const y0 = top + m.top;
    const y1 = y0 + p.height;
    const all = p.series.flatMap((se) => se.values.filter((v) => v != null));
    const dataLo = all.length ? Math.min(...all) : 0;
    const dataHi = all.length ? Math.max(...all) : 1;
    // 가격은 0에서 시작하지 않아도 되지만, 판매량·수량은 0 기준
    const { lo, hi, ticks } = niceDomain(p.zero || p.type === 'bar' ? 0 : dataLo, Math.max(dataHi, p.zero || p.type === 'bar' ? 1 : dataHi), 3);
    const yPos = (v) => y1 - ((v - lo) / (hi - lo)) * p.height;

    s('text', { x: m.l, y: y0 - 8, class: 'panel-title' }, svg).textContent = p.title;
    for (const tv of ticks) {
      const yy = yPos(tv);
      s('line', { x1: m.l, x2: width - m.r, y1: yy, y2: yy, stroke: tv === lo ? 'var(--axis)' : 'var(--grid)', 'stroke-width': 1 }, svg);
      const tx = s('text', { x: m.l - 8, y: yy + 4, 'text-anchor': 'end', class: 'axis-text' }, svg);
      tx.textContent = p.yFormat(tv, true);
    }

    for (const se of p.series) {
      if (p.type === 'bar') {
        se.values.forEach((v, i) => {
          if (!v) return;
          const x = xPos(xs[i]);
          const h = Math.max(1, y1 - yPos(v));
          const r = Math.min(4, barW / 2, h);
          const xl = x - barW / 2;
          // 윗모서리만 둥근 막대 (바닥은 직각)
          const d = `M${xl},${y1}V${y1 - h + r}Q${xl},${y1 - h} ${xl + r},${y1 - h}H${xl + barW - r}Q${xl + barW},${y1 - h} ${xl + barW},${y1 - h + r}V${y1}Z`;
          s('path', { d, fill: se.color }, svg);
        });
      } else {
        s('path', {
          d: linePath(se.values.map((v, i) => [xPos(xs[i]), v == null ? null : yPos(v)])),
          fill: 'none', stroke: se.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
        }, svg);
      }
    }
    layouts.push({ p, y0, y1, yPos });
    top = y1 + m.gap;
  }

  // x축 라벨 (마지막 패널 아래)
  const lastY = layouts[layouts.length - 1].y1;
  const tickN = Math.min(6, xs.length);
  for (let k = 0; k < tickN; k++) {
    const i = tickN === 1 ? 0 : Math.round((k / (tickN - 1)) * (xs.length - 1));
    const tx = s('text', {
      x: xPos(xs[i]), y: lastY + 18,
      'text-anchor': k === 0 ? 'start' : k === tickN - 1 ? 'end' : 'middle', class: 'axis-text',
    }, svg);
    tx.textContent = opts.xFormat(xs[i]);
  }

  // ── 십자선 + 툴팁 ──
  const cross = s('line', { y1: layouts[0].y0, y2: lastY, stroke: 'var(--text-secondary)', 'stroke-width': 1, visibility: 'hidden' }, svg);
  const dots = [];
  for (const L of layouts) {
    if (L.p.type !== 'line') continue;
    for (const se of L.p.series) {
      dots.push({ L, se, c: s('circle', { r: 4, fill: se.color, stroke: 'var(--surface-1)', 'stroke-width': 2, visibility: 'hidden' }, svg) });
    }
  }
  const tip = document.createElement('div');
  tip.className = 'chart-tooltip';
  tip.hidden = true;
  host.appendChild(tip);

  let cur = -1;
  function show(i, clientX) {
    cur = i;
    const x = xPos(xs[i]);
    cross.setAttribute('x1', x);
    cross.setAttribute('x2', x);
    cross.setAttribute('visibility', 'visible');
    for (const d of dots) {
      const v = d.se.values[i];
      if (v == null) d.c.setAttribute('visibility', 'hidden');
      else {
        d.c.setAttribute('cx', x);
        d.c.setAttribute('cy', d.L.yPos(v));
        d.c.setAttribute('visibility', 'visible');
      }
    }
    tip.replaceChildren();
    const when = document.createElement('div');
    when.className = 'when';
    when.textContent = opts.xTitle(xs[i]);
    tip.appendChild(when);
    for (const L of layouts) {
      for (const se of L.p.series) {
        const row = document.createElement('div');
        row.className = 'row';
        const name = document.createElement('span');
        name.className = 'name';
        const key = document.createElement('span');
        key.className = 'key';
        key.style.background = se.color;
        if (L.p.type === 'bar') Object.assign(key.style, { height: '8px', width: '8px', borderRadius: '2px' });
        name.append(key, se.name);
        const val = document.createElement('span');
        val.className = 'val';
        const v = se.values[i];
        val.textContent = v == null ? '—' : L.p.yFormat(v, false);
        row.append(name, val);
        tip.appendChild(row);
      }
    }
    tip.hidden = false;
    const hostRect = host.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    const px = clientX != null ? clientX - hostRect.left : (x / width) * svgRect.width + (svgRect.left - hostRect.left);
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(4, px + 14 + tw > hostRect.width ? px - tw - 14 : px + 14), hostRect.width - tw - 4)}px`;
    tip.style.top = `${layouts[0].y0 + 4}px`;
  }
  function hide() {
    cur = -1;
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    for (const d of dots) d.c.setAttribute('visibility', 'hidden');
  }
  function nearest(clientX) {
    const r = svg.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * width;
    let best = 0;
    for (let i = 1; i < xs.length; i++) if (Math.abs(xPos(xs[i]) - x) < Math.abs(xPos(xs[best]) - x)) best = i;
    return best;
  }
  svg.addEventListener('pointermove', (e) => show(nearest(e.clientX), e.clientX));
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const i = cur < 0 ? xs.length - 1 : Math.max(0, Math.min(xs.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1)));
    show(i);
  });
}
