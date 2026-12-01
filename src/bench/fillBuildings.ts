import { DIRECTION_COUNT, SHRINE_TYPE, TEMPLE_TYPE, isWaterBiome, placeHoly, type Simulation } from '../sim';
import { BUILDINGS, SlotState, cityTier } from '../sim/society/buildings';
import { updateCellSupply, usableSlots } from '../sim/society/economy';

// The "cities" benchmark scenario: the busiest map the building feature can
// draw. Every settled hex becomes a big city and free land next to any
// territory gets ruins, so every territory tile carries icons. Every settlement
// gets a shrine, seats of government and capitals a temple (Requirement Religion 18.5).

/** Gives every settled hex a full set of standing buildings and free land beside it ruins. */
export function fillWithBuildings(sim: Simulation): void {
  const { world, economy } = sim;
  const n = world.cellCount;
  const settled = new Uint8Array(n);
  for (let c = 0; c < n; c++) settled[c] = sim.cellPop[c] > 0 ? 1 : 0;
  // Every building type but the shrine and temple, which placeHoly adds (one per hex).
  const kinds: number[] = [];
  for (let t = 0; t < BUILDINGS.length; t++) if (t !== SHRINE_TYPE && t !== TEMPLE_TYPE) kinds.push(t);
  for (let c = 0; c < n; c++) {
    if (isWaterBiome(world.biome[c])) continue;
    let ruin = false;
    if (!settled[c]) {
      for (let d = 0; d < DIRECTION_COUNT && !ruin; d++) {
        const nb = world.neighbors[c * DIRECTION_COUNT + d];
        ruin = nb >= 0 && settled[nb] === 1;
      }
      if (!ruin) continue;
    }
    const slots = usableSlots(sim, c);
    // The slot stride grows at runtime (god-given slots, Requirement Gacha 7.5): read it from the economy.
    for (let s = c * economy.slots, k = 0; k < economy.slots; s++, k++) {
      economy.type[s] = kinds[k % kinds.length];
      economy.state[s] = ruin || k >= slots ? (k === 0 ? SlotState.Ruin : SlotState.Empty) : SlotState.Standing;
      economy.work[s] = 0;
      economy.unpaid[s] = 0;
      if (economy.state[s] === SlotState.Empty) economy.type[s] = -1;
    }
    sim.hasBuildings[c] = 1;
    world.buildings[c] = ruin ? 0 : slots;
    world.cityTier[c] = cityTier(world.buildings[c], slots);
    world.ruins[c] = ruin ? 1 : 0;
    sim.religion.holy.slot[c] = 0;
    if (!ruin) placeHoly(sim, c, world.seats[c] !== 0, true);
    updateCellSupply(sim, c);
  }
  sim.snapshotVersion++;
}
