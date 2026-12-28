// Check that the proof map in proofs/README.md lists every Lean theorem and
// states the correct theorem count. Exit 1 when the map is stale.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['proofs/Foodienod.lean', 'proofs/SeedData.lean', 'proofs/UsaMap.lean', 'proofs/UsaSeedData.lean'];
const readmePath = join(root, 'proofs', 'README.md');

const names = [];
const sources = [];
for (const rel of files) {
  const path = join(root, rel);
  if (!existsSync(path)) {
    console.error(`Missing proof file: ${rel}`);
    process.exit(1);
  }
  const text = readFileSync(path, 'utf8');
  sources.push(text);
  for (const match of text.matchAll(/^\s*theorem\s+([A-Za-z0-9_?'!]+)/gm)) {
    names.push(match[1]);
  }
}

const readme = readFileSync(readmePath, 'utf8');
const missing = names.filter((name) => !readme.includes('`' + name + '`'));
const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
const stated = readme.match(/(\d+)\s+theorems/);
const problems = [];
const escapes = [];
for (let index = 0; index < files.length; index += 1) {
  const code = sources[index]
    .replace(/\/-[\s\S]*?-\//g, '')
    .replace(/--.*$/gm, '');
  for (const match of code.matchAll(/\b(sorry|admit|axiom|unsafe|native_decide)\b/g)) {
    escapes.push(`${files[index]}: ${match[1]}`);
  }
}
if (escapes.length) problems.push(`forbidden proof escapes: ${escapes.join(', ')}`);
if (missing.length) problems.push(`theorems missing from proofs/README.md: ${missing.join(', ')}`);
if (duplicates.length) problems.push(`duplicate theorem names: ${[...new Set(duplicates)].join(', ')}`);
if (!stated) problems.push('proofs/README.md does not state the theorem count');
else if (Number(stated[1]) !== names.length) {
  problems.push(`proofs/README.md states ${stated[1]} theorems, files have ${names.length}`);
}
if (problems.length) {
  for (const problem of problems) console.error(`Proof map error: ${problem}`);
  process.exit(1);
}
process.stdout.write(`Proof map OK: ${names.length} theorems listed in proofs/README.md, no proof escapes\n`);
