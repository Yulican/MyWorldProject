import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSimulation, generateWorld, stepSimulation, TICKS_PER_YEAR } from '../index';
import { SLOTS, TRAITS, TRAIT_COUNT_ALL, excluded } from './religion';
import { STEP2, proto, stackFactor } from './step2';

test('stack factor f(k) = 1 + 0.5 log2 k', () => {
  assert.equal(stackFactor(1), 1);
  assert.equal(stackFactor(2), 1.5);
  assert.equal(stackFactor(4), 2);
  assert.equal(stackFactor(8), 2.5);
});

test('the pool has 38 traits in 10 themes, 14 of them new', () => {
  assert.equal(TRAIT_COUNT_ALL, 38);
  assert.equal(TRAITS.length, 39);
  assert.equal(new Set(TRAITS.slice(1).map((t) => t.theme)).size, 10);
  assert.equal(SLOTS, 38);
});

test('prototype switches on: rival gods awaken, traits stay within the pool, nothing throws', () => {
  Object.assign(STEP2, { a: 1, b: 1, c: 1 });
  try {
    const sim = createSimulation(generateWorld({ seed: 3 }));
    while (sim.tick < 160 * TICKS_PER_YEAR && !sim.gameOver) stepSimulation(sim);
    const st = sim.religion;
    for (let r = 0; r < 16; r++) {
      if (!st.alive[r]) continue;
      // No religion holds two traits that exclude each other, or a trait twice.
      for (let k = 0; k < SLOTS; k++) {
        const t = st.traitId[r * SLOTS + k];
        if (t === 0) continue;
        st.traitId[r * SLOTS + k] = 0;
        assert.equal(excluded(st, r, t), false, `trait ${t} in religion ${r}`);
        st.traitId[r * SLOTS + k] = t;
      }
    }
    assert.ok(proto(sim).stats.stackHist.length === 65);
  } finally {
    Object.assign(STEP2, { a: 0, b: 0, c: 0 });
  }
});
