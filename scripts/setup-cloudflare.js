// One-command Cloudflare setup & deploy for StudyBuddy:  npm run cf:setup
// Safe to re-run: it reuses the database/bucket if they already exist.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const ROOT = path.join(__dirname, '..');
const CONFIG = path.join(ROOT, 'wrangler.jsonc');
const DB_NAME = 'studybuddy';
const BUCKET = 'studybuddy-files';

const c = { b: (s) => `\x1b[1m${s}\x1b[0m`, g: (s) => `\x1b[32m${s}\x1b[0m`, y: (s) => `\x1b[33m${s}\x1b[0m`, r: (s) => `\x1b[31m${s}\x1b[0m` };
const step = (s) => console.log(`\n${c.b('▸ ' + s)}`);

function wrangler(args, { input, inherit = false, allowFail = false } = {}) {
  const res = spawnSync('npx', ['wrangler', ...args], { cwd: ROOT, shell: true, input, encoding: 'utf8', stdio: inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'] });
  const out = `${res.stdout || ''}${res.stderr || ''}`;
  if (res.status !== 0 && !allowFail) { console.error(out); throw new Error(`wrangler ${args[0]} ${args[1] || ''} failed`); }
  return { ok: res.status === 0, out };
}
const ask = (q) => new Promise((resolve) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); resolve(a.trim()); }); });

(async () => {
  console.log(c.b('\nStudyBuddy → Cloudflare setup\n'));

  step('Checking your Cloudflare login');
  let who = wrangler(['whoami'], { allowFail: true });
  if (!who.ok || /not (authenticated|logged in)/i.test(who.out)) {
    console.log('Opening your browser to log in to Cloudflare (create a free account there if you need one)…');
    wrangler(['login'], { inherit: true });
    who = wrangler(['whoami']);
  }
  console.log(c.g('Logged in.'));

  step('Copying the math renderer (KaTeX) into the app');
  spawnSync('node', ['scripts/copy-katex.js'], { cwd: ROOT, stdio: 'inherit' });

  step(`Database (D1: ${DB_NAME})`);
  let cfg = fs.readFileSync(CONFIG, 'utf8');
  if (cfg.includes('REPLACE_WITH_D1_ID')) {
    const list = wrangler(['d1', 'list', '--json'], { allowFail: true });
    let id = null;
    try { id = JSON.parse(list.out.slice(list.out.indexOf('['))).find((d) => d.name === DB_NAME)?.uuid; } catch {}
    if (!id) {
      const created = wrangler(['d1', 'create', DB_NAME]);
      id = (created.out.match(/"database_id":\s*"([0-9a-f-]{36})"/) || created.out.match(/database_id\s*=\s*"([0-9a-f-]{36})"/) || created.out.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/))?.[1];
      if (!id) { console.error(created.out); throw new Error('Could not read the new database id'); }
      console.log(c.g(`Created database ${id}`));
    } else console.log(c.g(`Using existing database ${id}`));
    cfg = cfg.replace('REPLACE_WITH_D1_ID', id);
    fs.writeFileSync(CONFIG, cfg);
  } else console.log(c.g('Already configured.'));
  wrangler(['d1', 'migrations', 'apply', DB_NAME, '--remote'], { input: 'y\n' });
  console.log(c.g('Database tables ready.'));

  step(`File storage (R2: ${BUCKET})`);
  const buckets = wrangler(['r2', 'bucket', 'list'], { allowFail: true });
  if (!buckets.ok && /enable R2|10042|R2 is not enabled|purchase/i.test(buckets.out)) {
    console.log(c.y('\nR2 is not enabled on your account yet.'));
    console.log('Open https://dash.cloudflare.com → R2 Object Storage → "Purchase R2 Plan"/"Enable R2" (the free tier: 10 GB, no charge).');
    console.log('Cloudflare asks for a payment card for this. Then run  npm run cf:setup  again.\n');
    process.exit(1);
  }
  if (!buckets.out.includes(BUCKET)) { wrangler(['r2', 'bucket', 'create', BUCKET]); console.log(c.g('Bucket created.')); }
  else console.log(c.g('Bucket exists.'));

  step('Deploying the app');
  const dep = wrangler(['deploy']);
  const url = (dep.out.match(/https:\/\/[^\s]+\.workers\.dev/) || [])[0];
  console.log(c.g(`Deployed${url ? ` → ${url}` : ''}`));

  step('Secrets');
  const secrets = wrangler(['secret', 'list'], { allowFail: true }).out;
  if (!secrets.includes('SESSION_SECRET')) {
    wrangler(['secret', 'put', 'SESSION_SECRET'], { input: crypto.randomBytes(32).toString('hex') + '\n' });
    console.log(c.g('Session signing key created.'));
  }
  if (!secrets.includes('APP_PASSWORD') || (await ask('Change your StudyBuddy password? (y/N) ')).toLowerCase() === 'y') {
    console.log('Choose the password you will use to sign in to StudyBuddy (at least 10 characters; typing is hidden):');
    wrangler(['secret', 'put', 'APP_PASSWORD'], { inherit: true });
  }

  // Optional: copy local progress + files to the cloud
  const localState = path.join(ROOT, 'data', 'state.json');
  const localFiles = fs.existsSync(path.join(ROOT, 'data', 'materials')) ? fs.readdirSync(path.join(ROOT, 'data', 'materials')) : [];
  const localPacks = fs.existsSync(path.join(ROOT, 'data', 'question-packs')) ? fs.readdirSync(path.join(ROOT, 'data', 'question-packs')).filter((f) => f.endsWith('.json')) : [];
  if (fs.existsSync(localState) || localFiles.length || localPacks.length) {
    const remote = wrangler(['d1', 'execute', DB_NAME, '--remote', '--json', '--command', '"SELECT COUNT(*) AS n FROM state"'], { allowFail: true }).out;
    const remoteEmpty = /"n":\s*0/.test(remote);
    const a = await ask(`\nCopy your local StudyBuddy data to the cloud (${fs.existsSync(localState) ? 'progress' : ''}${localFiles.length ? `, ${localFiles.length} files` : ''}${localPacks.length ? `, ${localPacks.length} question packs` : ''})?${remoteEmpty ? '' : c.y(' The cloud already has progress — it will be REPLACED.')} (y/N) `);
    if (a.toLowerCase() === 'y') {
      if (fs.existsSync(localState)) {
        const json = fs.readFileSync(localState, 'utf8');
        const sql = path.join(ROOT, 'data', '.import-state.sql');
        fs.writeFileSync(sql, `INSERT INTO state (id, data, rev, updated_at) VALUES (1, '${json.replace(/'/g, "''")}', 1, '${new Date().toISOString()}') ON CONFLICT(id) DO UPDATE SET data = excluded.data, rev = state.rev + 1, updated_at = excluded.updated_at;`);
        wrangler(['d1', 'execute', DB_NAME, '--remote', '--file', `"${sql}"`], { input: 'y\n' });
        fs.unlinkSync(sql);
        console.log(c.g('Progress copied.'));
      }
      for (const f of localFiles) { wrangler(['r2', 'object', 'put', `"${BUCKET}/materials/${f}"`, '--remote', '--file', `"${path.join(ROOT, 'data', 'materials', f)}"`]); console.log(c.g(`  ↑ ${f}`)); }
      for (const f of localPacks) { wrangler(['r2', 'object', 'put', `"${BUCKET}/question-packs/${f}"`, '--remote', '--content-type', 'application/json', '--file', `"${path.join(ROOT, 'data', 'question-packs', f)}"`]); console.log(c.g(`  ↑ pack ${f}`)); }
    }
  }

  console.log(`\n${c.g(c.b('Done!'))} Open ${c.b(url || 'your workers.dev URL (see the deploy output above)')} and sign in with your password.`);
  console.log('To publish changes later:  npm run deploy\n');
})().catch((e) => { console.error(c.r(`\n✗ ${e.message}`)); process.exit(1); });
