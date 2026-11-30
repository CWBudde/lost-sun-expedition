import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { expect, test } from 'vitest';

const SRC = resolve(import.meta.dirname, '../../src');

/** Which top-level src modules each module may import from (besides itself). */
const ALLOWED: Record<string, string[]> = {
  core: [],
  physics: ['core', 'table'],
  table: ['core'],
  rules: ['core'],
  sim: ['core', 'physics', 'table', 'rules'],
  render: ['core', 'table'],
  debug: ['core', 'table'],
  audio: ['core'],
  input: ['core'],
  ui: ['core'],
  persist: ['core'],
  app: ['core', 'physics', 'table', 'rules', 'sim', 'render', 'debug', 'audio', 'input', 'ui', 'persist'],
};

/** Modules that must run headless: no three.js, no DOM. */
const HEADLESS = ['core', 'physics', 'table', 'rules', 'sim'];
const DOM_GLOBALS = /\b(window|document|navigator|localStorage|HTMLElement|requestAnimationFrame)\b/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
}

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

test('module import rules hold', () => {
  const problems: string[] = [];
  for (const file of walk(SRC)) {
    const rel = relative(SRC, file);
    const mod = rel.split(sep)[0] ?? '';
    const allowed = ALLOWED[mod];
    if (!allowed) {
      problems.push(`${rel}: unknown module "${mod}"`);
      continue;
    }
    const code = stripComments(readFileSync(file, 'utf8'));
    for (const m of code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1] ?? '';
      if (spec.startsWith('.')) {
        const target = relative(SRC, resolve(file, '..', spec)).split(sep)[0] ?? '';
        if (target !== mod && !allowed.includes(target))
          problems.push(`${rel}: may not import ${target} (${spec})`);
      } else if (HEADLESS.includes(mod)) {
        problems.push(`${rel}: headless module imports package "${spec}"`);
      }
    }
    if (HEADLESS.includes(mod) && DOM_GLOBALS.test(code))
      problems.push(`${rel}: headless module uses a DOM global`);
    if (HEADLESS.includes(mod) && /Math\.random|Date\.now|performance\.now/.test(code))
      problems.push(`${rel}: headless module uses a non-deterministic source`);
  }
  expect(problems).toEqual([]);
});
