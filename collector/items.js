// 아이템 이름/아이콘/분류 캐시
// 포에버 전용 static 네임스페이스에 없는 아이템이 많아서(커뮤니티 보고 기준 약 40%),
// config.staticNamespaces 순서대로 대체 네임스페이스를 시도합니다.

import { mapPool } from './blizzard.js';
import { classify } from './professions.js';

const QUALITY = { POOR: 0, COMMON: 1, UNCOMMON: 2, RARE: 3, EPIC: 4, LEGENDARY: 5, ARTIFACT: 6, HEIRLOOM: 7 };

function iconSlug(url) {
  if (!url) return null;
  const m = /\/icons\/\d+\/([^/?#]+)\.(?:jpg|png)/i.exec(url);
  return m ? m[1] : url;
}

function parseItem(data) {
  const name = typeof data.name === 'string' ? data.name : data.name?.ko_KR || data.name?.en_US || null;
  return {
    name,
    q: QUALITY[data.quality?.type] ?? 1,
    cls: data.item_class?.id ?? null,
    sub: data.item_subclass?.id ?? null,
    clsName: data.item_class?.name ?? null,
    subName: data.item_subclass?.name ?? null,
    lvl: data.level ?? null,
    sell: data.sell_price ?? null, // 상점 판매가(구리)
  };
}

/**
 * cache: { [id]: { name, q, cls, sub, clsName, subName, lvl, sell, icon, tags, ns, missing, checkedAt } }
 * 없는 아이템만 API로 조회해 캐시에 채웁니다.
 */
export async function ensureItems(client, cache, itemIds, cfg, now, log = console.log) {
  const staticNs = cfg.staticNamespaces.map((n) => n.replace('{region}', cfg.region));
  const retryMs = cfg.itemRetryMissingAfterHours * 3600_000;

  const need = [...itemIds].filter((id) => {
    const c = cache[id];
    if (!c) return true;
    if (c.missing && now - (c.checkedAt ?? 0) > retryMs) return true;
    return false;
  });
  if (need.length === 0) return { fetched: 0, missing: 0 };
  log(`  아이템 정보 조회: ${need.length}개`);

  let missing = 0;
  await mapPool(need, cfg.concurrency, async (id) => {
    for (const ns of staticNs) {
      let res;
      try {
        res = await client.get(`/data/wow/item/${id}`, { namespace: ns, params: { locale: cfg.locale }, allow404: true });
      } catch (err) {
        // 403(지원하지 않는 네임스페이스) 등은 다음 네임스페이스로
        if (err.status === 403 || err.status === 400) continue;
        throw err;
      }
      if (res.status !== 200 || !res.data) continue;

      const info = parseItem(res.data);
      try {
        const media = await client.get(`/data/wow/media/item/${id}`, { namespace: ns, allow404: true });
        const icon = media.data?.assets?.find((a) => a.key === 'icon')?.value;
        info.icon = iconSlug(icon);
      } catch {
        info.icon = null;
      }
      info.tags = classify(id, info);
      info.ns = ns;
      info.checkedAt = now;
      cache[id] = info;
      return;
    }
    missing++;
    cache[id] = { missing: true, checkedAt: now, tags: classify(id, null) };
  });
  return { fetched: need.length, missing };
}

/** 캐시 항목의 태그를 최신 분류 규칙으로 다시 계산 (규칙을 고친 경우 대비) */
export function retag(cache) {
  for (const [id, info] of Object.entries(cache)) info.tags = classify(id, info.missing ? null : info);
}
