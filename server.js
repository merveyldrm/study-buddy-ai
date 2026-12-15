// StudyBuddy local server — zero dependencies (Node >= 18).
// Stores everything on your disk under ./data so nothing leaves your machine.
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 4321;
const HOST = '127.0.0.1';
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const MATERIALS = path.join(DATA, 'materials');
const BACKUPS = path.join(DATA, 'backups');
const PACKS = path.join(DATA, 'question-packs');
const STATE = path.join(DATA, 'state.json');
const KATEX = path.join(ROOT, 'node_modules', 'katex', 'dist');

for (const d of [DATA, MATERIALS, BACKUPS, PACKS]) fs.mkdirSync(d, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// Resolve a path inside a base directory, refusing anything that escapes it.
function safeJoin(base, rel) {
  const p = path.resolve(base, '.' + path.sep + rel);
  return p === base || p.startsWith(base + path.sep) ? p : null;
}

async function serveFile(req, res, file, { download = false } = {}) {
  let stat;
  try { stat = await fsp.stat(file); } catch { return send(res, 404, { error: 'Not found' }); }
  if (!stat.isFile()) return send(res, 404, { error: 'Not found' });
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes' };
  if (download) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file).replace(/^[a-z0-9]+-/, ''))}`;
  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    let [s, e] = range.slice(6).split('-');
    const start = s ? Number(s) : Math.max(0, stat.size - Number(e));
    const end = s && e ? Math.min(Number(e), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${stat.size}` });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

function readBody(req, limit = 50 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function writeState(json) {
  const tmp = STATE + '.tmp';
  await fsp.writeFile(tmp, json);
  await fsp.rename(tmp, STATE);
  // One rolling backup per day, keep the last 14.
  const day = new Date().toISOString().slice(0, 10);
  const backup = path.join(BACKUPS, `state-${day}.json`);
  await fsp.writeFile(backup, json);
  const all = (await fsp.readdir(BACKUPS)).filter(f => f.startsWith('state-')).sort();
  for (const old of all.slice(0, Math.max(0, all.length - 14))) await fsp.unlink(path.join(BACKUPS, old)).catch(() => {});
}

async function stateRev() {
  try { return String(Math.round((await fsp.stat(STATE)).mtimeMs)); } catch { return '0'; }
}

function sanitizeName(name) {
  const base = path.basename(String(name || 'file')).normalize('NFC');
  return base.replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file';
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const p = decodeURIComponent(url.pathname);

    // ---- API ----
    if (p === '/api/state' && req.method === 'GET') {
      try {
        const data = await fsp.readFile(STATE, 'utf8');
        res.setHeader('X-State-Rev', await stateRev());
        return send(res, 200, data);
      } catch { res.setHeader('X-State-Rev', '0'); return send(res, 200, 'null'); }
    }
    if (p === '/api/state' && req.method === 'PUT') {
      const body = (await readBody(req)).toString('utf8');
      JSON.parse(body); // validate
      const base = req.headers['x-base-rev'] || '0';
      const cur = await stateRev();
      if (base !== cur) return send(res, 409, { conflict: true, rev: cur, data: await fsp.readFile(STATE, 'utf8').catch(() => 'null') });
      await writeState(body);
      return send(res, 200, { ok: true, rev: await stateRev() });
    }
    if (p === '/api/files' && req.method === 'POST') {
      const original = sanitizeName(url.searchParams.get('name'));
      const id = crypto.randomBytes(4).toString('hex');
      const stored = `${id}-${original}`;
      const dest = safeJoin(MATERIALS, stored);
      if (!dest) return send(res, 400, { error: 'Bad name' });
      const out = fs.createWriteStream(dest);
      let size = 0;
      req.on('data', c => { size += c.length; });
      req.pipe(out);
      out.on('finish', () => send(res, 200, { file: stored, size }));
      out.on('error', e => send(res, 500, { error: e.message }));
      return;
    }
    if (p.startsWith('/api/files/') && req.method === 'DELETE') {
      const f = safeJoin(MATERIALS, p.slice('/api/files/'.length));
      if (!f) return send(res, 400, { error: 'Bad path' });
      await fsp.unlink(f).catch(() => {});
      return send(res, 200, { ok: true });
    }
    if (p === '/api/packs' && req.method === 'GET') {
      // Question packs: drop *.json files into data/question-packs/ to extend the question bank.
      const files = (await fsp.readdir(PACKS)).filter(f => f.toLowerCase().endsWith('.json'));
      const packs = [];
      for (const f of files) {
        try {
          const data = JSON.parse(await fsp.readFile(path.join(PACKS, f), 'utf8'));
          const questions = Array.isArray(data) ? data : data.questions || [];
          packs.push({ file: f, name: data.name || f, questions });
        } catch (e) { packs.push({ file: f, name: f, error: e.message, questions: [] }); }
      }
      return send(res, 200, packs);
    }
    if (p === '/api/packs' && req.method === 'POST') {
      const name = sanitizeName(url.searchParams.get('name') || 'pack.json').replace(/(\.json)?$/i, '.json');
      const text = (await readBody(req, 10 * 1024 * 1024)).toString('utf8');
      try { const d = JSON.parse(text); if (!Array.isArray(d) && !Array.isArray(d.questions)) throw new Error('needs a "questions" array'); }
      catch (e) { return send(res, 400, { error: `Invalid pack: ${e.message}` }); }
      await fsp.writeFile(path.join(PACKS, name), text);
      return send(res, 200, { ok: true, file: name });
    }
    if (p.startsWith('/api/packs/') && req.method === 'DELETE') {
      const f = safeJoin(PACKS, p.slice('/api/packs/'.length));
      if (!f) return send(res, 400, { error: 'Bad path' });
      await fsp.unlink(f).catch(() => {});
      return send(res, 200, { ok: true });
    }
    if (p === '/api/info' && req.method === 'GET') {
      return send(res, 200, { mode: 'local', dataDir: DATA, materialsDir: MATERIALS, packsDir: PACKS, backupsDir: BACKUPS });
    }

    // ---- Files ----
    if (p.startsWith('/files/')) {
      const f = safeJoin(MATERIALS, p.slice('/files/'.length));
      if (!f) return send(res, 400, { error: 'Bad path' });
      return serveFile(req, res, f, { download: url.searchParams.has('download') });
    }
    if (p.startsWith('/vendor/katex/')) {
      const f = safeJoin(KATEX, p.slice('/vendor/katex/'.length));
      return f ? serveFile(req, res, f) : send(res, 400, { error: 'Bad path' });
    }

    // ---- Static app ----
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    const f = safeJoin(PUBLIC, p === '/' ? 'index.html' : p.slice(1));
    if (!f) return send(res, 400, { error: 'Bad path' });
    return serveFile(req, res, f);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  StudyBuddy is running →  http://localhost:${PORT}\n  Data folder: ${DATA}\n  Press Ctrl+C to stop.\n`);
});
