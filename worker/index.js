// StudyBuddy on Cloudflare Workers.
// - Static app served from ./public (Workers Static Assets, run_worker_first so everything is behind the login)
// - Progress (one JSON document) in D1, uploaded files + daily backups + question packs in R2
// - Single-user password login (secret APP_PASSWORD) with an HMAC-signed session cookie (secret SESSION_SECRET)

const COOKIE = 'ss_session';
const SESSION_DAYS = 30;
const MAX_FAILS = 8;           // failed logins per IP …
const FAIL_WINDOW_MIN = 15;    // … within this many minutes → temporarily locked
const STATE_LIMIT = 1_900_000; // D1 row limit is ~2 MB

const MIME = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', tex: 'text/plain; charset=utf-8', r: 'text/plain; charset=utf-8', py: 'text/plain; charset=utf-8',
  json: 'application/json', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const mimeFor = (name) => MIME[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra } });
}
function withSecurity(res) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) r.headers.set(k, v);
  return r;
}

// ---------- crypto helpers ----------
const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
// Constant-time string comparison (both sides are fixed-length HMAC digests).
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function getCookie(req, name) {
  const c = req.headers.get('Cookie') || '';
  for (const part of c.split(/;\s*/)) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1); }
  return null;
}
async function makeSession(env) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  return `${exp}.${await hmac(env.SESSION_SECRET, `session:${exp}`)}`;
}
async function validSession(req, env) {
  const v = getCookie(req, COOKIE);
  if (!v) return false;
  const [exp, sig] = v.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(env.SESSION_SECRET, `session:${exp}`));
}
const sessionCookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

// ---------- login page ----------
function loginPage({ error = '', next = '/' } = {}) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>StudyBuddy — Sign in</title><meta name="robots" content="noindex">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 "Segoe UI",system-ui,-apple-system,Roboto,sans-serif;background:#f6f6f8;color:#191919}
@media (prefers-color-scheme:dark){body{background:#0b0b0d;color:#efefef}.card{background:#17171a!important;border-color:#2a2a30!important}input{background:#1f1f23!important;color:#efefef;border-color:#3a3a42!important}}
.card{width:min(380px,92vw);background:#fff;border:1px solid #e4e4ea;border-radius:18px;padding:30px;box-shadow:0 10px 40px rgba(20,20,40,.08)}
.mark{width:46px;height:46px;border-radius:12px;display:grid;place-items:center;background:linear-gradient(135deg,#5b5bd6,#8b5cf6);color:#fff;font-size:24px;font-weight:700;margin-bottom:14px}
h1{font-size:21px;margin:0 0 4px}p{margin:0 0 18px;color:#8a8a96}
input{width:100%;padding:11px 13px;border-radius:10px;border:1px solid #d2d2db;font:inherit;outline:none}input:focus{border-color:#5b5bd6;box-shadow:0 0 0 3px #ededfc}
button{width:100%;margin-top:12px;padding:11px;border:0;border-radius:10px;background:#5b5bd6;color:#fff;font:inherit;font-weight:600;cursor:pointer}button:hover{background:#4a4ac4}
.err{background:#fdeaea;color:#dc3c3d;padding:9px 12px;border-radius:9px;margin-bottom:12px;font-size:14px}
</style></head><body><form class="card" method="post" action="/login">
<div class="mark">Σ</div><h1>StudyBuddy</h1><p>Sign in to continue studying.</p>
${error ? `<div class="err">${esc(error)}</div>` : ''}
<input type="password" name="password" placeholder="Password" autocomplete="current-password" autofocus required>
<input type="hidden" name="next" value="${esc(next)}">
<button type="submit">Sign in</button></form></body></html>`, { status: error ? 401 : 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS } });
}
const safeNext = (n) => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '/');

async function handleLogin(req, env) {
  if (req.method === 'GET') return loginPage({ next: safeNext(new URL(req.url).searchParams.get('next')) });
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  const since = Date.now() - FAIL_WINDOW_MIN * 60000;
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_failures WHERE ip = ? AND ts > ?').bind(ip, since).first();
  const form = await req.formData();
  const next = safeNext(form.get('next'));
  if (n >= MAX_FAILS) return loginPage({ error: `Too many attempts. Try again in ${FAIL_WINDOW_MIN} minutes.`, next });
  const given = String(form.get('password') || '');
  // Compare HMACs of both values so the comparison time doesn't depend on the password.
  const ok = env.APP_PASSWORD && safeEqual(await hmac(env.SESSION_SECRET, `pw:${given}`), await hmac(env.SESSION_SECRET, `pw:${env.APP_PASSWORD}`));
  if (!ok) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO login_failures (ip, ts) VALUES (?, ?)').bind(ip, Date.now()),
      env.DB.prepare('DELETE FROM login_failures WHERE ts < ?').bind(since),
    ]);
    return loginPage({ error: 'Wrong password.', next });
  }
  await env.DB.prepare('DELETE FROM login_failures WHERE ip = ?').bind(ip).run();
  return new Response(null, { status: 303, headers: { Location: next, 'Set-Cookie': sessionCookie(await makeSession(env), SESSION_DAYS * 86400), 'Cache-Control': 'no-store' } });
}

// ---------- API ----------
function sanitizeName(name) {
  const base = String(name || 'file').split(/[\\/]/).pop().normalize('NFC');
  return base.replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file';
}
const randomId = () => b64url(crypto.getRandomValues(new Uint8Array(6))).replace(/[-_]/g, 'x').toLowerCase();

async function serveObject(req, env, key, { download = false } = {}) {
  const obj = await env.FILES.get(key, { range: req.headers, onlyIf: req.headers });
  if (obj === null) return json({ error: 'Not found' }, 404);
  const headers = new Headers(SECURITY_HEADERS);
  obj.writeHttpMetadata(headers);
  headers.set('ETag', obj.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'private, max-age=3600');
  if (download) headers.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(key.split('/').pop().replace(/^[a-z0-9]+-/, ''))}`);
  if (!('body' in obj)) return new Response(null, { status: 304, headers }); // conditional request matched
  if (obj.range && 'offset' in obj.range) {
    const { offset, length } = obj.range;
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set('Content-Length', String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers });
}

async function handleApi(req, env, url, ctx) {
  const p = decodeURIComponent(url.pathname);

  if (p === '/api/state' && req.method === 'GET') {
    const row = await env.DB.prepare('SELECT data, rev FROM state WHERE id = 1').first();
    return new Response(row ? row.data : 'null', { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-State-Rev': row ? String(row.rev) : '0', ...SECURITY_HEADERS } });
  }
  if (p === '/api/state' && req.method === 'PUT') {
    const body = await req.text();
    if (body.length > STATE_LIMIT) return json({ error: 'Progress data is too large for the database (2 MB). Export a backup and reset quiz history in Settings.' }, 413);
    const t = body.trim();
    if (!t.startsWith('{') || !t.endsWith('}')) return json({ error: 'Invalid state' }, 400);
    const now = new Date().toISOString();
    // Optimistic concurrency: the client says which revision it edited; if another device saved since, return 409 + latest.
    const base = req.headers.get('X-Base-Rev') || '0';
    const conflict = async () => { const cur = await env.DB.prepare('SELECT data, rev FROM state WHERE id = 1').first(); return json({ conflict: true, rev: String(cur.rev), data: cur.data }, 409); };
    let rev;
    if (base === '0') {
      const r = await env.DB.prepare('INSERT INTO state (id, data, rev, updated_at) VALUES (1, ?, 1, ?) ON CONFLICT(id) DO NOTHING').bind(body, now).run();
      if (!r.meta.changes) return conflict();
      rev = 1;
    } else {
      const r = await env.DB.prepare('UPDATE state SET data = ?, rev = rev + 1, updated_at = ? WHERE id = 1 AND rev = ?').bind(body, now, Number(base)).run();
      if (!r.meta.changes) return conflict();
      rev = Number(base) + 1;
    }
    // One rolling backup per day in R2 (overwritten through the day).
    ctx.waitUntil(env.FILES.put(`backups/state-${now.slice(0, 10)}.json`, body, { httpMetadata: { contentType: 'application/json' } }));
    return json({ ok: true, rev: String(rev) });
  }
  if (p === '/api/files' && req.method === 'POST') {
    const name = sanitizeName(url.searchParams.get('name'));
    const stored = `${randomId()}-${name}`;
    const len = Number(req.headers.get('Content-Length') || 0);
    if (!req.body || !len) return json({ error: 'Empty upload' }, 400);
    await env.FILES.put(`materials/${stored}`, req.body, { httpMetadata: { contentType: mimeFor(name) } });
    return json({ file: stored, size: len });
  }
  if (p.startsWith('/api/files/') && req.method === 'DELETE') {
    const name = p.slice('/api/files/'.length);
    if (!name || name.includes('/') || name.includes('..')) return json({ error: 'Bad path' }, 400);
    await env.FILES.delete(`materials/${name}`);
    return json({ ok: true });
  }
  if (p === '/api/packs' && req.method === 'GET') {
    const list = await env.FILES.list({ prefix: 'question-packs/' });
    const packs = await Promise.all(list.objects.filter((o) => o.key.toLowerCase().endsWith('.json')).map(async (o) => {
      const file = o.key.slice('question-packs/'.length);
      try {
        const data = await (await env.FILES.get(o.key)).json();
        return { file, name: data.name || file, questions: Array.isArray(data) ? data : data.questions || [] };
      } catch (e) { return { file, name: file, error: String(e.message || e), questions: [] }; }
    }));
    return json(packs);
  }
  if (p === '/api/packs' && req.method === 'POST') {
    const name = sanitizeName(url.searchParams.get('name') || 'pack.json').replace(/(\.json)?$/i, '.json');
    const text = await req.text();
    try { const d = JSON.parse(text); if (!Array.isArray(d) && !Array.isArray(d.questions)) throw new Error('needs a "questions" array'); }
    catch (e) { return json({ error: `Invalid pack: ${e.message}` }, 400); }
    await env.FILES.put(`question-packs/${name}`, text, { httpMetadata: { contentType: 'application/json' } });
    return json({ ok: true, file: name });
  }
  if (p.startsWith('/api/packs/') && req.method === 'DELETE') {
    const name = p.slice('/api/packs/'.length);
    if (!name || name.includes('/') || name.includes('..')) return json({ error: 'Bad path' }, 400);
    await env.FILES.delete(`question-packs/${name}`);
    return json({ ok: true });
  }
  if (p === '/api/info' && req.method === 'GET') {
    return json({ mode: 'cloud', dataDir: 'Cloudflare D1 (progress) + R2 (files)', materialsDir: 'R2: materials/', packsDir: 'R2: question-packs/', backupsDir: 'R2: backups/' });
  }
  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (!env.SESSION_SECRET || !env.APP_PASSWORD) {
      return new Response('StudyBuddy is not configured yet: set the APP_PASSWORD and SESSION_SECRET secrets (see README.md → Put it online).', { status: 500 });
    }
    if (url.pathname === '/login') return handleLogin(req, env);
    if (url.pathname === '/logout') return new Response(null, { status: 303, headers: { Location: '/login', 'Set-Cookie': sessionCookie('', 0) } });

    if (!(await validSession(req, env))) {
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/files/')) return json({ error: 'Not signed in' }, 401);
      return Response.redirect(`${url.origin}/login?next=${encodeURIComponent(url.pathname + url.search)}`, 302);
    }

    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, env, url, ctx);
      if (url.pathname.startsWith('/files/')) {
        const name = decodeURIComponent(url.pathname.slice('/files/'.length));
        if (!name || name.includes('/') || name.includes('..')) return json({ error: 'Bad path' }, 400);
        return await serveObject(req, env, `materials/${name}`, { download: url.searchParams.has('download') });
      }
      return withSecurity(await env.ASSETS.fetch(req));
    } catch (e) {
      return json({ error: String(e.message || e) }, 500);
    }
  },
};
