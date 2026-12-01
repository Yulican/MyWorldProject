import assert from 'node:assert/strict';
import { mayPass } from './diplomacy';
import { test } from 'node:test';
import { DIRECTION_COUNT, hexDistance } from '../hex';
import { isWaterBiome } from '../world/biomes';
import { generateWorld } from '../world/generate';
import { ROAD_TRAVEL_FACTOR, addRoad, hasRoad, stepCost, travelCostField } from '../world/roads';
import { MAX_CIVS, hueOf, ledgerNet } from './civilizations';
import {
  BELIEVER_FAITH,
  CAPTURE_GROUP,
  CAPTURE_MIN_SOURCE,
  EXPANSION_GROUP,
  TICKS_PER_YEAR,
  createSimulation,
  hexSupplyTerms,
  livingCivilizations,
  stepSimulation,
  stepSimulationPart,
  TickPart,
  type ChronicleEntry,
  type Simulation,
} from './simulation';
import { EXPAND_MIN_CONNECTION } from './economy';
import { connectionValue } from './satisfaction';
import { L, LEVERS } from './leaders';
import { SUPPLY_KINDS, SupplyKind, supplyTerms } from './supply';
import { sumTerms } from '../terms';
import { resourceCapacityTerms } from '../world/features';
import { RESOURCE_COUNT } from '../world/biomes';

function runYears(sim: Simulation, years: number): void {
  for (let t = 0; t < years * TICKS_PER_YEAR; t++) stepSimulation(sim);
}

test('the game starts with the player tribe of 20 believers on the start hex', () => {
  const world = generateWorld({ seed: 42 });
  const sim = createSimulation(world);
  const civs = livingCivilizations(sim);
  assert.equal(civs.length, 1);
  assert.equal(civs[0].origin, 'start');
  assert.ok(civs[0].worshipsPlayer);
  assert.equal(sim.pop.count, 20);
  assert.equal(sim.believers, 20);
  assert.equal(world.population[world.startCell], 20);
  assert.equal(world.owner[world.startCell], civs[0].id);
});

test('same seed gives the same history', () => {
  const a = createSimulation(generateWorld({ seed: 7 }));
  const b = createSimulation(generateWorld({ seed: 7 }));
  runYears(a, 120);
  runYears(b, 120);
  assert.equal(a.pop.count, b.pop.count);
  assert.deepEqual(a.world.owner, b.world.owner);
  assert.deepEqual(a.chronicle, b.chronicle);
});

for (const seed of [3, 5, 6]) {
  test(`seed ${seed}: after 200 years the bookkeeping is consistent`, () => {
    const sim = createSimulation(generateWorld({ seed }));
    runYears(sim, 200);
    const { pop, world } = sim;

    assert.ok(!sim.gameOver, 'the player still has believers');
    assert.ok(pop.count > 1000, `population grew to ${pop.count}`);
    const civs = livingCivilizations(sim);
    assert.ok(civs.length > 1, `${civs.length} civilizations`);

    const cellPop = new Int32Array(world.cellCount);
    let alive = 0;
    let believers = 0;
    for (let i = 0; i < pop.end; i++) {
      if (!pop.alive[i]) continue;
      alive++;
      const cell = pop.cell[i];
      cellPop[cell]++;
      assert.ok(!isWaterBiome(world.biome[cell]), 'nobody lives on water');
      assert.ok(sim.civs[pop.civ[i]], 'everyone belongs to a living civilization');
      // The player's believers: those of religion 0.
      if (pop.faith[i] >= BELIEVER_FAITH && pop.religion[i] === 0) believers++;
    }
    assert.equal(alive, pop.count);
    assert.deepEqual(cellPop, sim.cellPop);
    // The snapshot is at most one refresh old; 200 years end on a refresh tick.
    assert.equal(believers, sim.believers);
    for (const civ of civs) {
      assert.ok(civ.population > 0);
      assert.ok(world.owner[civ.capital] === civ.id || civ.population < 50, `${civ.name} holds its capital`);
    }
  });
}

test('the faith ledger explains every change in believers', () => {
  const sim = createSimulation(generateWorld({ seed: 42 }));
  const player = livingCivilizations(sim)[0];
  runYears(sim, 30);
  for (let year = 0; year < 40; year++) {
    const before = player.believers;
    runYears(sim, 1);
    const l = player.faithLastYear;
    const net = ledgerNet(l);
    assert.equal(player.believers - before, net, `year ${31 + year}: ${JSON.stringify(l)}`);
  }
  assert.equal(sim.history.believers.length, 70);
  assert.equal(sim.history.believers.at(-1), sim.believers);
});

test('settlements stay close to their people', () => {
  const sim = createSimulation(generateWorld({ seed: 3 }));
  runYears(sim, 120);
  const { world } = sim;
  // Every settled hex has a hex of the same civilization within 3 hexes.
  for (let c = 0; c < world.cellCount; c++) {
    const owner = world.owner[c];
    if (!owner) continue;
    let near = false;
    for (let o = 0; o < world.cellCount && !near; o++) {
      if (o !== c && world.owner[o] === owner && hexDistance(world, c, o) <= 3) near = true;
    }
    assert.ok(near || sim.civs[owner]!.territory === 1, `isolated settlement at hex ${c}`);
  }
});

test('100 years of a grown world simulate fast enough', () => {
  // World 101: about 3,600 inhabitants at year 250 (world 98, used before shrines and temples, grew from 3,900 to 4,900
  // with them, the same with the prototype; world 99, used before religion step 2, grew to 7,500 with it).
  const sim = createSimulation(generateWorld({ seed: 101 }));
  runYears(sim, 150);
  const t0 = performance.now();
  runYears(sim, 100);
  const ms = performance.now() - t0;
  // Hermes on a phone is about 13x slower than Node; this keeps headroom.
  assert.ok(ms < 1500, `100 years with ${sim.pop.count} inhabitants took ${ms.toFixed(0)} ms`);
});

function roadCount(sim: Simulation): number {
  let ends = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    for (let d = 0; d < DIRECTION_COUNT; d++) if (hasRoad(sim.world, c, d)) ends++;
  }
  return ends / 2;
}

test('a hex supports as many people as its scarcest supply allows', () => {
  const sim = createSimulation(generateWorld({ seed: 5 }));
  const { world } = sim;
  let riverWater = 0;
  let rivers = 0;
  for (let c = 0; c < world.cellCount; c++) {
    const s = sim.cellSupply.subarray(c * SUPPLY_KINDS, (c + 1) * SUPPLY_KINDS);
    assert.equal(sim.cellCapacity[c], Math.min(s[0], s[1], s[2]));
    if (isWaterBiome(world.biome[c])) assert.equal(sim.cellCapacity[c], 0);
    if (world.riverFlow[c] > 0) {
      riverWater += s[SupplyKind.Water];
      rivers++;
    }
  }
  // Rivers bring fresh water on top of the rain.
  assert.ok(rivers > 0 && riverWater / rivers >= 70);
});

test('an overloaded hex sends 25 people to a free neighbor (or 10 towards a luxury deposit) and builds a road', () => {
  const sim = createSimulation(generateWorld({ seed: 42 }));
  const { world } = sim;
  let roads = 0;
  for (let t = 0; t < 200 * TICKS_PER_YEAR && roads === 0; t++) {
    const before = Int32Array.from(sim.cellPop);
    stepSimulation(sim);
    roads = roadCount(sim);
    if (roads === 0) continue;
    // The new hex was empty and now holds exactly the group; a road joins it to its neighbor.
    const fresh = [...sim.cellPop.keys()].filter((c) => before[c] === 0 && sim.cellPop[c] > 0);
    assert.equal(fresh.length, 1);
    const target = fresh[0];
    const linked = [0, 1, 2, 3, 4, 5].filter((d) => hasRoad(world, target, d));
    assert.equal(linked.length, 1);
    const source = world.neighbors[target * DIRECTION_COUNT + linked[0]];
    if (sim.cellPop[target] === CAPTURE_GROUP) {
      // A group on its way to a luxury deposit, from a big enough settlement.
      assert.ok(before[source] >= CAPTURE_MIN_SOURCE, 'the source hex is big enough');
    } else {
      assert.equal(sim.cellPop[target], EXPANSION_GROUP);
      assert.ok(before[source] > sim.cellCapacity[source], 'the source hex was overloaded');
    }
    assert.ok(sim.cellPop[source] > 0, 'some people stay behind');
  }
  assert.equal(roads, 1, 'the first expansion happened within 200 years');
});

test('every road joins two neighboring land hexes, and settlements only grow next to their own', () => {
  const sim = createSimulation(generateWorld({ seed: 3 }));
  runYears(sim, 200);
  const { world } = sim;
  assert.ok(roadCount(sim) > 5);
  for (let c = 0; c < world.cellCount; c++) {
    for (let d = 0; d < DIRECTION_COUNT; d++) {
      if (!hasRoad(world, c, d)) continue;
      const nb = world.neighbors[c * DIRECTION_COUNT + d];
      assert.ok(nb >= 0 && !isWaterBiome(world.biome[c]) && !isWaterBiome(world.biome[nb]));
      assert.ok(hasRoad(world, nb, (d + 3) % DIRECTION_COUNT), 'roads are set on both ends');
    }
  }
});

test('roads make travel cheaper', () => {
  const world = generateWorld({ seed: 9 });
  const from = world.startCell;
  const d = [0, 1, 2, 3, 4, 5].find((k) => {
    const nb = world.neighbors[from * DIRECTION_COUNT + k];
    return nb >= 0 && !isWaterBiome(world.biome[nb]);
  })!;
  const to = world.neighbors[from * DIRECTION_COUNT + d];
  const before = travelCostField(world, from, 100)[to];
  addRoad(world, from, d);
  const after = travelCostField(world, from, 100)[to];
  assert.ok(Math.abs(after - before * ROAD_TRAVEL_FACTOR) < 1e-6, `${before} -> ${after}`);
});

test('the shown calculations add up to the values the simulation uses', () => {
  const sim = createSimulation(generateWorld({ seed: 12 }));
  const { world } = sim;
  for (let c = 0; c < world.cellCount; c++) {
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      const shown = sumTerms(resourceCapacityTerms(world, c, r));
      assert.ok(Math.abs(shown - world.resourceCapacity[c * RESOURCE_COUNT + r]) < 1e-5, `resource ${r} at ${c}`);
    }
    const terms = hexSupplyTerms(sim, c);
    for (let k = 0; k < SUPPLY_KINDS; k++) {
      assert.ok(Math.abs(sumTerms(terms[k]) - sim.cellSupply[c * SUPPLY_KINDS + k]) < 1e-3, `supply ${k} at ${c}`);
    }
  }
});

test('rivers and special locations show up in the calculation', () => {
  const sim = createSimulation(generateWorld({ seed: 12 }));
  const { world } = sim;
  const river = [...world.riverFlow.keys()].find((c) => world.riverFlow[c] > 0 && !isWaterBiome(world.biome[c]))!;
  assert.ok(hexSupplyTerms(sim, river)[SupplyKind.Water].some((t) => t.label === 'River'));
  assert.ok(resourceCapacityTerms(world, river, 0).some((t) => t.label === 'River'));
});

test('modifiers appear as their own line and supplies never go below zero', () => {
  const world = generateWorld({ seed: 12 });
  const cell = world.startCell;
  const drought = { kind: SupplyKind.Water, label: 'Drought', amount: -1000 };
  const water = supplyTerms(world, cell, [drought])[SupplyKind.Water];
  assert.ok(water.some((t) => t.label === 'Drought'));
  assert.equal(sumTerms(water), 0);
});

/** Hexes of a people not connected to its capital by roads through its own hexes. */
function cutOffHexes(sim: Simulation, civId: number, capital: number): number[] {
  const { world } = sim;
  const reached = new Set([capital]);
  const queue = [capital];
  while (queue.length > 0) {
    const c = queue.pop()!;
    for (let d = 0; d < DIRECTION_COUNT; d++) {
      const nb = world.neighbors[c * DIRECTION_COUNT + d];
      // Roads through its own land, and land opened to it, connect.
      if (hasRoad(world, c, d) && mayPass(sim.diplomacy, civId, world.owner[nb]) && world.owner[nb] !== 0 && !reached.has(nb)) {
        reached.add(nb);
        queue.push(nb);
      }
    }
  }
  // Land in its grace period (cut off by a closed border) may still belong to it.
  return [...world.owner.keys()].filter((c) => world.owner[c] === civId && !reached.has(c) && sim.diplomacy.cutOffSince[c] < 0);
}

test('land cut off from its capital becomes its own people', () => {
  // The first of these worlds (with leaders, dynamic biomes, religions and the Mandate) in which a settlement is
  // cut off within 330 years; until then no people holds land cut off from its capital beyond the grace years.
  let split: ChronicleEntry | undefined;
  let sim!: Simulation;
  for (const seed of [11, 4, 16, 6, 3, 12]) {
    sim = createSimulation(generateWorld({ seed }));
    for (let year = 1; year <= 330 && !split; year++) {
      runYears(sim, 1);
      for (const civ of livingCivilizations(sim)) {
        assert.deepEqual(cutOffHexes(sim, civ.id, civ.capital), [], `${civ.name} in year ${year}`);
      }
      split = sim.chronicle.find((e) => e.text.includes('cut off from'));
    }
    if (split) break;
  }
  assert.ok(split, 'a cut-off people was founded');
  const civ = livingCivilizations(sim).find((c) => split!.text.includes(c.name) && c.origin === 'secession');
  // It keeps its faith (Requirement Religion 3: no cut by a third any more), so it may still worship the player.
  assert.ok(civ);
});

test('splinters may go beyond the soft cap, new tribes may not', () => {
  // A world whose splinters pass the cap within 650 years (seed 3: 10 peoples before year 490 with religions and the Mandate).
  const sim = createSimulation(generateWorld({ seed: 3 }));
  let most = 0;
  for (let year = 1; year <= 650 && most <= MAX_CIVS; year++) {
    runYears(sim, 1);
    const civs = livingCivilizations(sim);
    most = Math.max(most, civs.length);
    const unsplit = civs.filter((c) => c.origin !== 'secession' && c.origin !== 'revolution').length;
    assert.ok(unsplit <= MAX_CIVS, `${unsplit} tribes in year ${year}`);
  }
  assert.ok(most > MAX_CIVS, `at most ${most} civilizations`);
});

test('every people gets its own random color, the same for the same seed', () => {
  const colors = (seed: number) => {
    const sim = createSimulation(generateWorld({ seed }));
    runYears(sim, 300);
    return livingCivilizations(sim).map((c) => c.color);
  };
  const a = colors(3);
  assert.deepEqual(colors(3), a);
  assert.notDeepEqual(colors(4).slice(0, 1), a.slice(0, 1));
  for (const c of a) assert.match(c, /^#[0-9a-f]{6}$/);
  // Hues are spread out: no two living peoples share nearly the same hue.
  const hues = a.map(hueOf).sort((x, y) => x - y);
  for (let i = 1; i < hues.length; i++) assert.ok(hues[i] - hues[i - 1] > 5, hues.join(', '));
});

test('settlers never go where the connection to a seat would fall below the stop', () => {
  const sim = createSimulation(generateWorld({ seed: 7 }));
  const { world } = sim;
  const travel = new Float32Array(256);
  for (let t = 0; t < 250 * TICKS_PER_YEAR; t++) {
    const before = Int32Array.from(sim.cellPop);
    const seatCost = Float32Array.from(sim.seatCost);
    // A leader counts the way shorter or longer for its settlers (Pioneer x0.85, Homebody x1.25): the stop holds for the cost as its people count it.
    for (let id = 0; id < 256; id++) travel[id] = sim.leaders.lev[id * LEVERS + L.travel];
    stepSimulation(sim);
    if (sim.tick % 13 !== 0) continue;
    for (let c = 0; c < world.cellCount; c++) {
      if (before[c] !== 0 || sim.cellPop[c] !== EXPANSION_GROUP) continue;
      // A regular group: some neighbor with a road was overloaded and sent it.
      for (let d = 0; d < DIRECTION_COUNT; d++) {
        const source = world.neighbors[c * DIRECTION_COUNT + d];
        if (source < 0 || !hasRoad(world, c, d) || before[source] <= sim.cellCapacity[source]) continue;
        const step = stepCost(world, source, (d + 3) % DIRECTION_COUNT);
        assert.ok(connectionValue((seatCost[source] + step) * travel[world.owner[source]]) >= EXPAND_MIN_CONNECTION, `settlers to ${c} in year ${Math.floor(sim.tick / TICKS_PER_YEAR)}`);
      }
    }
  }
});

test('a people of 100 lacking a luxury good settles a free deposit of it nearby', () => {
  // In this world (with its leaders) it happens in year 70.
  const sim = createSimulation(generateWorld({ seed: 17 }));
  runYears(sim, 75);
  const settled = sim.chronicle.filter((e) => / settled the /.test(e.text));
  assert.ok(settled.length > 0, 'a deposit was settled');
  const cell = settled[0].cell!;
  assert.ok(sim.world.deposit[cell] !== 0);
});

test('only founding, new peoples, uprisings, secessions, vanished peoples, game end, first contact, closed borders, wars, peace, alliances, new leaders, faith entries of a religion with a god, the Mandate\'s countdowns and vassals are important', () => {
  const important = [
    / They pray to you\.$/,
    /^A new people, /,
    / rose up against the /,
    /, cut off from the /,
    / have vanished\.$/,
    /^Nobody prays to you anymore\.$/,
    / met\.$/,
    / closed their borders to the /,
    / declared war on the /,
    / gave up: the /,
    / gave up their war against the /,
    / made peace, exhausted by war\.$/,
    /^The war between the .* ended\.$/,
    / crushed the rebellion /,
    /^The rebels gave up: /,
    / could not crush the rebellion: /,
    /^The rebellion against the .* ended\.$/,
    / formed an alliance\.$/,
    / now leads the /,
    // Religion (Requirement Religion 9) and the Mandate (Mandat 9).
    /^Unrest threatens to split the /,
    / and became their vassal\.$/,
    / are no longer vassals of the /,
    / rose against their rulers, /,
    // Rival gods (Requirement Religion 12.4): awakening and death; their casts make no entry.
    /^A rival god awoke in the /,
    /^The god of the .* has died\.$/,
  ];
  // Faith entries: important only when a religion involved has a god (the player's or a rival), checked in religion.test.ts.
  const either = [/^A heresy arises in /, / heresy fades\.$/, /^The ruler of the .* adopts the /, /^A new faith arises among the /, / merged into the /, / becomes the faith of the /, / won its freedom\.$/, / has died out\.$/];
  const seen = { important: 0, silent: 0 };
  for (const seed of [5, 16, 102]) {
    const sim = createSimulation(generateWorld({ seed }));
    runYears(sim, 200);
    for (const e of sim.chronicle) {
      if (!either.some((p) => p.test(e.text))) assert.equal(e.important, important.some((p) => p.test(e.text)), e.text);
      seen[e.important ? 'important' : 'silent']++;
    }
  }
  assert.ok(seen.important > 0 && seen.silent > 0, JSON.stringify(seen));
});

test('a tick run in parts (as the game clock does) gives the same world as whole ticks', () => {
  const whole = createSimulation(generateWorld({ seed: 7 }));
  const parts = createSimulation(generateWorld({ seed: 7 }));
  let maxParts = 0;
  for (let t = 0; t < 60 * TICKS_PER_YEAR; t++) {
    stepSimulation(whole);
    let n = 1;
    while (!stepSimulationPart(parts)) n++;
    maxParts = Math.max(maxParts, n);
    assert.equal(parts.part, TickPart.Start);
  }
  // A quarterly refresh alone takes two parts of its own.
  assert.ok(maxParts >= 6, `at most ${maxParts} parts per tick`);
  assert.equal(parts.tick, whole.tick);
  assert.equal(parts.pop.count, whole.pop.count);
  assert.deepEqual(parts.world.owner, whole.world.owner);
  assert.deepEqual(parts.world.population, whole.world.population);
  assert.deepEqual(parts.satisfaction, whole.satisfaction);
  assert.deepEqual(parts.seatSite, whole.seatSite);
  assert.deepEqual(parts.economy.stock, whole.economy.stock);
  assert.deepEqual(parts.government.treasury, whole.government.treasury);
  assert.deepEqual(parts.trade.merchants, whole.trade.merchants);
  assert.deepEqual(parts.world.roads, whole.world.roads);
  assert.deepEqual(parts.chronicle, whole.chronicle);
  assert.equal(parts.rng(), whole.rng());
});
