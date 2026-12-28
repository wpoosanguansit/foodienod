// Run Lean on both proof files and stop the build on any failure or warning.
// Set LEAN to override the Lean executable (used to test the build gate).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lean = process.env.LEAN || 'lean';
const files = ['proofs/Foodienod.lean', 'proofs/SeedData.lean', 'proofs/UsaMap.lean', 'proofs/UsaSeedData.lean'];
const buildDir = mkdtempSync(join(tmpdir(), 'foodienod-lean-'));
let failed = false;

try {
  for (const rel of files) {
    const path = join(root, rel);
    if (!existsSync(path)) {
      console.error(`Missing proof file: ${rel}`);
      failed = true;
      continue;
    }
    const args = ['-R', 'proofs', path];
    // Every file writes an olean so the next proof file can import it.
    args.push('-o', join(buildDir, `${rel.replace(/^proofs\//, '').replace(/\.lean$/, '')}.olean`));
    const result = spawnSync(lean, args, {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, LEAN_PATH: buildDir },
    });
    if (result.error) {
      console.error(`Could not run Lean (${lean}): ${result.error.message}`);
      process.exit(1);
    }
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    if (output) process.stdout.write(output);
    if (result.status !== 0) {
      console.error(`Lean failed for ${rel} (exit ${result.status ?? 'null'})`);
      failed = true;
      continue;
    }
    if (/\bwarning:/i.test(output) || /\berror:/i.test(output) || /\bsorry\b/i.test(output)) {
      console.error(`Lean emitted warnings or errors for ${rel}`);
      failed = true;
      continue;
    }
    console.log(`Lean OK: ${rel} (exit 0, no warnings)`);
  }
} finally {
  rmSync(buildDir, { recursive: true, force: true });
}

if (failed) process.exit(1);
