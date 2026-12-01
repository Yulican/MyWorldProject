import type { Term } from '../terms';
import { Biome, RESOURCE_COUNT, Resource } from '../world/biomes';
import { Deposit } from '../world/deposits';
import type { World } from '../world/world';
import { SUPPLY_KINDS, type SupplyModifier } from './supply';

// Buildings and the wood and stone that pay for them (design doc, section 5).
// Every settled hex harvests wood and stone from its own land into a stock
// of its own; buildings raise its food, water or space, or its harvest. All
// state lives in flat typed arrays per cell and slot.

/**
 * What a building improves. The first three are the hex's supplies
 * (SupplyKind), wood and stone its yearly harvest. Comfort serves `amount`
 * people (satisfaction.ts), Seat makes the hex a seat of government, and
 * the luxury goods are harvested from a special deposit (units per year).
 * Merchants and Harbor give a settlement merchants (trade.ts); a harbor also
 * opens the water next to it for trade. Grain and water barrels turn food or
 * water the hex doesn't need into goods to trade (units per year).
 */
export const Good = {
  Food: 0,
  Water: 1,
  Space: 2,
  Wood: 3,
  Stone: 4,
  Comfort: 5,
  Seat: 6,
  Salt: 7,
  Spices: 8,
  Gems: 9,
  Marble: 10,
  Horses: 11,
  // Strategic goods (war, phase 0): stored and traded like luxury goods, but no comfort.
  Iron: 12,
  Flint: 13,
  /** Gold is mined into money at once (economy.ts: harvestLuxury): no stock, no trade, no comfort. */
  Gold: 14,
  Merchants: 15,
  Harbor: 16,
  Grain: 17,
  Barrels: 18,
  // Military buildings (war, phase 1): melee, ranged and shock soldiers.
  Barracks: 19,
  Range: 20,
  Stable: 21,
  // Faith (Requirement Religion 18): shrine and temple (the temple is the shrine's upgrade in the same slot).
  Shrine: 22,
  Temple: 23,
} as const;
export const GOOD_COUNT = 24;
export const GOOD_NAMES = [
  'Food',
  'Water',
  'Space',
  'Wood',
  'Stone',
  'Comfort',
  'Seat of government',
  'Salt',
  'Spices',
  'Gems',
  'Marble',
  'Horses',
  'Iron',
  'Flint',
  'Gold',
  'Merchants',
  'Harbor',
  'Grain',
  'Water barrels',
  'Barracks',
  'Shooting range',
  'Stable',
  'Shrine',
  'Temple',
] as const;
/** Luxury goods are Good.Salt .. Good.Horses (comfort); `Economy.luxury` holds them, then iron and flint, in this order. */
export const FIRST_LUXURY = Good.Salt;
export const LUXURY_COUNT = 5;
/** Goods kept in `Economy.luxury` per cell: the luxury goods and the strategic goods iron and flint. */
export const STORED_COUNT = 7;
export const isLuxury = (good: number) => good >= FIRST_LUXURY && good < FIRST_LUXURY + LUXURY_COUNT;
/** Goods that are mined into `Economy.luxury` (luxury and strategic). */
export const isStored = (good: number) => good >= FIRST_LUXURY && good < FIRST_LUXURY + STORED_COUNT;
/** Wood or stone: the goods that pay for buildings. */
export const isMaterial = (good: number) => good === Good.Wood || good === Good.Stone;

/** Building materials, as stored in `Economy.stock`. */
export const Material = { Wood: 0, Stone: 1 } as const;
export const MATERIAL_COUNT = 2;

/**
 * Biomes that harvest wood, and stone, beyond foraging (and allow its
 * buildings): elsewhere settlements get them by trade (Requirement Regionale
 * Rohstoffe).
 */
export const WOOD_BIOMES: readonly number[] = [Biome.Forest, Biome.Jungle];
export const STONE_BIOMES: readonly number[] = [Biome.Hills, Biome.Mountains];

export type BuildingType = {
  name: string;
  good: number;
  /** Absolute effect: people for supplies, units per year for harvests. */
  amount: number;
  /** Percentage effect (0.5 = +50 %); applies after all absolute effects, percentages multiply. */
  percent: number;
  wood: number;
  stone: number;
  /** Paid from the stock once a year. */
  upkeepWood: number;
  upkeepStone: number;
  /** Construction time in years. */
  years: number;
  /** Only on a hex with this special deposit (luxury goods). */
  deposit?: number;
  /** Only where the hex has this much more water than its people need. */
  waterSurplus?: number;
  /** Takes `amount` of this supply (SupplyKind) away from the hex to make its goods. */
  converts?: number;
  /** Only on a hex next to the sea or a lake. */
  coast?: boolean;
  /** Only on a hex of one of these biomes (wood from woods, stone from hills and mountains). */
  biomes?: readonly number[];
};

/**
 * The catalog. Ids are stored per slot in an Int8Array, so the order is part
 * of the save format: append, never reorder. Percentage buildings cost more
 * and pay off on rich land; absolute ones help poor land most. The basic
 * buildings a new settlement needs (huts, fields, well, lumber camp, quarry,
 * meeting place, trade buildings) are cheap; the rest cost 1.5 times as much
 * wood and stone, so woods and mountains export.
 */
export const BUILDINGS: readonly BuildingType[] = [
  { name: 'Hut', good: Good.Space, amount: 25, percent: 0, wood: 12, stone: 0, upkeepWood: 1, upkeepStone: 0, years: 1 },
  { name: 'Stone houses', good: Good.Space, amount: 0, percent: 0.5, wood: 30, stone: 45, upkeepWood: 0, upkeepStone: 1.5, years: 2 },
  { name: 'Fields', good: Good.Food, amount: 25, percent: 0, wood: 15, stone: 0, upkeepWood: 1, upkeepStone: 0, years: 1 },
  { name: 'Irrigation', good: Good.Food, amount: 0, percent: 0.5, wood: 30, stone: 37.5, upkeepWood: 0, upkeepStone: 1.5, years: 2 },
  { name: 'Well', good: Good.Water, amount: 25, percent: 0, wood: 5, stone: 12, upkeepWood: 0, upkeepStone: 1, years: 1 },
  { name: 'Cistern', good: Good.Water, amount: 0, percent: 0.5, wood: 22.5, stone: 45, upkeepWood: 0, upkeepStone: 1.5, years: 2 },
  { name: 'Lumber camp', good: Good.Wood, amount: 5, percent: 0, wood: 8, stone: 2, upkeepWood: 0, upkeepStone: 1, years: 1, biomes: WOOD_BIOMES },
  { name: 'Sawmill', good: Good.Wood, amount: 0, percent: 1, wood: 30, stone: 30, upkeepWood: 0, upkeepStone: 1.5, years: 2, biomes: WOOD_BIOMES },
  { name: 'Quarry', good: Good.Stone, amount: 5, percent: 0, wood: 10, stone: 0, upkeepWood: 1, upkeepStone: 0, years: 1, biomes: STONE_BIOMES },
  { name: 'Stonemason', good: Good.Stone, amount: 0, percent: 1, wood: 30, stone: 30, upkeepWood: 1.5, upkeepStone: 0, years: 2, biomes: STONE_BIOMES },
  // Satisfaction (satisfaction.ts): comfort for this many people, a seat of
  // government, and the luxury goods of special deposits.
  { name: 'Meeting place', good: Good.Comfort, amount: 50, percent: 0, wood: 15, stone: 0, upkeepWood: 1, upkeepStone: 0, years: 1 },
  { name: 'Bathhouse', good: Good.Comfort, amount: 100, percent: 0, wood: 15, stone: 45, upkeepWood: 0, upkeepStone: 1.5, years: 2, waterSurplus: 25 },
  { name: 'Seat of government', good: Good.Seat, amount: 0, percent: 0, wood: 60, stone: 90, upkeepWood: 3, upkeepStone: 3, years: 3 },
  { name: 'Salt works', good: Good.Salt, amount: 25, percent: 0, wood: 22.5, stone: 7.5, upkeepWood: 1.5, upkeepStone: 0, years: 1, deposit: Deposit.Salt },
  { name: 'Spice garden', good: Good.Spices, amount: 25, percent: 0, wood: 22.5, stone: 0, upkeepWood: 1.5, upkeepStone: 0, years: 1, deposit: Deposit.Spices },
  { name: 'Gem mine', good: Good.Gems, amount: 25, percent: 0, wood: 22.5, stone: 15, upkeepWood: 1.5, upkeepStone: 0, years: 2, deposit: Deposit.Gems },
  { name: 'Gold mine', good: Good.Gold, amount: 25, percent: 0, wood: 22.5, stone: 15, upkeepWood: 1.5, upkeepStone: 0, years: 2, deposit: Deposit.Gold },
  { name: 'Marble quarry', good: Good.Marble, amount: 25, percent: 0, wood: 22.5, stone: 0, upkeepWood: 1.5, upkeepStone: 0, years: 1, deposit: Deposit.Marble },
  { name: 'Horse ranch', good: Good.Horses, amount: 25, percent: 0, wood: 30, stone: 0, upkeepWood: 1.5, upkeepStone: 0, years: 1, deposit: Deposit.WildHorses },
  // Trade (trade.ts): merchants, a harbor with merchants of its own, and
  // food or water the hex can spare turned into goods.
  { name: 'Trade center', good: Good.Merchants, amount: 4, percent: 0, wood: 25, stone: 15, upkeepWood: 1, upkeepStone: 1, years: 2 },
  { name: 'Harbor', good: Good.Harbor, amount: 4, percent: 0, wood: 30, stone: 10, upkeepWood: 1, upkeepStone: 1, years: 2, coast: true },
  { name: 'Granary', good: Good.Grain, amount: 25, percent: 0, wood: 15, stone: 5, upkeepWood: 1, upkeepStone: 0, years: 1, converts: 0 },
  { name: 'Water carriers', good: Good.Barrels, amount: 25, percent: 0, wood: 10, stone: 5, upkeepWood: 1, upkeepStone: 0, years: 1, converts: 1 },
  // War, phase 0: mines for the strategic goods (appended: the order is part of the save format).
  { name: 'Iron mine', good: Good.Iron, amount: 25, percent: 0, wood: 22.5, stone: 15, upkeepWood: 1.5, upkeepStone: 0, years: 2, deposit: Deposit.Iron },
  { name: 'Flint pit', good: Good.Flint, amount: 25, percent: 0, wood: 22.5, stone: 7.5, upkeepWood: 1.5, upkeepStone: 0, years: 1, deposit: Deposit.Flint },
  // War, phase 1 (military.ts): money upkeep only (the soldiers' pay, see MIL.sold); MIL.capacity is the soldiers one houses.
  { name: 'Barracks', good: Good.Barracks, amount: 20, percent: 0, wood: 30, stone: 20, upkeepWood: 0, upkeepStone: 0, years: 2 },
  { name: 'Shooting range', good: Good.Range, amount: 20, percent: 0, wood: 30, stone: 10, upkeepWood: 0, upkeepStone: 0, years: 2 },
  { name: 'Stable', good: Good.Stable, amount: 20, percent: 0, wood: 30, stone: 15, upkeepWood: 0, upkeepStone: 0, years: 2 },
  // Faith (Requirement Religion 18): built by planWorship (worship.ts), not by the growth plans. The temple replaces the shrine in its slot.
  { name: 'Shrine', good: Good.Shrine, amount: 0, percent: 0, wood: 15, stone: 10, upkeepWood: 0.5, upkeepStone: 0, years: 1 },
  { name: 'Temple', good: Good.Temple, amount: 0, percent: 0, wood: 30, stone: 60, upkeepWood: 0, upkeepStone: 2, years: 3 },
];
export const SHRINE_TYPE = BUILDINGS.findIndex((b) => b.good === Good.Shrine);
export const TEMPLE_TYPE = BUILDINGS.findIndex((b) => b.good === Good.Temple);

/**
 * Slots per hex in the arrays at first: the settlement's (up to SETTLEMENT_SLOTS, see
 * economy.ts: usableSlots) and from GOV_SLOT on as many for the government.
 * A god's Wide Foundations (Requirement Gacha 7.5) can raise a hex's usable
 * slots beyond them; the arrays then grow (growSlots): read the stride from
 * `Economy.slots` and the government's first slot from `Economy.half`, these
 * constants only give the starting layout.
 */
export const SETTLEMENT_SLOTS = 6;
export const GOV_SLOT = SETTLEMENT_SLOTS;
export const SLOTS = 2 * SETTLEMENT_SLOTS;
/** Repairing a ruin costs this share of the building's cost and time. */
export const REPAIR_SHARE = 0.5;
/** Years a building survives unpaid upkeep before it becomes a ruin. */
export const UPKEEP_GRACE_YEARS = 2;
/** Harvest without buildings ("foraging") per year: a base, in woods (wood) and hills and mountains (stone) plus the hex's wood or stone (0..1) times this. */
const FORAGE_BASE = 2;
const FORAGE_PER_RESOURCE = 5;

export const SlotState = { Empty: 0, Construction: 1, Standing: 2, Ruin: 3, Repair: 4 } as const;

/** What a settlement looks like by its used building slots (Requirement Regionale Rohstoffe, section 11). Display only. */
export const CityTier = { Tribe: 0, SmallCity: 1, BigCity: 2 } as const;
/** Share (percent) of a hex's usable slots a small or big city has standing. */
const SMALL_CITY_PERCENT = 50;
const BIG_CITY_PERCENT = 80;

/**
 * City tier of a hex with `used` standing buildings (settlement and
 * government) and `slots` usable settlement slots: from 50 % a small city,
 * from 80 % a big one, integer compare, no hysteresis. Over 100 % (government
 * buildings) is a big city; no buildings is always a tribe.
 */
export function cityTier(used: number, slots: number): number {
  if (used <= 0) return CityTier.Tribe;
  if (used * 100 >= BIG_CITY_PERCENT * slots) return CityTier.BigCity;
  if (used * 100 >= SMALL_CITY_PERCENT * slots) return CityTier.SmallCity;
  return CityTier.Tribe;
}

/** Wood and stone stock and building slots of every hex. */
export type Economy = {
  /** Slots per hex in the slot arrays (2 * half), and the room of each part: settlement slots 0..half-1, government slots from half on. Grow with growSlots. */
  slots: number;
  half: number;
  /** Usable slots changed by the god per hex (Wide Foundations +1, Cramped Ground -1; Requirement Gacha 7.5), no limit. */
  slotMod: Int8Array;
  /** Usable slots a hex keeps at least, set when its biome changed under its buildings (Biome Shift, fire, flood). */
  slotFloor: Uint8Array;
  /** cell * MATERIAL_COUNT + material. Stays on the ground when a hex is lost. */
  stock: Float32Array;
  /** Building type per slot (cell * eco.slots + slot), -1 = empty. */
  type: Int8Array;
  state: Uint8Array;
  /** Construction or repair: years of work left. */
  work: Float32Array;
  /** Standing: years in a row the upkeep wasn't paid. */
  unpaid: Uint8Array;
  /** Luxury and strategic goods in stock: cell * STORED_COUNT + (good - FIRST_LUXURY). Stays on the ground like `stock`. */
  luxury: Float32Array;
  /** Money in stock (trade.ts). */
  money: Float32Array;
  /** Grain and water barrels in stock: cell * 2 + (0 grain, 1 water). They feed and water the hex's people. */
  provisions: Float32Array;
  /** Wood and stone the hex saves up for (cell * MATERIAL_COUNT + material), 0 = nothing; buyers ask for the rest. */
  goal: Float32Array;
  /** Bit per luxury good whose yearly need the stock covered at the last year's end. */
  luxuryCovered: Uint8Array;
};

export function createEconomy(cellCount: number): Economy {
  return {
    slots: SLOTS,
    half: SETTLEMENT_SLOTS,
    slotMod: new Int8Array(cellCount),
    slotFloor: new Uint8Array(cellCount),
    stock: new Float32Array(cellCount * MATERIAL_COUNT),
    type: new Int8Array(cellCount * SLOTS).fill(-1),
    state: new Uint8Array(cellCount * SLOTS),
    work: new Float32Array(cellCount * SLOTS),
    unpaid: new Uint8Array(cellCount * SLOTS),
    luxury: new Float32Array(cellCount * STORED_COUNT),
    money: new Float32Array(cellCount),
    provisions: new Float32Array(cellCount * 2),
    goal: new Float32Array(cellCount * MATERIAL_COUNT),
    luxuryCovered: new Uint8Array(cellCount),
  };
}

/**
 * Gives every hex room for `half` settlement and as many government slots
 * (no-op when it has that much): the slot arrays are copied into the wider
 * layout. Rare (a god's Wide Foundations beyond the room), so the copy is fine.
 */
export function growSlots(eco: Economy, half: number): void {
  if (half <= eco.half) return;
  const old = eco.slots;
  const oldHalf = eco.half;
  const slots = 2 * half;
  const cellCount = eco.type.length / old;
  const type = new Int8Array(cellCount * slots).fill(-1);
  const state = new Uint8Array(cellCount * slots);
  const work = new Float32Array(cellCount * slots);
  const unpaid = new Uint8Array(cellCount * slots);
  for (let c = 0; c < cellCount; c++) {
    for (let part = 0; part < 2; part++) {
      const from = c * old + part * oldHalf;
      const to = c * slots + part * half;
      type.set(eco.type.subarray(from, from + oldHalf), to);
      state.set(eco.state.subarray(from, from + oldHalf), to);
      work.set(eco.work.subarray(from, from + oldHalf), to);
      unpaid.set(eco.unpaid.subarray(from, from + oldHalf), to);
    }
  }
  eco.type = type;
  eco.state = state;
  eco.work = work;
  eco.unpaid = unpaid;
  eco.slots = slots;
  eco.half = half;
}

/**
 * Slots of a hex's settlement part (0) or government part (1) in use: one past the highest taken one (standing, being
 * built, ruined or repaired). Usually the count of taken slots; a slot freed in between (a building smashed by Idol
 * Breakers, Requirement Religion 18.6) leaves a gap the usable slots must still cover.
 */
export function takenSlots(eco: Economy, cell: number, part: number): number {
  const first = cell * eco.slots + part * eco.half;
  for (let s = first + eco.half - 1; s >= first; s--) if (eco.state[s] !== SlotState.Empty) return s - first + 1;
  return 0;
}

/** Wood or stone a hex yields per year by foraging alone. */
export function forageYield(world: World, cell: number, good: number): number {
  if (!harvestsHere(world, cell, good)) return FORAGE_BASE;
  return FORAGE_BASE + FORAGE_PER_RESOURCE * world.resources[cell * RESOURCE_COUNT + resourceOf(good)];
}

/** Whether the hex's biome yields its wood (woods) or stone (hills, mountains) beyond foraging. */
export function harvestsHere(world: World, cell: number, good: number): boolean {
  return (good === Good.Wood ? WOOD_BIOMES : STONE_BIOMES).includes(world.biome[cell]);
}

const resourceOf = (good: number) => (good === Good.Wood ? Resource.Wood : Resource.Stone);

/**
 * A good's value with the hex's standing buildings plus up to two extra
 * types (-1 = none) treated as standing, from its value without buildings:
 * (base + absolute effects) × the product of (1 + percentage). The same
 * calculation as the terms (supplyTerms, harvestTerms), without allocating.
 */
export function withBuildings(eco: Economy, cell: number, good: number, base: number, extraA = -1, extraB = -1): number {
  let add = 0;
  let mul = 1;
  for (let s = cell * eco.slots, end = s + eco.slots; s < end; s++) {
    if (eco.state[s] !== SlotState.Standing) continue;
    const b = BUILDINGS[eco.type[s]];
    if (b.converts === good) add -= b.amount;
    if (b.good !== good) continue;
    add += b.amount;
    mul *= 1 + b.percent;
  }
  if (extraA >= 0 && BUILDINGS[extraA].converts === good) add -= BUILDINGS[extraA].amount;
  if (extraB >= 0 && BUILDINGS[extraB].converts === good) add -= BUILDINGS[extraB].amount;
  if (extraA >= 0 && BUILDINGS[extraA].good === good) {
    add += BUILDINGS[extraA].amount;
    mul *= 1 + BUILDINGS[extraA].percent;
  }
  if (extraB >= 0 && BUILDINGS[extraB].good === good) {
    add += BUILDINGS[extraB].amount;
    mul *= 1 + BUILDINGS[extraB].percent;
  }
  return Math.max(0, base + add) * mul;
}

/** The standing buildings' effects on food, water and space, as supply modifiers. */
export function buildingSupplyModifiers(eco: Economy, cell: number): SupplyModifier[] {
  const mods: SupplyModifier[] = [];
  for (let s = cell * eco.slots, end = s + eco.slots; s < end; s++) {
    if (eco.state[s] !== SlotState.Standing) continue;
    const b = BUILDINGS[eco.type[s]];
    if (b.converts !== undefined) mods.push({ kind: b.converts, label: b.name, amount: -b.amount });
    if (b.good >= SUPPLY_KINDS) continue;
    if (b.amount) mods.push({ kind: b.good, label: b.name, amount: b.amount });
    if (b.percent) mods.push({ kind: b.good, label: `${b.name} +${Math.round(b.percent * 100)} %`, amount: b.percent, percent: true });
  }
  return mods;
}

/** How the hex's yearly wood or stone harvest comes about (Good.Wood or Good.Stone). */
export function harvestTerms(world: World, eco: Economy, cell: number, good: number, factor = 1): Term[] {
  const resource = world.resources[cell * RESOURCE_COUNT + resourceOf(good)];
  const terms: Term[] = [{ label: 'Foraging', value: FORAGE_BASE }];
  if (harvestsHere(world, cell, good)) {
    terms.push({ label: `${GOOD_NAMES[good]} ${resource.toFixed(2)} × ${FORAGE_PER_RESOURCE}`, value: FORAGE_PER_RESOURCE * resource });
  }
  let total = forageYield(world, cell, good);
  for (let s = cell * eco.slots, end = s + eco.slots; s < end; s++) {
    const b = BUILDINGS[eco.type[s]];
    if (eco.state[s] === SlotState.Standing && b.good === good && b.amount) {
      terms.push({ label: b.name, value: b.amount });
      total += b.amount;
    }
  }
  for (let s = cell * eco.slots, end = s + eco.slots; s < end; s++) {
    const b = BUILDINGS[eco.type[s]];
    if (eco.state[s] === SlotState.Standing && b.good === good && b.percent) {
      terms.push({ label: `${b.name} +${Math.round(b.percent * 100)} %`, value: total * b.percent });
      total *= 1 + b.percent;
    }
  }
  if (factor !== 1) {
    const pct = Math.round((factor - 1) * 100);
    terms.push({ label: `Satisfaction ${pct < 0 ? '−' : '+'}${Math.abs(pct)} %`, value: total * (factor - 1) });
  }
  return terms;
}

/** Counts a hex's slots in one state. */
export function countSlots(eco: Economy, cell: number, state: number): number {
  let n = 0;
  for (let s = cell * eco.slots, end = s + eco.slots; s < end; s++) if (eco.state[s] === state) n++;
  return n;
}
