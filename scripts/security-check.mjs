import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src', 'server', 'api', 'server.ts', 'public'];
const EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);

const FORBIDDEN = [
  { name: 'dangerouslySetInnerHTML', pattern: /\bdangerouslySetInnerHTML\b/ },
  { name: 'innerHTML', pattern: /\.\s*innerHTML\b/ },
  { name: 'outerHTML', pattern: /\.\s*outerHTML\b/ },
  { name: 'document.write', pattern: /\bdocument\s*\.\s*write\b/ },
  { name: 'eval()', pattern: /\beval\s*\(/ },
  { name: 'new Function', pattern: /\bnew\s+Function\b/ },
  { name: 'Google API key literal', pattern: /AIza[0-9A-Za-z_-]{20,}/ },
  { name: 'Token-like literal', pattern: /AQ\.Ab8[0-9A-Za-z_-]{10,}/ },
];

const findings = [];

function walk(target) {
  if (!fs.existsSync(target)) return;
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(target)) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      walk(path.join(target, entry));
    }
    return;
  }
  if (!EXTS.has(path.extname(target))) return;
  const content = fs.readFileSync(target, 'utf8');
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const rule of FORBIDDEN) {
      if (rule.pattern.test(lines[i])) {
        findings.push(`${target}:${i + 1} [${rule.name}]`);
      }
    }
  }
}

for (const root of ROOTS) {
  walk(root);
}

if (findings.length > 0) {
  console.error('Security scan failed:\n' + findings.join('\n'));
  process.exit(1);
}

console.log('Security scan passed: no forbidden DOM sinks, eval, or key literals found.');
