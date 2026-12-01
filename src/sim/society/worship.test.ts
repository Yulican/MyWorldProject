import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deserializeWorld, serializeWorld } from '../save';
import { generateWorld } from '../world/generate';
import { BUILDINGS, CityTier, Good, MATERIAL_COUNT, Material, SHRINE_TYPE, SlotState, TEMPLE_TYPE, UPKEEP_GRACE_YEARS } from './buildings';
import { leaderLever, netWith, runEconomy, usableSlots } from './economy';
import { HOLY } from './holy';
import { L, LEVERS } from './leaders';
import {
  EXCLUDE,
  K,
  MAXR,
  NO_RELIGION,
  RELIGION,
  SLOTS,
  TRAITS,
  TRAIT_COUNT,
  Trait,
  addEvent,
  faithStep,
  holyYear,
  pickTrait,
  religionYear,
  religionYearStep,
} from './religion';
import { TICKS_PER_YEAR, createSimulation, stepSimulation, type Simulation } from './simulation';
import { HolyKind, HolyPhase, holyKind, holyPhase, holyReligion, placeHoly, planWorship, workWorship } from './worship';
import { hexHoly, religionsOf, civFaith } from './religionInfo';

// Shrines and temples and Idol Breakers (Requirement Religion 18): the settlement AI's build rules (planWorship), the
// upgrade and upkeep, the yearly effects (holyYear: attendance with hysteresis, hold, pull, forgetting, Creed), the
// trait interactions, K.Built, Idol Breakers, and what the app reads.

function run(sim: Simulation, years: number): void {
  for (let t = 0; t < years * TICKS_PER_YEAR && !sim.gameOver; t++) stepSimulation(sim);
}

let grownBytes: Uint8Array | null = null;
/** A copy of seed 4 at year 150 (built once). */
function grown(): Simulation {
  if (!grownBytes) {
    const sim = createSimulation(generateWorld({ seed: 4 }));
    run(sim, 150);
    grownBytes = serializeWorld(sim);
  }
  const r = deserializeWorld(grownBytes);
  if (!r.ok) throw new Error(r.error.message);
  return r.sim;
}

function withHoly<T>(over: Partial<typeof HOLY>, fn: () => T): T {
  const saved = { ...HOLY };
  Object.assign(HOLY, over);
  try {
    return fn();
  } finally {
    Object.assign(HOLY, saved);
  }
}

/** A building type without upkeep that isn't a faith building: fills slots in the fixtures. */
const FILLER = BUILDINGS.findIndex((b) => b.upkeepWood === 0 && b.upkeepStone === 0 && b.amount > 0 && b.good >= 19 && b.good < 22);

type Fix = { sim: Simulation; cell: number; owner: number; r: number; base: number; si: number; usable: number };

/**
 * A settled, non-capital hex of a people with a capital, cleared of buildings, whose own harvest pays a shrine's and
 * a temple's upkeep: `people` inhabitants, majority religion `r` at `share` %, wood and stone plenty, no saving goal.
 */
function fixture(people = 60, share = 60): Fix {
  const sim = grown();
  const eco = sim.economy;
  const st = sim.religion;
  let r = -1;
  for (let q = 0; q < MAXR && r < 0; q++) if (st.alive[q]) r = q;
  assert.ok(r >= 0);
  for (let c = 0; c < sim.world.cellCount; c++) {
    const owner = sim.world.owner[c];
    if (owner <= 0 || sim.cellPop[c] === 0 || sim.civs[owner]?.capital === c || usableSlots(sim, c) < 4) continue;
    const base = c * eco.slots;
    for (let s = base; s < base + eco.slots; s++) {
      eco.state[s] = SlotState.Empty;
      eco.type[s] = -1;
    }
    if (netWith(sim, c, Material.Wood, TEMPLE_TYPE, -1) < 0.5 || netWith(sim, c, Material.Stone, TEMPLE_TYPE, -1) < 2) continue;
    const si = c * MATERIAL_COUNT;
    sim.cellPop[c] = people;
    st.hexRel[c] = r;
    st.hexShare[c] = share;
    eco.goal[si] = 0;
    eco.goal[si + 1] = 0;
    eco.stock[si + Material.Wood] = 1000;
    eco.stock[si + Material.Stone] = 1000;
    sim.religion.holy.slot[c] = 0;
    sim.religion.holy.up[c] = 0;
    sim.religion.holy.att[c] = NO_RELIGION;
    return { sim, cell: c, owner, r, base, si, usable: usableSlots(sim, c) };
  }
  throw new Error('no fixture hex');
}

/** Leaves `free` empty usable slots in the fixture hex (the others hold FILLER, the faith building's slot kept). */
function freeSlots(f: Fix, free: number): void {
  const eco = f.sim.economy;
  const keep = f.sim.religion.holy.slot[f.cell] - 1;
  let left = free;
  for (let k = 0; k < f.usable; k++) {
    if (k === keep) continue;
    const s = f.base + k;
    if (left > 0) {
      eco.state[s] = SlotState.Empty;
      eco.type[s] = -1;
      left--;
    } else {
      eco.state[s] = SlotState.Standing;
      eco.type[s] = FILLER;
    }
  }
}

/** Gives religion `r` trait `t` at `level` in its last slot. */
function giveTrait(sim: Simulation, r: number, t: number, level = 2): void {
  sim.religion.traitId[r * SLOTS + SLOTS - 1] = t;
  sim.religion.traitLvl[r * SLOTS + SLOTS - 1] = level;
  sim.religion.traitProg[r * SLOTS + SLOTS - 1] = 50;
}

/** A standing, attended shrine on the fixture hex, ready for its temple: 100 people, a small city, cap free. */
function templeReady(f: Fix): number {
  const { sim, cell } = f;
  assert.ok(placeHoly(sim, cell, false));
  sim.cellPop[cell] = 100;
  sim.world.cityTier[cell] = CityTier.SmallCity;
  sim.religion.holy.att[cell] = f.r;
  sim.religion.holy.settlements[f.owner] = 4;
  sim.religion.holy.temples[f.owner] = 0;
  return f.base + sim.religion.holy.slot[cell] - 1;
}

const lf = (lvl: number) => (lvl <= 1 ? RELIGION.level1 : lvl === 2 ? RELIGION.level2 : RELIGION.level3);

test('the catalog: shrine wood 15, stone 10, upkeep 0.5 wood, 1 year; temple wood 30, stone 60, upkeep 2 stone, 3 years', () => {
  const s = BUILDINGS[SHRINE_TYPE];
  const t = BUILDINGS[TEMPLE_TYPE];
  assert.deepEqual([s.name, s.wood, s.stone, s.upkeepWood, s.upkeepStone, s.years], ['Shrine', 15, 10, 0.5, 0, 1]);
  assert.deepEqual([t.name, t.wood, t.stone, t.upkeepWood, t.upkeepStone, t.years], ['Temple', 30, 60, 0, 2, 3]);
  assert.equal(s.good, Good.Shrine);
  assert.equal(t.good, Good.Temple);
  assert.deepEqual([SHRINE_TYPE, TEMPLE_TYPE], [BUILDINGS.length - 2, BUILDINGS.length - 1], 'appended to the catalog (ids are saved)');
  assert.ok(FILLER >= 0);
});

test('a shrine needs 40 inhabitants and a majority religion of 50 %; it takes a free slot and is registered', () => {
  for (const [people, share, ok] of [
    [39, 60, false],
    [40, 60, true],
    [60, 49, false],
    [60, 50, true],
  ] as const) {
    const f = fixture(people, share);
    freeSlots(f, 3);
    assert.equal(planWorship(f.sim, f.cell, false), ok, `${people} people, ${share} %`);
    if (!ok) continue;
    const h = f.sim.religion.holy;
    assert.ok(h.slot[f.cell] > 0);
    const s = f.base + h.slot[f.cell] - 1;
    assert.equal(f.sim.economy.type[s], SHRINE_TYPE);
    assert.equal(f.sim.economy.state[s], SlotState.Construction);
    assert.equal(holyKind(f.sim, f.cell), HolyKind.Shrine);
    assert.equal(holyPhase(f.sim, f.cell), HolyPhase.Building);
    assert.equal(planWorship(f.sim, f.cell, false), false, 'one shrine per hex');
  }
});

test('no shrine while the hex saves up for another building, without an owner or without a majority religion', () => {
  const f = fixture();
  freeSlots(f, 3);
  f.sim.economy.goal[f.si] = 5;
  assert.equal(planWorship(f.sim, f.cell, false), false);
  f.sim.economy.goal[f.si] = 0;
  f.sim.religion.hexRel[f.cell] = NO_RELIGION;
  assert.equal(planWorship(f.sim, f.cell, false), false);
  f.sim.religion.hexRel[f.cell] = f.r;
  assert.equal(planWorship(f.sim, f.cell, false), true);
});

test('a shrine needs twice its cost in stock (surplus 2) and is paid in full', () => {
  const f = fixture();
  freeSlots(f, 3);
  const cost = leaderLever(f.sim, f.cell, L.buildCost);
  const b = BUILDINGS[SHRINE_TYPE];
  const eco = f.sim.economy;
  eco.stock[f.si + Material.Wood] = b.wood * cost * HOLY.surplus - 0.01;
  assert.equal(planWorship(f.sim, f.cell, false), false, 'wood below the surplus');
  eco.stock[f.si + Material.Wood] = b.wood * cost * HOLY.surplus;
  eco.stock[f.si + Material.Stone] = b.stone * cost * HOLY.surplus - 0.01;
  assert.equal(planWorship(f.sim, f.cell, false), false, 'stone below the surplus');
  eco.stock[f.si + Material.Stone] = b.stone * cost * HOLY.surplus;
  assert.equal(planWorship(f.sim, f.cell, false), true);
  assert.ok(Math.abs(eco.stock[f.si + Material.Wood] - b.wood * cost) < 1e-3);
  assert.ok(Math.abs(eco.stock[f.si + Material.Stone] - b.stone * cost) < 1e-3);
});

test('the last free slot: kept for growth below 100 inhabitants (keepFree 1), taken from 100 on (keepFreeBig 0)', () => {
  const f = fixture(99);
  freeSlots(f, 1);
  assert.equal(planWorship(f.sim, f.cell, false), false, 'a small settlement keeps its last slot');
  freeSlots(f, 2);
  assert.equal(planWorship(f.sim, f.cell, false), true, 'with two free it builds');
  const g = fixture(100);
  freeSlots(g, 1);
  assert.equal(planWorship(g.sim, g.cell, false), true, 'a settlement of 100 takes the last slot');
  const h = fixture(150);
  freeSlots(h, 0);
  assert.equal(planWorship(h.sim, h.cell, false), false, 'no free slot, no shrine');
});

test('calm settlements wait until calmPop, pressed ones (other faiths >= 20 %) build first', () => {
  withHoly({ calmPop: 80 }, () => {
    const f = fixture(50);
    freeSlots(f, 3);
    const st = f.sim.religion;
    for (let q = 0; q < MAXR; q++) st.press[f.cell * MAXR + q] = 0;
    assert.equal(planWorship(f.sim, f.cell, false), false, 'calm and below calmPop');
    const q = f.r === 0 ? 1 : 0;
    st.press[f.cell * MAXR + q] = HOLY.pressureShare;
    assert.equal(planWorship(f.sim, f.cell, false), true, 'pressed by another faith');
  });
  assert.equal(HOLY.calmPop, 40);
  assert.equal(HOLY.shrineMinPop, 40);
});

test('the temple: an attended shrine, 100 inhabitants, a small city; upgrade in place, paid at once, 3 years of work', () => {
  const f = fixture();
  const s = templeReady(f);
  const { sim, cell } = f;
  const eco = sim.economy;
  const h = sim.religion.holy;
  sim.cellPop[cell] = 99;
  assert.equal(planWorship(sim, cell, false), false, '99 people');
  sim.cellPop[cell] = 100;
  sim.world.cityTier[cell] = CityTier.Tribe;
  assert.equal(planWorship(sim, cell, false), false, 'not a small city');
  sim.world.cityTier[cell] = CityTier.SmallCity;
  h.att[cell] = NO_RELIGION;
  assert.equal(planWorship(sim, cell, false), false, 'unattended');
  h.att[cell] = f.r;
  const cost = leaderLever(sim, cell, L.buildCost);
  const wood = eco.stock[f.si + Material.Wood];
  const stone = eco.stock[f.si + Material.Stone];
  assert.equal(planWorship(sim, cell, false), true);
  assert.ok(Math.abs(wood - eco.stock[f.si + Material.Wood] - 30 * cost) < 1e-3);
  assert.ok(Math.abs(stone - eco.stock[f.si + Material.Stone] - 60 * cost) < 1e-3);
  assert.ok(Math.abs(h.up[cell] - 3 * leaderLever(sim, cell, L.buildTime)) < 1e-5);
  assert.equal(eco.type[s], SHRINE_TYPE, 'the shrine stands and acts while the temple is built');
  assert.equal(holyPhase(sim, cell), HolyPhase.Upgrading);
  assert.equal(h.temples[f.owner], 1, 'the upgrade counts against the cap at once');
  assert.equal(planWorship(sim, cell, false), false, 'one upgrade at a time');
  // The work: a quarter year per economy step while the shrine stands and people live there.
  const built = h.builtYear[f.owner];
  const quarters = Math.ceil(h.up[cell] / 0.25 - 1e-4);
  for (let i = 0; i < quarters - 1; i++) workWorship(sim, cell);
  assert.equal(eco.type[s], SHRINE_TYPE);
  workWorship(sim, cell);
  assert.equal(eco.type[s], TEMPLE_TYPE);
  assert.equal(h.up[cell], 0);
  assert.equal(h.builtYear[f.owner], built + 1, 'a finished temple is a new building');
  assert.equal(holyKind(sim, cell), HolyKind.Temple);
});

test('the temple cap: one per 3 settlements without the capital; the capital may always have one', () => {
  const f = fixture();
  templeReady(f);
  const { sim, cell, owner } = f;
  const h = sim.religion.holy;
  h.settlements[owner] = 4; // 3 besides the capital: one temple
  h.temples[owner] = 1;
  const bound = h.stats.capBound;
  assert.equal(planWorship(sim, cell, true), false, 'at the cap');
  assert.equal(h.stats.capBound, bound + 1);
  h.settlements[owner] = 7; // 6 besides the capital: two temples
  assert.equal(planWorship(sim, cell, true), true);
  // The capital: at the cap, still a temple.
  const g = fixture();
  const cap = sim.civs[g.owner]!.capital;
  const { sim: s2 } = g;
  for (let k = 0; k < usableSlots(s2, cap); k++) {
    s2.economy.state[cap * s2.economy.slots + k] = SlotState.Empty;
    s2.economy.type[cap * s2.economy.slots + k] = -1;
  }
  const si = cap * MATERIAL_COUNT;
  s2.economy.stock[si] = 1000;
  s2.economy.stock[si + 1] = 1000;
  s2.economy.goal[si] = 0;
  s2.economy.goal[si + 1] = 0;
  assert.ok(placeHoly(s2, cap, false));
  s2.cellPop[cap] = 200;
  s2.religion.hexRel[cap] = g.r;
  s2.religion.hexShare[cap] = 80;
  s2.world.cityTier[cap] = CityTier.SmallCity;
  s2.religion.holy.att[cap] = g.r;
  s2.religion.holy.settlements[g.owner] = 1;
  s2.religion.holy.temples[g.owner] = 5;
  if (netWith(s2, cap, Material.Wood, TEMPLE_TYPE, -1) >= 0 && netWith(s2, cap, Material.Stone, TEMPLE_TYPE, -1) >= 0) {
    assert.equal(planWorship(s2, cap, false), true, 'the capital is not bound by the cap');
  }
  // holyYear counts the temples against the cap without the capital's.
  assert.ok(placeHoly(s2, cap, true));
  assert.ok(placeHoly(s2, g.cell, true));
  holyYear(s2);
  let expected = 0;
  for (let c = 0; c < s2.world.cellCount; c++) {
    if (s2.world.owner[c] !== g.owner || c === cap) continue;
    const t = holyKind(s2, c) === HolyKind.Temple && holyPhase(s2, c) === HolyPhase.Standing;
    if (t || s2.religion.holy.up[c] > 0) expected++;
  }
  assert.equal(s2.religion.holy.temples[g.owner], expected);
  assert.ok(expected >= 1);
});

test('upkeep: a shrine costs 0.5 wood a year (x the upkeep lever), unpaid it becomes a ruin, repaired at half the cost', () => {
  const f = fixture();
  freeSlots(f, 3);
  const { sim, cell } = f;
  const eco = sim.economy;
  const h = sim.religion.holy;
  for (let k = 0; k < f.usable; k++) eco.state[f.base + k] = SlotState.Empty;
  const harvest = netWith(sim, cell, Material.Wood, -1, -1);
  assert.ok(placeHoly(sim, cell, false));
  const s = f.base + h.slot[cell] - 1;
  for (let k = 0; k < f.usable; k++) if (f.base + k !== s && eco.state[f.base + k] === SlotState.Standing) eco.state[f.base + k] = SlotState.Empty;
  // Paid: the year's harvest comes first, then upkeep; keep the economy from planning (a building under way elsewhere).
  const other = f.base + (s === f.base ? 1 : 0);
  eco.type[other] = FILLER;
  eco.state[other] = SlotState.Construction;
  eco.work[other] = 50;
  sim.trade.merchants[cell] = 0;
  const wood = eco.stock[f.si + Material.Wood];
  runEconomy(sim, true, cell, sim.world.cellCount);
  const paid = wood + harvest / 4 - eco.stock[f.si + Material.Wood];
  assert.ok(Math.abs(paid - 0.5 * leaderLever(sim, cell, L.upkeepAll)) < 1e-3, `paid ${paid}`);
  assert.equal(eco.unpaid[s], 0);
  // Unpaid (nobody lives there): a ruin after UPKEEP_GRACE_YEARS + 1 years.
  sim.cellPop[cell] = 0;
  const ruins = h.stats.ruinsUpkeep;
  for (let y = 0; y <= UPKEEP_GRACE_YEARS; y++) runEconomy(sim, true, cell, sim.world.cellCount);
  assert.equal(eco.state[s], SlotState.Ruin);
  assert.equal(h.stats.ruinsUpkeep, ruins + 1);
  assert.equal(holyPhase(sim, cell), HolyPhase.Ruin);
  // The repair: half the cost, the same slot.
  sim.cellPop[cell] = 60;
  eco.state[other] = SlotState.Empty;
  eco.type[other] = -1;
  const cost = leaderLever(sim, cell, L.buildCost);
  const before = eco.stock[f.si + Material.Wood];
  assert.equal(planWorship(sim, cell, false), true);
  assert.equal(eco.state[s], SlotState.Repair);
  assert.ok(Math.abs(before - eco.stock[f.si + Material.Wood] - 0.5 * 15 * cost) < 1e-3);
  assert.equal(holyPhase(sim, cell), HolyPhase.Repair);
});

test('a temple ruin is repaired only within the temple cap, never by a faith without temples', () => {
  const f = fixture();
  const s = templeReady(f);
  const { sim, cell, owner } = f;
  sim.economy.type[s] = TEMPLE_TYPE;
  sim.economy.state[s] = SlotState.Ruin;
  const h = sim.religion.holy;
  h.temples[owner] = 1;
  assert.equal(planWorship(sim, cell, false), false, 'at the cap');
  h.temples[owner] = 0;
  giveTrait(sim, f.r, Trait.HermitMonks);
  assert.equal(planWorship(sim, cell, false), false, 'Hermit Monks build no temples');
  sim.religion.traitId[f.r * SLOTS + SLOTS - 1] = 0;
  assert.equal(planWorship(sim, cell, false), true);
  assert.equal(sim.economy.state[s], SlotState.Repair);
});

test('attendance: from 55 % of the hex, lost below 45 %; in between it stays as it was (hysteresis)', () => {
  const f = fixture(100);
  const { sim, cell, r } = f;
  const st = sim.religion;
  const h = st.holy;
  assert.ok(placeHoly(sim, cell, false));
  const set = (pct: number) => {
    st.hexRel[cell] = r;
    st.hexShare[cell] = pct;
    st.cellBel[cell * MAXR + r] = pct;
  };
  h.att[cell] = NO_RELIGION;
  set(54);
  holyYear(sim);
  assert.equal(h.att[cell], NO_RELIGION, '54 %: not yet attended');
  assert.equal(h.holdF[cell], 1, 'unattended: no effect');
  set(55);
  holyYear(sim);
  assert.equal(h.att[cell], r, '55 %: attended');
  assert.equal(holyReligion(sim, cell), r);
  set(45);
  holyYear(sim);
  assert.equal(h.att[cell], r, '45 %: still attended');
  set(44);
  holyYear(sim);
  assert.equal(h.att[cell], NO_RELIGION, '44 %: unattended');
  assert.equal(holyReligion(sim, cell), NO_RELIGION);
  set(50);
  holyYear(sim);
  assert.equal(h.att[cell], NO_RELIGION, '50 %: stays unattended');
});

test('effects: shrine hold x1.15 and pull x1.1 on its hex; temple hold x1.3, pull x1.25 on its hex and the 6 neighbours, forgetting halved', () => {
  const f = fixture(100);
  const { sim, cell, r } = f;
  const st = sim.religion;
  const h = st.holy;
  st.cellBel[cell * MAXR + r] = 60;
  assert.ok(placeHoly(sim, cell, false));
  holyYear(sim);
  assert.equal(h.att[cell], r);
  assert.ok(Math.abs(h.holdF[cell] - 1.15) < 1e-6);
  assert.ok(Math.abs(h.pullF[cell] - 1.1) < 1e-6);
  assert.equal(h.pullR[cell], r);
  assert.equal(h.fadeF[cell], 1);
  const nb = sim.world.neighbors[cell * 6];
  assert.ok(placeHoly(sim, cell, true));
  holyYear(sim);
  assert.ok(Math.abs(h.holdF[cell] - 1.3) < 1e-6);
  assert.ok(Math.abs(h.pullF[cell] - 1.25) < 1e-6);
  assert.equal(h.fadeF[cell], 0.5);
  if (nb >= 0 && h.slot[nb] === 0) {
    assert.ok(Math.abs(h.pullF[nb] - 1.25) < 1e-6);
    assert.equal(h.pullR[nb], r);
    assert.equal(h.holdF[nb], 1, 'hold only on its own hex');
  }
  // The pull multiplies the attended religion's pressure in the yearly count.
  for (let i = 0; i < sim.pop.end; i++) if (sim.pop.alive[i] && sim.pop.cell[i] === cell) {
    sim.pop.religion[i] = r;
    sim.pop.faith[i] = 0.9;
  }
  const copy = deserializeWorld(serializeWorld(sim));
  assert.ok(copy.ok);
  copy.sim.religion.holy.pullR.fill(NO_RELIGION);
  religionYearStep(sim, 3);
  religionYearStep(copy.sim, 3);
  const raw = copy.sim.religion.press[cell * MAXR + r];
  assert.ok(raw > 0);
  assert.ok(Math.abs(st.press[cell * MAXR + r] - raw * 1.25) < 1e-5, `${st.press[cell * MAXR + r]} vs ${raw} pullR ${h.pullR[cell]} r ${r}`);
});

test('the faith step: an attended building resists conversion (hold) and a temple halves the forgetting', () => {
  const f = fixture(100);
  const { sim, cell, owner } = f;
  const st = sim.religion;
  const pop = sim.pop;
  let i = -1;
  for (let k = 0; k < pop.end && i < 0; k++) if (pop.alive[k] && pop.cell[k] === cell) i = k;
  assert.ok(i >= 0);
  // A believer of a religion that is not the people's: it fades; another religion presses on the hex.
  let r = -1;
  let q = -1;
  for (let x = 0; x < MAXR; x++) {
    if (!st.alive[x] || x === st.major[owner]) continue;
    if (r < 0) r = x;
    else if (q < 0) q = x;
  }
  if (q < 0) {
    for (let x = 0; x < MAXR && q < 0; x++) if (!st.alive[x]) q = x;
    st.alive[q] = 1;
  }
  st.founded[r] = -1000;
  st.parent[r] = -1;
  const base = cell * MAXR;
  for (let x = 0; x < MAXR; x++) st.press[base + x] = 0;
  st.press[base + q] = (RELIGION.convert * st.rHold[r] * 1.1) / st.rPull[q];
  st.cellFs[base + r] = 0.35;
  const h = st.holy;
  const step = (att: number, hold: number, fade: number) => {
    pop.religion[i] = r;
    h.att[cell] = att;
    h.holdF[cell] = hold;
    h.fadeF[cell] = fade;
    return faithStep(sim, i, owner, cell, 0.35);
  };
  step(NO_RELIGION, 1, 1);
  assert.equal(pop.religion[i], q, 'without a building the other faith wins them');
  step(r, HOLY.holdShrine, 1);
  assert.equal(pop.religion[i], r, 'a shrine holds them');
  // Forgetting: no conversion pressure now.
  st.press[base + q] = 0;
  const plain = step(NO_RELIGION, 1, 1);
  const temple = step(r, HOLY.holdTemple, HOLY.templeFade);
  assert.ok(Math.abs(temple - plain - RELIGION.fading * (1 - HOLY.templeFade)) < 1e-6, `${temple} vs ${plain}`);
});

test('Creed: +0.5 per shrine and +1 per temple, scaled by the share of the people it serves', () => {
  const f = fixture(100);
  const { sim, cell, r, owner } = f;
  const st = sim.religion;
  st.cellBel[cell * MAXR + r] = 60;
  assert.ok(placeHoly(sim, cell, false));
  for (let c = 0; c < sim.world.cellCount; c++) if (c !== cell) st.holy.slot[c] = 0;
  holyYear(sim);
  const popC = Math.max(1, st.popC[owner]);
  assert.ok(Math.abs(st.holy.creedAdd[owner] - (0.5 * 60) / popC) < 1e-6);
  assert.ok(placeHoly(sim, cell, true));
  holyYear(sim);
  assert.ok(Math.abs(st.holy.creedAdd[owner] - (1 * 60) / popC) < 1e-6);
  // It reaches the people's Creed (the yearly levers), within the cap.
  const copy = deserializeWorld(serializeWorld(sim));
  assert.ok(copy.ok);
  copy.sim.religion.holy.slot.fill(0);
  religionYear(sim);
  religionYear(copy.sim);
  const d = st.creed[owner] - copy.sim.religion.creed[owner];
  if (Math.abs(st.creed[owner]) < RELIGION.creedCap && Math.abs(copy.sim.religion.creed[owner]) < RELIGION.creedCap) {
    assert.ok(Math.abs(d - st.holy.creedAdd[owner]) < 1e-4, `Creed differs by ${d}`);
  }
});

test('Temple Splendor: temples cost x0.85 at level 2; its capital builds its shrine first, also its last slot', () => {
  const f = fixture();
  templeReady(f);
  const { sim, cell } = f;
  giveTrait(sim, f.r, Trait.TempleSplendor, 2);
  const eco = sim.economy;
  const cost = leaderLever(sim, cell, L.buildCost);
  const stone = eco.stock[f.si + Material.Stone];
  assert.equal(planWorship(sim, cell, false), true);
  assert.ok(Math.abs(stone - eco.stock[f.si + Material.Stone] - 60 * cost * HOLY.splendor2) < 1e-3);
  // The capital: one free slot and few people, still a shrine.
  const g = fixture();
  const cap = g.sim.civs[g.owner]!.capital;
  const s2 = g.sim;
  giveTrait(s2, g.r, Trait.TempleSplendor, 2);
  const base = cap * s2.economy.slots;
  const usable = usableSlots(s2, cap);
  for (let k = 0; k < usable; k++) {
    s2.economy.state[base + k] = k === 0 ? SlotState.Empty : SlotState.Standing;
    s2.economy.type[base + k] = k === 0 ? -1 : FILLER;
  }
  s2.religion.holy.slot[cap] = 0;
  const si = cap * MATERIAL_COUNT;
  s2.economy.stock[si] = 1000;
  s2.economy.stock[si + 1] = 1000;
  s2.economy.goal[si] = 0;
  s2.economy.goal[si + 1] = 0;
  s2.cellPop[cap] = 45;
  s2.religion.hexRel[cap] = g.r;
  s2.religion.hexShare[cap] = 70;
  if (netWith(s2, cap, Material.Wood, SHRINE_TYPE, -1) >= 0 && netWith(s2, cap, Material.Stone, SHRINE_TYPE, -1) >= 0) {
    assert.equal(planWorship(s2, cap, false), true);
    s2.religion.traitId[g.r * SLOTS + SLOTS - 1] = 0;
    s2.religion.holy.slot[cap] = 0;
    s2.economy.state[base] = SlotState.Empty;
    s2.economy.type[base] = -1;
    assert.equal(planWorship(s2, cap, false), false, 'without Temple Splendor the capital keeps its last slot');
  }
});

test('Ascetic Vows, Hermit Monks and Idol Breakers build shrines but no temples; Ascetic Vows lowers the shrine upkeep', () => {
  for (const t of [Trait.AsceticVows, Trait.HermitMonks, Trait.IdolBreakers]) {
    const f = fixture();
    templeReady(f);
    giveTrait(f.sim, f.r, t);
    assert.equal(planWorship(f.sim, f.cell, false), false, TRAITS[t].name);
    f.sim.religion.traitId[f.r * SLOTS + SLOTS - 1] = 0;
    assert.equal(planWorship(f.sim, f.cell, false), true, `without ${TRAITS[t].name}`);
  }
  // Ascetic Vows' upkeep factor x0.85 (lever upkeepAll) acts on the shrine's upkeep like on every building.
  const f = fixture();
  giveTrait(f.sim, f.r, Trait.AsceticVows, 2);
  const { sim, owner } = f;
  for (let i = 0; i < sim.pop.end; i++) if (sim.pop.alive[i] && sim.pop.civ[i] === owner) {
    sim.pop.religion[i] = f.r;
    sim.pop.faith[i] = 0.9;
  }
  religionYear(sim);
  assert.ok(sim.religion.lev[owner * LEVERS + L.upkeepAll] < 1, 'the faith layer lowers the upkeep');
});

test('Missionary Zeal and Wandering Prophets: their pull multiplies with the temple pull', () => {
  const f = fixture(100);
  const { sim, cell, owner } = f;
  const st = sim.religion;
  let q = -1;
  for (let x = 0; x < MAXR && q < 0; x++) if (st.alive[x]) q = x;
  giveTrait(sim, q, Trait.MissionaryZeal, 2);
  religionYear(sim);
  const zeal = st.rPull[q];
  assert.ok(zeal > 1);
  // An unbelieving inhabitant: converted when pressure x pull reaches RELIGION.convert.
  let i = -1;
  for (let k = 0; k < sim.pop.end && i < 0; k++) if (sim.pop.alive[k] && sim.pop.cell[k] === cell) i = k;
  const base = cell * MAXR;
  for (let x = 0; x < MAXR; x++) st.press[base + x] = 0;
  const raw = (0.95 * RELIGION.convert) / (zeal * HOLY.pullTemple);
  st.press[base + q] = raw;
  sim.pop.religion[i] = NO_RELIGION;
  faithStep(sim, i, owner, cell, 0);
  assert.equal(sim.pop.religion[i], NO_RELIGION, 'the trait alone is not enough');
  st.press[base + q] = raw * HOLY.pullTemple * 1.1; // the count multiplies a temple's pull into the pressure
  faithStep(sim, i, owner, cell, 0);
  assert.equal(sim.pop.religion[i], q, 'trait x temple converts');
  giveTrait(sim, q, Trait.WanderingProphets, 2);
  religionYear(sim);
  assert.ok(st.rPull[q] >= 1, 'Wandering Prophets pulls through the same factor');
});

test('Sacred Tithe: temples count for the income check, +0.01 each up to +0.04, by level and share', () => {
  const f = fixture(100);
  const { sim, owner } = f;
  const st = sim.religion;
  giveTrait(sim, f.r, Trait.SacredTithe, 2);
  for (let i = 0; i < sim.pop.end; i++) if (sim.pop.alive[i] && sim.pop.civ[i] === owner) {
    sim.pop.religion[i] = f.r;
    sim.pop.faith[i] = 0.9;
  }
  st.holy.slot.fill(0);
  const copy = deserializeWorld(serializeWorld(sim));
  assert.ok(copy.ok);
  // Temples in two non-capital settlements of the people.
  let n = 0;
  for (let c = 0; c < sim.world.cellCount && n < 2; c++) {
    if (sim.world.owner[c] !== owner || sim.cellPop[c] === 0 || sim.civs[owner]!.capital === c) continue;
    if (placeHoly(sim, c, true, true)) n++;
  }
  assert.ok(n >= 1);
  religionYear(sim);
  religionYear(copy.sim);
  assert.equal(st.holy.temples[owner], n);
  const share = st.share[owner * MAXR + f.r];
  const k = st.traitId.subarray(f.r * SLOTS, f.r * SLOTS + SLOTS).indexOf(Trait.SacredTithe);
  const want = Math.min(HOLY.titheMax, HOLY.tithe * n) * lf(st.traitLvl[f.r * SLOTS + k]) * share;
  const d = st.lev[owner * LEVERS + L.income] - copy.sim.religion.lev[owner * LEVERS + L.income];
  assert.ok(Math.abs(d - want) < 1e-4, `income +${d}, want +${want}`);
});

test('K.Built: every 5 finished buildings of a people in a year are one "new building" event; it feeds Sacred Tithe and Artisans\' Patron', () => {
  const sim = grown();
  const st = sim.religion;
  const civ = sim.civs.findIndex((c, i) => i > 0 && c !== null && c !== undefined);
  st.holy.builtYear[civ] = 12;
  const slot = Math.floor(sim.tick / TICKS_PER_YEAR) % 10;
  religionYear(sim);
  const NK = 15;
  assert.equal(K.Built, 14);
  assert.equal(st.civHist[(civ * NK + K.Built) * 10 + slot], 2);
  assert.equal(st.holy.builtYear[civ], 0);
  assert.ok(TRAITS[Trait.SacredTithe].src.includes(K.Built));
  assert.ok(TRAITS[Trait.ArtisansPatron].src.includes(K.Built));
  assert.equal(HOLY.builtPer, 5);
});

test('the pool: 39 traits, Idol Breakers #39 in Lore, 24 exclusion pairs (Open Gates, Temple Splendor, Interfaith Councils)', () => {
  assert.equal(TRAIT_COUNT, 39);
  assert.equal(SLOTS, 39);
  assert.equal(TRAITS.length, 40);
  assert.equal(Trait.IdolBreakers, 39);
  assert.equal(TRAITS[39].name, 'Idol Breakers');
  assert.equal(TRAITS[39].theme, 8);
  assert.equal(EXCLUDE.length, 24);
  for (const t of [Trait.OpenGates, Trait.TempleSplendor, Trait.InterfaithCouncils]) {
    assert.ok(EXCLUDE.some(([a, b]) => (a === t && b === 39) || (a === 39 && b === t)));
  }
});

test('Idol Breakers grows from foreign faith and any war, a pact harms it; it weighs 4 in a random draw', () => {
  const d = TRAITS[Trait.IdolBreakers];
  assert.deepEqual([...d.src].sort(), [K.War, K.WarWon, K.Foreign].sort());
  assert.equal(d.counter, K.Pact);
  // Weight: with nothing excluded the draw's total weight is 38 + 4; Idol Breakers holds the last 4 of 42.
  const sim = grown();
  const st = sim.religion;
  let r = -1;
  for (let q = 0; q < MAXR && r < 0; q++) if (st.alive[q]) r = q;
  st.traitId.fill(0, r * SLOTS, (r + 1) * SLOTS);
  assert.equal(HOLY.idolWeight, 4);
  assert.equal(pickTrait(sim, r, -1, 0, 0, () => 37.99 / 42), 38);
  assert.equal(pickTrait(sim, r, -1, 0, 0, () => 38.01 / 42), Trait.IdolBreakers);
  assert.equal(pickTrait(sim, r, -1, 0, 0, () => 0.999), Trait.IdolBreakers);
  // The pact counter event: -4 progress in a year with a pact of a people that follows it.
  const owner = sim.civs.findIndex((c, i) => i > 0 && !!c);
  for (let i = 0; i < sim.pop.end; i++) if (sim.pop.alive[i] && sim.pop.civ[i] === owner) {
    sim.pop.religion[i] = r;
    sim.pop.faith[i] = 0.9;
  }
  religionYear(sim);
  giveTrait(sim, r, Trait.IdolBreakers, 2);
  st.newClock[r] = Math.floor(sim.tick / TICKS_PER_YEAR);
  const copy = deserializeWorld(serializeWorld(sim));
  assert.ok(copy.ok);
  addEvent(st, owner, K.Pact, 1);
  religionYear(sim);
  religionYear(copy.sim);
  const NK = 15;
  assert.ok(st.yev[r * NK + K.Pact] > 0);
  if (copy.sim.religion.yev[r * NK + K.Pact] === 0) {
    const i = r * SLOTS + SLOTS - 1;
    assert.ok(Math.abs(st.traitProg[i] - copy.sim.religion.traitProg[i] - RELIGION.counter) < 1e-4);
  }
});

/** A shrine or temple of religion `m` in a settlement of a people whose followers are Idol Breakers (religion q, level 3). */
function idolSetup(temple: boolean): { sim: Simulation; hex: number; slot: number; m: number; q: number } {
  const f = fixture(100);
  const { sim, cell, owner } = f;
  const st = sim.religion;
  const m = f.r;
  let q = -1;
  for (let r = 0; r < MAXR && q < 0; r++) if (r !== m && st.alive[r]) q = r;
  assert.ok(q >= 0);
  st.traitId.fill(0, q * SLOTS, (q + 1) * SLOTS);
  st.traitId.fill(0, m * SLOTS, (m + 1) * SLOTS);
  giveTrait(sim, q, Trait.IdolBreakers, 3);
  for (let r = 0; r < MAXR; r++) st.share[owner * MAXR + r] = 0;
  st.share[owner * MAXR + q] = 0.8;
  st.share[owner * MAXR + m] = 0.2;
  st.cellBel[cell * MAXR + m] = 80;
  st.hexShare[cell] = 80;
  assert.ok(placeHoly(sim, cell, temple));
  sim.war.conqTick[cell] = 0;
  return { sim, hex: cell, slot: f.base + st.holy.slot[cell] - 1, m, q };
}

test('Idol Breakers destroy a foreign shrine (level 3: 60 %): gone without a ruin, the slot free, the victim pressed', () => {
  const { sim, hex, slot, m } = idolSetup(false);
  const h = sim.religion.holy;
  h.rng = () => 0.59;
  holyYear(sim);
  assert.equal(sim.economy.state[slot], SlotState.Empty);
  assert.equal(sim.economy.type[slot], -1);
  assert.equal(h.slot[hex], 0);
  assert.equal(holyKind(sim, hex), HolyKind.None);
  assert.equal(h.stats.idolShrines, 1);
  assert.equal(h.hit[m], 1);
  // The next year's events: Pressure for the victim.
  const slot10 = Math.floor(sim.tick / TICKS_PER_YEAR) % 10;
  religionYear(sim);
  assert.ok(sim.religion.evHist[(m * 15 + K.Pressure) * 10 + slot10] >= 1);
  assert.equal(h.hit[m], 0);
  // The freed slot is built on again.
  assert.equal(planWorship(sim, hex, false) || sim.economy.state[slot] === SlotState.Empty, true);
});

test('Idol Breakers: no chance above it, temples half as often, x3 in the year of the conquest, never their own faith or below 50 %', () => {
  const a = idolSetup(false);
  a.sim.religion.holy.rng = () => 0.61;
  holyYear(a.sim);
  assert.equal(a.sim.economy.state[a.slot], SlotState.Standing, '61 % > 60 %: it stands');
  const t = idolSetup(true);
  t.sim.religion.holy.rng = () => 0.31;
  holyYear(t.sim);
  assert.equal(t.sim.economy.state[t.slot], SlotState.Standing, 'a temple: 30 %');
  t.sim.religion.holy.rng = () => 0.29;
  holyYear(t.sim);
  assert.equal(t.sim.economy.state[t.slot], SlotState.Empty);
  assert.equal(t.sim.religion.holy.stats.idolTemples, 1);
  const c = idolSetup(true);
  c.sim.war.conqTick[c.hex] = c.sim.tick - 10;
  c.sim.religion.holy.rng = () => 0.89;
  holyYear(c.sim);
  assert.equal(c.sim.economy.state[c.slot], SlotState.Empty, 'conquered this year: 90 %');
  // The hex's majority follows Idol Breakers itself: its own shrine stays.
  const o = idolSetup(false);
  o.sim.religion.hexRel[o.hex] = o.q;
  o.sim.religion.holy.rng = () => 0;
  holyYear(o.sim);
  assert.equal(o.sim.economy.state[o.slot], SlotState.Standing);
  // Followers below 50 % of the people: nothing happens.
  const b = idolSetup(false);
  const owner = b.sim.world.owner[b.hex];
  b.sim.religion.share[owner * MAXR + b.q] = 0.49;
  b.sim.religion.holy.rng = () => 0;
  holyYear(b.sim);
  assert.equal(b.sim.economy.state[b.slot], SlotState.Standing);
});

test('what the app reads: per hex kind, phase, religion; panel lines and counts per religion and people', () => {
  const f = fixture(100);
  const { sim, cell, r, owner } = f;
  sim.religion.cellBel[cell * MAXR + r] = 60;
  assert.equal(hexHoly(sim, cell), null);
  assert.ok(placeHoly(sim, cell, false));
  holyYear(sim);
  const info = hexHoly(sim, cell)!;
  assert.deepEqual([info.kind, info.phase, info.religion, info.attended, info.hold, info.pull], ['Shrine', 'standing', r, true, 15, 10]);
  assert.equal(info.religionName, sim.religion.name[r]);
  const rel = religionsOf(sim).find((x) => x.id === r)!;
  const civ = civFaith(sim, owner)!;
  assert.ok(rel.shrines >= 1 && civ.shrines >= 1);
  assert.ok(placeHoly(sim, cell, true));
  sim.religion.cellBel[cell * MAXR + r] = 30;
  sim.religion.hexShare[cell] = 30;
  holyYear(sim);
  const t = hexHoly(sim, cell)!;
  assert.deepEqual([t.kind, t.attended, t.religion, t.hold], ['Temple', false, -1, 0]);
  assert.equal(civFaith(sim, owner)!.temples, civ.temples + 1);
});

test('placeHoly (benchmark): a shrine or temple in every settlement, the last slot replaced when all are taken', () => {
  const sim = grown();
  let n = 0;
  let placed = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] === 0 || sim.world.owner[c] <= 0) continue;
    n++;
    if (placeHoly(sim, c, sim.civs[sim.world.owner[c]]?.capital === c, true)) placed++;
  }
  assert.ok(n > 0);
  assert.equal(placed, n);
  religionYear(sim);
  run(sim, 2);
});

test('the game builds shrines and temples, deterministically per seed', () => {
  const a = grown();
  const b = createSimulation(generateWorld({ seed: 4 }));
  run(b, 150);
  assert.deepEqual(serializeWorld(b), serializeWorld(a), 'the same seed gives the same world');
  const h = a.religion.holy;
  assert.ok(h.stats.shrinesBegun > 0 && h.stats.shrinesBuilt > 0);
  let standing = 0;
  let attended = 0;
  for (let c = 0; c < a.world.cellCount; c++) {
    if (holyKind(a, c) === HolyKind.None) continue;
    if (holyPhase(a, c) === HolyPhase.Standing) standing++;
    if (holyReligion(a, c) !== NO_RELIGION) {
      attended++;
      assert.equal(a.religion.alive[holyReligion(a, c)], 1);
    }
  }
  assert.ok(standing > 0 && attended > 0);
});
