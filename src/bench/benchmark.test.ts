import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BENCHMARK, SCENARIOS, evaluateSwipe, scenarioFromUrl, summarizeBenchmark, swipePlan, type SwipeResult } from './benchmark';

test('the plan has 10 swipes in each of the 8 directions at 1500 pt/s', () => {
  const plan = swipePlan();
  assert.equal(plan.length, 80);
  const perDirection = new Map<string, number>();
  for (const s of plan) perDirection.set(s.direction, (perDirection.get(s.direction) ?? 0) + 1);
  assert.equal(perDirection.size, 8);
  for (const n of perDirection.values()) assert.equal(n, 10);
  for (const s of plan) {
    const speed = Math.hypot(s.dx, s.dy) / (s.durationMs / 1000);
    assert.ok(Math.abs(speed - BENCHMARK.speed) < 1e-6);
  }
});

test('the plan returns to where it started, so it never runs into the map edge', () => {
  const plan = swipePlan();
  const x = plan.reduce((sum, s) => sum + s.dx, 0);
  const y = plan.reduce((sum, s) => sum + s.dy, 0);
  assert.ok(Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6);
});

test('a swipe passes only with >= 60 fps and no frame over 25 ms', () => {
  assert.equal(evaluateSwipe({ frames: 30, timeMs: 500.5, worstMs: 17 }).pass, true); // 59.9 fps on 60 Hz
  assert.equal(evaluateSwipe({ frames: 28, timeMs: 500, worstMs: 20 }).pass, false); // 56 fps
  assert.equal(evaluateSwipe({ frames: 60, timeMs: 500, worstMs: 26 }).pass, false); // one long frame
});

test('the benchmark passes only when all 400 swipes pass', () => {
  const ok: SwipeResult = { world: 0, seed: 1, direction: 'N', fps: 60, worstMs: 17, pass: true };
  const all = Array.from({ length: 400 }, () => ({ ...ok }));
  assert.equal(summarizeBenchmark(all).pass, true);
  all[123] = { ...ok, fps: 40, pass: false };
  assert.equal(summarizeBenchmark(all).pass, false);
  assert.equal(summarizeBenchmark(all.slice(0, 399)).pass, false);
});

test('the benchmark link picks the scenario, young by default', () => {
  assert.equal(scenarioFromUrl('myworld://benchmark'), 'young');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=aged'), 'aged');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=cities'), 'cities');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=unrest'), 'unrest');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=trade'), 'trade');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=government'), 'government');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=war'), 'war');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=save'), 'save');
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=modes'), 'modes');
  assert.deepEqual(SCENARIOS.save, { years: 300, save: true });
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=bogus'), 'young');
});

test('the cities scenario fills every settled hex with buildings and puts ruins beside them', async () => {
  const { createSimulation, generateWorld, TICKS_PER_YEAR, stepSimulation } = await import('../sim');
  const { fillWithBuildings } = await import('./fillBuildings');
  const { usableSlots } = await import('../sim/society/economy');
  const { CityTier, SHRINE_TYPE, TEMPLE_TYPE } = await import('../sim/society/buildings');
  const { HolyKind, holyKind } = await import('../sim');
  const sim = createSimulation(generateWorld({ seed: 5 }));
  for (let t = 0; t < 60 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  fillWithBuildings(sim);
  const { world, economy } = sim;
  let cities = 0;
  let ruins = 0;
  let temples = 0;
  for (let c = 0; c < world.cellCount; c++) {
    if (sim.cellPop[c] > 0) {
      assert.equal(world.buildings[c], usableSlots(sim, c), 'every slot the hex has');
      assert.equal(world.cityTier[c], CityTier.BigCity, 'every settlement a big city');
      // A shrine or temple in every settlement, exactly one (Requirement Religion 18.5).
      assert.notEqual(holyKind(sim, c), HolyKind.None, 'a shrine or temple');
      let holy = 0;
      for (let s = c * economy.slots, k = 0; k < economy.slots; s++, k++) if (economy.type[s] === SHRINE_TYPE || economy.type[s] === TEMPLE_TYPE) holy++;
      assert.equal(holy, 1, 'one shrine or temple per hex');
      if (holyKind(sim, c) === HolyKind.Temple) temples++;
      cities++;
    }
    if (world.ruins[c] > 0) ruins++;
  }
  assert.ok(cities > 0 && ruins > 0);
  assert.ok(temples > 0, 'temples in the seats');
  assert.equal(SCENARIOS.cities.buildings, true);
});

test('the unrest scenario makes every settlement but the capitals break away', async () => {
  const { createSimulation, generateWorld, livingCivilizations, stepSimulation, TICKS_PER_YEAR } = await import('../sim');
  const { stirUnrest } = await import('./stirUnrest');
  const sim = createSimulation(generateWorld({ seed: 5 }));
  for (let t = 0; t < 300 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  stirUnrest(sim);
  const rebels = livingCivilizations(sim).filter((c) => c.origin === 'revolution');
  assert.ok(rebels.length > 0);
  // Most of the land changed hands: the rebels hold more hexes than the old peoples.
  const held = (civs: typeof rebels) => civs.reduce((n, c) => n + c.territory, 0);
  const old = livingCivilizations(sim).filter((c) => c.origin !== 'revolution');
  assert.ok(held(rebels) > held(old), `rebels ${held(rebels)} hexes, others ${held(old)}`);
  // Peoples founded by the setup have no leader until the year's end (the panel shows "No leader yet"); the world
  // runs on with them and every people has one after it.
  const { leaderOf } = await import('../sim');
  assert.ok(rebels.some((c) => leaderOf(sim, c.id) === null), 'new peoples without a leader');
  for (const c of old) assert.ok(leaderOf(sim, c.id), `the ${c.name} kept their leader`);
  for (let t = 0; t < TICKS_PER_YEAR; t++) stepSimulation(sim);
  for (const c of livingCivilizations(sim)) assert.ok(leaderOf(sim, c.id), `the ${c.name} have a leader after the year's end`);
  assert.equal(SCENARIOS.unrest.unrest, true);
});

test('the trade scenario opens trade everywhere and merchants set out', async () => {
  const { createSimulation, generateWorld, TICKS_PER_YEAR, stepSimulation } = await import('../sim');
  const { openTrade } = await import('./openTrade');
  const sim = createSimulation(generateWorld({ seed: 7 }));
  for (let t = 0; t < 150 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  const before = sim.trade.trips;
  // Every settlement there is when trade opens (new ones may be founded in the half year after).
  const settled = [...Array(sim.world.cellCount).keys()].filter((c) => sim.cellPop[c] > 0);
  openTrade(sim);
  for (const c of settled) {
    if (sim.cellPop[c] > 0) assert.ok(sim.trade.merchants[c] >= 2, `merchants of ${c}`);
  }
  assert.ok(sim.trade.trips > before, 'merchants set out');
  assert.equal(SCENARIOS.trade.trade, true);
});

test('the trade scenario runs on in tick parts, as the game clock runs it, like whole ticks', async () => {
  const { createSimulation, generateWorld, TICKS_PER_YEAR, stepSimulation, stepSimulationPart } = await import('../sim');
  const { openTrade } = await import('./openTrade');
  const make = () => {
    const sim = createSimulation(generateWorld({ seed: 11 }));
    for (let t = 0; t < 150 * TICKS_PER_YEAR; t++) stepSimulation(sim);
    openTrade(sim);
    return sim;
  };
  const whole = make();
  const parts = make();
  // Two years: every yearly plan that runs in several parts (diplomacy, military, war) comes up twice.
  for (let t = 0; t < 2 * TICKS_PER_YEAR; t++) {
    stepSimulation(whole);
    while (!stepSimulationPart(parts));
  }
  assert.equal(parts.tick, whole.tick);
  assert.deepEqual(parts.world.owner, whole.world.owner);
  assert.deepEqual(parts.economy.stock, whole.economy.stock);
  assert.equal(JSON.stringify(parts.diplomacy.agreements), JSON.stringify(whole.diplomacy.agreements));
  assert.equal(parts.planStep, 0);
});

test('the diplomacy scenario opens every border and merchants travel abroad', async () => {
  const { createSimulation, generateWorld, livingCivilizations, stepSimulation, TICKS_PER_YEAR } = await import('../sim');
  const { openDiplomacy } = await import('./openDiplomacy');
  const { PAIRS } = await import('../sim/society/diplomacy');
  const sim = createSimulation(generateWorld({ seed: 5 }));
  for (let t = 0; t < 300 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  openDiplomacy(sim);
  const ids = livingCivilizations(sim).map((c) => c.id);
  assert.ok(ids.length > 1);
  for (const a of ids) for (const b of ids) if (a !== b) assert.equal(sim.world.openBorders[a * PAIRS + b], 1);
  assert.equal(SCENARIOS.diplomacy.diplomacy, true);
});

test('the government scenario puts up seats and government buildings everywhere and sends traders out', async () => {
  const { createSimulation, generateWorld, stepSimulation, TICKS_PER_YEAR } = await import('../sim');
  const { empowerGovernment } = await import('./empowerGovernment');
  const sim = createSimulation(generateWorld({ seed: 5 }));
  for (let t = 0; t < 300 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  const seatsBefore = sim.world.seats.reduce((n, v) => n + (v ? 1 : 0), 0);
  empowerGovernment(sim);
  const seats = sim.world.seats.reduce((n, v) => n + (v ? 1 : 0), 0);
  assert.ok(seats > seatsBefore + 5, `${seatsBefore} -> ${seats} seats`);
  let traders = 0;
  for (let c = 0; c < sim.world.cellCount; c++) traders += sim.government.traders[c];
  assert.ok(traders > 2 * seatsBefore, `${traders} government traders`);
  assert.ok(sim.government.tripCount > 0, 'government traders on their way');
  assert.equal(SCENARIOS.government.government, true);
});

test('the war scenario puts peoples at war in pairs with as many armies as the caps allow and sieges, two blocks of allies', async () => {
  const { ArmyState, createSimulation, generateWorld, stepSimulation, TICKS_PER_YEAR, WAR } = await import('../sim');
  const { declareWarsEverywhere } = await import('./declareWars');
  // Seed 8 (with shrines and temples seed 4's world ends at year 156 with 9 armies; with religions and the Mandate
  // seed 5's attackers field no army at their goal seats after the setup).
  const sim = createSimulation(generateWorld({ seed: 8 }));
  for (let t = 0; t < 300 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  // A rebellion of the world's own history may run already.
  let rebelWarsBefore = 0;
  for (let s = 0; s < sim.war.wLive.length; s++) if (sim.war.wLive[s] && sim.war.wRebel[s]) rebelWarsBefore++;
  declareWarsEverywhere(sim);
  const w = sim.war;
  assert.ok(w.wars >= 5, `${w.wars} wars`);
  // Per war and people: at most WAR.maxArmies; the attacker has its one main army (retreating ones aside).
  const all = new Map<number, number>();
  const main = new Map<number, number>();
  for (let a = 0; a < w.live.length; a++) {
    if (!w.live[a]) continue;
    const s = w.aWar[a];
    const key = s * 256 + w.aCiv[a];
    all.set(key, (all.get(key) ?? 0) + 1);
    if (w.aCiv[a] === w.wAtt[s] && w.aState[a] !== ArmyState.Retreating) main.set(s, (main.get(s) ?? 0) + 1);
    assert.notEqual(w.aState[a], ArmyState.Gathering, 'all gathered');
  }
  for (const k of all.values()) assert.ok(k <= WAR.maxArmies, `${k} armies of one people`);
  for (const k of main.values()) assert.equal(k, WAR.mainArmies);
  // At most 32 armies (WAR.worldArmies); the caps (one war per people, 1 + up to 3 armies per war) keep most worlds below.
  assert.ok(w.armies <= WAR.worldArmies);
  assert.ok(w.armies >= 10 && w.armies >= w.wars + 2, `${w.armies} armies in ${w.wars} wars`);
  const sieges = w.siege.reduce((n, v) => n + v, 0);
  assert.ok(sieges >= 1, `${sieges} sieges in ${w.wars} wars`);
  // Two blocks of allies: alliances formed, allies joined the wars with their armies.
  const { Pact, pactBetween } = await import('../sim');
  const { PAIRS } = await import('../sim/society/diplomacy');
  let alliances = 0;
  let allies = 0;
  let allyArmies = 0;
  for (let a = 1; a < sim.civs.length; a++) for (let b = a + 1; b < sim.civs.length; b++) if (pactBetween(sim, a, b) === Pact.Alliance) alliances++;
  for (let s = 0; s < w.wLive.length; s++) {
    if (!w.wLive[s]) continue;
    for (let p = 1; p < PAIRS; p++) if (p !== w.wAtt[s] && p !== w.wDef[s] && w.side[s * PAIRS + p] >= 0) allies++;
  }
  for (let a = 0; a < w.live.length; a++) if (w.live[a] && w.civWar[w.aCiv[a]] !== w.aWar[a]) allyArmies++;
  assert.ok(alliances >= 10, `${alliances} alliances`);
  assert.ok(allies >= w.wars, `${allies} allies in ${w.wars} wars`);
  assert.ok(allyArmies >= 2, `${allyArmies} ally armies`);
  // Phase 5: three rebellions in the strongest realms, the mothers' armies in the field.
  const { REBELLIONS } = await import('./declareWars');
  let rebelWars = 0;
  let rebelArmies = 0;
  for (let s = 0; s < w.wLive.length; s++) if (w.wLive[s] && w.wRebel[s]) rebelWars++;
  for (let a = 0; a < w.live.length; a++) if (w.live[a] && w.wRebel[w.aWar[a]]) rebelArmies++;
  assert.equal(rebelWars, rebelWarsBefore + REBELLIONS);
  assert.ok(rebelArmies >= REBELLIONS, `${rebelArmies} armies in rebel wars`);
  assert.equal(SCENARIOS.war.war, true);
});

test('the war scenario draws 32 armies: real ones plus map-only decoys that keep moving', async () => {
  const { MAX_ARMIES, createSimulation, generateWorld, isWaterBiome, stepSimulation, TICKS_PER_YEAR } = await import('../sim');
  const { declareWarsEverywhere } = await import('./declareWars');
  const { armyDecoys } = await import('./armyDecoys');
  const sim = createSimulation(generateWorld({ seed: 5 }));
  for (let t = 0; t < 300 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  declareWarsEverywhere(sim);
  const real = sim.war.armies;
  const markers = { cell: new Int32Array(MAX_ARMIES), civ: new Uint8Array(MAX_ARMIES), state: new Uint8Array(MAX_ARMIES) };
  const decoys = armyDecoys();
  assert.equal(decoys.fill(sim, markers, real), 32);
  for (let i = real; i < 32; i++) {
    assert.ok(!isWaterBiome(sim.world.biome[markers.cell[i]]), 'on land');
    assert.ok(sim.civs[markers.civ[i]], 'a living people');
  }
  // What the map would show without any real army: all 32 decoys, half of them marching. With leaders the worlds
  // field 21 to 32 real armies, so how many decoys are left to show depends on the world's history.
  const alone = armyDecoys();
  const all = { cell: new Int32Array(MAX_ARMIES), civ: new Uint8Array(MAX_ARMIES), state: new Uint8Array(MAX_ARMIES) };
  assert.equal(alone.fill(sim, all, 0), 32);
  // A decoy marches when its marker stands on another hex than the week before.
  const moved = new Set<number>();
  const movedAlone = new Set<number>();
  for (let t = 0; t < 4; t++) {
    const before = markers.cell.slice();
    const beforeAlone = all.cell.slice();
    stepSimulation(sim);
    // Decoys never enter the simulation: the map's count is the real armies' plus theirs, filled to 32 again.
    assert.equal(decoys.fill(sim, markers, real), 32);
    assert.equal(alone.fill(sim, all, 0), 32);
    for (let i = real; i < 32; i++) if (markers.cell[i] !== before[i]) moved.add(i);
    for (let i = 0; i < 32; i++) if (all.cell[i] !== beforeAlone[i]) movedAlone.add(i);
  }
  // The first decoy shown always marches, and every marching decoy found a way to walk.
  if (real < 32) assert.ok(moved.has(real), 'decoys march');
  assert.equal(movedAlone.size, 16, 'every marching decoy marches');
  for (const i of movedAlone) assert.ok(!isWaterBiome(sim.world.biome[all.cell[i]]), 'marching on land');
  assert.equal(decoys.fill(sim, markers, sim.war.armies), 32);
  // Siege frames: real ones plus map-only decoys on seats of peoples at war, at least 3 (SIEGE_FRAMES when there are enough seats).
  const siege = Uint8Array.from(sim.war.siege);
  const frames = decoys.sieges(sim, siege);
  assert.ok(frames >= 3, `${frames} siege frames`);
  for (let c = 0; c < siege.length; c++) {
    if (!siege[c] || sim.war.siege[c]) continue;
    const o = sim.world.owner[c];
    assert.ok(sim.world.seats[c] > 0 && (sim.war.enemy[o] !== 0 || sim.war.allyWarsOf[o] > 0), 'decoy frame on a seat at war');
  }
});

test('the gacha scenario casts all kinds of abilities and keeps the land changing during the swipes', async () => {
  const { Ab, createSimulation, generateWorld, livingCivilizations, peopleEffects, stepSimulationPart, stepSimulation, TICKS_PER_YEAR } = await import('../sim');
  const { castGacha, gachaDuringSwipes } = await import('./castGacha');
  const sim = createSimulation(generateWorld({ seed: 5 }));
  for (let t = 0; t < 80 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  const biomes = sim.world.biome.slice();
  const rivers = sim.world.riverFlow.slice();
  const slots = sim.economy.half;
  const st = sim.religion;
  const schisms = st.stats.schism;
  const merged = st.stats.merged;
  castGacha(sim);
  // The faith abilities (Requirement Religion 8): heresies sown, traits by the god, two religions merged.
  assert.ok(st.stats.schism > schisms || st.stats.spark > 0, 'a heresy was sown or a new faith sparked');
  assert.ok(st.traitGod.some((g) => g === 1), 'a trait given by the god');
  assert.ok(st.stats.merged > merged, 'Covenant of One merged two religions');
  assert.ok(sim.gacha.fireCount > 0, 'fires burn');
  assert.ok(sim.gacha.landTotal > 0, 'the land changed');
  let shifted = 0;
  let river = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.world.biome[c] !== biomes[c]) shifted++;
    if (sim.world.riverFlow[c] > 0 && rivers[c] <= 0) river++;
  }
  assert.ok(shifted > 0 && river > 0, 'biomes shifted and new rivers flow');
  assert.ok(sim.economy.half > slots, 'the slot arrays grew');
  for (const civ of livingCivilizations(sim)) assert.ok(peopleEffects(sim, civ.id).length > 0, `${civ.name} has god effects`);
  // Stacks (Requirement Gacha 7.1a): Fertile Blessing and the people effects cast 4 times on the same targets.
  const stackOf = (ability: number) => {
    let k = 0;
    for (let i = 0; i < sim.gacha.effAbility.length; i++) if (sim.gacha.effAbility[i] === ability) k = Math.max(k, sim.gacha.effStack[i]);
    return k;
  };
  assert.equal(stackOf(Ab.FertileBlessing), 4, 'Fertile Blessing ×4');
  assert.ok(livingCivilizations(sim).some((c) => peopleEffects(sim, c.id).some((e) => e.ability === Ab.GoldenHarvest && e.stack === 4)), 'Golden Harvest ×4');
  assert.ok(livingCivilizations(sim).some((c) => sim.leaders.youngHeir[c.id] >= 2), 'Young Heir counts several successors');
  const blessing = stackOf(Ab.FertileBlessing);
  const grateful = stackOf(Ab.GratefulHearts);
  assert.equal(SCENARIOS.gacha.gacha, true);
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=gacha'), 'gacha');

  // As the game clock runs it: tick parts, the casts after each complete tick, then its slices before the next.
  const { setBiomeObserver } = await import('../sim/society/biomes');
  const hook = gachaDuringSwipes();
  let burningWeeks = 0;
  let natural = 0;
  const before = sim.gacha.landTotal;
  setBiomeObserver(() => natural++);
  try {
    for (let t = 0; t < 2 * TICKS_PER_YEAR; ) {
      if (stepSimulationPart(sim)) {
        t++;
        hook.afterTick(sim);
        if (sim.gacha.fireCount > 0) burningWeeks++;
        assert.ok(hook.slices > 1, 'the accelerated biome check is split');
        for (let s = 0; s < hook.slices; s++) hook.slice(sim, s);
      }
    }
  } finally {
    setBiomeObserver(null);
  }
  assert.ok(burningWeeks > 1.5 * TICKS_PER_YEAR, `fires burn most weeks (${burningWeeks})`);
  assert.ok(sim.gacha.landTotal - before > 50, 'the land keeps changing');
  assert.ok(natural > 0, `biomes change naturally, accelerated (${natural})`);
  assert.ok(stackOf(Ab.FertileBlessing) > blessing && stackOf(Ab.GratefulHearts) > grateful, 'running stacks grow during the swipes');
});

test('the faiths scenario fills the religion slots and puts vassals and countdowns on the map', async () => {
  const { BLOCS, MAXR, RIVALS, createSimulation, generateWorld, stepSimulation, TICKS_PER_YEAR } = await import('../sim');
  const { spreadFaiths, faithModeForSwipe, FAITH_MODES } = await import('./spreadFaiths');
  const sim = createSimulation(generateWorld({ seed: 5 }));
  // Aged as the scenario is (300 years): realms large enough for vassals and countdowns.
  for (let t = 0; t < 300 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  const st = sim.religion;
  const before = st.alive.reduce((n, a) => n + a, 0);
  spreadFaiths(sim);
  const alive = st.alive.reduce((n, a) => n + a, 0);
  let vassals = 0;
  for (let c = 1; c < sim.civs.length; c++) if (sim.civs[c] && sim.mandate.vassalOf[c] > 0) vassals++;
  let countdowns = 0;
  for (let k = 0; k < BLOCS; k++) countdowns += sim.mandate.blocActive[k];
  let ringed = 0;
  for (let c = 0; c < sim.world.cellCount; c++) if (sim.mandate.blocId[c] >= 0 && sim.mandate.blocActive[sim.mandate.blocId[c]]) ringed++;
  assert.ok(alive > before + 2 && alive <= MAXR, `religions alive ${before} → ${alive}`);
  assert.ok(vassals > 0, `vassals ${vassals}`);
  assert.ok(countdowns > 0 && ringed > 1, `countdowns ${countdowns}, settlements in them ${ringed}`);
  // Shrines everywhere, temples in the capitals (Requirement Religion 18.5).
  const { HolyKind, holyKind, livingCivilizations } = await import('../sim');
  let settlements = 0;
  let holy = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] <= 0) continue;
    settlements++;
    if (holyKind(sim, c) !== HolyKind.None) holy++;
  }
  assert.ok(holy >= 0.95 * settlements, `${holy} of ${settlements} settlements with a shrine or temple`);
  for (const civ of livingCivilizations(sim)) assert.equal(holyKind(sim, civ.capital), HolyKind.Temple, `a temple in the ${civ.name}' capital`);
  assert.equal(SCENARIOS.faiths.faiths, true);
  assert.equal(scenarioFromUrl('myworld://benchmark?scenario=faiths'), 'faiths');
  const shown = new Set<number>();
  for (let i = 0; i < DIRECTION_COUNT_SWIPES; i++) shown.add(faithModeForSwipe(i).id);
  assert.equal(shown.size, FAITH_MODES.length, 'Faith, Loyalty and Political within a world');
  // Rival gods (Requirement Religion 12): 3 awake with charges, and they cast once a year during the swipes.
  const gods = () => sim.gods.alive.reduce((n, a) => n + a, 0);
  const casts = () => sim.gods.casts.reduce((n, c) => n + c, 0);
  assert.equal(gods(), RIVALS.maxRivals, 'rival gods awake');
  const cast0 = casts();
  for (let t = 0; t < 2 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  assert.ok(casts() >= cast0 + 2, `the rivals cast (${cast0} → ${casts()})`);
});
const DIRECTION_COUNT_SWIPES = 80;
