import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const input = (name) => new RegExp(`\\n {6}${name}: (.+)\\n`).exec(workflow)?.[1];
const always = () => {
  const block = /\n {6}test-model-always: \|\n((?: {8}\S.*\n)+)/.exec(workflow)?.[1] ?? '';
  return block
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
};

test('pull requests skip the tests the shared test model finds quiet, and the merge queue still runs every test', () => {
  assert.equal(input('test-model'), 'select');
  assert.equal(input('test-model-sample'), undefined, 'the pipeline default sample of 10% applies');
});

test('the tests whose inputs are not test files always run, and each listed file exists', () => {
  const listed = always();
  for (const file of [
    'test/integration/gate.test.mjs',
    'test/integration/package-types.test.mjs',
    'test/integration/review-browser.test.mjs',
    'test/integration/test-model.test.mjs',
    'test/integration/unit-tooling.test.mjs',
  ])
    assert.ok(listed.includes(file), file);
  for (const file of listed) assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), file);
});
