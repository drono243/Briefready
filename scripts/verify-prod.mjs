import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const assetsDir = path.join(distDir, 'assets');
const indexHtmlPath = path.join(distDir, 'index.html');

function fail(msg) {
  console.error(`FAIL ${msg}`);
  process.exitCode = 1;
}

if (!fs.existsSync(indexHtmlPath)) {
  console.error('dist/index.html not found. Run NODE_ENV=production npm run build first.');
  process.exit(1);
}

const html = fs.readFileSync(indexHtmlPath, 'utf8');

// 1. Verify no inline executable <script> tags exist (keeps script-src CSP strict).
const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
for (const [, attrs, content] of scriptTags) {
  const hasSrc = /\bsrc\s*=/.test(attrs);
  if (!hasSrc && content.trim().length > 0) {
    fail(`Inline <script> found in dist/index.html (violates strict script-src CSP).`);
  }
}

// 2. Verify no inline event handlers (onclick=, onload=, etc.).
if (/\son[a-z]+\s*=/i.test(html)) {
  fail('Inline event handler attribute found in dist/index.html.');
}

// 3. Verify LICENSE and vercel.json SPA rewrite exist.
if (!fs.existsSync(path.join(root, 'LICENSE'))) {
  fail('LICENSE file missing.');
}
const vercelConfig = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const hasSpaFallback = Array.isArray(vercelConfig.rewrites) &&
  vercelConfig.rewrites.some((r) => r.destination === '/index.html');
if (!hasSpaFallback) {
  fail('vercel.json is missing the SPA fallback rewrite to /index.html.');
}

// 4. Verify bundle budgets (gzipped sizes).
const assetFiles = fs.readdirSync(assetsDir);
const gzipSize = (fileName) => {
  const buf = fs.readFileSync(path.join(assetsDir, fileName));
  return zlib.gzipSync(buf).length;
};

let authGzTotal = 0;
let entryGz = 0;

for (const file of assetFiles) {
  if (!file.endsWith('.js')) continue;
  if (/^(Auth|auth|TextSwap)-/.test(file)) {
    authGzTotal += gzipSize(file);
  }
  if (/^index-/.test(file)) {
    entryGz = gzipSize(file);
  }
}

const entryKb = entryGz / 1024;
const authKb = authGzTotal / 1024;

if (entryGz === 0) fail('Entry index-*.js chunk not found.');
if (entryKb > 60) fail(`Entry chunk too large: ${entryKb.toFixed(2)} KB gz (budget 60 KB gz).`);
if (authKb > 15) fail(`Auth chunk group too large: ${authKb.toFixed(2)} KB gz (budget 15 KB gz).`);

console.log(`PASS dist/index.html has zero inline scripts or event handlers`);
console.log(`PASS LICENSE and vercel.json SPA rewrite verified`);
console.log(`INFO Entry chunk: ${entryKb.toFixed(2)} KB gz (budget 60 KB)`);
console.log(`INFO Auth chunk group: ${authKb.toFixed(2)} KB gz (budget 15 KB)`);

if (process.exitCode && process.exitCode !== 0) {
  process.exit(process.exitCode);
}
