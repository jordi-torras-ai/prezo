import test from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from '../dist/compiler.js';

const base = { version: 1, title: 'Opacity', slides: [{ id: 'first', source: 'a.md', template: 'text' }, { id: 'second', source: 'b.md', template: 'text' }] };

test('slide opacity defaults to opaque, inherits the deck value, and accepts a transparent override', () => {
  assert.equal(validateConfig(base).slides[0].backgroundOpacity, 1);
  const config = validateConfig({ ...base, slideBackgroundOpacity: .65, slides: [base.slides[0], { ...base.slides[1], backgroundOpacity: 0 }] });
  assert.equal(config.slideBackgroundOpacity, .65);
  assert.equal(config.slides[0].backgroundOpacity, .65);
  assert.equal(config.slides[1].backgroundOpacity, 0);
});

test('opacity rejects values outside zero to one and nonnumeric input', () => {
  for (const opacity of [-.1, 1.1, '0.5', null, NaN, Infinity]) {
    assert.throws(() => validateConfig({ ...base, slideBackgroundOpacity: opacity }), /slideBackgroundOpacity/);
    assert.throws(() => validateConfig({ ...base, slides: [{ ...base.slides[0], backgroundOpacity: opacity }] }), /backgroundOpacity/);
  }
});
