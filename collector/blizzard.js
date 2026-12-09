// Battle.net Game Data API 클라이언트 (의존성 없음, Node 20+ 내장 fetch 사용)

const TOKEN_URL = 'https://oauth.battle.net/token';
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class BlizzardClient {
  constructor({ region, clientId, clientSecret, locale, log = console.log, host, tokenUrl }) {
    if (!clientId || !clientSecret) {
      throw new Error(
        'BLIZZARD_CLIENT_ID / BLIZZARD_CLIENT_SECRET 환경변수가 없습니다. README의 "API 키 발급"을 참고하세요.'
      );
    }
    this.region = region;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.locale = locale;
    this.log = log;
    this.host = host ?? `https://${region}.api.blizzard.com`;
    this.tokenUrl = tokenUrl ?? TOKEN_URL;
    this._token = null;
    this._tokenExpiresAt = 0;
    this.requestCount = 0;
  }

  async token(force = false) {
    if (!force && this._token && Date.now() < this._tokenExpiresAt - 60_000) return this._token;
    const basic = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const res = await fetch(this.tokenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`OAuth 토큰 발급 실패 (${res.status}): ${text.slice(0, 200)}`);
    }
    const json = await res.json();
    this._token = json.access_token;
    this._tokenExpiresAt = Date.now() + (json.expires_in ?? 3600) * 1000;
    return this._token;
  }

  /**
   * GET 요청. 반환값: { status, data, lastModified }
   *  - allow404: 404를 오류 대신 { status: 404, data: null } 로 돌려줌
   *  - ifModifiedSince: 이전 Last-Modified 값. 바뀌지 않았으면 { status: 304 }
   */
  async get(path, { namespace, params = {}, allow404 = false, ifModifiedSince } = {}) {
    const url = new URL(path, this.host);
    if (namespace) url.searchParams.set('namespace', namespace);
    for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);

    let refreshedToken = false;
    for (let attempt = 0; ; attempt++) {
      const headers = { Authorization: `Bearer ${await this.token()}`, 'Accept-Encoding': 'gzip' };
      if (ifModifiedSince) headers['If-Modified-Since'] = ifModifiedSince;

      let res;
      try {
        this.requestCount++;
        res = await fetch(url, { headers, signal: AbortSignal.timeout(120_000) });
      } catch (err) {
        if (attempt < 4) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        throw new Error(`요청 실패 ${url.pathname}: ${err.message}`);
      }

      if (res.status === 304) return { status: 304, data: null, lastModified: ifModifiedSince };
      if (res.status === 404 && allow404) return { status: 404, data: null, lastModified: null };
      if (res.status === 401 && !refreshedToken) {
        refreshedToken = true;
        await this.token(true);
        continue;
      }
      if (RETRY_STATUS.has(res.status) && attempt < 4) {
        const retryAfter = Number(res.headers.get('retry-after'));
        await sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const err = new Error(`API 오류 ${res.status} ${url.pathname}?namespace=${namespace}: ${text.slice(0, 200)}`);
        err.status = res.status;
        throw err;
      }
      return { status: res.status, data: await res.json(), lastModified: res.headers.get('last-modified') };
    }
  }
}

/** 동시 실행 개수를 제한하며 배열을 처리 */
export async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}
