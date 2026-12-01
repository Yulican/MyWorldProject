import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { castGacha } from '../bench/castGacha';
import { declareWarsEverywhere } from '../bench/declareWars';
import { isRng } from './rng';
import { SAVE_HEADER_BYTES, SAVE_VERSION, adler32, continueSave, deserializeWorld, saveBytes, serializeWorld, startSave } from './save';
import { TICKS_PER_YEAR, createSimulation, stepSimulation, stepSimulationPart, type Simulation } from './society/simulation';
import { generateWorld } from './world/generate';
import { Ab, SHIFT_WETTER, castAbility } from './society/gacha';
import { makeVassal } from './society/mandate';
import { ABILITY_COUNT, castAs } from './society/gacha';
import { awaken } from './society/gods';
import { livingCivilizations } from './society/simulation';
import { Trait, religionYear } from './society/religion';
import { placeHoly } from './society/worship';

function run(sim: Simulation, years: number): void {
  for (let t = 0; t < years * TICKS_PER_YEAR && !sim.gameOver; t++) stepSimulation(sim);
}

function load(bytes: Uint8Array): Simulation {
  const res = deserializeWorld(bytes);
  if (!res.ok) throw new Error(res.error.message);
  return res.sim;
}

/** Another world's years, so state a module keeps between calls (scratch, caches) is not the saved world's when the loaded copy runs. */
function pollute(): void {
  run(createSimulation(generateWorld({ seed: 991 })), 3);
}

/**
 * Saves `sim` (a few tick parts into its next tick, unless `parts` is 0),
 * loads it, runs the original and then the copy `years` further and asserts
 * both are the same state, byte for byte of their saves.
 */
function assertContinues(sim: Simulation, years: number, parts = 3): void {
  for (let i = 0; i < parts; i++) stepSimulationPart(sim);
  const bytes = serializeWorld(sim);
  const copy = load(bytes);
  assert.deepEqual(serializeWorld(copy), bytes, 'a loaded world saves the same bytes');
  assert.notEqual(copy, sim);
  assert.notEqual(copy.world, sim.world);
  run(sim, years);
  pollute();
  run(copy, years);
  assert.equal(copy.tick, sim.tick);
  assert.equal(copy.pop.count, sim.pop.count);
  assert.deepEqual(serializeWorld(copy), serializeWorld(sim), 'the loaded world continues bit-identically');
}

let aged: Uint8Array | null = null;
/** A 300-year world's save (built once; each test loads its own copy). */
function agedSave(): Uint8Array {
  if (!aged) {
    const sim = createSimulation(generateWorld({ seed: 6 }));
    run(sim, 300);
    aged = serializeWorld(sim);
  }
  return aged;
}

test('a young world continues identically after save and load', () => {
  const sim = createSimulation(generateWorld({ seed: 2 }));
  assertContinues(sim, 10, 0);
  assertContinues(sim, 2, 7);
});

test('an aged world continues identically after save and load, saved between and within ticks', () => {
  const sim = load(agedSave());
  assertContinues(sim, 10, 0);
  for (const parts of [1, 4, 9]) assertContinues(sim, 1, parts);
});

test('a world at war (war scenario setup) continues identically', () => {
  const sim = load(agedSave());
  declareWarsEverywhere(sim);
  assert.ok(sim.war.wLive.some((x) => x), 'wars are running');
  assertContinues(sim, 3, 2);
});

test('a world under the god (gacha scenario setup) continues identically', () => {
  const sim = load(agedSave());
  castGacha(sim);
  assertContinues(sim, 3, 5);
});

test('dynamic biomes: pinned hexes, changed biomes, overgrazing years and regrowing resources continue identically', () => {
  const sim = load(agedSave());
  assert.ok(sim.biomes.changes > 0, 'biomes changed in 300 years');
  const c = sim.world.startCell;
  sim.gacha.charges[Ab.BiomeShift]++;
  assert.ok(castAbility(sim, Ab.BiomeShift, c, SHIFT_WETTER));
  sim.gacha.charges[Ab.ExhaustedSoil]++;
  assert.ok(castAbility(sim, Ab.ExhaustedSoil, c));
  sim.biomes.grazeYears[c] = 5;
  assert.equal(sim.biomes.pinned[c], 1);
  const bytes = serializeWorld(sim);
  const copy = load(bytes);
  assert.deepEqual(copy.biomes.pinned, sim.biomes.pinned);
  assert.deepEqual(copy.biomes.climax, sim.biomes.climax);
  assert.deepEqual(copy.biomes.trend, sim.biomes.trend);
  assert.deepEqual(copy.biomes.grazeYears, sim.biomes.grazeYears);
  assertContinues(sim, 12, 2);
});

test('religions and the Mandate continue identically: a heresy spreading, a vassal paying tribute, countdowns', () => {
  const sim = load(agedSave());
  const st = sim.religion;
  assert.ok(st.alive.reduce((a, b) => a + b, 0) >= 2, 'religions in 300 years');
  const civs = livingCivilizations(sim).sort((a, b) => b.population - a.population);
  sim.gacha.charges[Ab.SunderTheFaith] = 1;
  assert.ok(castAbility(sim, Ab.SunderTheFaith, civs[0].capital));
  makeVassal(sim, civs[civs.length - 1].id, civs[0].id);
  const copy = load(serializeWorld(sim));
  assert.deepEqual(copy.pop.religion, sim.pop.religion);
  assert.deepEqual(copy.religion.traitId, sim.religion.traitId);
  assert.deepEqual(copy.mandate.loyalty, sim.mandate.loyalty);
  assert.deepEqual(copy.mandate.vassalOf, sim.mandate.vassalOf);
  assert.deepEqual(copy.leaders.faith, sim.leaders.faith);
  assertContinues(sim, 12, 4);
});

test('a save of the format before religions and the Mandate (version 2) is refused', () => {
  const bytes = serializeWorld(createSimulation(generateWorld({ seed: 7 })));
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(4, 2, true);
  const r = deserializeWorld(bytes);
  assert.ok(!r.ok && r.error.code === 'version' && r.error.version === 2);
  assert.ok(SAVE_VERSION >= 3);
});

test('a save of the format before religion step 2 (version 3: 7 trait slots, no stacks, no rival gods) is refused', () => {
  const bytes = serializeWorld(createSimulation(generateWorld({ seed: 7 })));
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(4, 3, true);
  const r = deserializeWorld(bytes);
  assert.ok(!r.ok && r.error.code === 'version' && r.error.version === 3);
  assert.ok(SAVE_VERSION >= 4);
});

test('a save of the format before shrines and temples (version 4: 38 trait slots, 14 event kinds, no religion.holy) is refused', () => {
  const bytes = serializeWorld(createSimulation(generateWorld({ seed: 7 })));
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(4, 4, true);
  const r = deserializeWorld(bytes);
  assert.ok(!r.ok && r.error.code === 'version' && r.error.version === 4);
  assert.equal(SAVE_VERSION, 5);
});

test('shrines, temples, a temple upgrade and Idol Breakers continue identically (religion.holy)', () => {
  const sim = load(agedSave());
  const h = sim.religion.holy;
  assert.ok(h.stats.shrinesBuilt > 0, 'the aged world built shrines');
  // A temple in every capital, a shrine in other settlements, one upgrade under way, Idol Breakers in the largest religion.
  const civs = livingCivilizations(sim).sort((a, b) => b.population - a.population);
  for (const civ of civs) assert.ok(placeHoly(sim, civ.capital, true, true));
  let upgrading = -1;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] === 0 || sim.world.owner[c] <= 0 || h.slot[c] > 0) continue;
    if (placeHoly(sim, c, false) && upgrading < 0) {
      upgrading = c;
      h.up[c] = 2.5;
    }
  }
  assert.ok(upgrading >= 0);
  let r = 0;
  for (let q = 0; q < 16; q++) if (sim.religion.alive[q] && sim.religion.total[q] > sim.religion.total[r]) r = q;
  sim.religion.traitId[r * 39 + 38] = Trait.IdolBreakers;
  sim.religion.traitLvl[r * 39 + 38] = 2;
  religionYear(sim);
  const copy = load(serializeWorld(sim));
  for (const k of ['slot', 'att', 'up', 'holdF', 'fadeF', 'pullF', 'pullR', 'creedAdd', 'temples', 'settlements', 'ibShare', 'ibRel', 'hit', 'builtYear'] as const) {
    assert.deepEqual(copy.religion.holy[k], h[k], k);
  }
  assert.deepEqual(copy.religion.holy.stats, h.stats);
  assert.deepEqual(copy.economy.type, sim.economy.type);
  assertContinues(sim, 12, 4);
});

test('rival gods and stacked effects continue identically (religion step 2: god state, Faith, charges, stacks, counters)', () => {
  const sim = load(agedSave());
  const st = sim.religion;
  // A rival god in the largest religion that is not the player's, with Faith and charges; stacks of the player's casts.
  let r = -1;
  for (let q = 1; q < 16; q++) if (st.alive[q] && !sim.gods.alive[q] && (r < 0 || st.total[q] > st.total[r])) r = q;
  if (r >= 0) awaken(sim, r);
  let god = -1;
  for (let q = 1; q < 16; q++) if (sim.gods.alive[q]) god = q;
  assert.ok(god > 0, 'a rival god');
  sim.gods.faith[god] = 5000;
  sim.gods.charges[god * ABILITY_COUNT + Ab.ProphetsLight] = 2;
  sim.gods.charges[god * ABILITY_COUNT + Ab.GratefulHearts] = 3;
  const civ = livingCivilizations(sim).sort((a, b) => b.population - a.population)[0].id;
  sim.gacha.charges[Ab.GratefulHearts] = 2;
  sim.gacha.charges[Ab.HonedMind] = 2;
  sim.gacha.charges[Ab.LongLife] = 3;
  sim.gacha.charges[Ab.YoungHeir] = 2;
  for (let k = 0; k < 2; k++) assert.ok(castAbility(sim, Ab.GratefulHearts, civ));
  assert.ok(castAs(sim, god, Ab.ProphetsLight, civ));
  assert.ok(castAs(sim, god, Ab.GratefulHearts, civ));
  if (sim.leaders.has[civ]) {
    for (let k = 0; k < 2; k++) castAbility(sim, Ab.HonedMind, civ);
    for (let k = 0; k < 3; k++) castAbility(sim, Ab.LongLife, civ);
    for (let k = 0; k < 2; k++) castAbility(sim, Ab.YoungHeir, civ);
  }
  let stacked = 0;
  for (let i = 0; i < sim.gacha.effStack.length; i++) if (sim.gacha.effAbility[i] === Ab.GratefulHearts && sim.gacha.effTarget[i] === civ) stacked = sim.gacha.effStack[i];
  assert.equal(stacked, 3, 'player and rival share one stack');
  const copy = load(serializeWorld(sim));
  assert.deepEqual(copy.gods.alive, sim.gods.alive);
  assert.deepEqual(copy.gods.faith, sim.gods.faith);
  assert.deepEqual(copy.gods.charges, sim.gods.charges);
  assert.deepEqual(copy.gods.streak, sim.gods.streak);
  assert.deepEqual(copy.gods.light, sim.gods.light);
  assert.deepEqual(copy.gacha.effStack, sim.gacha.effStack);
  assert.deepEqual(copy.gacha.effGod, sim.gacha.effGod);
  assert.deepEqual(copy.leaders.honed, sim.leaders.honed);
  assert.deepEqual(copy.leaders.ageShift, sim.leaders.ageShift);
  assert.deepEqual(copy.leaders.youngHeir, sim.leaders.youngHeir);
  assert.equal(copy.gods.rng(), sim.gods.rng(), 'the gods\' random sequence');
  assertContinues(sim, 12, 3);
});

test('a save of the format before dynamic biomes (version 1) is refused', () => {
  const bytes = serializeWorld(createSimulation(generateWorld({ seed: 7 })));
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).setUint32(4, 1, true);
  const r = deserializeWorld(bytes);
  assert.ok(!r.ok && r.error.code === 'version' && r.error.version === 1);
  assert.ok(SAVE_VERSION >= 2);
});

test('a save in slices is the same as one in a call, and loads', () => {
  const sim = load(agedSave());
  const whole = serializeWorld(sim);
  for (const budget of [1, 7, 1000]) {
    const job = startSave(sim);
    let calls = 0;
    while (!continueSave(job, budget)) calls++;
    assert.ok(calls > 0);
    assert.deepEqual(saveBytes(job), whole);
  }
  assert.throws(() => {
    const job = startSave(sim);
    continueSave(job, 10);
    stepSimulationPart(sim);
    continueSave(job, 10);
  }, /changed during the save/);
});

test('shared references stay shared and generators keep their sequence', () => {
  const sim = createSimulation(generateWorld({ seed: 6 }));
  run(sim, 2);
  const copy = load(serializeWorld(sim));
  assert.ok(isRng(copy.rng));
  for (let i = 0; i < 100; i++) assert.equal(copy.rng(), sim.rng());
  assert.equal(copy.colorRng(), sim.colorRng());
  for (const civ of copy.civs) if (civ) assert.equal(copy.civs[civ.id], civ);
});

test('a save of another version, a truncated and a damaged one are refused', () => {
  const sim = createSimulation(generateWorld({ seed: 7 }));
  const bytes = serializeWorld(sim);
  const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

  const other = bytes.slice();
  view(other).setUint32(4, SAVE_VERSION + 1, true);
  const v = deserializeWorld(other);
  assert.ok(!v.ok && v.error.code === 'version' && v.error.version === SAVE_VERSION + 1);

  for (const cut of [0, 10, SAVE_HEADER_BYTES, bytes.length >> 1, bytes.length - 1]) {
    const r = deserializeWorld(bytes.subarray(0, cut));
    assert.ok(!r.ok && (r.error.code === 'truncated' || r.error.code === 'not-a-save'), `cut at ${cut}`);
  }

  const magic = bytes.slice();
  magic[0] ^= 0xff;
  const m = deserializeWorld(magic);
  assert.ok(!m.ok && m.error.code === 'not-a-save');

  for (const at of [SAVE_HEADER_BYTES, SAVE_HEADER_BYTES + 100, bytes.length >> 1, bytes.length - 1]) {
    const flipped = bytes.slice();
    flipped[at] ^= 0x5a;
    const r = deserializeWorld(flipped);
    assert.ok(!r.ok && r.error.code === 'corrupt', `byte ${at} flipped`);
  }
});

test('damaged data with a matching checksum gives an error, never a half-loaded world or an exception', () => {
  const sim = createSimulation(generateWorld({ seed: 8 }));
  const bytes = serializeWorld(sim);
  let refused = 0;
  // Deterministic "random" damage: flip bytes all over the payload, fix the checksum, load.
  for (let k = 0; k < 400; k++) {
    const d = bytes.slice();
    const at = SAVE_HEADER_BYTES + ((k * 2654435761) >>> 0) % (bytes.length - SAVE_HEADER_BYTES);
    d[at] = (d[at] + 1 + (k % 255)) & 255;
    new DataView(d.buffer).setUint32(16, adler32(d, SAVE_HEADER_BYTES, d.length), true);
    const r = deserializeWorld(d);
    if (!r.ok) {
      assert.equal(r.error.code, 'corrupt');
      refused++;
    }
  }
  // Damage inside raw numbers decodes to other numbers; damage to the structure is refused.
  assert.ok(refused > 0);
});

// ------------------------------------------------------------ state layout

/**
 * The layout of the simulation state, one line per field path with its
 * types: arrays and Maps merged over their items, typed arrays by kind.
 * Kept in saveSchema.txt; when the state's layout changes, this test fails:
 * bump SAVE_VERSION in save.ts, then write the new layout with
 * `UPDATE_SAVE_SCHEMA=1 npm test` (and check the diff of saveSchema.txt).
 */
function stateSchema(sim: Simulation): string {
  const types = new Map<string, Set<string>>();
  const seen = new Set<object>();
  const add = (path: string, t: string) => {
    let s = types.get(path);
    if (!s) types.set(path, (s = new Set()));
    s.add(t);
  };
  const walk = (v: unknown, path: string): void => {
    if (v === null || v === undefined) return add(path, 'null');
    if (typeof v !== 'object' && typeof v !== 'function') return add(path, typeof v);
    if (isRng(v)) return add(path, 'rng');
    if (ArrayBuffer.isView(v)) return add(path, v.constructor.name);
    if (seen.has(v as object)) return; // shared: described where first met
    seen.add(v as object);
    if (Array.isArray(v) || v instanceof Set) {
      add(path, 'array');
      for (const x of v) walk(x, path + '[]');
    } else if (v instanceof Map) {
      add(path, 'map');
      for (const [k, x] of v) {
        walk(k, path + '{key}');
        walk(x, path + '{}');
      }
    } else {
      add(path, 'object');
      for (const k of Object.keys(v)) walk((v as Record<string, unknown>)[k], `${path}.${k}`);
    }
  };
  walk(sim, 'sim');
  const lines = [...types].map(([p, s]) => {
    const t = [...s].filter((x) => x !== 'null' || s.size === 1).sort();
    return `${p}: ${t.join('|')}`;
  });
  return [`save version ${SAVE_VERSION}`, ...lines.sort()].join('\n') + '\n';
}

test('the state layout is the one of this save version (bump SAVE_VERSION when it changes)', () => {
  // A world with the most state in use: aged, at war, under the god's effects.
  const sim = load(agedSave());
  declareWarsEverywhere(sim);
  castGacha(sim);
  run(sim, 1);
  const schema = stateSchema(sim);
  const file = join(__dirname, 'saveSchema.txt');
  if (process.env.UPDATE_SAVE_SCHEMA) writeFileSync(file, schema);
  const expected = readFileSync(file, 'utf8');
  if (schema !== expected) {
    const want = new Set(expected.split('\n'));
    const got = new Set(schema.split('\n'));
    const diff = [...[...got].filter((l) => !want.has(l)).map((l) => `+ ${l}`), ...[...want].filter((l) => !got.has(l)).map((l) => `- ${l}`)];
    assert.fail(
      `The simulation state's layout changed. Bump SAVE_VERSION in save.ts if saves of the old layout can't load, ` +
        `then run UPDATE_SAVE_SCHEMA=1 npm test.\n${diff.slice(0, 40).join('\n')}`,
    );
  }
});
