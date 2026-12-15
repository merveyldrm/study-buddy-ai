// Copies the KaTeX math renderer into public/vendor/katex so it can be served as a static asset
// (needed for Cloudflare; the local Node server also serves it from there).
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'node_modules', 'katex', 'dist');
const dest = path.join(__dirname, '..', 'public', 'vendor', 'katex');
if (!fs.existsSync(src)) { console.error('KaTeX not installed — run "npm install" first.'); process.exit(1); }
fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });
for (const f of ['katex.min.js', 'katex.min.css']) fs.copyFileSync(path.join(src, f), path.join(dest, f));
fs.mkdirSync(path.join(dest, 'contrib'), { recursive: true });
fs.copyFileSync(path.join(src, 'contrib', 'auto-render.min.js'), path.join(dest, 'contrib', 'auto-render.min.js'));
fs.cpSync(path.join(src, 'fonts'), path.join(dest, 'fonts'), { recursive: true, filter: (p) => !/\.(ttf|woff)$/.test(p) }); // woff2 is enough for modern browsers
console.log('KaTeX copied to public/vendor/katex');
