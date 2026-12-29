import assert from 'node:assert/strict';
import test from 'node:test';
import SessionParser from '../js/parser.js';

const text = { type: 'text', text: 'Reading' };
const tool = { type: 'tool_use', id: 'tool_1', name: 'Read', input: { file_path: 'a.txt' } };
const usage = { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 43, cache_read_input_tokens: 17 };
const line = (id, counts, ...content) =>
  JSON.stringify({ type: 'assistant', message: { id, usage: counts, content } });

test('split responses keep every step but contribute usage once', () => {
  const session = new SessionParser().parse([
    line('a', usage, text),
    line('a', usage, tool),
    line('b', { input_tokens: 500, output_tokens: 100 }, text),
  ].join('\n'));
  assert.deepEqual(session.totalTokens, { input: 1500, output: 300, cacheCreation: 43, cacheRead: 17 });
  assert.deepEqual(session.steps.map(s => s.type), ['assistant_text', 'tool_use', 'assistant_text']);
  assert.deepEqual(session.steps.map(s => s.tokens), [
    { input: 1000, output: 200 }, null, { input: 500, output: 100 },
  ]);
});

test('live lines share the counter, and an entry without usage does not claim the ID', () => {
  const parser = new SessionParser();
  parser.parse(line('a', undefined, text));
  assert.equal(parser.parse(line('a', usage, tool)).totalTokens.input, 1000);
  const duplicate = parser.parse(line('a', usage, text));
  assert.equal(duplicate.totalTokens.input, 0);
  assert.equal(duplicate.steps[0].tokens, null);
  assert.equal(new SessionParser().parse(line('a', usage, text)).totalTokens.input, 1000);
});

test('a multi-block response credits just one step', () => {
  const { steps } = new SessionParser().parse(line('a', usage, text, tool));
  assert.deepEqual(steps.map(s => s.tokens), [{ input: 1000, output: 200 }, null]);
});

test('entries without IDs still count independently', () => {
  const { totalTokens } = new SessionParser().parse([
    line(undefined, { input_tokens: 100, output_tokens: 10 }, text),
    line(undefined, { input_tokens: 200, output_tokens: 20 }, text),
  ].join('\n'));
  assert.equal(totalTokens.input, 300);
  assert.equal(totalTokens.output, 30);
});

test('a thinking-only line can carry the usage before a tool call', () => {
  const { steps } = new SessionParser().parse([
    line('a', usage, { type: 'thinking', thinking: 'Checking' }),
    line('a', usage, tool),
  ].join('\n'));
  assert.deepEqual(steps.map(s => s.tokens), [{ input: 1000, output: 200 }, null]);
});
