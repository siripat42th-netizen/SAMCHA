const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const docsDir = path.join(root, 'docs');
const wwwDir = path.join(root, 'app/src/main/assets/www');

function walkFiles(baseDir, rel = '') {
  const full = path.join(baseDir, rel);
  let out = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out = out.concat(walkFiles(baseDir, nextRel));
    } else {
      out.push(nextRel);
    }
  }
  return out.sort();
}

const docsFiles = walkFiles(docsDir);
const wwwFiles = walkFiles(wwwDir);
const docsSet = new Set(docsFiles);
const wwwSet = new Set(wwwFiles);

const onlyInWww = wwwFiles.filter(f => !docsSet.has(f));
const onlyInDocs = docsFiles.filter(f => !wwwSet.has(f) && f !== '.nojekyll');
assert.strictEqual(onlyInWww.length, 0, `Files only in Android www: ${onlyInWww.join(', ')}`);
assert.strictEqual(onlyInDocs.length, 0, `Files only in docs/: ${onlyInDocs.join(', ')}`);

for (const rel of wwwFiles) {
  const a = fs.readFileSync(path.join(wwwDir, rel));
  const b = fs.readFileSync(path.join(docsDir, rel));
  assert(a.equals(b), `Content mismatch between docs/ and Android www/ for: ${rel}`);
}

// Verify every local url(...) in CSS files exists
const cssFiles = docsFiles.filter(f => f.startsWith('css/') && f.endsWith('.css'));
for (const cssRel of cssFiles) {
  const cssText = fs.readFileSync(path.join(docsDir, cssRel), 'utf8');
  const cssFolder = path.dirname(path.join(docsDir, cssRel));
  const urlMatches = [...cssText.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)];
  for (const m of urlMatches) {
    const rawRef = m[1].trim();
    if (!rawRef || rawRef.startsWith('data:') || rawRef.startsWith('http://') || rawRef.startsWith('https://')) continue;
    const cleanRef = rawRef.split('#')[0].split('?')[0];
    const targetPath = path.resolve(cssFolder, cleanRef);
    assert(fs.existsSync(targetPath), `Missing CSS asset referenced in ${cssRel}: ${rawRef}`);
  }
}

// Verify every local src/href in HTML files exists and zero duplicate IDs
for (const htmlRel of ['index.html', 'player.html', 'mc.html']) {
  const html = fs.readFileSync(path.join(docsDir, htmlRel), 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const seen = new Set();
  for (const id of ids) {
    assert(!seen.has(id), `Duplicate HTML id="${id}" in ${htmlRel}`);
    seen.add(id);
  }
  const refs = [...html.matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  for (const ref of refs) {
    if (!ref || ref.startsWith('data:') || ref.startsWith('http://') || ref.startsWith('https://') || ref.startsWith('#')) continue;
    const cleanRef = ref.split('#')[0].split('?')[0];
    const targetPath = path.join(docsDir, cleanRef);
    assert(fs.existsSync(targetPath), `Missing HTML asset in ${htmlRel}: ${ref}`);
  }
}

console.log(`PASS docs/ <-> Android www/ parity (${wwwFiles.length} files); zero missing CSS/HTML local assets; zero duplicate HTML IDs.`);
