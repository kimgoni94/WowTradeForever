// 샘플 데이터 생성기: 가짜 블리자드 API + 가짜 경매장 시장을 시뮬레이션하고
// 실제 수집 파이프라인(collect)을 시간 단위로 돌려 data-sample/ 을 만듭니다.
// API 키 없이 사이트를 미리 보거나, 계산 로직을 검증하는 용도입니다. (가격은 전부 가상의 값)

import fs from 'node:fs';
import { HOUR, DAY } from './stats.js';

// [id, 이름, class, subclass, 등급, 아이콘, 기준가(구리), 묶음, 시간당 수요, 일간 추세, 이벤트]
const CATALOG = [
  [10620, '토륨 광석', 7, 7, 1, 'inv_ore_thorium_02', 9000, 20, 25, 0.04],
  [12359, '토륨 주괴', 7, 7, 1, 'inv_ingot_thorium', 11000, 20, 15, 0.035],
  [3858, '미스릴 광석', 7, 7, 1, 'inv_ore_mithril_02', 4000, 20, 15, -0.01],
  [3860, '미스릴 주괴', 7, 7, 1, 'inv_ingot_06', 5000, 20, 10, -0.025],
  [2770, '구리 광석', 7, 7, 1, 'inv_ore_copper_01', 1200, 20, 20, 0],
  [2772, '철 광석', 7, 7, 1, 'inv_ore_iron_01', 3500, 20, 8, 0.01],
  [11370, '검은무쇠 광석', 7, 7, 1, 'inv_ore_mithril_01', 20000, 20, 4, 0.02],
  [12360, '아케이나이트 주괴', 7, 7, 2, 'inv_misc_stonetablet_05', 450000, 2, 1.5, 0.025],
  [12363, '비전 수정', 7, 7, 2, 'inv_misc_gem_crystal_01', 400000, 2, 1.2, 0.03],
  [12365, '고밀도 돌', 7, 7, 1, 'inv_stone_10', 2500, 20, 8, 0],
  [12361, '푸른 사파이어', 7, 4, 2, 'inv_misc_gem_sapphire_02', 60000, 1, 1, 0],
  [8170, '질긴 가죽', 7, 6, 1, 'inv_misc_leatherscrap_02', 3000, 20, 20, 0.035],
  [4304, '두꺼운 가죽', 7, 6, 1, 'inv_misc_leatherscrap_08', 2000, 20, 15, 0],
  [15417, '데빌사우루스 가죽', 7, 6, 2, 'inv_misc_leatherscrap_03', 180000, 2, 0.8, 0.015],
  [15416, '검은 용비늘', 7, 6, 2, 'inv_misc_monsterscales_02', 15000, 5, 2, -0.01],
  [14047, '룬매듭 옷감', 7, 5, 1, 'inv_fabric_purple_01', 4500, 20, 40, 0.03],
  [4338, '마법 옷감', 7, 5, 1, 'inv_fabric_mageweave_01', 2500, 20, 20, -0.03],
  [4306, '비단 옷감', 7, 5, 1, 'inv_fabric_silk_01', 2000, 20, 15, 0],
  [14048, '룬매듭 옷감 두루마리', 7, 5, 1, 'inv_fabric_purple_02', 24000, 10, 6, 0.025, 'dump'],
  [14342, '달빛 옷감', 7, 5, 2, 'inv_fabric_moonrag_01', 90000, 2, 1, 0.005],
  [14256, '악마 옷감', 7, 5, 1, 'inv_fabric_felcloth_ebon', 30000, 5, 2, 0.01],
  [13468, '검은 연꽃', 7, 9, 2, 'inv_misc_herb_blacklotus', 1100000, 1, 0.4, 0.05],
  [13463, '꿈풀', 7, 9, 1, 'inv_misc_herb_dreamfoil', 5000, 20, 18, 0, 'spike'],
  [13465, '은초롱이', 7, 9, 1, 'inv_misc_herb_mountainsilversage', 9000, 20, 15, 0.02, 'dump'],
  [13466, '역병꽃', 7, 9, 1, 'inv_misc_herb_plaguebloom', 6000, 20, 10, -0.015],
  [13467, '얼음송이', 7, 9, 1, 'inv_misc_herb_icecap', 7000, 20, 8, 0.01],
  [13464, '황금 산삼', 7, 9, 1, 'inv_misc_herb_sansam', 6500, 20, 12, 0.015],
  [13446, '최상급 치유 물약', 0, 1, 1, 'inv_potion_54', 30000, 5, 12, 0.01],
  [13444, '최상급 마나 물약', 0, 1, 1, 'inv_potion_76', 45000, 5, 10, 0.02],
  [13452, '몽구스의 영약', 0, 2, 1, 'inv_potion_32', 90000, 5, 6, 0.03],
  [9206, '거인의 영약', 0, 2, 1, 'inv_potion_61', 40000, 5, 5, 0],
  [13457, '상급 화염 저항 물약', 0, 1, 1, 'inv_potion_24', 25000, 5, 4, 0, 'spike'],
  [13510, '티탄의 플라스크', 0, 3, 1, 'inv_potion_62', 2500000, 1, 0.15, 0],
  [16204, '환상 가루', 7, 12, 1, 'inv_enchant_dustillusion', 15000, 20, 10, 0.02, 'dump'],
  [16203, '상급 영원의 정수', 7, 12, 2, 'inv_enchant_essenceeternallarge', 120000, 2, 2, 0.04],
  [14344, '큰 찬란한 결정', 7, 12, 3, 'inv_enchant_shardbrilliantlarge', 250000, 2, 1.5, -0.005],
  [20725, '연결 수정', 7, 12, 4, 'inv_enchant_shardnexuslarge', 600000, 1, 0.3, 0.01],
  [7078, '불의 정수', 7, 10, 2, 'spell_fire_volcano', 70000, 2, 2, 0.02],
  [12803, '생명의 정수', 7, 10, 2, 'inv_misc_herb_17', 50000, 2, 2, 0],
  [13889, '날 흰비늘 연어', 7, 8, 1, 'inv_misc_fish_21', 1500, 20, 6, 0],
  [12208, '부드러운 늑대 고기', 7, 8, 1, 'inv_misc_food_18', 2500, 20, 4, 0.01],
  [14530, '두꺼운 룬매듭 붕대', 0, 7, 1, 'inv_misc_bandage_12', 4000, 20, 8, 0],
  [15994, '토륨 부품', 7, 1, 1, 'inv_misc_gear_06', 20000, 5, 1.5, 0.02],
  [12784, '아케이나이트 리퍼', 2, 1, 4, 'inv_axe_09', 3000000, 1, 0.08, -0.01],
  [15063, '데빌사우루스 장갑', 4, 2, 3, 'inv_gauntlets_21', 400000, 1, 0.2, 0.02],
  [12835, '설계도: 아케이나이트 리퍼', 9, 4, 3, 'inv_scroll_06', 1500000, 1, 0.03, 0],
  [250615, null, 2, 6, 3, null, 800000, 1, 0.1, 0], // 이름 정보가 없는 포에버 신규 아이템 흉내
].map(([id, name, cls, sub, q, icon, base, stack, demand, drift, event]) => ({
  id, name, cls, sub, q, icon, base, stack, demand, drift, event,
}));

const CLS_NAME = { 0: '소비용품', 2: '무기', 4: '방어구', 7: '직업용품', 9: '제조법' };
const SUB_NAME = {
  '7.1': '부품', '7.4': '보석', '7.5': '천', '7.6': '가죽', '7.7': '금속 및 광석', '7.8': '요리', '7.9': '약초',
  '7.10': '원소', '7.12': '마법부여', '0.1': '물약', '0.2': '영약', '0.3': '영약', '0.7': '붕대',
  '2.1': '양손 도끼', '2.6': '장창', '4.2': '가죽', '9.4': '대장기술',
};
const QUALITY = ['POOR', 'COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'];

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Market {
  constructor(houseId, priceBias, rand, start, end) {
    this.houseId = houseId;
    this.bias = priceBias;
    this.rand = rand;
    this.start = start;
    this.end = end;
    this.auctions = [];
    this.nextId = houseId * 10_000_000;
    this.noise = new Map(CATALOG.map((it) => [it.id, 0]));
  }

  fair(it, t) {
    const days = (t - this.start) / DAY;
    let p = it.base * this.bias * Math.exp(it.drift * days) * (1 + this.noise.get(it.id));
    // 이벤트: 마지막 36시간 동안 수요 급증(예: 공격대 준비)
    if (it.event === 'spike' && this.end - t < 36 * HOUR) p *= 1 + 0.7 * Math.min(1, (36 * HOUR - (this.end - t)) / (20 * HOUR));
    // 하루 주기(저녁 시간대에 약간 비쌈)
    const kstHour = (t / HOUR + 9) % 24;
    p *= 1 + 0.03 * Math.sin(((kstHour - 15) / 24) * 2 * Math.PI);
    return p;
  }

  poisson(lambda) {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= this.rand();
    } while (p > L && k < 200);
    return k - 1;
  }

  step(t) {
    const r = this.rand;
    for (const it of CATALOG) this.noise.set(it.id, this.noise.get(it.id) * 0.9 + (r() - 0.5) * 0.04);
    // 만료
    this.auctions = this.auctions.filter((a) => a.expires > t);
    // 취소 (판매량 추정을 어렵게 하는 현실적인 잡음)
    this.auctions = this.auctions.filter(() => r() > 0.02);

    const byItem = new Map();
    for (const a of this.auctions) (byItem.get(a.itemId) ?? byItem.set(a.itemId, []).get(a.itemId)).push(a);

    for (const it of CATALOG) {
      const fair = this.fair(it, t);
      const eventBoost = it.event === 'spike' && this.end - t < 36 * HOUR ? 2.5 : 1;
      // 구매: 싼 것부터, 적정가의 115% 이하만
      let demand = this.poisson(it.demand * eventBoost);
      const list = (byItem.get(it.id) ?? []).sort((a, b) => a.buyout / a.quantity - b.buyout / b.quantity);
      for (const a of list) {
        if (demand <= 0 || a.buyout / a.quantity > fair * 1.15) break;
        demand -= a.quantity;
        a.sold = true;
      }
      // 등록
      const posts = this.poisson((it.demand / it.stack) * 1.15 + 0.25);
      for (let i = 0; i < posts; i++) this.post(it, fair * (0.92 + r() * 0.3), t);
    }
    this.auctions = this.auctions.filter((a) => !a.sold);
  }

  post(it, unit, t, qty) {
    const r = this.rand;
    const quantity = qty ?? (it.stack === 1 ? 1 : r() < 0.7 ? it.stack : 1 + Math.floor(r() * it.stack));
    const hours = [12, 24, 48][Math.floor(r() * 3)];
    this.auctions.push({
      id: this.nextId++,
      itemId: it.id,
      quantity,
      buyout: Math.round(unit) * quantity,
      expires: t + hours * HOUR,
    });
  }

  /** 마지막 스냅샷 직전, 시세보다 싸게 던져진 매물 몇 개 (매수 기회 탭 시연용) */
  dump(t) {
    for (const it of CATALOG.filter((x) => x.event === 'dump')) this.post(it, this.fair(it, t) * (0.55 + this.rand() * 0.1), t, it.stack);
  }

  snapshot(t) {
    const tl = (ms) => (ms < 0.5 * HOUR ? 'SHORT' : ms < 2 * HOUR ? 'MEDIUM' : ms < 12 * HOUR ? 'LONG' : 'VERY_LONG');
    return this.auctions.map((a) => ({
      id: a.id,
      item: { id: a.itemId },
      buyout: a.buyout,
      quantity: a.quantity,
      time_left: tl(a.expires - t),
    }));
  }
}

class MockClient {
  constructor(markets) {
    this.markets = markets;
    this.t = 0;
    this.requestCount = 0;
  }

  async get(path, { namespace, ifModifiedSince } = {}) {
    this.requestCount++;
    const lastModified = new Date(this.t).toUTCString();
    const ok = (data, lm = null) => ({ status: 200, data, lastModified: lm });
    const nf = { status: 404, data: null, lastModified: null };
    let m;

    if (path === '/data/wow/ruleset/index') {
      return ok({ rulesets: [{ id: 1, name: 'PvP' }, { id: 2, name: '일반' }] });
    }
    if ((m = /^\/data\/wow\/ruleset\/(\d+)\/auctions\/(index)?$/.exec(path))) {
      if (m[2]) return nf; // '/index' 경로는 404 → 슬래시 경로로 대체되는지 확인
      return ok({
        auctions: [
          { id: 111, name: '얼라이언스 경매장' },
          { id: 114, name: '호드 경매장' },
          { id: 117, name: '블랙워터 경매장' },
          { id: 112, name: '얼라이언스 경매장' },
        ],
      });
    }
    if ((m = /^\/data\/wow\/ruleset\/\d+\/auctions\/(\d+)(\/commodities)?$/.exec(path))) {
      if (m[2]) return nf;
      const market = this.markets.get(Number(m[1]));
      if (!market) return ok({ id: Number(m[1]), name: '빈 경매장' }, lastModified);
      if (ifModifiedSince === lastModified) return { status: 304, data: null, lastModified };
      return ok({ id: market.houseId, auctions: market.snapshot(this.t) }, lastModified);
    }
    if ((m = /^\/data\/wow\/(item|media\/item)\/(\d+)$/.exec(path))) {
      const it = CATALOG.find((x) => x.id === Number(m[2]));
      if (!it || !it.name) return nf;
      // 포에버 전용 네임스페이스에 일부 아이템이 없는 상황 흉내 → classic1x 대체 경로 확인
      if (namespace.startsWith('static-forever') && it.id % 3 === 0) return nf;
      if (m[1] === 'media/item') {
        return ok({ assets: [{ key: 'icon', value: `https://render.worldofwarcraft.com/kr/icons/56/${it.icon}.jpg` }] });
      }
      return ok({
        id: it.id,
        name: it.name,
        quality: { type: QUALITY[it.q] },
        item_class: { id: it.cls, name: CLS_NAME[it.cls] },
        item_subclass: { id: it.sub, name: SUB_NAME[`${it.cls}.${it.sub}`] ?? null },
        level: 55,
        sell_price: Math.round(it.base * 0.05),
      });
    }
    return nf;
  }
}

export async function runMock({ cfg, dataDir, hours, collect }) {
  if (fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });

  const end = Math.floor(Date.now() / HOUR) * HOUR + 7 * 60_000;
  const start = end - (hours - 1) * HOUR;
  const rand = rng(20261209);
  const markets = new Map([
    [111, new Market(111, 1.0, rand, start, end)],
    [114, new Market(114, 1.06, rand, start, end)],
    [117, new Market(117, 1.2, rand, start, end)],
  ]);
  // 블랙워터(중립)는 매물이 적음
  const neutral = markets.get(117);
  const neutralStep = neutral.step.bind(neutral);
  neutral.step = (t) => {
    neutralStep(t);
    neutral.auctions = neutral.auctions.filter((a) => a.id % 6 === 0);
  };

  // 시장 예열(48시간)
  for (let t = start - 48 * HOUR; t < start; t += HOUR) for (const mk of markets.values()) mk.step(t);

  const client = new MockClient(markets);
  const mockCfg = { ...cfg, region: 'kr', rulesets: [], houses: [] };
  const rand2 = rng(7);
  let runs = 0;
  for (let i = 0; i < hours; i++) {
    const t = start + i * HOUR;
    for (const mk of markets.values()) mk.step(t);
    if (i === hours - 1) for (const mk of markets.values()) mk.dump(t);
    // GitHub Actions 지연/누락 흉내: 가끔 한 시간을 건너뜀
    if (i > 0 && i < hours - 1 && rand2() < 0.05) continue;
    client.t = t;
    await collect({ client, cfg: mockCfg, dataDir, now: t + 4 * 60_000, log: () => {}, sample: true });
    runs++;
  }
  console.log(`샘플 데이터 생성 완료: ${hours}시간 시뮬레이션, 수집 ${runs}회 → ${dataDir}`);
}
