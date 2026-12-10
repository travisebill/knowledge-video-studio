// 收幀伺服器：提供場景頁面，並接收瀏覽器逐幀回傳的畫面。
// 用法：node frame-server.mjs <專案資料夾> [port]
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';

const ROOT = resolve(process.argv[2] || process.env.SCENE_ROOT || process.cwd());
const PORT = Number(process.argv[3] || process.env.PORT || 8765);
const FRAMES = join(ROOT, 'frames');
mkdirSync(FRAMES, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
};

let received = 0;
let last = -1;

createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && u.pathname === '/frame') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const ext = String(u.searchParams.get('ext') || 'jpg');
        if (!/^[a-z0-9]{1,5}$/i.test(ext)) { res.writeHead(400); res.end('bad ext'); return; }
        const rawI = u.searchParams.get('i');
        if (rawI === null || !/^\d{1,9}$/.test(rawI)) { res.writeHead(400); res.end('bad i'); return; }
        const idx = Number(rawI);
        const dest = join(FRAMES, String(idx).padStart(5, '0') + '.' + ext);
        if (!dest.startsWith(FRAMES + sep)) { res.writeHead(400); res.end('bad path'); return; }
        const buf = Buffer.concat(chunks);
        writeFileSync(dest, buf);
        received += 1;
        last = idx;
        console.log('frame ' + idx + ' ' + buf.length + ' bytes');
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      } catch (e) {
        res.writeHead(500);
        res.end('write failed');
      }
    });
    return;
  }

  if (u.pathname === '/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ received, last }));
    return;
  }

  try {
    const p = join(ROOT, u.pathname === '/' ? 'scene.html' : u.pathname);
    if (!p.startsWith(ROOT + sep) || !existsSync(p) || !statSync(p).isFile()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[extname(p)] || 'application/octet-stream',
      'cache-control': 'no-store'
    });
    res.end(readFileSync(p));
  } catch (e) {
    res.writeHead(500);
    res.end('read failed');
  }
}).listen(PORT, '127.0.0.1', () => console.log('listening on ' + PORT + ' root ' + ROOT));
