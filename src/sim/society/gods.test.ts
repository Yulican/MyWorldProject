import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../rng';
import { deserializeWorld, serializeWorld } from '../save';
import { generateWorld } from '../world/generate';
import { PAIRS } from './diplomacy';
import { ABILITIES, ABILITY_COUNT, Ab, GACHA, canCast, castAbility, castAs, leaderEffects, peopleEffects, pullPrice } from './gacha';
import { DOMAIN, Dom, GOD_SIZES, GOD_WEIGHTS, RIVALS, advanceRivals, awaken, godDies, hasGod, rivalGod, rivalYear } from './gods';
import { ATTR_SLOTS, L, LEADER_CIVS, LEVERS } from './leaders';
import {
  EXCLUDE,
  MAXR,
  NO_RELIGION,
  RELIGION,
  SLOTS,
  THEMES,
  TRAITS,
  TRAIT_COUNT,
  Trait,
  blessable,
  covenant,
  excluded,
  heresyFactor,
  refreshReligions,
  religionYearStep,
  slotsOf,
  sparkFaith,
  sunderFaith,
  traitCount,
} from './religion';
import { religionsOf } from './religionInfo';
import { STACK_MAX, stackFactor } from './stack';
import { TICKS_PER_YEAR, createSimulation, livingCivilizations, stepSimulation, type Simulation } from './simulation';

// Religion step 2 ("Design Documents/Requirement Religion.md" 4.1-4.3, 12, 17; Requirement Gacha 7.1a): the pool of 38
// traits, the slots, rival gods (awakening, death, merge, schism, Faith, pulls, casts and targets), stacking and the
// 8 new levers.

let grownBytes: Uint8Array | null = null;
/** A fresh copy of world 4 after 200 years (several peoples and religions). */
function grown(): Simulation {
  if (!grownBytes) {
    const sim = createSimulation(generateWorld({ seed: 4 }));
    for (let t = 0; t < 200 * TICKS_PER_YEAR; t++) stepSimulation(sim);
    grownBytes = serializeWorld(sim);
  }
  const r = deserializeWorld(grownBytes);
  if (!r.ok) throw new Error(r.error.message);
  return r.sim;
}

/** No rival god lives (each dies as by its religion's end), and no awakening is under way. */
function noGods(sim: Simulation): void {
  for (let r = 1; r < MAXR; r++) godDies(sim, r, false);
  sim.gods.streak.fill(0);
}

/** At least `n` living religions besides the player's (Spark of a New Faith in the largest peoples). */
function religions(sim: Simulation, n: number): number[] {
  const list = () => [...Array(MAXR).keys()].filter((r) => r > 0 && sim.religion.alive[r]);
  for (const civ of livingCivilizations(sim).sort((a, b) => b.population - a.population)) {
    if (list().length >= n) break;
    if (civ.population >= 80) sparkFaith(sim, civ.id);
  }
  assert.ok(list().length >= n, `${n} religions besides the player's`);
  return list();
}

/** Sets religion `r`'s traits to `list` ([trait, level], progress 50). */
function setTraits(sim: Simulation, r: number, list: [number, number][]): void {
  const st = sim.religion;
  for (let k = 0; k < SLOTS; k++) {
    st.traitId[r * SLOTS + k] = list[k]?.[0] ?? 0;
    st.traitLvl[r * SLOTS + k] = list[k]?.[1] ?? 0;
    st.traitProg[r * SLOTS + k] = list[k] ? 50 : 0;
  }
}

test('fixed sizes: 16 religion slots, 31 abilities, 256 peoples; the weight table names abilities of the pool', () => {
  assert.deepEqual(GOD_SIZES, { slots: MAXR, pool: ABILITY_COUNT, civs: LEADER_CIVS });
  assert.equal(GOD_WEIGHTS.length, THEMES.length);
  assert.equal(DOMAIN.length, ABILITY_COUNT);
  // The table's literal ids are the abilities it names (Requirement 12.3).
  const names = GOD_WEIGHTS.map((list) => list.map(([a]) => ABILITIES[a].name));
  assert.deepEqual(names[0], ['Wild Fire', 'Restless Spirits', 'Mark of Weakness', 'Doubt', 'Gift of Trait']);
  assert.deepEqual(names[3], ["Prophet's Light", 'Doubt', 'Spark of a New Faith', 'Blessed Doctrine', 'Sunder the Faith']);
  assert.deepEqual(names[6], ['Long Life', "Dynasty's Heir", 'Brittle Crown']);
  assert.deepEqual(names[9], ['Golden Harvest', 'Rich Vein']);
  for (const list of GOD_WEIGHTS) for (const [, w] of list) assert.ok(w >= 2 && w <= 4);
  assert.equal(DOMAIN[Ab.RestlessSpirits], Dom.EnemyPeople);
  assert.equal(DOMAIN[Ab.GratefulHearts], Dom.OwnPeople);
});

test('stack factor f(k) = 1 + 0.5 log2 k, without a maximum', () => {
  assert.equal(stackFactor(1), 1);
  assert.equal(stackFactor(2), 1.5);
  assert.ok(Math.abs(stackFactor(3) - 1.7925) < 1e-4);
  assert.equal(stackFactor(4), 2);
  assert.equal(stackFactor(8), 2.5);
  assert.equal(stackFactor(256), 5);
  assert.equal(STACK_MAX, 65535);
});

test('the pool: 39 traits in 10 themes (4 each, Guilds 3; Idol Breakers is the 4th of Lore), 24 exclusion pairs that hold both ways', () => {
  assert.equal(TRAIT_COUNT, 39);
  assert.equal(TRAITS.length, 40);
  assert.equal(THEMES.length, 10);
  const perTheme = THEMES.map((_, k) => TRAITS.slice(1).filter((t) => t.theme === k).length);
  assert.deepEqual(perTheme, [4, 4, 4, 4, 4, 4, 4, 4, 4, 3]);
  assert.equal(Trait.CrusaderBanners, 25);
  assert.equal(Trait.MisersFaith, 38);
  assert.equal(Trait.IdolBreakers, 39);
  assert.equal(TRAITS[Trait.OraclesCounsel].name, "Oracle's Counsel");
  assert.equal(EXCLUDE.length, 24);
  const sim = grown();
  const st = sim.religion;
  for (const [a, b] of EXCLUDE) {
    setTraits(sim, 0, [[a, 2]]);
    assert.ok(excluded(st, 0, b), `${a} excludes ${b}`);
    setTraits(sim, 0, [[b, 2]]);
    assert.ok(excluded(st, 0, a), `${b} excludes ${a}`);
  }
  // Every trait comes from events of existing kinds; the new ones have texts.
  for (let t = 25; t <= 38; t++) {
    assert.ok(TRAITS[t].src.length >= 1, TRAITS[t].name);
    assert.ok(TRAITS[t].about.length > 0);
  }
});

test('slots: 2 + 1 per 20 years, at most 7, the player\'s at most 9; through abilities beyond (Blessed Doctrine, Covenant of One)', () => {
  const sim = grown();
  const st = sim.religion;
  const y = Math.floor(sim.tick / TICKS_PER_YEAR);
  st.founded[0] = y - 200;
  assert.equal(slotsOf(sim, 0), 9);
  st.founded[0] = y - 100;
  assert.equal(slotsOf(sim, 0), 7);
  const [r] = religions(sim, 1);
  st.founded[r] = y - 200;
  assert.equal(slotsOf(sim, r), 7);
  st.founded[r] = y - 41;
  assert.equal(slotsOf(sim, r), 4);
  // Blessed Doctrine beyond the natural slots.
  st.founded[r] = y - 200;
  const seven: [number, number][] = [[4, 1], [5, 1], [14, 1], [18, 1], [19, 1], [20, 1], [22, 1]];
  setTraits(sim, r, seven);
  sim.gacha.charges[Ab.BlessedDoctrine] = 1;
  assert.ok(castAbility(sim, Ab.BlessedDoctrine, r));
  assert.equal(traitCount(st, r), 8);
  // Covenant of One: the kept religion takes a trait of the other beyond its slots.
  const [a, b] = religions(sim, 2);
  st.founded[a] = st.founded[b] = y - 200;
  setTraits(sim, a, seven);
  setTraits(sim, b, [[Trait.GuildBlessing, 2]]);
  st.total[a] = 1000;
  st.total[b] = 10;
  covenant(sim, a, b, createRng(1));
  const keep = st.alive[a] ? a : b;
  assert.equal(keep, a);
  assert.ok(st.traitId.subarray(a * SLOTS, a * SLOTS + SLOTS).includes(Trait.GuildBlessing), 'beyond the 7 natural slots');
  assert.equal(traitCount(st, a), 8);
});

test('Blessed Doctrine with every possible trait present raises one a level; with all at level 3 it is no valid target', () => {
  const sim = grown();
  const st = sim.religion;
  const [r] = religions(sim, 1);
  // The largest set without exclusions: greedily over the pool.
  const set: [number, number][] = [];
  for (let t = 1; t <= TRAIT_COUNT; t++) {
    setTraits(sim, r, set);
    if (!excluded(st, r, t)) set.push([t, 3]);
  }
  set[0][1] = 2;
  setTraits(sim, r, set);
  for (let t = 1; t <= TRAIT_COUNT; t++) assert.ok(excluded(st, r, t), 'the pool is exhausted');
  assert.equal(blessable(sim, r), 1);
  sim.gacha.charges[Ab.BlessedDoctrine] = 2;
  assert.ok(castAbility(sim, Ab.BlessedDoctrine, r));
  assert.equal(st.traitLvl[r * SLOTS], 3);
  assert.equal(st.traitProg[r * SLOTS], 40);
  assert.equal(traitCount(st, r), set.length);
  assert.equal(blessable(sim, r), 0);
  assert.equal(canCast(sim, Ab.BlessedDoctrine, r), false);
});

test('rival gods awaken after 15 years with >= 150 believers, the largest first, at most 3; important entries', () => {
  const sim = grown();
  noGods(sim);
  const st = sim.religion;
  const [a, b] = religions(sim, 2);
  st.total[a] = 400;
  st.total[b] = 300;
  for (let q = 1; q < MAXR; q++) if (q !== a && q !== b) st.total[q] = 0;
  sim.gods.streak[a] = RIVALS.awakeYears - 2;
  sim.gods.streak[b] = RIVALS.awakeYears - 1;
  const from = sim.chronicle.length;
  rivalYear(sim);
  // b reached 15 years this year, a not yet.
  assert.equal(sim.gods.alive[b], 1);
  assert.equal(sim.gods.alive[a], 0);
  assert.equal(sim.gods.streak[a], RIVALS.awakeYears - 1);
  const e = sim.chronicle.slice(from).find((x) => x.text === `A rival god awoke in the ${st.name[b]}.`);
  assert.ok(e && e.important && e.cell >= 0);
  assert.ok(hasGod(sim, b) && rivalGod(sim, b) && !rivalGod(sim, 0) && hasGod(sim, 0));
  assert.equal(religionsOf(sim).find((x) => x.id === b)?.god, 'Rival god');
  assert.equal(religionsOf(sim).find((x) => x.id === 0)?.god, 'You');
  // Below the line the count starts over.
  st.total[a] = RIVALS.awakeBelievers - 1;
  rivalYear(sim);
  assert.equal(sim.gods.streak[a], 0);
  // Two qualify, one place left: the larger first.
  noGods(sim);
  const saved = RIVALS.maxRivals;
  try {
    RIVALS.maxRivals = 1;
    st.total[a] = 400;
    st.total[b] = 300;
    sim.gods.streak[a] = sim.gods.streak[b] = RIVALS.awakeYears;
    rivalYear(sim);
    assert.deepEqual([sim.gods.alive[a], sim.gods.alive[b]], [1, 0]);
  } finally {
    RIVALS.maxRivals = saved;
  }
});

test('a god dies at once with its religion (charges lost, important entry); merged: the smaller\'s god dies; a schism gets no god', () => {
  const sim = grown();
  noGods(sim);
  const st = sim.religion;
  const [a, b, c] = religions(sim, 3);
  for (const r of [a, b, c]) awaken(sim, r);
  sim.gods.charges[a * ABILITY_COUNT + Ab.Doubt] = 4;
  sim.gods.faith[a] = 99;
  // Religion a dies: no believers, the second year below the line.
  for (let i = 0; i < sim.pop.end; i++) if (sim.pop.alive[i] && sim.pop.religion[i] === a) sim.pop.religion[i] = NO_RELIGION;
  st.founded[a] = 0;
  st.parent[a] = -1;
  st.below[a] = RELIGION.deathYears - 1;
  let from = sim.chronicle.length;
  religionYearStep(sim, 0);
  assert.equal(st.alive[a], 0);
  assert.equal(sim.gods.alive[a], 0);
  assert.equal(sim.gods.charges[a * ABILITY_COUNT + Ab.Doubt], 0);
  assert.equal(sim.gods.faith[a], 0);
  const died = sim.chronicle.slice(from);
  assert.ok(died.find((e) => e.text === `The ${st.name[a]} has died out.`)?.important, 'a religion with a god');
  assert.ok(died.find((e) => e.text === `The god of the ${st.name[a]} has died.`)?.important);
  // Merged: the larger keeps its god.
  st.total[b] = 900;
  st.total[c] = 100;
  from = sim.chronicle.length;
  covenant(sim, c, b, createRng(2));
  assert.equal(sim.gods.alive[b], 1);
  assert.equal(sim.gods.alive[c], 0);
  assert.ok(sim.chronicle.slice(from).some((e) => e.text === `The god of the ${st.name[c]} has died.` && e.important));
  // A schism of b: the god stays with the mother, the heresy is important (its mother has a god).
  let cell = -1;
  for (let x = 0; x < sim.world.cellCount && cell < 0; x++) if (sim.cellPop[x] > 0 && st.hexRel[x] === b && st.cellBel[x * MAXR + b] >= RELIGION.minBelievers) cell = x;
  if (cell >= 0) {
    from = sim.chronicle.length;
    const d = sunderFaith(sim, cell);
    assert.ok(d > 0);
    assert.equal(sim.gods.alive[d], 0);
    assert.equal(sim.gods.alive[b], 1);
    assert.ok(sim.chronicle.slice(from).find((e) => e.text.startsWith('A heresy arises'))?.important);
  }
});

test('a rival gathers 0.001 Faith per believer and tick, pulls when it can afford the next price, casts once a year silently', () => {
  const sim = grown();
  noGods(sim);
  const st = sim.religion;
  const [r] = religions(sim, 1);
  awaken(sim, r);
  st.total[r] = 500;
  advanceRivals(sim);
  assert.ok(Math.abs(sim.gods.faith[r] - GACHA.faithPerBeliever * 500) < 1e-9);
  // Enough for two pulls (75 and 75 * 2^1.8), not three: 6 charges.
  sim.gods.faith[r] = pullPrice(1) + pullPrice(2) + 1;
  for (let q = 1; q < MAXR; q++) if (q !== r) st.total[q] = 0;
  rivalYear(sim);
  assert.equal(sim.gods.pulls[r], 2);
  let charges = 0;
  for (let k = 0; k < ABILITY_COUNT; k++) charges += sim.gods.charges[r * ABILITY_COUNT + k];
  // 6 drawn, at most one cast (none if no target).
  assert.ok(charges === 6 || charges === 5, `${charges}`);
  assert.ok(sim.gods.casts[r] <= 1);
  assert.ok(!sim.chronicle.some((e) => e.text.startsWith('A rival god cast')), 'casts are silent (12.4)');
});

test('targets: own peoples (>= 40 %) for blessings, peoples at war with them for harm; a stack shared with the player', () => {
  const sim = grown();
  noGods(sim);
  const st = sim.religion;
  const [r] = religions(sim, 1);
  awaken(sim, r);
  const civs = livingCivilizations(sim).map((c) => c.id);
  assert.ok(civs.length >= 2);
  const [own, foe] = civs;
  for (const c of civs) st.share[c * MAXR + r] = c === own ? 0.6 : 0;
  sim.war.foe[own * PAIRS + foe] = 1;
  const effectOn = (civ: number, a: number) => peopleEffects(sim, civ).find((e) => e.ability === a);
  // Only Restless Spirits in the inventory: it goes to the people at war with its own.
  sim.gods.charges[r * ABILITY_COUNT + Ab.RestlessSpirits] = 1;
  const from = sim.chronicle.length;
  rivalYear(sim);
  assert.equal(sim.gods.charges[r * ABILITY_COUNT + Ab.RestlessSpirits], 0);
  assert.ok(effectOn(foe, Ab.RestlessSpirits), 'on the enemy');
  assert.equal(sim.chronicle.length, from, 'no entry for the cast');
  // Grateful Hearts goes to its own people; the player casts on it too: one stack (k = 2), x f(2).
  sim.gods.charges[r * ABILITY_COUNT + Ab.GratefulHearts] = 1;
  rivalYear(sim);
  assert.equal(effectOn(own, Ab.GratefulHearts)?.stack, 1);
  sim.gacha.charges[Ab.GratefulHearts] = 1;
  assert.ok(castAbility(sim, Ab.GratefulHearts, own));
  const e = effectOn(own, Ab.GratefulHearts)!;
  assert.deepEqual([e.stack, e.factor, e.yearsLeft], [2, 1.5, ABILITIES[Ab.GratefulHearts].years]);
  assert.equal(sim.gacha.divine[own], 4.5);
  // Without a charge or a valid target the god keeps what it has.
  sim.gods.charges[r * ABILITY_COUNT + Ab.CovenantOfOne] = 1;
  for (let q = 0; q < MAXR; q++) if (q !== r) for (const c of civs) st.share[c * MAXR + q] = 0;
  rivalYear(sim);
  assert.equal(sim.gods.charges[r * ABILITY_COUNT + Ab.CovenantOfOne], 1);
});

test("stacking: Divine x f(k), counterparts apart, Prophet's Light per god, the death age in 10-year steps without a cap, heir counters", () => {
  const sim = grown();
  noGods(sim);
  const [r] = religions(sim, 1);
  awaken(sim, r);
  const civ = livingCivilizations(sim).find((c) => sim.leaders.has[c.id])!.id;
  const g = sim.gacha;
  const cast = (a: number, n = 1) => {
    for (let k = 0; k < n; k++) {
      g.charges[a] = 1;
      assert.ok(castAbility(sim, a, civ), ABILITIES[a].name);
    }
  };
  cast(Ab.GratefulHearts, 4);
  assert.equal(g.divine[civ], 6, '3 x f(4)');
  // Fruitful Waters and Lean Years stack apart and multiply.
  cast(Ab.FruitfulWaters, 2);
  cast(Ab.LeanYears);
  assert.ok(Math.abs(g.godLev[civ * LEVERS + L.birth] - Math.pow(1.1, 1.5) * 0.9) < 1e-5);
  // Prophet's Light: the player's and the rival's are separate entries; the devotion belongs to each god.
  cast(Ab.ProphetsLight);
  assert.ok(castAs(sim, r, Ab.ProphetsLight, civ));
  assert.ok(castAs(sim, r, Ab.ProphetsLight, civ));
  const lights = peopleEffects(sim, civ).filter((e) => e.ability === Ab.ProphetsLight);
  assert.deepEqual(lights.map((e) => [e.god, e.stack]).sort(), [[0, 1], [r, 2]]);
  assert.ok(Math.abs(g.godLight[civ] - 0.03) < 1e-7);
  assert.ok(Math.abs(sim.gods.light[civ * MAXR + r] - 0.045) < 1e-7);
  // The rival dies: its light ends, the player's stays.
  godDies(sim, r, false);
  assert.equal(sim.gods.light[civ * MAXR + r], 0);
  assert.equal(peopleEffects(sim, civ).filter((e) => e.ability === Ab.ProphetsLight).length, 1);
  // Brittle Crown 5 times: +50 years; Long Life 7 times: -20.
  cast(Ab.BrittleCrown, 5);
  assert.equal(sim.leaders.ageShift[civ], 50);
  cast(Ab.LongLife, 7);
  assert.equal(sim.leaders.ageShift[civ], -20);
  // Young Heir and Dynasty's Heir count successors.
  cast(Ab.YoungHeir, 3);
  cast(Ab.DynastysHeir, 2);
  assert.equal(sim.leaders.youngHeir[civ], 3);
  assert.equal(sim.leaders.heirInherits[civ], 2);
  assert.deepEqual(leaderEffects(sim, civ).map((e) => e.stack), [3, 2]);
  // Honed Mind counts per attribute slot.
  cast(Ab.HonedMind, 3);
  let honed = 0;
  for (let i = 0; i < ATTR_SLOTS; i++) honed += sim.leaders.honed[civ * ATTR_SLOTS + i];
  assert.equal(honed, 3);
});

test('the 8 new levers (17.3) through the faith layer, mixed by share; Oracle\'s Counsel halves Doubt', () => {
  const sim = grown();
  const st = sim.religion;
  setTraits(sim, 0, [
    [Trait.TidePriests, 2],
    [Trait.CrusaderBanners, 2],
    [Trait.HallOfElders, 2],
    [Trait.GuildBlessing, 2],
    [Trait.InterfaithCouncils, 2],
    [Trait.LawOfTheLand, 2],
    [Trait.OraclesCounsel, 2],
  ]);
  refreshReligions(sim);
  const civ = livingCivilizations(sim).sort((a, b) => st.share[b.id * MAXR] - st.share[a.id * MAXR])[0].id;
  const s = st.share[civ * MAXR];
  assert.ok(s > 0.3, `share ${s}`);
  const lev = (k: number) => st.lev[civ * LEVERS + k];
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-4, `${a} vs ${b}`);
  near(lev(L.disasterMul), Math.pow(0.8, s));
  near(lev(L.coastDef), 0.1 * s);
  near(lev(L.strengthForeign), Math.pow(1.05, s));
  near(lev(L.succLoyalty), 1 * s);
  near(lev(L.saleValue), Math.pow(1.03, s));
  near(lev(L.pactTrust), -5 * s);
  assert.ok(lev(L.openTrust) <= -5 * s + 1e-4);
  near(heresyFactor(sim, civ), Math.pow(0.8, s));
  assert.equal(st.rOmen[0], 1, "Oracle's Counsel: Doubt half");
  // The texts of the new traits in the Faiths panel.
  const info = religionsOf(sim).find((x) => x.id === 0)!;
  const fx = (name: string) => info.traits.find((t) => t.name === name)!.effects;
  assert.ok(fx("Oracle's Counsel").includes('Doubt weakens its faith only half'));
  assert.ok(fx('Tide Priests').some((t) => t.startsWith('Damage of disasters')));
  assert.ok(fx('Guild Blessing').some((t) => t.startsWith('Money for goods sold abroad')));
  assert.ok(fx('Hall of Elders').some((t) => t.startsWith('Loyalty at a change of ruler')));
  // Doubt on the people: the player's believers lose half of 0.15.
  const pop = sim.pop;
  const before = new Map<number, number>();
  for (let i = 0; i < pop.end; i++) if (pop.alive[i] && pop.civ[i] === civ && pop.religion[i] === 0 && pop.faith[i] > 0.1) before.set(i, pop.faith[i]);
  assert.ok(before.size > 0);
  sim.gacha.charges[Ab.Doubt] = 1;
  assert.ok(castAbility(sim, Ab.Doubt, civ));
  for (const [i, f] of before) near(pop.faith[i], f - 0.075);
});

test('a religion that dies after its founder people and believers are gone: both important entries still point at a hex', () => {
  const sim = grown();
  noGods(sim);
  const st = sim.religion;
  const [r] = religions(sim, 1);
  awaken(sim, r);
  // Its last count saw believers on some hex (lastCell); then all of them go, and so does its founder people.
  const last = st.lastCell[r];
  assert.ok(last >= 0, 'a hex it had believers on');
  for (let i = 0; i < sim.pop.end; i++) if (sim.pop.alive[i] && sim.pop.religion[i] === r) sim.pop.religion[i] = NO_RELIGION;
  let gone = 1;
  while (gone < LEADER_CIVS && sim.civs[gone]) gone++;
  st.founderCiv[r] = gone;
  st.founded[r] = 0;
  st.parent[r] = -1;
  st.below[r] = RELIGION.deathYears - 1;
  const from = sim.chronicle.length;
  religionYearStep(sim, 0);
  assert.equal(st.alive[r], 0);
  const out = sim.chronicle.slice(from);
  const died = out.find((e) => e.text === `The ${st.name[r]} has died out.`);
  const god = out.find((e) => e.text === `The god of the ${st.name[r]} has died.`);
  assert.ok(died && died.important && died.cell >= 0, `religion entry at ${died?.cell}`);
  assert.ok(god && god.important && god.cell === died.cell, `god entry at ${god?.cell}`);
});
