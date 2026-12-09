// 아이템 → 전문 기술 태그 분류
// 우선순위: (1) 클래식 아이템 ID 목록 → (2) 아이템 분류(class/subclass) → (3) 한글 이름 키워드
// 와우 포에버가 클래식 아이템 ID를 그대로 쓰지 않을 수 있으므로 (2)(3)이 안전망 역할을 합니다.

export const TAGS = {
  mining: '채광',
  blacksmithing: '대장기술',
  leatherworking: '가죽세공',
  tailoring: '재봉',
  herbalism: '약초채집',
  alchemy: '연금술',
  enchanting: '마법부여',
  engineering: '기계공학',
  cooking: '요리·낚시',
  firstaid: '응급치료',
  elemental: '원소 재료',
  recipe: '제작법',
  gear: '장비',
  other: '기타',
};

const ids = (s) => s.trim().split(/\s+/).map(Number);

// 클래식 아이템 ID (출처: 클래식 데이터. 포에버에서 다를 수 있음)
const KNOWN = [
  // 광석
  [ids('2770 2771 2775 2772 2776 3858 7911 10620 11370'), ['mining']],
  // 주괴
  [ids('2840 3576 2841 2842 3575 3577 3859 3860 6037 12359 11371 12360'), ['mining', 'blacksmithing', 'engineering']],
  // 돌
  [ids('2835 2836 2838 7912 12365'), ['mining', 'blacksmithing', 'engineering']],
  // 보석
  [ids('774 818 1210 1206 1705 1529 3864 7909 7910 12361 12799 12800 12364 11754'), ['mining']],
  [ids('12363'), ['mining', 'alchemy']], // 비전 수정
  // 가죽 / 가죽(원피) / 비늘
  [ids('2934 2318 2319 4234 4304 8170 783 4232 4235 8169 8171 15407 15417 17012 12810 8165 8154 8167 15408 15412 15414 15415 15416 15419 15422 15423'), ['leatherworking']],
  // 옷감 / 두루마리 / 실
  [ids('2589 2592 4306 4338 14047'), ['tailoring', 'firstaid']],
  [ids('14256 14342 2996 2997 4305 4339 14048 3182 4337 14227 10285'), ['tailoring']],
  // 약초
  [ids('2447 765 2449 785 2450 2452 2453 3355 3369 3356 3357 3818 3821 3358 3819 4625 8831 8836 8838 8839 8845 8846 13464 13463 13465 13466 13467 13468 19726'), ['herbalism', 'alchemy']],
  // 마법부여 재료
  [ids('10940 11083 11137 11176 16204 10938 10939 10998 11082 11134 11135 11174 11175 16202 16203 10978 11084 11138 11139 11177 11178 14343 14344 20725'), ['enchanting']],
  // 원소 재료
  [ids('7067 7068 7069 7070 7075 7076 7077 7078 7079 7080 7081 7082 7972 12803 12808 12809 12811'), ['elemental']],
  // 물약 / 영약 / 플라스크
  [ids('13446 13444 13452 13453 9206 13445 13454 13457 13458 13459 13456 13461 13510 13511 13512 13513 3928 6149 5634 9088 20004 20007 9155 9187 21546 17708 13442 13443 3387'), ['alchemy']],
  // 붕대
  [ids('14529 14530'), ['firstaid']],
  // 요리 재료 / 생선
  [ids('13888 13889 13754 13758 13759 13760 7974 12037 12205 12208 3667 12202 12204 12203 3712 3731 3730'), ['cooking']],
];

const KNOWN_MAP = new Map();
for (const [list, tags] of KNOWN) for (const id of list) KNOWN_MAP.set(id, tags);

// item_class 7 (직업용품) 하위분류
const TRADE_SUB = {
  1: ['engineering'], // 부품
  2: ['engineering'], // 폭발물
  3: ['engineering'], // 장치
  4: ['mining'], // 보석세공 재료
  5: ['tailoring'], // 천
  6: ['leatherworking'], // 가죽
  7: ['mining', 'blacksmithing', 'engineering'], // 금속 및 광석
  8: ['cooking'], // 고기
  9: ['herbalism', 'alchemy'], // 약초
  10: ['elemental'], // 원소
  12: ['enchanting'], // 마법부여
};

// item_class 9 (제조법) 하위분류
const RECIPE_SUB = {
  1: 'leatherworking',
  2: 'tailoring',
  3: 'engineering',
  4: 'blacksmithing',
  5: 'cooking',
  6: 'alchemy',
  7: 'firstaid',
  8: 'enchanting',
  9: 'cooking',
};

// item_class 0 (소비용품) 하위분류
const CONSUMABLE_SUB = {
  1: ['alchemy'], // 물약
  2: ['alchemy'], // 영약
  3: ['alchemy'], // 플라스크
  5: ['cooking'], // 음식과 음료
  7: ['firstaid'], // 붕대
};

// 한글 이름 키워드 (분류 정보가 없거나 애매할 때만 사용)
const KEYWORDS = [
  [/광석$/, ['mining']],
  [/주괴$/, ['mining', 'blacksmithing', 'engineering']],
  [/(^|\s)(거친|조잡한|무거운|단단한|고밀도) 돌$/, ['mining', 'blacksmithing', 'engineering']],
  [/(가죽|원피|비늘)$/, ['leatherworking']],
  [/옷감( 두루마리)?$|거미줄|명주/, ['tailoring']],
  [/(마법의|별의|신비의|황천의|영원의) 정수$|가루$|(빛나는|희미한|광채의|찬란한) (조각|결정)$|연결 수정/, ['enchanting']],
  [/물약$|영약$|플라스크$/, ['alchemy']],
  [/붕대$/, ['firstaid']],
  [/(불|대지|물|바람|죽음|생명|공기)의 (원소|정수|핵|심장|구슬|숨결)$/, ['elemental']],
  [/고기$|^날 /, ['cooking']],
  [/^설계도:/, ['blacksmithing', 'recipe']],
  [/^(도안|제조법|주문식|도면):/, ['recipe']],
];

/** item: 아이템 메타데이터({ name, cls, sub }) → 태그 배열 */
export function classify(id, item) {
  const known = KNOWN_MAP.get(Number(id));
  if (known) return [...known];

  const tags = new Set();
  const cls = item?.cls;
  const sub = item?.sub;

  if (cls === 9) {
    tags.add('recipe');
    if (RECIPE_SUB[sub]) tags.add(RECIPE_SUB[sub]);
  } else if (cls === 7 && TRADE_SUB[sub]) {
    TRADE_SUB[sub].forEach((t) => tags.add(t));
  } else if (cls === 0 && CONSUMABLE_SUB[sub]) {
    CONSUMABLE_SUB[sub].forEach((t) => tags.add(t));
  } else if (cls === 3) {
    tags.add('mining');
  } else if (cls === 2 || cls === 4) {
    tags.add('gear');
  }

  if (tags.size === 0 && item?.name && cls !== 2 && cls !== 4) {
    for (const [re, t] of KEYWORDS) {
      if (re.test(item.name)) {
        t.forEach((x) => tags.add(x));
        break;
      }
    }
  }

  if (tags.size === 0) tags.add('other');
  return [...tags];
}
