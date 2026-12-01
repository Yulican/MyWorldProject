import { BUILDINGS, CityTier, Material, MATERIAL_COUNT, REPAIR_SHARE, SHRINE_TYPE, SlotState, TEMPLE_TYPE } from './buildings';
import { L } from './leaders';
import { HOLY } from './holy';
import { MAXR, NO_RELIGION, SLOTS, Trait, hasTrait } from './faithIds';
import { probe } from './religionProbe';
import { leaderLever, netWith, startConstruction, usableSlots } from './economy';
import type { Simulation } from './simulation';

// The settlement AI's step for shrines and temples (Requirement Religion 18.1): planWorship runs after basic needs,
// comfort and trade, only when the hex isn't saving up for something else. Shrines are built where the hex's
// majority religion holds half of its people; the temple is the shrine's upgrade in the same slot; both are
// repaired like other buildings (50 %). Effects: religion.ts (holyYear). economy.ts calls into this module once per
// settlement and quarter (runCellEconomy); worship.ts names religions through the leaf faithIds.ts, so the only
// cycle is economy <-> worship, and neither reads the other at load time.

const QUARTER = 0.25;

/** A building of a hex was finished: a "new building" event for the people (Sacred Tithe, Artisans' Patron), stats. */
export function builtHook(sim: Simulation, cell: number, slot: number): void {
  const owner = sim.world.owner[cell];
  const st = sim.religion;
  if (owner > 0) st.holy.builtYear[owner]++;
  const t = sim.economy.type[slot];
  if (t === SHRINE_TYPE) st.holy.stats.shrinesBuilt++;
  else if (t === TEMPLE_TYPE) st.holy.stats.templesBuilt++;
}

/** A building became a ruin for want of upkeep. */
export function ruinHook(sim: Simulation, slot: number): void {
  const t = sim.economy.type[slot];
  if (t === SHRINE_TYPE || t === TEMPLE_TYPE) sim.religion.holy.stats.ruinsUpkeep++;
}

/** Quarterly: the work on a shrine's upgrade to a temple (the shrine stands and acts meanwhile). */
export function workWorship(sim: Simulation, cell: number): void {
  const h = sim.religion.holy;
  if (h.up[cell] <= 0) return;
  const s = cell * sim.economy.slots + h.slot[cell] - 1;
  if (sim.economy.state[s] !== SlotState.Standing || sim.cellPop[cell] === 0) return;
  h.up[cell] -= QUARTER;
  if (h.up[cell] > 1e-4) return;
  h.up[cell] = 0;
  sim.economy.type[s] = TEMPLE_TYPE;
  sim.economy.unpaid[s] = 0;
  h.stats.templesBuilt++;
  const owner = sim.world.owner[cell];
  if (owner > 0) h.builtYear[owner]++;
}

/** Temple Splendor's cost factor on temples of religion `r` (18.3). */
function splendor(sim: Simulation, r: number): number {
  const st = sim.religion;
  const k = hasTrait(st, r, Trait.TempleSplendor);
  if (k < 0) return 1;
  const lvl = st.traitLvl[r * SLOTS + k];
  return lvl <= 1 ? HOLY.splendor1 : lvl === 2 ? HOLY.splendor2 : HOLY.splendor3;
}

/** Whether religion `r` builds temples (not with Ascetic Vows, Hermit Monks or Idol Breakers, 18.3, 18.6). */
function templesAllowed(sim: Simulation, r: number): boolean {
  const st = sim.religion;
  return hasTrait(st, r, Trait.AsceticVows) < 0 && hasTrait(st, r, Trait.HermitMonks) < 0 && hasTrait(st, r, Trait.IdolBreakers) < 0;
}

/**
 * The shrine or temple a hex starts next, if any (a new shrine, a repair, the shrine's upgrade to a temple); returns
 * whether construction started. `yearEnd` only for the statistic of the temple cap.
 */
export function planWorship(sim: Simulation, cell: number, yearEnd: boolean): boolean {
  const people = sim.cellPop[cell];
  if (people < HOLY.shrineMinPop) return false;
  const eco = sim.economy;
  const si = cell * MATERIAL_COUNT;
  // Saving up for something else comes first.
  if (eco.goal[si] > 0 || eco.goal[si + 1] > 0) return false;
  const st = sim.religion;
  const m = st.hexRel[cell];
  if (m === NO_RELIGION || st.hexShare[cell] < HOLY.buildShare * 100) return false;
  const owner = sim.world.owner[cell];
  if (owner <= 0) return false;
  const p = probe.on;
  const t0 = p !== null && p.clock !== null ? p.clock() : 0;
  const result = plan(sim, cell, yearEnd, m, owner, people);
  if (p !== null && p.clock !== null) {
    st.holy.stats.msPlan += p.clock() - t0;
    st.holy.stats.planCalls++;
  }
  return result;
}

function plan(sim: Simulation, cell: number, yearEnd: boolean, m: number, owner: number, people: number): boolean {
  const eco = sim.economy;
  const st = sim.religion;
  const h = st.holy;
  const si = cell * MATERIAL_COUNT;
  const off = h.slot[cell];
  const base = cell * eco.slots;
  const capital = sim.civs[owner]?.capital === cell;
  const splendid = capital && hasTrait(st, m, Trait.TempleSplendor) >= 0;
  const buildCost = leaderLever(sim, cell, L.buildCost);
  const wood = eco.stock[si + Material.Wood];
  const stone = eco.stock[si + Material.Stone];

  if (off === 0) {
    // A new shrine: pressed settlements first; calm ones from calmPop; one slot stays free for growth.
    if (!splendid && people < HOLY.calmPop) {
      let foreign = 0;
      for (let q = 0; q < MAXR; q++) if (q !== m) foreign += st.press[cell * MAXR + q];
      if (foreign < HOLY.pressureShare) return false;
    }
    let free = 0;
    for (let s = base, end = base + usableSlots(sim, cell); s < end; s++) if (eco.state[s] === SlotState.Empty) free++;
    if (free <= (splendid ? 0 : people >= HOLY.templeMinPop ? Math.min(HOLY.keepFree, HOLY.keepFreeBig) : HOLY.keepFree)) return false;
    const b = BUILDINGS[SHRINE_TYPE];
    if (wood < b.wood * buildCost * HOLY.surplus || stone < b.stone * buildCost * HOLY.surplus) return false;
    if (netWith(sim, cell, Material.Wood, SHRINE_TYPE, -1) < 0 || netWith(sim, cell, Material.Stone, SHRINE_TYPE, -1) < 0) return false;
    if (!startConstruction(sim, cell, -1, SHRINE_TYPE)) return false;
    for (let s = base, end = base + eco.half; s < end; s++) {
      if (eco.type[s] === SHRINE_TYPE && eco.state[s] === SlotState.Construction) {
        h.slot[cell] = s - base + 1;
        break;
      }
    }
    h.stats.shrinesBegun++;
    return true;
  }

  const s = base + off - 1;
  const state = eco.state[s];
  const type = eco.type[s];
  if (state === SlotState.Ruin) {
    // Repair at half the cost (a ruin from unpaid upkeep; Idol Breakers leave none).
    const temple = type === TEMPLE_TYPE;
    if (temple && (!templesAllowed(sim, m) || templeCapBound(sim, owner, capital))) return false;
    const b = BUILDINGS[type];
    const share = REPAIR_SHARE * buildCost * (temple ? splendor(sim, m) : 1);
    if (wood < b.wood * share || stone < b.stone * share) return false;
    if (netWith(sim, cell, Material.Wood, type, -1) < 0 || netWith(sim, cell, Material.Stone, type, -1) < 0) return false;
    if (!startConstruction(sim, cell, s, type)) return false;
    h.stats.repairs++;
    return true;
  }
  if (state !== SlotState.Standing || type !== SHRINE_TYPE || h.up[cell] > 0) return false;
  // The temple: an attended shrine, a small city, enough people, and the cap of one temple per templeEvery settlements.
  if (h.att[cell] === NO_RELIGION || people < HOLY.templeMinPop || sim.world.cityTier[cell] < CityTier.SmallCity) return false;
  if (!templesAllowed(sim, h.att[cell])) return false;
  if (templeCapBound(sim, owner, capital)) {
    if (yearEnd) h.stats.capBound++;
    return false;
  }
  const b = BUILDINGS[TEMPLE_TYPE];
  const cost = buildCost * splendor(sim, h.att[cell]);
  if (wood < b.wood * cost || stone < b.stone * cost) return false;
  if (netWith(sim, cell, Material.Wood, TEMPLE_TYPE, -1) < 0 || netWith(sim, cell, Material.Stone, TEMPLE_TYPE, -1) < 0) return false;
  eco.stock[si + Material.Wood] -= b.wood * cost;
  eco.stock[si + Material.Stone] -= b.stone * cost;
  h.up[cell] = b.years * leaderLever(sim, cell, L.buildTime);
  h.temples[owner]++;
  h.stats.upgradesBegun++;
  return true;
}

/** The people's temples (the capital's excluded) are at the cap: one per templeEvery settlements without the capital. */
function templeCapBound(sim: Simulation, owner: number, capital: boolean): boolean {
  if (capital) return false;
  const h = sim.religion.holy;
  const settlements = h.settlements[owner] - 1;
  return h.temples[owner] >= Math.floor(settlements / HOLY.templeEvery);
}

// ---------------------------------------------------------------------------
// What the app reads (map icon, panels) and the benchmark's setup. The per-hex queries allocate nothing.

/** The faith building of a hex: none, a shrine (also while being built), a temple (also while its upgrade or repair runs: see holyPhase). */
export const HolyKind = { None: 0, Shrine: 1, Temple: 2 } as const;
/** Its state: standing, being built (a new shrine), standing shrine whose temple upgrade runs, being repaired, ruin. */
export const HolyPhase = { Standing: 0, Building: 1, Upgrading: 2, Repair: 3, Ruin: 4 } as const;

/** The shrine/temple slot of `cell` (index into the economy's slot arrays), -1 none. */
export function holySlot(sim: Simulation, cell: number): number {
  const off = sim.religion.holy.slot[cell];
  if (off === 0) return -1;
  const s = cell * sim.economy.slots + off - 1;
  const t = sim.economy.type[s];
  return t === SHRINE_TYPE || t === TEMPLE_TYPE ? s : -1;
}

/** HolyKind of `cell`. */
export function holyKind(sim: Simulation, cell: number): number {
  const s = holySlot(sim, cell);
  if (s < 0) return HolyKind.None;
  return sim.economy.type[s] === TEMPLE_TYPE ? HolyKind.Temple : HolyKind.Shrine;
}

/** HolyPhase of `cell` (only meaningful when holyKind is not None). */
export function holyPhase(sim: Simulation, cell: number): number {
  const s = holySlot(sim, cell);
  if (s < 0) return HolyPhase.Standing;
  const state = sim.economy.state[s];
  if (state === SlotState.Construction) return HolyPhase.Building;
  if (state === SlotState.Repair) return HolyPhase.Repair;
  if (state === SlotState.Ruin) return HolyPhase.Ruin;
  return sim.religion.holy.up[cell] > 0 ? HolyPhase.Upgrading : HolyPhase.Standing;
}

/** The religion a standing building of `cell` serves (its color on the map); NO_RELIGION when there is none or it is unattended. */
export function holyReligion(sim: Simulation, cell: number): number {
  return holySlot(sim, cell) < 0 ? NO_RELIGION : sim.religion.holy.att[cell];
}

/**
 * Benchmark and tests: puts a standing shrine (or temple) on `cell`, in its shrine/temple slot, else a free or ruined
 * settlement slot, else (with `force`) the last usable settlement slot, replacing what stands there. Attended at once
 * by the hex's majority religion when it holds attendStart; the effects follow at the next yearly faith count. The
 * caller refreshes the hex's supply if it replaced a building. Returns false if no slot was found.
 */
export function placeHoly(sim: Simulation, cell: number, temple: boolean, force = false): boolean {
  const eco = sim.economy;
  const h = sim.religion.holy;
  const base = cell * eco.slots;
  const usable = usableSlots(sim, cell);
  let s = holySlot(sim, cell);
  for (let q = base, end = base + usable; q < end && s < 0; q++) if (eco.type[q] === SHRINE_TYPE || eco.type[q] === TEMPLE_TYPE) s = q;
  for (let q = base, end = base + usable; q < end && s < 0; q++) if (eco.state[q] === SlotState.Empty) s = q;
  for (let q = base, end = base + usable; q < end && s < 0; q++) if (eco.state[q] === SlotState.Ruin) s = q;
  if (s < 0 && force && usable > 0) s = base + usable - 1;
  if (s < 0) return false;
  eco.type[s] = temple ? TEMPLE_TYPE : SHRINE_TYPE;
  eco.state[s] = SlotState.Standing;
  eco.work[s] = 0;
  eco.unpaid[s] = 0;
  h.slot[cell] = s - base + 1;
  h.up[cell] = 0;
  const st = sim.religion;
  h.att[cell] = st.hexRel[cell] !== NO_RELIGION && st.hexShare[cell] >= HOLY.attendStart * 100 ? st.hexRel[cell] : NO_RELIGION;
  return true;
}
