import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assertRuntimeModuleBoundary } from '../../scripts/runtime-dependency-boundary.mjs';

test('no temporary security exception configuration remains active', () => {
  assert.equal(fs.existsSync(new URL('../../config/security-exceptions.json', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../../scripts/security-exception-policy.mjs', import.meta.url)), false);
});

test('the browser bundle rejects build/test modules, including nested Windows paths', () => {
  assert.doesNotThrow(() => assertRuntimeModuleBoundary(['/app/node_modules/react/index.js', '/app/src/App.jsx']));
  for (const name of ['picomatch', 'vite', 'vitest']) {
    assert.throws(() => assertRuntimeModuleBoundary([`C:\\app\\node_modules\\nested\\node_modules\\${name}\\index.js`]), /must not be bundled/);
  }
});
