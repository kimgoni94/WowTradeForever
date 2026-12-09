// 경매 스냅샷 집계, 판매량 추정, 시세 기록, 트렌드 지표 계산
//
// 시세 기록 포인트 형식 (시간별/일별 동일):  [시각, 최저가, 시세, 수량, 추정판매량]
//   - 시간별: 시각 = UTC 기준 epoch 시간 인덱스 (ms / 3600000)
//   - 일별  : 시각 = 한국시간(KST) 기준 epoch 일 인덱스
//   - 가격 단위는 구리(1골드 = 10000구리)

import fs from 'node:fs';
import path from 'node:path';

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;
const KST_OFFSET_H = 9;

export const hourIndex = (ts) => Math.floor(ts / HOUR);
export const dayOfHour = (h) => Math.floor((h + KST_OFFSET_H) / 24);

const TL = { SHORT: 0, MEDIUM: 1, LONG: 2, VERY_LONG: 3 };
const P = { T: 0, MIN: 1, MKT: 2, QTY: 3, SOLD: 4 };

// ───────────────────────── 스냅샷 집계 ─────────────────────────

/** API 경매 목록 → Map(경매ID → [아이템ID, 수량, 개당가격|null, 남은시간코드]) */
export function compactAuctions(regular = [], commodities = [], buyoutIsTotal = true) {
  const out = new Map();
  const add = (a, key) => {
    const itemId = a?.item?.id;
    if (!itemId || a.id == null) return;
    const qty = a.quantity ?? 1;
    let unit = null;
    if (a.unit_price != null) unit = a.unit_price;
    else if (a.buyout != null && a.buyout > 0) unit = buyoutIsTotal ? a.buyout / qty : a.buyout;
    out.set(key, [itemId, qty, unit == null ? null : Math.round(unit), TL[a.time_left] ?? -1]);
  };
  for (const a of regular) add(a, String(a.id));
  for (const a of commodities) add(a, `c${a.id}`);
  return out;
}

/**
 * 아이템별 현재 시세
 *  - min: 즉시구매 최저 개당가
 *  - mkt: 시세(가장 싼 15% 물량의 가중평균) — 미끼 매물 하나에 휘둘리지 않도록
 */
export function aggregate(cur) {
  const by = new Map();
  for (const [itemId, qty, unit] of cur.values()) {
    let s = by.get(itemId);
    if (!s) by.set(itemId, (s = { qty: 0, n: 0, prices: [] }));
    s.qty += qty;
    s.n++;
    if (unit != null) s.prices.push([unit, qty]);
  }
  const out = new Map();
  for (const [itemId, s] of by) {
    s.prices.sort((a, b) => a[0] - b[0]);
    const pricedQty = s.prices.reduce((t, p) => t + p[1], 0);
    const target = Math.max(1, Math.ceil(pricedQty * 0.15));
    let acc = 0;
    let tot = 0;
    for (const [u, q] of s.prices) {
      const take = Math.min(q, target - acc);
      tot += u * take;
      acc += take;
      if (acc >= target) break;
    }
    out.set(itemId, {
      min: s.prices.length ? s.prices[0][0] : null,
      mkt: acc ? Math.round(tot / acc) : null,
      qty: s.qty,
      n: s.n,
    });
  }
  return out;
}

/**
 * 판매량 추정: 이전 스냅샷에 있던 경매가 사라졌고, 곧 만료될 상태(SHORT)가 아니었다면 팔린 것으로 봅니다.
 * 같은 경매의 수량이 줄었다면(일괄 거래품) 줄어든 만큼 팔린 것으로 봅니다.
 * ※ 판매자가 직접 취소한 경매도 '판매'로 잡히므로 추정치입니다.
 */
export function estimateSales(prevMap, curMap) {
  const sold = new Map();
  for (const [key, [itemId, qty, , tl]] of prevMap) {
    const c = curMap.get(key);
    let units = 0;
    if (!c) {
      if (tl !== TL.SHORT) units = qty;
    } else if (c[1] < qty) {
      units = qty - c[1];
    }
    if (units > 0) sold.set(itemId, (sold.get(itemId) || 0) + units);
  }
  return sold;
}

// ───────────────────────── 시세 기록(샤드 파일) ─────────────────────────

export class HouseHistory {
  constructor(dir, shardCount) {
    this.dir = dir;
    this.shardCount = shardCount;
    this.shards = Array.from({ length: shardCount }, () => ({}));
  }

  load() {
    for (let i = 0; i < this.shardCount; i++) {
      const f = path.join(this.dir, `${i}.json`);
      if (fs.existsSync(f)) this.shards[i] = JSON.parse(fs.readFileSync(f, 'utf8')).items ?? {};
    }
    return this;
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    for (let i = 0; i < this.shardCount; i++) {
      fs.writeFileSync(path.join(this.dir, `${i}.json`), JSON.stringify({ v: 1, items: this.shards[i] }));
    }
  }

  entry(itemId, create = false) {
    const shard = this.shards[Number(itemId) % this.shardCount];
    if (!shard[itemId] && create) shard[itemId] = { h: [], d: [] };
    return shard[itemId];
  }

  *entries() {
    for (const shard of this.shards) for (const [id, e] of Object.entries(shard)) yield [Number(id), e, shard];
  }

  /** 이번 스냅샷의 포인트 기록 + 일별 집계 갱신 */
  record(itemId, h, stat, sold) {
    const e = this.entry(itemId, true);
    const point = [h, stat?.min ?? null, stat?.mkt ?? null, stat?.qty ?? 0, sold ?? 0];
    const last = e.h[e.h.length - 1];
    if (last && last[P.T] === h) {
      point[P.SOLD] += last[P.SOLD];
      e.h[e.h.length - 1] = point;
    } else if (!last || last[P.T] < h) {
      e.h.push(point);
    } else {
      return; // 과거 시각 데이터는 무시
    }
    rebuildDay(e, dayOfHour(h));
  }

  prune(nowH, retention) {
    const minH = nowH - retention.hourlyHours;
    const minD = dayOfHour(nowH) - retention.dailyDays;
    const dropBefore = nowH - retention.dropItemAfterDays * 24;
    for (const [id, e, shard] of this.entries()) {
      e.h = e.h.filter((p) => p[P.T] > minH);
      e.d = e.d.filter((p) => p[P.T] > minD);
      const lastH = e.h.length ? e.h[e.h.length - 1][P.T] : -Infinity;
      const lastD = e.d.length ? e.d[e.d.length - 1][P.T] * 24 : -Infinity;
      if (Math.max(lastH, lastD) < dropBefore) delete shard[id];
    }
  }
}

function rebuildDay(e, day) {
  const pts = e.h.filter((p) => dayOfHour(p[P.T]) === day);
  if (!pts.length) return;
  const mkts = pts.map((p) => p[P.MKT]).filter((v) => v != null);
  const mins = pts.map((p) => p[P.MIN]).filter((v) => v != null);
  const point = [
    day,
    mins.length ? Math.min(...mins) : null,
    mkts.length ? Math.round(mean(mkts)) : null,
    Math.round(mean(pts.map((p) => p[P.QTY]))),
    pts.reduce((t, p) => t + p[P.SOLD], 0),
  ];
  const i = e.d.findIndex((p) => p[P.T] === day);
  if (i >= 0) e.d[i] = point;
  else {
    e.d.push(point);
    e.d.sort((a, b) => a[P.T] - b[P.T]);
  }
}

// ───────────────────────── 지표 계산 ─────────────────────────

const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;
function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const r4 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10000) / 10000);

function nearest(points, target, tol) {
  let best = null;
  for (const p of points) {
    if (p[P.MKT] == null) continue;
    const d = Math.abs(p[P.T] - target);
    if (d <= tol && (!best || d < Math.abs(best[P.T] - target))) best = p;
  }
  return best;
}

/** 최소제곱 선형회귀 → { slope, r2 } */
function regress(xy) {
  const n = xy.length;
  const mx = mean(xy.map((p) => p[0]));
  const my = mean(xy.map((p) => p[1]));
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const [x, y] of xy) {
    sxx += (x - mx) ** 2;
    sxy += (x - mx) * (y - my);
    syy += (y - my) ** 2;
  }
  if (n < 2 || sxx === 0) return null;
  return { slope: sxy / sxx, r2: syy === 0 ? 0 : (sxy * sxy) / (sxx * syy) };
}

/**
 * 아이템 하나의 요약 지표
 *  cur: 현재 시세(없으면 지금은 매물 없음), firstH: 이 경매장 추적을 시작한 시각
 */
export function itemMetrics(e, cur, nowH, firstH) {
  const today = dayOfHour(nowH);
  const mkt = cur?.mkt ?? null;

  // 24시간 / 7일 변화율
  const ref24 = nearest(e.h, nowH - 24, 4);
  const ref7 = nearest(e.d, today - 7, 2);
  const chg24 = mkt != null && ref24 ? mkt / ref24[P.MKT] - 1 : null;
  const chg7 = mkt != null && ref7 ? mkt / ref7[P.MKT] - 1 : null;
  const qchg24 = cur && ref24 && ref24[P.QTY] > 0 ? cur.qty / ref24[P.QTY] - 1 : null;

  // 추세: 일별 시세(최근 14일) 로그 회귀. 데이터가 부족하면 시간별로 대체
  let trend = null;
  let r2 = null;
  let tb = null;
  const daily = e.d.filter((p) => p[P.T] > today - 14 && p[P.MKT] != null);
  if (daily.length >= 4) {
    const fit = regress(daily.map((p) => [p[P.T], Math.log(p[P.MKT])]));
    if (fit) [trend, r2, tb] = [Math.exp(fit.slope) - 1, fit.r2, 'd'];
  } else {
    const hourly = e.h.filter((p) => p[P.MKT] != null);
    if (hourly.length >= 12 && hourly[hourly.length - 1][P.T] - hourly[0][P.T] >= 12) {
      const fit = regress(hourly.map((p) => [p[P.T] / 24, Math.log(p[P.MKT])]));
      if (fit) [trend, r2, tb] = [Math.exp(fit.slope) - 1, fit.r2, 'h'];
    }
  }

  // 판매량
  const sold24 = e.h.filter((p) => p[P.T] > nowH - 24).reduce((t, p) => t + p[P.SOLD], 0);
  const soldWeek = e.d.filter((p) => p[P.T] > today - 7).reduce((t, p) => t + p[P.SOLD], 0);
  // 최근 7일 창 = 지난 6일 + 오늘 경과 시간
  const hoursIntoToday = ((nowH + KST_OFFSET_H) % 24) + 1;
  const coveredDays = Math.max(1 / 24, Math.min((nowH - firstH + 1) / 24, 6 + hoursIntoToday / 24));
  const lastPrice = mkt ?? [...e.h].reverse().find((p) => p[P.MKT] != null)?.[P.MKT] ?? null;

  // 기준가(매수 기회 판단용): 최근 7일 일별 시세 중앙값, 부족하면 72시간 시간별 중앙값
  const pastDays = e.d.filter((p) => p[P.T] < today && p[P.T] >= today - 7 && p[P.MKT] != null);
  let ref = null;
  if (pastDays.length >= 3) ref = median(pastDays.map((p) => p[P.MKT]));
  else {
    const hm = e.h.filter((p) => p[P.MKT] != null).map((p) => p[P.MKT]);
    if (hm.length >= 6) ref = median(hm);
  }
  const deal = cur?.min != null && ref ? cur.min / ref - 1 : null;

  // 스파크라인
  let spark;
  let sk;
  if (daily.length >= 3) {
    const byDay = new Map(e.d.map((p) => [p[P.T], p[P.MKT]]));
    spark = Array.from({ length: 14 }, (_, i) => byDay.get(today - 13 + i) ?? null);
    sk = 'd';
  } else {
    spark = Array.from({ length: 24 }, (_, i) => {
      const from = nowH - 48 + i * 2;
      const vals = e.h.filter((p) => p[P.T] > from && p[P.T] <= from + 2 && p[P.MKT] != null).map((p) => p[P.MKT]);
      return vals.length ? Math.round(mean(vals)) : null;
    });
    sk = 'h';
  }

  const seen = [...e.h].reverse().find((p) => p[P.QTY] > 0)?.[P.T] ?? null;

  return {
    min: cur?.min ?? null,
    mkt,
    qty: cur?.qty ?? 0,
    n: cur?.n ?? 0,
    chg24: r4(chg24),
    chg7: r4(chg7),
    qchg24: r4(qchg24),
    trend: r4(trend),
    r2: r4(r2),
    tb,
    sold24,
    soldG24: lastPrice != null ? Math.round(sold24 * lastPrice) : 0,
    soldDay: Math.round((soldWeek / coveredDays) * 10) / 10,
    ref: ref != null ? Math.round(ref) : null,
    deal: r4(deal),
    spark,
    sk,
    seen,
  };
}
