import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld } from '../world/generate';
import { SHRINE_TYPE, SlotState, TEMPLE_TYPE } from './buildings';
import { HOLY } from './holy';
import { MAXR, NO_RELIGION, SLOTS, Trait, religionYear } from './religion';
import { TICKS_PER_YEAR, createSimulation, stepSimulation, type Simulation } from './simulation';

// Shrines and temples and Idol Breakers (Requirement Religion 18): the settlement AI builds shrines where the
// majority religion holds half of the hex, the hex is attended with hysteresis, Idol Breakers smash foreign ones.

const defaults = { ...HOLY };
function withHoly<T>(on: Partial<typeof HOLY>, fn: () => T): T {
  Object.assign(HOLY, defaults, on);
  try {
    return fn();
  } finally {
    Object.assign(HOLY, defaults);
  }
}

function run(seed: number, years: number): Simulation {
  const sim = createSimulation(generateWorld({ seed }));
  for (let t = 0; t < years * TICKS_PER_YEAR && !sim.gameOver; t++) stepSimulation(sim);
  return sim;
}

test('with the switch off no shrine or temple is ever planned (the game as before)', () => {
  const sim = withHoly({ on: 0 }, () => run(4, 120));
  const h = sim.religion.holy;
  assert.equal(h.stats.shrinesBegun, 0);
  assert.ok(h.slot.every((s) => s === 0));
});

test('shrines are built where the majority religion holds half of a settlement of 40 or more, one per hex, and they stand attended', () => {
  withHoly({ on: 1 }, () => {
    const sim = run(4, 150);
    const h = sim.religion.holy;
    const eco = sim.economy;
    assert.ok(h.stats.shrinesBegun > 0, 'some shrines were begun');
    let attended = 0;
    let standing = 0;
    for (let c = 0; c < sim.world.cellCount; c++) {
      if (h.slot[c] === 0) continue;
      const s = c * eco.slots + h.slot[c] - 1;
      assert.ok(eco.type[s] === SHRINE_TYPE || eco.type[s] === TEMPLE_TYPE, 'the slot holds a shrine or temple');
      if (eco.state[s] !== SlotState.Standing) continue;
      standing++;
      if (h.att[c] !== NO_RELIGION) {
        attended++;
        assert.ok(sim.religion.alive[h.att[c]] === 1, 'an attended hex serves a living religion');
        assert.ok(h.holdF[c] > 1, 'the attended building holds the faith');
      }
    }
    assert.ok(standing > 0 && attended > 0, 'shrines stand and are attended');
  });
});

test('Idol Breakers smash a foreign shrine in the land of a people that follows them; the victim religion gets Pressure', () => {
  withHoly({ on: 1, idol: 1, idol1: 1, idol2: 1, idol3: 1, idolTemple: 1 }, () => {
    const sim = run(4, 150);
    const st = sim.religion;
    const h = st.holy;
    const eco = sim.economy;
    // A non-capital hex with a standing shrine whose owner has three or more settlements.
    let hex = -1;
    for (let c = 0; c < sim.world.cellCount && hex < 0; c++) {
      if (h.slot[c] === 0 || eco.state[c * eco.slots + h.slot[c] - 1] !== SlotState.Standing) continue;
      const o = sim.world.owner[c];
      if (o <= 0 || sim.civs[o]?.capital === c || sim.cellPop[c] === 0) continue;
      let n = 0;
      for (let d = 0; d < sim.world.cellCount; d++) if (sim.world.owner[d] === o && sim.cellPop[d] > 0) n++;
      if (n >= 4) hex = c;
    }
    assert.ok(hex >= 0, "seed 4 at year 150 has a standing shrine in a people with 4 settlements");
    const o = sim.world.owner[hex];
    const m = st.hexRel[hex];
    // The people follow another religion (a free slot other than the hex's), with Idol Breakers at level 3.
    let q = -1;
    for (let r = 0; r < MAXR && q < 0; r++) if (r !== m && st.alive[r]) q = r;
    assert.ok(q >= 0);
    st.traitId[q * SLOTS + SLOTS - 1] = Trait.IdolBreakers;
    st.traitLvl[q * SLOTS + SLOTS - 1] = 3;
    for (let i = 0; i < sim.pop.end; i++) {
      if (!sim.pop.alive[i] || sim.pop.civ[i] !== o) continue;
      sim.pop.religion[i] = sim.pop.cell[i] === hex ? m : q;
      sim.pop.faith[i] = 0.9;
    }
    const slot = hex * eco.slots + h.slot[hex] - 1;
    religionYear(sim);
    assert.equal(eco.state[slot], SlotState.Empty, 'the foreign shrine was smashed (chance 100 %) and is gone without a ruin');
    assert.equal(h.slot[hex], 0);
    assert.equal(h.idolRuin[hex], 0);
    assert.ok(h.stats.ruinsIdolShrine >= 1);
    assert.ok(h.hit[m] >= 1, 'its religion is pressed');
  });
});
