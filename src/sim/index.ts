// Public API of the simulation core. Plain TypeScript, no React or React
// Native imports, so it can run anywhere (app, tests, tools) and be ported
// to C++ later.
export * from './hex';
export { createRng, deriveSeed, randomSeed, type Rng } from './rng';
export * from './world/biomes';
export * from './world/deposits';
export { generateWorld, DEFAULT_WORLD_WIDTH, DEFAULT_WORLD_HEIGHT, type WorldOptions } from './world/generate';
export { hasFreshWater } from './world/hydrology';
export { ROAD_TRAVEL_FACTOR, hasRoad, stepCost, travelCostField } from './world/roads';
export { elevationMeters, resourceAt, WORLD_VERSION, type World, type WorldShape } from './world/world';
export { MAX_CIVS, MAX_CIV_ID, ledgerNet, type CivOrigin, type Civilization } from './society/civilizations';
export { CULTURE_COUNT, CULTURE_NAMES, Culture } from './society/culture';
export { SUPPLY_KINDS, SUPPLY_NAMES, SupplyKind, type SupplyModifier } from './society/supply';
export { sumTerms, type Term } from './terms';
export { BUILDINGS, CityTier, GOOD_NAMES, Good, SHRINE_TYPE, SLOTS, TEMPLE_TYPE, cityTier, isLuxury, type BuildingType } from './society/buildings';
export { hexSatisfaction, type HexSatisfaction } from './society/satisfaction';
export { relationsOf, type Relation } from './society/diplomacy';
export { MIL, TROOP_NAMES, TROOP_TYPES, Troop, civMilitary, hexMilitary, soldiersAt, type CivMilitary, type HexMilitary } from './society/military';
export {
  ArmyState,
  END_NAMES,
  EndType,
  MAX_ARMIES,
  MAX_WARS,
  WAR,
  armySoldiers,
  civTruces,
  civWar,
  civWars,
  endWar,
  finishGathering,
  inTruce,
  sideStrength,
  warArmies,
  type ArmyInfo,
  type CivWar,
  type WarState,
} from './society/war';
export { ALLY, Pact } from './society/pacts';
export { REBEL_CHECK, inRebellion, startRebellion } from './society/rebellion';
export { MAXR, NO_RELIGION, RELIGION, THEMES, TRAITS, TRAIT_COUNT, Trait, stateFaith, type Religions } from './society/religion';
export { BLOCS, MANDATE, type Mandate } from './society/mandate';
export { HOLY, type HolyState } from './society/holy';
export { HolyKind, HolyPhase, holyKind, holyPhase, holyReligion, holySlot, placeHoly } from './society/worship';
export { RIVALS, awaken, hasGod, rivalGod, type Gods } from './society/gods';
export { stackFactor } from './society/stack';
export { vassalOf, vassalPair } from './society/vassals';
export {
  civFaith,
  civMandate,
  hexFaith,
  hexHoly,
  hexLoyalty,
  religionsOf,
  type CivFaithInfo,
  type CivMandate,
  type FaithTraitInfo,
  type HexFaith,
  type HexHoly,
  type HexLoyalty,
  type ReligionInfo,
} from './society/religionInfo';
export { civPacts, formAlliance, pactBetween, type PactInfo } from './society/alliance';
export { governmentOf, type District, type GovBuilding } from './society/government';
export { leaderOf, leaderTrait, type LeaderGoal, type LeaderInfo, type LeaderProgress, type LeaderTrait } from './society/leaderInfo';
export { leaderName } from './society/leaders';
export { hexEconomy, type BuildingInfo, type HexEconomy, type HexGovernment, type HexTrade } from './society/economy';
export { resourceCapacityTerms } from './world/features';
export { BIOME_RULE, biomeStep, checkBiomesFast, climateDrift, hexBiome, isChangingBiome, type Biomes, type HexBiome } from './society/biomes';
export {
  BELIEVER_FAITH,
  EXPANSION_GROUP,
  TICKS_PER_YEAR,
  createSimulation,
  hexSupplyTerms,
  livingCivilizations,
  simulationYear,
  stepSimulation,
  stepSimulationPart,
  TICK_PARTS,
  TICK_PART_NAMES,
  TickPart,
  type ChronicleEntry,
  type Simulation,
} from './society/simulation';
export {
  ABILITIES,
  ABILITY_COUNT,
  Ab,
  CATEGORY_NAMES,
  Category,
  GACHA,
  GODS,
  LAND_CHANGES,
  PLAYER_GOD,
  SHIFT_DRIER,
  SHIFT_WETTER,
  TIER_NAMES,
  TargetKind,
  Tier,
  WEAKENING,
  canCast,
  castAbility,
  hexEffects,
  landChanges,
  leaderEffects,
  nextPullPrice,
  peopleEffects,
  religionAt,
  runningStack,
  pullGacha,
  pullPrice,
  shiftedBiome,
  traitName,
  validTargets,
  worships,
  type Ability,
  type Gacha,
  type GodEffect,
} from './society/gacha';
export {
  SAVE_SLICE_WORDS,
  SAVE_VERSION,
  continueSave,
  deserializeWorld,
  saveBytes,
  saveVersion,
  serializeWorld,
  startSave,
  type LoadResult,
  type SaveError,
  type SaveErrorCode,
  type SaveJob,
} from './save';
