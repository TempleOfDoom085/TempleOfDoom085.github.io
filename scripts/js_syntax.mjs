// Parse-only JavaScript checks shared by check_js.mjs and check_inline_js.mjs.
//
// Classic scripts are compiled with vm.Script, which parses them exactly as a
// browser <script> would (no CommonJS wrapper, so a stray top-level `return` or
// `await` is an error). ES modules go through `node --check --input-type=module`.
// Plain `node --check file.js` is NOT enough for modules: Node's module
// auto-detection lets an import/export file with a syntax error exit 0.
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

// Returns null when `code` parses, else "line N: message" (line counted from 1
// in the original file, `firstLine` being the line `code` starts on).
export function checkClassic(code, filename, firstLine = 1) {
  try {
    new vm.Script(code, { filename, lineOffset: firstLine - 1 });
    return null;
  } catch (e) {
    const where = String(e.stack || '').split('\n')[0].match(/:(\d+)$/);
    return `line ${where ? where[1] : '?'}: ${e.name}: ${e.message}`;
  }
}

export function checkModule(code, firstLine = 1) {
  // Pad with newlines so the reported line matches the original file.
  const r = spawnSync(process.execPath, ['--check', '--input-type=module'], {
    input: '\n'.repeat(firstLine - 1) + code,
    encoding: 'utf8',
  });
  if (r.status === 0) return null;
  const out = r.stderr || r.error?.message || 'unknown error';
  const line = out.match(/^\[stdin\]:(\d+)/m);
  const msg = out.split('\n').find((l) => /^\w*Error\b/.test(l)) || out.trim().split('\n').pop();
  return `line ${line ? line[1] : '?'}: ${msg}`;
}
