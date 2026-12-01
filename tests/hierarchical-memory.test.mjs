import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Load the dependency-free browser module without changing the extension's package type.
const source = await readFile(new URL('../hierarchical-memory.js', import.meta.url), 'utf8');
const { partitionMemory, validSecondaryCache, selectSecondaryBatch } =
    await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

const entries = Array.from({ length: 10 }, (_, index) => ({
    index, isUser: index % 2 === 0, eligible: true,
    summary: 'summary ' + index, key: 'key-' + index,
}));
let plan = partitionMemory(entries, 2, 3, true);
assert.deepEqual([...plan.raw], [8, 9]);
assert.deepEqual(plan.primary.map(entry => entry.index), [5, 6, 7]);
assert.equal(plan.older.length, 5);
plan = partitionMemory(entries, 1, 0, true);
assert.ok(plan.raw.has(8) && plan.raw.has(9));
assert.equal(plan.primary.length, 0);
plan = partitionMemory([{ ...entries[0], summary: '' }, { ...entries[1], eligible: false }, ...entries.slice(2)], 2, 3, false);
assert.ok(plan.raw.has(0));
assert.ok(!plan.raw.has(1) && plan.older.every(entry => entry.index !== 1));
const cache = { version: 1, configuration: 'cfg', memory: 'old memory', sourceKeys: ['key-0', 'key-1'] };
assert.equal(validSecondaryCache(cache, entries, 'cfg'), cache);
assert.equal(validSecondaryCache(cache, [{ ...entries[0], key: 'changed' }, ...entries.slice(1)], 'cfg'), null);
assert.equal(validSecondaryCache(cache, entries.slice(0, 1), 'cfg'), null);
assert.equal(validSecondaryCache(cache, entries, 'other'), null);
const options = { older: entries, cache, prompt: 'compress', maxBatch: 2, inputBudget: 1000, countTokens: value => value.length };
let batch = selectSecondaryBatch(options);
assert.deepEqual(batch.batch.map(entry => entry.index), [2, 3]);
assert.equal(JSON.parse(batch.messages[1].content).previousMemory, 'old memory');
batch = selectSecondaryBatch({ ...options, inputBudget: 1 });
assert.equal(batch.batch.length, 0);
console.log('Hierarchical memory helper tests passed');
