import assert from 'node:assert/strict';
import test from 'node:test';
import { DEPOSITS, MAXR, NO_RELIGION, SUPPLY_KINDS, createSimulation, generateWorld, stepSimulation, TICKS_PER_YEAR } from '../sim';
import { MODE_SWITCH_EVERY, modeCycle, modeForSwipe } from '../bench/modeCycle';
import { BENCHMARK, DIRECTIONS } from '../bench/benchmark';
import {
  FERTILITY_EDGES,
  GLYPHS,
  LOYALTY_EDGES,
  MARK_BLOC,
  MARK_LABEL,
  MARK_REBEL,
  MODES,
  MapModeId,
  OWN_FAITH_EDGES,
  POLITICAL,
  RELIGION_SHADES,
  RELIGION_SHARE_EDGES,
  POPULATION_EDGES,
  SATISFACTION_EDGES,
  SUPPLY_EDGES,
  allModes,
  bucketOf,
  createModeData,
  fillModeData,
  labelText,
  modeColors,
  modeKey,
  modeLegend,
  modeSignature,
  parseModeKey,
} from './mapModes';

test('values fall into buckets by their lower edges', () => {
  assert.equal(bucketOf(-100, SATISFACTION_EDGES), 0);
  assert.equal(bucketOf(-20, SATISFACTION_EDGES), 1);
  assert.equal(bucketOf(-0.5, SATISFACTION_EDGES), 3, 'just below 0 is red');
  assert.equal(bucketOf(0, SATISFACTION_EDGES), 4, '0 starts the green side');
  assert.equal(bucketOf(100, SATISFACTION_EDGES), SATISFACTION_EDGES.length);
  assert.equal(bucketOf(9, POPULATION_EDGES), 0);
  assert.equal(bucketOf(150, POPULATION_EDGES), POPULATION_EDGES.length);
  assert.equal(bucketOf(119, SUPPLY_EDGES), SUPPLY_EDGES.length - 1);
  assert.equal(bucketOf(120, SUPPLY_EDGES), SUPPLY_EDGES.length, 'dark red from 120 %');
});

test('every mode has one color per bucket, 8 to 12 buckets', () => {
  for (const mode of allModes()) {
    if (mode.id === MapModeId.Political || mode.id === MapModeId.Deposits) continue;
    if (mode.id === MapModeId.Faith && mode.sub === 0) {
      // One color per religion slot and shade.
      assert.equal(modeColors(mode).length, MAXR * RELIGION_SHADES);
      continue;
    }
    const colors = modeColors(mode);
    const edges =
      mode.id === MapModeId.Satisfaction
        ? SATISFACTION_EDGES
        : mode.id === MapModeId.Population
          ? POPULATION_EDGES
          : mode.id === MapModeId.Supply
            ? SUPPLY_EDGES
            : mode.id === MapModeId.Faith
              ? OWN_FAITH_EDGES
              : mode.id === MapModeId.Loyalty
                ? LOYALTY_EDGES
                : FERTILITY_EDGES[mode.sub];
    assert.equal(colors.length, edges.length + 1, modeKey(mode));
    assert.ok(colors.length >= 8 && colors.length <= 12, modeKey(mode));
    assert.equal(modeLegend(mode)!.entries.length, colors.length);
  }
  assert.equal(modeLegend(POLITICAL), null, 'no legend bar in Political');
  const kinds = modeLegend({ id: MapModeId.Deposits, sub: 0 })!.entries;
  assert.equal(kinds.length, DEPOSITS.length - 1, 'every deposit kind in the legend');
  assert.equal(new Set(kinds.map((e) => e.color)).size, kinds.length, 'one distinct color per kind');
  assert.equal(modeColors({ id: MapModeId.Deposits, sub: 0 }).length, DEPOSITS.length - 1);
});

test('mode keys round trip; missing or unknown keys give Political', () => {
  for (const mode of allModes()) assert.deepEqual(parseModeKey(modeKey(mode)), mode);
  assert.equal(modeKey({ id: MapModeId.Supply, sub: 1 }), 'supply.water');
  assert.deepEqual(parseModeKey(undefined), POLITICAL);
  assert.deepEqual(parseModeKey(42), POLITICAL);
  assert.deepEqual(parseModeKey('weather'), POLITICAL);
  assert.deepEqual(parseModeKey('supply.mana'), POLITICAL);
  assert.deepEqual(parseModeKey('population.food'), POLITICAL);
});

test('labels have at most 4 characters and glyphs for each of them', () => {
  for (const v of [-100, -5, 0, 7, 120, 999, 1000, 1499, 25_000, 999_999]) {
    const text = labelText(v);
    assert.ok(text.length <= 4, `${v} → ${text}`);
    for (const ch of text) assert.ok(GLYPHS[ch], ch);
  }
  assert.equal(labelText(1499), '1k');
});

test('the buffer holds buckets, numbers and rebel marks of the settlements', () => {
  const sim = createSimulation(generateWorld({ seed: 7 }));
  for (let t = 0; t < 60 * TICKS_PER_YEAR && !sim.gameOver; t++) stepSimulation(sim);
  const data = createModeData();
  data.id = MapModeId.Satisfaction;
  assert.ok(fillModeData(sim, data));
  assert.equal(fillModeData(sim, data), false, 'nothing changed');
  let settled = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] === 0) {
      assert.equal(data.bucket[c], 0, 'no fill without people');
      assert.equal(data.mark[c], 0);
      continue;
    }
    settled++;
    assert.equal(data.label[c], Math.round(sim.satisfaction[c]));
    assert.equal(data.bucket[c], bucketOf(sim.satisfaction[c], SATISFACTION_EDGES) + 1);
    assert.equal(data.mark[c] & MARK_REBEL, 0, 'the "may rebel" frame moved to Loyalty');
  }
  assert.ok(settled > 0);

  data.id = MapModeId.Fertility;
  data.sub = 2;
  assert.ok(fillModeData(sim, data));
  let free = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    assert.equal(data.mark[c] & MARK_LABEL, 0, 'no numbers for fertility');
    if (sim.cellPop[c] === 0 && data.bucket[c] > 0) free++;
  }
  assert.ok(free > 0, 'fertility colors free land too');

  // Food and Water show the final yield (buildings and modifiers included, cellSupply), Wood/Stone the resource in percent.
  data.sub = 0;
  fillModeData(sim, data);
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (data.bucket[c] === 0) continue;
    assert.equal(data.bucket[c], bucketOf(sim.cellSupply[c * SUPPLY_KINDS], FERTILITY_EDGES[0]) + 1);
  }
  const land = data.bucket.findIndex((b) => b > 0);
  sim.cellSupply[land * SUPPLY_KINDS] = 1000;
  assert.ok(fillModeData(sim, data), 'a changed yield (e.g. a new building) refreshes the buffer');
  assert.equal(data.bucket[land], FERTILITY_EDGES[0].length + 1);

  // Deposits: the bucket is the kind.
  data.id = MapModeId.Deposits;
  data.sub = 0;
  fillModeData(sim, data);
  for (let c = 0; c < sim.world.cellCount; c++) assert.equal(data.bucket[c], sim.world.deposit[c]);
});

test('the tile signature follows the mode and its values, Political adds nothing', () => {
  const sim = createSimulation(generateWorld({ seed: 3 }));
  const cells = new Int32Array(sim.world.cellCount).map((_, i) => i);
  const data = createModeData();
  fillModeData(sim, data);
  const base = 0x811c9dc5;
  assert.equal(modeSignature(base, data, cells), base);
  data.id = MapModeId.Population;
  fillModeData(sim, data);
  const pop = modeSignature(base, data, cells);
  assert.notEqual(pop, base);
  data.id = MapModeId.Supply;
  fillModeData(sim, data);
  const food = modeSignature(base, data, cells);
  assert.notEqual(food, pop);
  data.sub = 2;
  fillModeData(sim, data);
  assert.notEqual(modeSignature(base, data, cells), food, 'sub-mode');
  const before = modeSignature(base, data, cells);
  const c = data.mark.findIndex((m) => (m & MARK_LABEL) !== 0);
  assert.ok(c >= 0);
  data.label[c] += 1;
  assert.notEqual(modeSignature(base, data, cells), before, 'a shown number changed');
});

test('the modes scenario goes through every mode and sub-mode, Political last', () => {
  const cycle = modeCycle();
  assert.equal(cycle.length, allModes().length);
  assert.deepEqual(cycle[cycle.length - 1], POLITICAL);
  const swipes = DIRECTIONS.length * BENCHMARK.swipesPerDirection;
  const seen = new Set<string>();
  for (let i = 0; i < swipes; i++) seen.add(modeKey(modeForSwipe(i)));
  assert.equal(seen.size, cycle.length, 'all modes within one world');
  assert.deepEqual(modeForSwipe(MODE_SWITCH_EVERY - 1), modeForSwipe(0));
  assert.equal(MODES[modeForSwipe(0).id].key, 'satisfaction');
});

test('the loyalty buckets turn from red to green at the restless threshold 45', async () => {
  const { MANDATE } = await import('../sim');
  assert.equal(MANDATE.threshold, 45);
  assert.equal(LOYALTY_EDGES[3], MANDATE.threshold);
  assert.equal(bucketOf(44.9, LOYALTY_EDGES), 3, 'the last red bucket');
  assert.equal(bucketOf(45, LOYALTY_EDGES), 4, 'the first not restless');
  assert.equal(modeColors({ id: MapModeId.Loyalty, sub: 0 }).length, LOYALTY_EDGES.length + 1);
});

test('Faith and Loyalty fill from the religions and the Mandate', () => {
  const sim = createSimulation(generateWorld({ seed: 7 }));
  for (let t = 0; t < 80 * TICKS_PER_YEAR && !sim.gameOver; t++) stepSimulation(sim);
  const data = createModeData();
  data.id = MapModeId.Faith;
  data.sub = 0;
  fillModeData(sim, data);
  const st = sim.religion;
  let colored = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    const r = st.hexRel[c];
    if (sim.cellPop[c] === 0 || r === NO_RELIGION) {
      assert.equal(data.bucket[c], 0);
      continue;
    }
    assert.ok(r < MAXR);
    assert.equal(data.bucket[c], r * RELIGION_SHADES + bucketOf(st.hexShare[c], RELIGION_SHARE_EDGES) + 1);
    assert.equal(data.mark[c] & MARK_LABEL, 0, 'no numbers for Religions');
    colored++;
  }
  assert.ok(colored > 0);

  data.sub = 1;
  fillModeData(sim, data);
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] === 0) continue;
    assert.equal(data.label[c], st.hexOwn[c]);
    assert.equal(data.bucket[c], bucketOf(st.hexOwn[c], OWN_FAITH_EDGES) + 1);
  }

  data.id = MapModeId.Loyalty;
  data.sub = 0;
  fillModeData(sim, data);
  const m = sim.mandate;
  let settled = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] === 0 || sim.world.owner[c] === 0 || m.loyalty[c] < 0) {
      assert.equal(data.bucket[c], 0);
      continue;
    }
    settled++;
    assert.equal(data.label[c], Math.round(m.loyalty[c]));
    assert.equal((data.mark[c] & MARK_REBEL) !== 0, m.restless[c] === 1);
    const id = m.blocId[c];
    assert.equal((data.mark[c] & MARK_BLOC) !== 0, id >= 0 && m.blocActive[id] === 1);
  }
  assert.ok(settled > 0);
});
