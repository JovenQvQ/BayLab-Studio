import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonProgress } from '../src/progress.mjs';
import { parsePrediction } from '../src/lessons.mjs';

test('a lesson accepts the displayed number and optional matching unit', () => {
  for (const value of ['2780', '2,780 mm', '2 780mm', '２，７８０ ｍｍ']) {
    assert.equal(parsePrediction(value, 'mm'), 2780);
  }
  for (const value of ['17,763.68', 'HK$17,763.68', 'HKD 17 763.68', '17763.68 HKD']) {
    assert.equal(parsePrediction(value, 'HK$'), 17763.68);
  }
  assert.equal(parsePrediction('32 pairs', 'pairs'), 32);
  assert.equal(parsePrediction('60.80', 'HK$'), 60.8);
});

test('a wrong unit or misplaced separator cannot turn into the right answer', () => {
  for (const value of ['HK$2780', '2,78,0 mm', '3,20', '2 20', '320 pairs', '', '320.0.0', '320e0']) {
    assert.equal(parsePrediction(value, 'mm'), null);
  }
  assert.equal(parsePrediction('60.80 mm', 'HK$'), null);
  assert.equal(parsePrediction('HK$60.80 HKD', 'HK$'), null);
  assert.equal(parsePrediction('32 mm', 'pairs'), null);
});

function browser() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

test('two lesson tabs can submit independently and reset without restoring stale answers', () => {
  const storage = browser();
  storage.setItem('unrelated', 'keep');
  storage.setItem('baylab-lessons-v2', '[false,false,true]');
  const a = lessonProgress(() => storage);
  const b = lessonProgress(() => storage);
  assert.equal(a.read()[2], true);
  assert.equal(b.read()[2], true);
  a.complete(0);
  b.complete(1);
  assert.deepEqual(a.read().slice(0, 3), [true, true, true]);
  b.reset();
  a.complete(7);
  assert.deepEqual(b.read(), [false, false, false, false, false, false, false, true]);
  assert.equal(storage.getItem('unrelated'), 'keep');
});

test('corrupt, disabled or read-only storage never prevents a lesson or reset', () => {
  const broken = browser();
  broken.setItem('baylab-lessons-v2', '{');
  const disabled = () => {
    throw Error('Blocked');
  };
  for (const getStorage of [() => broken, disabled, () => ({ ...browser(), setItem: disabled })]) {
    const progress = lessonProgress(getStorage);
    assert.equal(progress.read().some(Boolean), false);
    progress.complete(3);
    assert.equal(progress.read()[3], true);
    progress.reset();
    assert.equal(progress.read().some(Boolean), false);
  }
});
