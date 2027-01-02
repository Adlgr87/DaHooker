#!/usr/bin/env node
/**
 * Fail fast on an unsupported Node.js version.
 *
 * On Node 20 the first symptom is a cryptic Vitest worker error
 * ("Failed to start forks worker" / undici), which says nothing about the
 * actual cause. `npm test` runs this first, and `.nvmrc` pins the version for
 * nvm/fnm/mise users.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const range = pkg.engines?.node;

const current = process.versions.node;

if (!range) process.exit(0);

function parse(version) {
  return String(version)
    .split('.')
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10));
}

function compare(left, right) {
  const [x, y, z] = parse(left);
  const [u, v, w] = parse(right);
  if (x !== u) return x - u;
  if (y !== v) return y - v;
  return z - w;
}

/** Minimal semver-range check: supports `^`, `~`, `>=`, `>`, `<=`, `<` and `||`. */
function satisfies(version, spec) {
  return spec.split('||').some((alternative) =>
    alternative
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .every((part) => {
        const match = part.match(/^(>=|<=|>|<|\^|~)?\s*(\d+(?:\.\d+){0,2})$/);
        if (!match) return false;
        const [, operator = '', target] = match;
        const order = compare(version, target);
        const [major, minor, patch] = parse(target);
        const [x, y, z] = parse(version);
        switch (operator) {
          case '>=':
            return order >= 0;
          case '<=':
            return order <= 0;
          case '>':
            return order > 0;
          case '<':
            return order < 0;
          case '~':
            return x === major && y === minor && order >= 0;
          case '^':
            if (major > 0) return x === major && order >= 0;
            if (minor > 0) return x === 0 && y === minor && order >= 0;
            return x === 0 && y === 0 && z === patch;
          default:
            return order === 0;
        }
      }),
  );
}

if (satisfies(current, range)) process.exit(0);

console.error(
  [
    `DaHooker needs Node ${range}, but this shell is running ${current}.`,
    'Select a supported version (the repository ships .nvmrc):',
    '  nvm use      # or: fnm use / mise install',
    'Then run npm test again.',
    '',
  ].join('\n'),
);
process.exit(1);
