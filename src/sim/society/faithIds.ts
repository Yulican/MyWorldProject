import type { Religions } from './religion';

// The ids and sizes of the religions (Requirement Religion 4): a leaf module, so that modules religion.ts depends on
// (the settlement AI's worship.ts, called from economy.ts) can name traits without an import cycle. religion.ts
// re-exports everything here; the trait table TRAITS is there.

/** Religions at most (slots of the per-religion arrays). */
export const MAXR = 16;
/** Trait slots per religion: the size of the pool (39), so the abilities have no maximum (Requirement 4.1). */
export const SLOTS = 39;
/** `pop.religion`, `hexRel` and friends: no religion. */
export const NO_RELIGION = 255;

/** Trait ids (index into TRAITS, 1..39). Stored per religion: append only. */
export const Trait = {
  HolyWar: 1,
  Peacemakers: 2,
  MartyrsCreed: 3,
  FertilityRites: 4,
  HarvestCovenant: 5,
  HearthBlessing: 6,
  DivineMandate: 7,
  AlmsAndMercy: 8,
  SacredTithe: 9,
  MissionaryZeal: 10,
  Inquisition: 11,
  SteadfastFlock: 12,
  OpenGates: 13,
  PilgrimRoads: 14,
  SyncreticSpirit: 15,
  AsceticVows: 16,
  TempleSplendor: 17,
  StoicEndurance: 18,
  AncestorVeneration: 19,
  SpiritGuardians: 20,
  AncestralWisdom: 21,
  SeaGods: 22,
  WayfarersFaith: 23,
  OmenReaders: 24,
  CrusaderBanners: 25,
  FirstFruits: 26,
  LawOfTheLand: 27,
  WanderingProphets: 28,
  InterfaithCouncils: 29,
  HermitMonks: 30,
  HallOfElders: 31,
  TidePriests: 32,
  ScribesOrder: 33,
  OraclesCounsel: 34,
  ForbiddenKnowledge: 35,
  GuildBlessing: 36,
  ArtisansPatron: 37,
  MisersFaith: 38,
  IdolBreakers: 39,
} as const;
/** The pool: 1-24 the traits of step 1, 25-38 step 2, 39 Idol Breakers (Requirement 4.2, 18.6). */
export const TRAIT_COUNT = 39;

/** The slot of trait `t` in religion `r`, -1 if it hasn't it. */
export function hasTrait(st: Religions, r: number, t: number): number {
  for (let k = 0; k < SLOTS; k++) if (st.traitId[r * SLOTS + k] === t) return k;
  return -1;
}
