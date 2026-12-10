# 와우 포에버 경매장 트렌드

와우 포에버(World of Warcraft: Forever) 경매장 데이터를 블리자드 공식 API로 1시간마다 모아서,
**전문기술 아이템(채광·대장기술·가죽세공·재봉·연금술·마법부여 등) 중 무엇이 잘 팔리고, 무엇이 오르고 있는지** 보여주는 사이트입니다.

| 탭 | 보여주는 것 | 이렇게 쓰세요 |
|---|---|---|
| 🔥 인기 판매 | 24시간 추정 거래액이 큰 아이템 | 꾸준히 팔리는 물건 → 재료를 모아 팔거나 제작해서 팔기 |
| 📈 꾸준한 상승 | 하루 평균 1% 이상, 흔들림 없이 오르는 아이템 | 미리 사두거나, 팔 시점을 늦추기 |
| ⚡ 24시간 급등 | 하루 새 15% 이상 뛴 아이템 | 가지고 있다면 지금 팔기 |
| 💸 싸게 나온 매물 | 최저가가 7일 기준가보다 20% 이상 싼 매물, 상점가보다 싼 매물 | 사서 기준가에 되팔기 |
| 📉 하락 중 | 꾸준히 내려가는 아이템 | 재고 정리, 재료는 기다렸다 사기 |
| 🧮 제작 계산기 | 재료비 vs 판매 수령액(수수료 차감) | 어떤 제작이 남는지 비교. 레시피 직접 추가 가능 |

아이템을 누르면 72시간(시간별)·60일(일별) 시세/판매량/매물 그래프와 "지금 팔면 얼마 받는지" 안내가 나옵니다.

---

## 서버가 필요한가요? → 아니요, GitHub와 무료 예약 서비스만으로 돌아갑니다

```
 ┌───────────────── GitHub (무료) ─────────────────┐
 │                                                  │
 │  GitHub Actions (15분마다 자동 실행)             │
 │   1. 블리자드 API에서 경매장 스냅샷 받기         │
 │   2. 아이템별 시세·판매량 계산, 기록 누적        │──▶ data 브랜치 (기록 보관)
 │   3. 사이트 + 데이터 배포                        │
 │                     │                            │
 │                     ▼                            │
 │  GitHub Pages  https://<아이디>.github.io/<저장소>/ │
 └──────────────────────────────────────────────────┘
```

- 24시간 켜두는 서버가 없습니다. 무료 예약 서비스(cron-job.org)가 15분마다 GitHub Actions를 실행시키고, Actions가 수집기를 돌려 결과를 GitHub Pages(정적 사이트)에 올립니다. 내 PC는 꺼져 있어도 됩니다.
- **공개(Public) 저장소**로 만드세요. 공개 저장소는 Actions 실행 시간과 Pages가 무료입니다.
  (비공개 저장소는 Actions가 월 2,000분까지 무료라 15분마다 돌리면 한도를 넘고, 무료 요금제에서는 Pages를 쓸 수 없습니다.)
- API 키는 저장소의 **Secrets**에 넣으므로 공개 저장소여도 노출되지 않습니다.

---

## 설치 (처음 한 번, 약 15분)

### 1. 블리자드 API 키 발급

1. https://develop.battle.net 에 배틀넷 계정으로 로그인 → **API Access**
2. **Create Client**
   - Client Name: 아무거나 (예: `forever-ah-trends`)
   - Redirect URLs: `https://localhost` (사용하지 않지만 필수 입력)
   - Intended Use: 개인 경매장 시세 분석
3. 만들어진 **Client ID**와 **Client Secret**을 메모해 둡니다.

### 2. GitHub 저장소 만들고 코드 올리기

1. GitHub에서 새 저장소 생성 (Public, README 추가하지 않음)
2. 이 폴더에서:

```powershell
git init -b main
git add .
git commit -m "와우 포에버 경매장 트렌드"
git remote add origin https://github.com/<아이디>/<저장소>.git
git push -u origin main
```

### 3. Secrets 등록

저장소 → **Settings → Secrets and variables → Actions → New repository secret**

| 이름 | 값 |
|---|---|
| `BLIZZARD_CLIENT_ID` | 1단계의 Client ID |
| `BLIZZARD_CLIENT_SECRET` | 1단계의 Client Secret |

### 4. Pages 켜기

저장소 → **Settings → Pages → Build and deployment → Source: GitHub Actions**

### 5. 첫 실행

저장소 → **Actions → 경매장 수집 → Run workflow**.
초록색 체크가 뜨면 `https://<아이디>.github.io/<저장소>/` 에서 사이트를 볼 수 있습니다.
6단계까지 마치면 15분마다 자동으로 갱신됩니다.

- **첫 실행은 15분 정도 걸립니다.** 경매장에 올라온 아이템 수천 개의 이름·아이콘을 처음 한 번 조회하기 때문입니다. 다음 실행부터는 1~2분이면 끝납니다.
- 실행 결과(경매장별 매물 수, 오류 메시지)는 실행 화면 아래 **Annotations**에 요약됩니다.

> 2단계에서 push 하는 순간에도 워크플로가 한 번 돌지만, 그때는 Secrets가 없어서 실패합니다. 3·4단계 후 5단계로 다시 실행하면 됩니다.

### 6. 자동 실행 설정 (cron-job.org)

GitHub 자체 예약 실행(`schedule`)은 저장소에 따라 아예 시작되지 않는 경우가 있습니다(이 저장소가 그랬습니다).
그래서 무료 외부 예약 서비스 **cron-job.org**가 15분마다 GitHub에 "워크플로 실행" 요청을 보내게 합니다.

**① GitHub 토큰 발급** (이 저장소의 Actions 실행 권한만 가진 토큰)

1. GitHub 오른쪽 위 프로필 사진 → **Settings** → 왼쪽 맨 아래 **Developer settings**
2. **Personal access tokens → Fine-grained tokens → Generate new token**
3. Token name: `cron-job.org 경매장 수집`, Expiration: 원하는 기간 (만료되면 새로 발급해서 ②의 `Authorization` 헤더만 바꾸면 됩니다)
4. Repository access: **Only select repositories** → 이 저장소 선택
5. Permissions → Repository permissions → **Actions: Read and write** (나머지는 그대로)
6. **Generate token** → 표시된 토큰(`github_pat_…`)을 복사합니다. 이 화면을 벗어나면 다시 볼 수 없습니다.

**② cron-job.org 작업 등록**

1. https://cron-job.org 에 가입 → **Dashboard → Cronjobs → Create cronjob**
2. **COMMON** 탭
   - Title: `와우 포에버 경매장 수집`
   - URL: `https://api.github.com/repos/<아이디>/<저장소>/actions/workflows/collect.yml/dispatches`
   - Execution schedule: **Every 15 minutes**
3. **ADVANCED** 탭
   - Request method: **POST**
   - Headers (4개 추가):

     | Key | Value |
     |---|---|
     | `Authorization` | `Bearer <①에서 복사한 토큰>` |
     | `Accept` | `application/vnd.github+json` |
     | `X-GitHub-Api-Version` | `2022-11-28` |
     | `Content-Type` | `application/json` |

   - Request body: `{"ref":"main","inputs":{"auto":"true"}}`
4. **TEST RUN** → 응답이 `204`면 성공입니다. GitHub **Actions** 목록에 새 실행이 생깁니다.
5. 저장합니다. 실행 실패 알림을 켜 두면 토큰이 만료됐을 때 메일로 알 수 있습니다.

> `auto`로 시작된 실행은 블리자드 데이터가 바뀌지 않았으면 사이트를 다시 배포하지 않습니다. 직접 **Run workflow** 할 때는 `auto`를 체크하지 않으면 항상 배포합니다.

> **사이트의 스냅샷 시각이 2시간 넘게 그대로라면** cron-job.org 작업 기록(History)의 응답 코드를 보세요.
> `401`이면 토큰이 만료되거나 삭제된 것이고, `403`·`404`면 토큰 권한(Actions: Read and write)·저장소 선택이나 URL의 아이디/저장소 이름을 확인하세요.
> `204`인데도 갱신되지 않으면 Actions 실행 화면 아래 **Annotations**에서 오류를 확인하세요.

---

## 설정 (`config.json`)

| 항목 | 설명 |
|---|---|
| `region` | `kr` / `us` / `eu` / `tw`. 기본 `kr` |
| `houses` | 추적할 경매장 ID 목록. **비워두면 매물이 있는 경매장 전부.** 내가 쓰는 경매장만 넣으면 빨라지고 용량도 줄어듭니다. 예: `[111, 114]` |
| `houseLabels` | 경매장 ID → 모드/진영 이름 (아래 표) |
| `rulesets` | 비워두면 자동 탐색 |
| `buyoutIsTotal` | 즉시구매가가 묶음 전체 가격이면 `true` (개당 가격 = 즉시구매가 ÷ 수량) |
| `retention` | 시간별 기록 보관 시간(72), 일별 기록 보관 일수(60) |
| `itemLinkTemplate` | 상세 화면 외부 링크 주소 |

커뮤니티가 확인한 경매장 ID (블리자드 공식 문서는 아직 없음):

| 모드 | 얼라이언스 | 호드 | 검은바다(중립) |
|---|---|---|---|
| PvP | 110 | 113 | 116 |
| 일반(PvE) | 111 | 114 | 117 |
| 하드코어 | 112 | 115 | 118 |
| RP | 119 | 120 | 121 |
| RP-PvP | 123 | 124 | 125 |

경매장 수수료는 진영 경매장 5%, 검은바다(중립) 15%로 계산합니다.

---

## 숫자는 이렇게 계산합니다

- **시세**: 가장 싼 15% 물량의 평균 개당 가격. 미끼 매물 1개에 휘둘리지 않도록 최저가 대신 씁니다.
- **추정 판매량**: 직전 스냅샷에 있던 경매가 사라졌고 만료 직전(30분 미만)이 아니었다면 "팔림"으로 셉니다.
  판매자가 직접 취소한 경매도 섞이므로 **실제보다 조금 많게** 나올 수 있습니다. 블리자드 API는 실제 거래 내역을 주지 않습니다.
- **일평균 추세**: 최근 14일 일별 시세에 로그 회귀선을 그어 구한 하루 평균 변화율. 데이터가 4일 미만이면 시간별 데이터로 계산하고 `*`로 표시합니다.
- **신뢰도**: 회귀선이 실제 시세와 얼마나 잘 맞는지(R²). 높음 ≥ 0.8, 보통 ≥ 0.5.
- **기준가**: 최근 7일 일별 시세의 중앙값. "싸게 나온 매물"의 기준입니다.
- **전문기술 분류**: 클래식 아이템 ID 목록 → 아이템 분류(천/가죽/금속 및 광석/약초 …) → 한글 이름(…광석, …주괴, …옷감) 순서로 정합니다.
  분류 규칙은 `collector/professions.js`에서 고칠 수 있습니다.

**처음 며칠은 지표가 비어 있거나 부정확합니다.** 판매량은 두 번째 수집부터, 24시간 변화는 하루 뒤부터, 7일 변화·일별 추세는 일주일 정도 쌓여야 제대로 나옵니다.

---

## 내 컴퓨터에서 미리 보기

Node.js 20 이상만 있으면 됩니다 (설치할 패키지 없음).

가상의 샘플 데이터로 사이트 보기 (API 키 불필요):

```powershell
npm run dev
```

→ http://localhost:5173 . 10일치 가짜 시장을 시뮬레이션해서 `data-sample/`에 만든 뒤 띄웁니다. 화면 위에 "샘플 데이터" 경고가 표시됩니다.

실제 API로 한 번 수집해 보기:

```powershell
$env:BLIZZARD_CLIENT_ID = "<Client ID>"; $env:BLIZZARD_CLIENT_SECRET = "<Client Secret>"; npm run collect
```

```powershell
npm run serve
```

---

## 알아두면 좋은 점

- **와우 포에버 API는 아직 블리자드 공식 문서가 없습니다.** 경로(`/data/wow/ruleset/{id}/auctions/...`)와 네임스페이스(`dynamic-forever-kr`)는
  커뮤니티가 확인한 것이라 바뀔 수 있습니다. 수집이 실패하면 Actions 로그의 오류 메시지를 확인하세요.
- 포에버 전용 아이템 DB에 아직 없는 아이템이 많아서, 이름을 클래식 DB(`static-classic1x`)에서 대신 가져옵니다.
  어디에도 없는 신규 아이템은 `아이템 #번호`로 보이고, 3일마다 다시 조회합니다.
- 제작 계산기의 기본 레시피는 **클래식 기준**입니다. 포에버에서 재료가 다르면 사이트에서 직접 레시피를 추가하거나 `site/recipes.json`을 고치세요.
- GitHub 예약 실행은 몇 분~수십 분 늦어질 수 있습니다. 공개 저장소에 **60일 동안 활동이 없으면 예약 실행이 자동으로 꺼질 수 있으니**,
  사이트가 멈췄다면 Actions 탭에서 워크플로를 다시 켜(Enable workflow) 주세요.
- 기록은 `data` 브랜치에 커밋 하나로만 덮어써 저장하므로 저장소 용량이 계속 늘지 않습니다.

## 폴더 구조

```
collector/          수집기 (Node.js, 외부 패키지 없음)
  collect.js        진입점: 경매장 찾기 → 스냅샷 → 아이템 정보 → 기록/지표 → 저장
  blizzard.js       Battle.net API 클라이언트 (토큰, 재시도, 304 처리)
  stats.js          시세·판매량 추정·추세 계산, 시세 기록 파일
  items.js          아이템 이름/아이콘 캐시
  professions.js    전문기술 분류 규칙
  mock.js           샘플 데이터 생성기 (가짜 시장 시뮬레이션)
site/               사이트 (정적 HTML/JS, 빌드 없음)
scripts/serve.js    로컬 미리보기 서버
.github/workflows/  15분마다 수집 + Pages 배포
config.json         설정
```

World of Warcraft 및 Blizzard는 Blizzard Entertainment의 상표입니다. 이 프로젝트는 Blizzard와 관련이 없습니다.
