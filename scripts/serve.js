#!/usr/bin/env node
// 로컬 미리보기 서버 (의존성 없음)
//   node scripts/serve.js            site/ + data/public  (실제 수집 데이터)
//   node scripts/serve.js --sample   site/ + data-sample/public (샘플 데이터)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const DATA = path.join(ROOT, process.argv.includes('--sample') ? 'data-sample' : 'data', 'public');
const PORT = Number(process.env.PORT) || 5173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

http
  .createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const [base, rel] = url.startsWith('/data/') ? [DATA, url.slice(6)] : [SITE, url === '/' ? 'index.html' : url.slice(1)];
    const file = path.resolve(base, rel);
    if (!file.startsWith(base + path.sep) && file !== base) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  })
  .listen(PORT, () => console.log(`미리보기: http://localhost:${PORT}  (데이터: ${path.relative(ROOT, DATA)})`));
