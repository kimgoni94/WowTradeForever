#!/usr/bin/env node
// 와우 포에버 경매장 수집기
//
//   node collector/collect.js                 실제 블리자드 API에서 수집 (BLIZZARD_CLIENT_ID/SECRET 필요)
//   node collector/collect.js --mock          가짜 시장을 시뮬레이션해 data-sample/ 에 샘플 데이터 생성
//   node collector/collect.js --data <dir>    데이터 폴더 지정 (기본: data)

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { BlizzardClient } from './blizzard.js';
import { ensureItems, retag } from './items.js';
import { TAGS } from './professions.js';
import * as S from './stats.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FACTION_KO = { alliance: '얼라이언스', horde: '호드', neutral: '검은바다(중립)' };

// ───────────────────────── 파일 유틸 ─────────────────────────

export function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw new Error(`${file} 읽기 실패: ${err.message}`);
  }
}

function writeJSON(file, data, pretty = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, pretty ? 2 : 0));
}

function readGz(file) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
}

function writeGz(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(data)));
}

const locName = (n) => (typeof n === 'string' ? n : n?.ko_KR || n?.en_US || null);
const idFromHref = (href, word) => Number(new RegExp(`/${word}/(\\d+)`).exec(href ?? '')?.[1]) || null;

// ───────────────────────── 경매장 찾기 ─────────────────────────

async function discoverRulesets(client, cfg, ns) {
  if (cfg.rulesets?.length) return cfg.rulesets;
  let r;
  try {
    r = await client.get('/data/wow/ruleset/index', { namespace: ns, params: { locale: cfg.locale } });
  } catch (err) {
    if (err.status === 403 || err.status === 404) {
      err.message += `\n→ '${ns}' 네임스페이스를 쓸 수 없습니다. config.json의 region(현재 "${cfg.region}")이 맞는지, 와우 포에버 API가 이 지역에 열려 있는지 확인하세요 (us/eu/kr/tw).`;
    }
    throw err;
  }
  // 응답 구조가 공식 문서화되지 않아 "id 또는 key.href를 가진 배열"을 찾아 씁니다.
  const arr = Object.values(r.data ?? {}).find((v) => Array.isArray(v) && v.length && (v[0].id != null || v[0].key));
  const ids = (arr ?? []).map((x) => x.id ?? idFromHref(x.key?.href, 'ruleset')).filter(Boolean);
  if (!ids.length) throw new Error('ruleset 목록을 찾지 못했습니다. config.json의 "rulesets"에 직접 ID(예: [1, 2])를 넣어보세요.');
  return ids;
}

async function houseIndex(client, rs, ns, locale) {
  // 커뮤니티 보고가 엇갈려 두 경로를 모두 시도합니다.
  for (const p of [`/data/wow/ruleset/${rs}/auctions/index`, `/data/wow/ruleset/${rs}/auctions/`]) {
    const r = await client.get(p, { namespace: ns, params: { locale }, allow404: true });
    if (r.status === 200 && Array.isArray(r.data?.auctions)) {
      return r.data.auctions
        .map((a) => ({ id: a.id ?? idFromHref(a.key?.href, 'auctions'), name: locName(a.name), href: a.key?.href }))
        .filter((a) => a.id);
    }
  }
  return null;
}

async function discoverHouses(client, cfg, ns, log) {
  const rulesets = await discoverRulesets(client, cfg, ns);
  const found = new Map();
  for (const rs of rulesets) {
    const list = await houseIndex(client, rs, ns, cfg.locale);
    if (!list) {
      log(`  ruleset ${rs}: 경매장 목록 없음`);
      continue;
    }
    // 모든 ruleset이 같은 경매장 목록을 돌려준다는 보고가 있어 경매장 ID로 중복 제거
    for (const h of list) {
      if (!found.has(h.id)) found.set(h.id, { ...h, ruleset: rs, path: `/data/wow/ruleset/${rs}/auctions/${h.id}` });
    }
  }
  let houses = [...found.values()].sort((a, b) => a.id - b.id);
  if (cfg.houses?.length) houses = houses.filter((h) => cfg.houses.includes(h.id));
  if (!houses.length) throw new Error('추적할 경매장이 없습니다. config.json의 "houses" 설정을 확인하세요.');
  return houses;
}

function houseLabel(cfg, id, apiName) {
  const m = cfg.houseLabels?.[id];
  if (!m) return { label: apiName ?? `경매장 ${id}`, mode: null, faction: null };
  return { label: `${m.mode} · ${FACTION_KO[m.faction] ?? m.faction}`, mode: m.mode, faction: m.faction };
}

// ───────────────────────── 메인 수집 ─────────────────────────

export async function collect({ client, cfg, dataDir, now = Date.now(), log = console.log, sample = false }) {
  const stateDir = path.join(dataDir, 'state');
  const pubDir = path.join(dataDir, 'public');
  const meta = readJSON(path.join(stateDir, 'meta.json'), { houses: {} });
  const items = readJSON(path.join(stateDir, 'items.json'), {});
  const ns = cfg.dynamicNamespace.replace('{region}', cfg.region);

  // 1) 경매장 목록
  const houses = await discoverHouses(client, cfg, ns, log);

  // config.houses에서 뺀 경매장의 기록은 정리 (목록을 직접 지정했을 때만 — API 일시 오류로 지우지 않도록)
  let pruned = false;
  if (cfg.houses?.length) {
    const keep = new Set(cfg.houses.map(String));
    for (const [id, hm] of Object.entries(meta.houses)) {
      if (keep.has(id)) continue;
      if (hm.lastTs) log(`- [${id}] 추적 대상에서 빠져 기록을 정리했습니다`);
      delete meta.houses[id];
      fs.rmSync(path.join(pubDir, 'houses', id), { recursive: true, force: true });
      fs.rmSync(path.join(stateDir, 'prev', `${id}.json.gz`), { force: true });
      pruned = true;
    }
  }

  // 2) 스냅샷 받기
  const updates = [];
  for (const h of houses) {
    const hm = (meta.houses[h.id] ??= {});
    hm.name = h.name;
    hm.ruleset = h.ruleset;
    const tag = `[${h.id}] ${houseLabel(cfg, h.id, h.name).label}`;

    let main = await client.get(h.path, { namespace: ns, ifModifiedSince: hm.lastModified, allow404: true });
    if (main.status === 404 && h.href) {
      const alt = new URL(h.href).pathname;
      if (alt !== h.path) main = await client.get(alt, { namespace: ns, ifModifiedSince: hm.lastModified, allow404: true });
    }
    if (main.status === 404) {
      log(`- ${tag}: 404 (건너뜀)`);
      continue;
    }
    if (main.status === 304 || (main.lastModified && main.lastModified === hm.lastModified)) {
      log(`- ${tag}: 변경 없음`);
      continue;
    }
    const comm = await client.get(`${h.path}/commodities`, { namespace: ns, allow404: true });
    const cur = S.compactAuctions(main.data?.auctions ?? [], comm.data?.auctions ?? [], cfg.buyoutIsTotal);
    const snapTs = Date.parse(main.lastModified ?? '') || now;
    hm.lastModified = main.lastModified ?? null;
    hm.empty = cur.size === 0;
    if (hm.empty) {
      log(`- ${tag}: 매물 없음`);
      continue;
    }
    log(`- ${tag}: 경매 ${cur.size.toLocaleString()}건 (${new Date(snapTs).toISOString()})`);
    updates.push({ house: h, hm, cur, snapTs });
  }

  // 3) 아이템 정보 채우기
  if (updates.length) {
    const ids = new Set();
    for (const u of updates) for (const [itemId] of u.cur.values()) ids.add(itemId);
    const r = await ensureItems(client, items, ids, cfg, now, log);
    if (r.missing) log(`  └ 이름을 찾지 못한 아이템 ${r.missing}개 (나중에 다시 시도)`);
  }
  retag(items);

  // 4) 경매장별 기록/요약
  let changed = pruned;
  for (const u of updates) {
    if (processHouse(u, { cfg, items, stateDir, pubDir, now, log })) changed = true;
  }

  // 5) 경매장 목록 + 상태 저장
  const houseList = Object.entries(meta.houses)
    .filter(([, hm]) => hm.lastTs && !hm.empty)
    .map(([id, hm]) => {
      const l = houseLabel(cfg, id, hm.name);
      return {
        id: Number(id),
        name: hm.name,
        ...l,
        cut: l.faction === 'neutral' ? 0.15 : 0.05,
        lastTs: hm.lastTs,
        trackingSince: hm.firstH * S.HOUR,
        auctions: hm.auctions,
        items: hm.items,
      };
    })
    .sort((a, b) => b.auctions - a.auctions);

  writeJSON(path.join(pubDir, 'houses.json'), {
    region: cfg.region,
    sample,
    generatedAt: now,
    shards: cfg.historyShards,
    iconBase: `https://render.worldofwarcraft.com/${cfg.region}/icons/56/`,
    itemLink: cfg.itemLinkTemplate ?? null,
    tags: TAGS,
    houses: houseList,
  });
  writeJSON(path.join(stateDir, 'meta.json'), meta, true);
  writeJSON(path.join(stateDir, 'items.json'), items);

  return { changed, houses: houseList.length, requests: client.requestCount };
}

function processHouse({ house, hm, cur, snapTs }, { cfg, items, stateDir, pubDir, now, log }) {
  const prevFile = path.join(stateDir, 'prev', `${house.id}.json.gz`);
  const prev = readGz(prevFile);
  let sold = new Map();
  let salesNote = null;

  if (prev) {
    if (snapTs <= prev.ts) {
      log(`  [${house.id}] 이전보다 오래된 스냅샷 — 건너뜀`);
      return false;
    }
    const prevMap = new Map(prev.list.map(([k, ...rest]) => [k, rest]));
    // API가 일부만 돌려준 것으로 보이면 이번 스냅샷 전체를 버림
    if (prevMap.size > 1000 && cur.size < prevMap.size * 0.3) {
      log(`  [${house.id}] 경매 수 급감(${prevMap.size} → ${cur.size}) — 불완전한 응답으로 보고 건너뜀`);
      return false;
    }
    const gapH = (snapTs - prev.ts) / S.HOUR;
    if (gapH > cfg.maxSnapshotGapHours) salesNote = `직전 스냅샷과 ${gapH.toFixed(1)}시간 차이 — 이번 회차 판매량 추정 생략`;
    else sold = S.estimateSales(prevMap, cur);
  }

  const agg = S.aggregate(cur);
  const nowH = S.hourIndex(snapTs);
  hm.firstH ??= nowH;

  const hist = new S.HouseHistory(path.join(pubDir, 'houses', String(house.id), 'hist'), cfg.historyShards).load();
  for (const id of new Set([...agg.keys(), ...sold.keys()])) hist.record(id, nowH, agg.get(id), sold.get(id));
  hist.prune(nowH, cfg.retention);
  hist.save();

  const list = [];
  for (const [id, e] of hist.entries()) {
    const c = agg.get(id);
    const m = S.itemMetrics(e, c, nowH, hm.firstH);
    if (!c && !(m.sold24 > 0)) continue;
    const info = items[id] ?? {};
    list.push({
      id,
      name: info.name ?? null,
      q: info.q ?? 1,
      icon: info.icon ?? null,
      tags: info.tags ?? ['other'],
      sub: info.subName ?? info.clsName ?? null,
      sell: info.sell ?? null,
      ...m,
    });
  }

  writeJSON(path.join(pubDir, 'houses', String(house.id), 'summary.json'), {
    house: house.id,
    snapshotAt: snapTs,
    generatedAt: now,
    trackingSince: hm.firstH * S.HOUR,
    auctions: cur.size,
    salesNote,
    items: list,
  });

  writeGz(prevFile, { ts: snapTs, list: [...cur].map(([k, v]) => [k, ...v]) });
  hm.lastTs = snapTs;
  hm.auctions = cur.size;
  hm.items = agg.size;
  return true;
}

// ───────────────────────── CLI ─────────────────────────

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
}

async function main() {
  const cfg = readJSON(path.join(ROOT, 'config.json'));
  const started = Date.now();

  if (process.argv.includes('--mock')) {
    const { runMock } = await import('./mock.js');
    const dataDir = path.resolve(arg('--data', path.join(ROOT, 'data-sample')));
    await runMock({ cfg, dataDir, hours: Number(arg('--hours', 240)), collect });
    return;
  }

  const dataDir = path.resolve(arg('--data', process.env.DATA_DIR || path.join(ROOT, 'data')));
  const client = new BlizzardClient({
    region: cfg.region,
    locale: cfg.locale,
    clientId: process.env.BLIZZARD_CLIENT_ID,
    clientSecret: process.env.BLIZZARD_CLIENT_SECRET,
  });

  console.log(`와우 포에버 경매장 수집 시작 (region=${cfg.region}, data=${dataDir})`);
  const lines = [];
  const log = (s) => {
    console.log(s);
    lines.push(s.trim());
  };
  const res = await collect({ client, cfg, dataDir, log });
  const done = `완료: 변경=${res.changed ? '있음' : '없음'}, 경매장 ${res.houses}곳, API 요청 ${res.requests}회, ${((Date.now() - started) / 1000).toFixed(1)}초`;
  console.log(done);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${res.changed}\n`);
  // 실행 요약(Annotations)에 결과 표시 — 로그인 없이도 보임
  if (process.env.GITHUB_ACTIONS) {
    console.log(`::notice title=경매장 수집 결과::${[...lines.slice(0, 25), done].join('%0A')}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(`오류: ${err.message}`);
    // GitHub Actions 실행 요약(Annotations)에 오류를 표시 — 로그인 없이도 보임
    if (process.env.GITHUB_ACTIONS) {
      const msg = String(err.message).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
      console.log(`::error title=경매장 수집 실패::${msg}`);
    }
    process.exit(1);
  });
}
