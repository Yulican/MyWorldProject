// Religion and Mandate (Design Documents/Requirement Religion.md, Requirement Mandat.md) over many worlds: the game
// as it runs (religions, traits, schisms and their contagion, the leaders' faith, holy wars, Faith in trust;
// loyalty, countdowns, independence, vassals), with variants over the numbers.
// Religion step 2 (Requirement Religion 4.1-4.3, 12, 17; Gacha 7.1a: 38 traits, slots, stacking, rival gods) is the
// game; its measurements come from the probe (society/religionProbe.ts, set per world, not saved). After each variant
// a STEP2 SUMMARY (pooled medians over the worlds: trait counts by age, trait life, rival gods, stacks, caps, cost).
// Usage: npx tsx tools/religionStats.ts [worlds=12] [years=100,300,500] [variant ...] [out=file.json] [first=1]
//        npx tsx tools/religionStats.ts report=a.json,b.json   (side by side)
//   A variant is "name:key=value,key=value" over RELIGION (religion.ts), with "mandate." MANDATE (mandate.ts), with
//   "rivals." RIVALS (gods.ts: awakeBelievers, awakeYears, maxRivals, castsPerYear, ownShare),
//   "holy." HOLY (holy.ts: shrines and temples `holy.on=1`, Idol Breakers `holy.idol=1`, thresholds, effects, chances),
//   "cost." the catalog's shrine/temple costs (shrineWood, shrineStone, shrineUpkeepWood, templeWood, templeStone,
//   templeUpkeepStone, shrineYears, templeYears); variants "S" = holy.on=1, "SI" = holy.on=1,holy.idol=1,
//   e.g. "game" (the numbers as they are), "weakfaith:mandate.faithWeight=30", "nofolk:foundChance=0".
//   Default variant: game. Same seeds in every variant; the religions draw from "faith", the Mandate from "mandate".
// Prints per checkpoint year: growth, population, trade, diplomacy, wars (holy share), rebellions; the religions
// (alive, founding paths, traits, levels), schisms and their ends, the player's faith; the Mandate's countdowns,
// outcomes, vassals and loyalty. The keys match the prototype's report (the "ab" set) for a direct comparison.
import { writeFileSync, readFileSync } from 'node:fs';
import { TICKS_PER_YEAR, createSimulation, generateWorld, stepSimulation, type Simulation } from '../src/sim';
import { PAIRS } from '../src/sim/society/diplomacy';
import { LEVERS, L } from '../src/sim/society/leaders';
import { MAXR, RELIGION, SLOTS, TRAITS, TRAIT_COUNT } from '../src/sim/society/religion';
import { ABILITIES } from '../src/sim/society/gacha';
import { RIVALS } from '../src/sim/society/gods';
import { newProbe, probe, type ReligionProbe } from '../src/sim/society/religionProbe';
import { BLOCS, MANDATE } from '../src/sim/society/mandate';
import { HOLY } from '../src/sim/society/holy';
import { BUILDINGS, SHRINE_TYPE, SlotState, TEMPLE_TYPE } from '../src/sim/society/buildings';
import { NO_RELIGION, Trait } from '../src/sim/society/religion';

type Row = Record<string, number>;
type Result = { variant: string; worlds: number; rows: Record<string, Row[]>; life?: number[] };

function report(files: string[]): void {
  const results: Result[] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
  const years = [...new Set(results.flatMap((r) => Object.keys(r.rows)))];
  for (const y of years) {
    console.log(`\nYear ${y} (mean over ${results[0].worlds} worlds)   ${results.map((r) => r.variant.slice(0, 10).padStart(10)).join(' ')}`);
    const keys = [...new Set(results.flatMap((r) => Object.keys(r.rows[y]?.[0] ?? {})))];
    for (const k of keys) {
      const vals = results.map((r) => {
        const list = (r.rows[y] ?? []).filter((row) => k in row);
        return list.length ? list.reduce((s, row) => s + row[k], 0) / list.length : NaN;
      });
      if (vals.every((v) => Number.isNaN(v))) continue;
      console.log(`  ${k.padEnd(48)} ${vals.map((v) => (Number.isNaN(v) ? '-' : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)).padStart(10)).join(' ')}`);
    }
  }
}

const args = process.argv.slice(2);
const reportArg = args.find((a) => a.startsWith('report='));
if (reportArg) {
  report(reportArg.slice(7).split(','));
  process.exit(0);
}
const outArg = args.find((a) => a.startsWith('out='));
// first=N: the worlds are seeds N..N+worlds-1 (to split a run over several processes).
const firstArg = args.find((a) => a.startsWith('first='));
const firstSeed = firstArg ? Number(firstArg.slice(6)) : 1;
const rest = args.filter((a) => !a.startsWith('out=') && !a.startsWith('first='));
const worlds = Number(rest[0] ?? 12);
const checkpoints = (rest[1] ?? '100,300,500').split(',').map(Number);
const variants = rest.slice(2).length ? rest.slice(2) : ['game'];
const religionDefaults = { ...RELIGION };
const mandateDefaults = { ...MANDATE };
const rivalDefaults = { ...RIVALS };
const holyDefaults = { ...HOLY };
const costDefaults = { shrine: { ...BUILDINGS[SHRINE_TYPE] }, temple: { ...BUILDINGS[TEMPLE_TYPE] } };

const median = (v: number[]): number => {
  if (!v.length) return NaN;
  const a = [...v].sort((x, y) => x - y);
  return a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
};

function measure(sim: Simulation, overYear: number): Row {
  const w = sim.war.stats;
  const st = sim.religion;
  const md = sim.mandate;
  const living: number[] = [];
  for (let c = 1; c < sim.civs.length; c++) if (sim.civs[c]) living.push(c);
  let settlements = 0;
  let satSum = 0;
  let neg = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (sim.cellPop[c] === 0) continue;
    settlements++;
    satSum += sim.satisfaction[c];
    if (sim.satisfaction[c] < 0) neg++;
  }
  let traded = 0;
  for (const v of sim.trade.delivered) traded += v;
  let freeTrade = 0;
  let open = 0;
  let pacts = 0;
  let alliances = 0;
  let pactSame = 0;
  let pactForeign = 0;
  let trustSum = 0;
  let trustN = 0;
  let faithSum = 0;
  let faithPos = 0;
  let faithNeg = 0;
  const dip = sim.diplomacy;
  for (const a of living) {
    for (const b of living) {
      if (a === b || !dip.known[a * PAIRS + b]) continue;
      trustSum += dip.trust[a * PAIRS + b];
      trustN++;
      const f = st.trust[a * PAIRS + b];
      faithSum += f;
      if (f > 0.5) faithPos++;
      if (f < -0.5) faithNeg++;
      if (a < b) {
        freeTrade += dip.freeTrade[a * PAIRS + b];
        if (dip.open[a * PAIRS + b] && dip.open[b * PAIRS + a]) open++;
        const p = Math.max(sim.war.pact[a * PAIRS + b], sim.war.pact[b * PAIRS + a]);
        if (p > 0) {
          if (p === 2) alliances++;
          else pacts++;
          if (st.major[a] >= 0 && st.major[a] === st.major[b]) pactSame++;
          else pactForeign++;
        }
      }
    }
  }
  const s = st.stats;
  let alive = 0;
  let traitsN = 0;
  const lv = [0, 0, 0];
  const present = new Array(TRAIT_COUNT + 1).fill(0);
  let daughtersAlive = 0;
  for (let r = 0; r < MAXR; r++) {
    if (!st.alive[r]) continue;
    alive++;
    if (st.parent[r] >= 0 && st.wonBy[r] === 0) daughtersAlive++;
    for (let k = 0; k < SLOTS; k++) {
      const t = st.traitId[r * SLOTS + k];
      if (!t) continue;
      traitsN++;
      lv[st.traitLvl[r * SLOTS + k] - 1]++;
      present[t]++;
    }
  }
  const creed: number[] = [];
  const warAdd: number[] = [];
  for (const c of living) {
    creed.push(st.creed[c]);
    warAdd.push(st.lev[c * LEVERS + L.warChance]);
  }
  const range = (a: number[]) => (a.length ? Math.max(...a) - Math.min(...a) : 0);
  let loySum = 0;
  let loyN = 0;
  let restless = 0;
  for (let c = 0; c < sim.world.cellCount; c++) {
    if (md.loyalty[c] < 0 || sim.cellPop[c] === 0 || sim.civs[sim.world.owner[c]]?.capital === c) continue;
    loySum += md.loyalty[c];
    loyN++;
    restless += md.restless[c];
  }
  let running = 0;
  for (let k = 0; k < BLOCS; k++) running += md.blocActive[k];
  let vassals = 0;
  for (const c of living) if (md.vassalOf[c] >= 0) vassals++;
  const ms = md.stats;
  const ends = ms.independence + ms.autonomy + ms.reconcile + ms.dissolved;
  const row: Row = {
    people: sim.pop.count,
    peoples: living.length,
    settlements,
    'satisfaction (mean)': satSum / Math.max(1, settlements),
    'settlements below 0 %': (100 * neg) / Math.max(1, settlements),
    'goods traded (total)': traded,
    'free trade pairs': freeTrade,
    'open border pairs': open,
    'pacts (now)': pacts,
    'alliances (now)': alliances,
    'pacts signed (total)': w.pactsSigned,
    'alliances signed (total)': w.alliancesSigned,
    'trust (mean, known pairs)': trustSum / Math.max(1, trustN),
    'wars declared (total)': w.declared,
    'wars running': sim.war.wars,
    'REBELLIONS (total)': w.rebDeclared,
    'allies joined (total)': w.joins,
    'game over (1 = no believers)': overYear > 0 ? 1 : 0,
    'player believers': sim.believers,
    'player believers % of people': (100 * sim.believers) / Math.max(1, sim.pop.count),
    'peoples following the player': living.filter((c) => sim.civs[c]!.worshipsPlayer).length,
    'RELIGIONS alive': alive,
    'religions founded: start': s.start,
    'founded: folk faith': s.folk,
    'founded: schism': s.schism,
    merged: s.merged,
    died: s.died,
    'life of dead (years)': s.lifeSum / Math.max(1, s.died + s.merged),
    'blocked by cap (tries)': s.blockedFull,
    'years with 16/16': s.yearsFull,
    'traits per religion': traitsN / Math.max(1, alive),
    'trait level 1 %': (100 * lv[0]) / Math.max(1, traitsN),
    'trait level 2 %': (100 * lv[1]) / Math.max(1, traitsN),
    'trait level 3 %': (100 * lv[2]) / Math.max(1, traitsN),
    'trait gained (total)': s.traitGain.reduce((a, b) => a + b, 0),
    'trait lost (total)': s.traitLose.reduce((a, b) => a + b, 0),
    'level ups': s.levelUp,
    'level downs': s.levelDown,
    'trait replaced': s.traitReplace,
    'peoples: war chance add range': range(warAdd),
    'peoples: Creed mean': creed.reduce((a, b) => a + b, 0) / Math.max(1, creed.length),
    'peoples: Creed max |x|': Math.max(0, ...creed.map(Math.abs)),
    'Faith trust mean': faithSum / Math.max(1, trustN),
    'Faith trust > 0 % of pairs': (100 * faithPos) / Math.max(1, trustN),
    'Faith trust < 0 % of pairs': (100 * faithNeg) / Math.max(1, trustN),
    'pacts+alliances same faith': pactSame,
    'pacts+alliances other faith': pactForeign,
    'conquests with conversion': s.conquests,
    'trade visits carrying faith': s.carryVisits,
    'disaster events': s.disasters,
    'player religion: schisms': s.schismsOf0,
    'player religion: max tension': s.maxTension0,
    'schisms (total)': s.schism,
    'heresies: seeded believers (mean)': s.seeded / Math.max(1, s.schism),
    'heresies: died': s.dDied,
    'heresies: merged back': s.dMerged,
    'heresies: won by succession': s.dWon[1],
    'heresies: won by conversion': s.dWon[2],
    'heresies: won by rebellion': s.dWon[3],
    'heresies: alive now (not won)': daughtersAlive,
    'faith rebellions (Heresy worst)': s.faithRebellions,
    'schisms leading to a rebellion %': (100 * s.schismRebels) / Math.max(1, s.schism),
    'schisms leading to a vassal %': (100 * s.schismVassals) / Math.max(1, s.schism),
    'faith rebellion joins: rebels': s.faithJoinsRebel,
    'faith rebellion joins: mother': s.faithJoinsMother,
    'HOLY WARS': s.holyWars,
    'holy wars % of wars': (100 * s.holyWars) / Math.max(1, s.wars),
    'holy war joins': s.holyJoins,
    'holy wars lost': s.holyLost,
    'MANDATE loyalty mean': loyN ? loySum / loyN : 0,
    'loyalty: restless share %': loyN ? (100 * restless) / loyN : 0,
    'restless settlements': restless,
    'countdowns running': running,
    'countdowns started': ms.countdowns,
    'countdowns over faith': ms.faithCountdowns,
    'outcome: independence': ms.independence,
    'outcome: autonomy (vassal)': ms.autonomy,
    'outcome: reconciliation': ms.reconcile,
    'outcome: bloc dissolved': ms.dissolved,
    'outcome: rebellion failed to start': ms.failedStart,
    'reconciliation % of outcomes': (100 * (ms.reconcile + ms.dissolved)) / Math.max(1, ends),
    'countdown length (mean years, ended)': ms.countdownYears / Math.max(1, ends),
    'independence over faith': ms.faithIndependence,
    agitations: ms.agitations,
    'state faith changes: succession': s.stateSucc,
    'state faith changes: conversion in office': s.stateConv,
    'state faith changes: faith died': s.stateDeath,
    'state faith changed to a daughter': s.stateToDaughter,
    'VASSALS now': vassals,
    'vassals made': ms.vassalsMade,
    'vassal ends: independence peaceful': ms.vassalIndepPeace,
    'vassal ends: independence by war': ms.vassalIndepWar,
    'vassal ends: re-integrated': ms.vassalReintegrated,
    'vassal ends: mother gone': ms.vassalFreed,
    'tribute paid (money, total)': ms.tribute,
  };
  // Shrines, temples, buildings (Requirement Religion 18).
  {
    const h = st.holy;
    const eco = sim.economy;
    let nonCap = 0;
    let withShrine = 0;
    let withTemple = 0;
    let unattended = 0;
    let standing = 0;
    let ruinsHere = 0;
    let capTemples = 0;
    let capsWith = 0;
    let other = 0;
    let free = 0;
    let big = 0;
    let ibRel = 0;
    const perCiv = new Map<number, number>();
    for (let c = 0; c < sim.world.cellCount; c++) {
      if (sim.cellPop[c] === 0) continue;
      const o = sim.world.owner[c];
      const isCap = sim.civs[o]?.capital === c;
      for (let q = c * eco.slots, end = q + eco.half; q < end; q++) {
        const t = eco.type[q];
        if (eco.state[q] === SlotState.Standing && t !== SHRINE_TYPE && t !== TEMPLE_TYPE) other++;
        else if (eco.state[q] === SlotState.Empty) free++;
      }
      if (sim.world.cityTier[c] === 2) big++;
      const off = h.slot[c];
      let shrine = false;
      let temple = false;
      if (off > 0) {
        const q = c * eco.slots + off - 1;
        if (eco.state[q] === SlotState.Standing) {
          standing++;
          if (eco.type[q] === TEMPLE_TYPE) temple = true;
          else shrine = true;
          if (h.att[c] === NO_RELIGION) unattended++;
        } else if (eco.state[q] === SlotState.Ruin) ruinsHere++;
      }
      if (isCap) {
        capsWith += shrine || temple ? 1 : 0;
        capTemples += temple ? 1 : 0;
        continue;
      }
      nonCap++;
      if (shrine || temple) withShrine++;
      if (temple) {
        withTemple++;
        perCiv.set(o, (perCiv.get(o) ?? 0) + 1);
      }
    }
    let capBinding = 0;
    let capPeoples = 0;
    for (const c of living) {
      const n = h.settlements[c] - 1;
      if (n >= 3) capPeoples++;
      if (n >= 3 && (perCiv.get(c) ?? 0) >= Math.floor(n / 3)) capBinding++;
    }
    for (let r = 0; r < MAXR; r++) if (st.alive[r] && st.traitId.subarray(r * SLOTS, r * SLOTS + SLOTS).includes(Trait.IdolBreakers)) ibRel++;
    row['H non-capital settlements'] = nonCap;
    row['H with shrine or temple % (non-capital)'] = (100 * withShrine) / Math.max(1, nonCap);
    row['H with temple % (non-capital)'] = (100 * withTemple) / Math.max(1, nonCap);
    row['H temples per people (non-capital, mean)'] = withTemple / Math.max(1, living.length);
    row['H peoples with >= 3 non-capital settlements'] = capPeoples;
    row['H ... of them temple cap binding'] = capBinding;
    row['H capitals with shrine/temple %'] = (100 * capsWith) / Math.max(1, living.length);
    row['H capital temples'] = capTemples;
    row['H buildings standing'] = standing;
    row['H unattended % of standing'] = (100 * unattended) / Math.max(1, standing);
    row['H ruins standing now (shrine/temple)'] = ruinsHere;
    row['H shrines begun (total)'] = h.stats.shrinesBegun;
    row['H shrines built (total)'] = h.stats.shrinesBuilt;
    row['H temples upgrades begun (total)'] = h.stats.upgradesBegun;
    row['H temples built (total)'] = h.stats.templesBuilt;
    row['H repairs begun (total)'] = h.stats.repairs;
    row['H RUINS from upkeep (total)'] = h.stats.ruinsUpkeep;
    row['H RUINS by Idol Breakers: shrines (total)'] = h.stats.ruinsIdolShrine;
    row['H RUINS by Idol Breakers: temples (total)'] = h.stats.ruinsIdolTemple;
    row['H upgrades lost with the shrine'] = h.stats.upgradesLost;
    row['H temple cap bound (hex-years)'] = h.stats.capBound;
    row['H attendance lost (total)'] = h.stats.lostAttendance;
    row['H wood spent on faith buildings (total, approx)'] = (h.stats.shrinesBegun + 0.5 * h.stats.repairs) * BUILDINGS[SHRINE_TYPE].wood + h.stats.upgradesBegun * BUILDINGS[TEMPLE_TYPE].wood;
    row['H stone spent on faith buildings (total, approx)'] = (h.stats.shrinesBegun + 0.5 * h.stats.repairs) * BUILDINGS[SHRINE_TYPE].stone + h.stats.upgradesBegun * BUILDINGS[TEMPLE_TYPE].stone;
    row['B other buildings standing per settlement'] = other / Math.max(1, settlements);
    row['B free slots per settlement'] = free / Math.max(1, settlements);
    row['B big cities % of settlements'] = (100 * big) / Math.max(1, settlements);
    row['I religions with Idol Breakers (now)'] = ibRel;
    row['I Idol Breakers gained (total)'] = st.stats.traitGain[39];
    row['I Idol Breakers lost (total)'] = st.stats.traitLose[39];
    row['I Sacred Tithe + Artisans Patron gained (total)'] = st.stats.traitGain[9] + st.stats.traitGain[37];
    row['I years sum: peoples >= 50 % Idol Breakers'] = living.filter((c) => h.ibShare[c] >= HOLY.idolShare).length;
    row['COST planWorship (us per call)'] = (1000 * h.stats.msPlan) / Math.max(1, h.stats.planCalls);
    row['COST planWorship calls per year'] = h.stats.planCalls / Math.max(1, Math.floor(sim.tick / 52));
    row['COST planWorship (ms per year)'] = h.stats.msPlan / Math.max(1, Math.floor(sim.tick / 52));
    row['COST holyYear (ms per year)'] = h.stats.msYear / Math.max(1, Math.floor(sim.tick / 52));
  }
  const ps = probe.on as ReligionProbe;
  const presentTotal = present.reduce((a, b) => a + b, 0);
  const sumRange = (a: number[], from: number, to: number) => a.slice(from, to + 1).reduce((x, y) => x + y, 0);
  const gains = Array.from(s.traitGain);
  const gainTotal = sumRange(gains, 1, TRAIT_COUNT);
  row['S2 traits present: new 14 (25-38) %'] = (100 * sumRange(present, 25, 38)) / Math.max(1, presentTotal);
  row['S2 traits present: Lore+Guilds (33-38) %'] = (100 * sumRange(present, 33, 38)) / Math.max(1, presentTotal);
  row['S2 traits gained: new 14 %'] = (100 * sumRange(gains, 25, 38)) / Math.max(1, gainTotal);
  row['S2 traits gained: Lore+Guilds %'] = (100 * sumRange(gains, 33, 38)) / Math.max(1, gainTotal);
  row['S2 traits gained (total)'] = gainTotal;
  row['S2 trait life median (removed, years)'] = median(ps.life);
  row['S2 trait life median (faded by itself)'] = median(ps.lifeDecay);
  row['S2 traits removed (total)'] = ps.life.length;
  row['S2 traits per religion age 50 (median)'] = median(ps.ageAll[0]);
  row['S2 traits per religion age 100 (median)'] = median(ps.ageAll[1]);
  row['S2 traits per religion age 200 (median)'] = median(ps.ageAll[2]);
  row['S2 traits per religion age 300 (median)'] = median(ps.ageAll[3]);
  const casts = Array.from(ps.casts).reduce((a, b) => a + b, 0);
  row['C rivals: awakened (total)'] = ps.awakened;
  row['C rivals: alive now'] = Array.from(sim.gods.alive).reduce((a, b) => a + b, 0);
  row['C rivals: first awakening (year)'] = ps.firstAwake;
  row['C rivals: deaths, religion died'] = ps.deathReligion;
  row['C rivals: deaths, merged'] = ps.deathMerged;
  row['C rivals: life of dead gods (years, mean)'] = ps.godLife.length ? ps.godLife.reduce((a, b) => a + b, 0) / ps.godLife.length : 0;
  row['C rivals: pulls'] = ps.pulls;
  row['C rivals: casts'] = casts;
  row['C rivals: casts no target found'] = ps.noTarget;
  row['C rivals: god-years with charges'] = ps.castYears;
  row['C rivals: ... without an own people (>= ownShare)'] = ps.noOwn;
  row['C rivals: ... own but no enemy people'] = ps.noEnemy;
  row['C rivals: harmful hits on the player\'s peoples'] = ps.hitsPlayerPeople;
  row['C rivals: harmful hits on others'] = ps.hitsOther;
  row['C rivals: Doubt/Restless/Lost/Sunder hits on player'] = ps.hitsPlayer[15] + ps.hitsPlayer[12] + ps.hitsPlayer[26] + ps.hitsPlayer[27];
  row['B stack: highest k'] = ps.maxStack;
  row['CAP Divine over +-15 (recomputes)'] = ps.divineClamp;
  row['CAP Divine max |x| before the cap'] = ps.divineMax;
  row['CAP moisture clamped at 0'] = ps.moistureClamp;
  row['CAP Creed over +-8 (% of people-years)'] = (100 * ps.creedClamp) / Math.max(1, ps.creedYears);
  row['CAP Creed max |raw|'] = ps.creedMax;
  row['CAP loyalty below 0 (% of settlement-years)'] = (100 * ps.loyaltyLow) / Math.max(1, ps.loyaltyYears);
  row['CAP loyalty above 100 (% of settlement-years)'] = (100 * ps.loyaltyHigh) / Math.max(1, ps.loyaltyYears);
  row['CAP god birth factor max'] = ps.godBirthMax;
  row['CAP god birth factor min'] = ps.godBirthMin;
  row['CAP god travel factor min'] = ps.godTravelMin;
  row['COST religion year steps (ms per year, mean)'] = ps.msReligion / Math.max(1, Math.floor(sim.tick / 52));
  row['COST rival year (ms per year, mean)'] = ps.msYear / Math.max(1, Math.floor(sim.tick / 52));
  row['COST rival faith (us per tick, mean)'] = (1000 * ps.msTick) / Math.max(1, sim.tick);
  for (let t = 1; t <= TRAIT_COUNT; t++) row[`trait ${String(t).padStart(2)} ${TRAITS[t].name}`] = present[t];
  return row;
}

for (const variant of variants) {
  const [name, spec] = variant.split(':');
  Object.assign(RELIGION, religionDefaults);
  Object.assign(MANDATE, mandateDefaults);
  Object.assign(RIVALS, rivalDefaults);
  Object.assign(HOLY, holyDefaults);
  Object.assign(BUILDINGS[SHRINE_TYPE], costDefaults.shrine);
  Object.assign(BUILDINGS[TEMPLE_TYPE], costDefaults.temple);
  if (name === 'S') HOLY.on = 1;
  if (name === 'SI') {
    HOLY.on = 1;
    HOLY.idol = 1;
  }
  if (spec) for (const kv of spec.split(',')) {
    const [k, v] = kv.split('=');
    if (k.startsWith('holy.')) {
      const key = k.slice(5);
      if (!(key in HOLY)) throw new Error(`unknown HOLY key ${key}`);
      (HOLY as Record<string, number>)[key] = Number(v);
    } else if (k.startsWith('cost.')) {
      const key = k.slice(5);
      const map: Record<string, [number, string]> = {
        shrineWood: [SHRINE_TYPE, 'wood'], shrineStone: [SHRINE_TYPE, 'stone'], shrineUpkeepWood: [SHRINE_TYPE, 'upkeepWood'], shrineUpkeepStone: [SHRINE_TYPE, 'upkeepStone'], shrineYears: [SHRINE_TYPE, 'years'],
        templeWood: [TEMPLE_TYPE, 'wood'], templeStone: [TEMPLE_TYPE, 'stone'], templeUpkeepWood: [TEMPLE_TYPE, 'upkeepWood'], templeUpkeepStone: [TEMPLE_TYPE, 'upkeepStone'], templeYears: [TEMPLE_TYPE, 'years'],
      };
      if (!(key in map)) throw new Error(`unknown cost key ${key}`);
      (BUILDINGS[map[key][0]] as Record<string, unknown>)[map[key][1]] = Number(v);
    } else if (k.startsWith('rivals.')) {
      const key = k.slice(7);
      if (!(key in RIVALS)) throw new Error(`unknown RIVALS key ${key}`);
      (RIVALS as Record<string, number>)[key] = Number(v);
    } else if (k.startsWith('mandate.')) {
      const key = k.slice(8);
      if (!(key in MANDATE)) throw new Error(`unknown MANDATE key ${key}`);
      (MANDATE as Record<string, number>)[key] = Number(v);
    } else {
      if (!(k in RELIGION)) throw new Error(`unknown RELIGION key ${k}`);
      (RELIGION as Record<string, number>)[k] = Number(v);
    }
  }
  const rows: Record<string, Row[]> = {};
  const series: number[][] = [];
  const t0 = Date.now();
  const pool = { life: [] as number[], decay: [] as number[], age: [[], [], [], []] as number[][], age0: [[], [], [], []] as number[][], godLife: [] as number[], castsPerGod: [] as number[], stack: new Int32Array(65), endStack: new Int32Array(65), casts: new Int32Array(31), hits: new Int32Array(31), over: [] as string[], firstAwake: [] as number[], awakened: [] as number[], maxStack: [] as number[], noRival: 0 };
  for (let seed = firstSeed; seed < firstSeed + worlds; seed++) {
    probe.on = newProbe(() => performance.now());
    const sim = createSimulation(generateWorld({ seed }));
    let overYear = 0;
    const line: number[] = [];
    for (const year of checkpoints) {
      while (sim.tick < year * TICKS_PER_YEAR && !sim.gameOver) {
        stepSimulation(sim);
        if (sim.tick % (50 * TICKS_PER_YEAR) === 0) line.push(sim.believers);
      }
      if (sim.gameOver && overYear === 0) overYear = Math.floor(sim.tick / TICKS_PER_YEAR);
      (rows[year] ??= []).push(measure(sim, overYear));
    }
    series.push(line);
    {
      const ps = probe.on as ReligionProbe;
      pool.life.push(...ps.life);
      pool.decay.push(...ps.lifeDecay);
      for (let i = 0; i < 4; i++) {
        pool.age[i].push(...ps.ageAll[i]);
        pool.age0[i].push(...ps.age0[i]);
      }
      pool.godLife.push(...ps.godLife);
      pool.castsPerGod.push(...ps.castsPerGod);
      for (let i = 0; i < 65; i++) {
        pool.stack[i] += ps.stackHist[i];
        pool.endStack[i] += ps.endStackHist[i];
      }
      for (let i = 0; i < 31; i++) {
        pool.casts[i] += ps.casts[i];
        pool.hits[i] += ps.hitsPlayer[i];
      }
      if (ps.awakened > 0) pool.firstAwake.push(ps.firstAwake);
      else pool.noRival++;
      pool.awakened.push(ps.awakened);
      pool.maxStack.push(ps.maxStack);
      if (overYear > 0) pool.over.push(`seed ${seed}: year ${overYear}, harmful rival hits on the player's peoples ${ps.hitsPlayerPeople} (Doubt/Restless/Lost/Sunder on his faith ${ps.hitsPlayer[15] + ps.hitsPlayer[12] + ps.hitsPlayer[26] + ps.hitsPlayer[27]}), rivals ${ps.awakened}`);
    }
    process.stderr.write(`${name} seed ${seed} done${overYear ? ` (game over year ${overYear})` : ''} ${(Date.now() - t0) / 1000}s\n`);
  }
  const result: Result = { variant: name, worlds, rows, life: pool.life };
  console.log(`\n== ${variant}: ${worlds} worlds, ${(Date.now() - t0) / 1000} s`);
  const last = rows[checkpoints[checkpoints.length - 1]];
  const mean = (k: string) => last.reduce((s, r) => s + (r[k] ?? 0), 0) / last.length;
  console.log(`year ${checkpoints[checkpoints.length - 1]}: people ${mean('people').toFixed(0)}, peoples ${mean('peoples').toFixed(1)}, settlements ${mean('settlements').toFixed(0)}, wars ${mean('wars declared (total)').toFixed(1)}, alliances ${mean('alliances signed (total)').toFixed(1)}, rebellions ${mean('REBELLIONS (total)').toFixed(2)}, schisms ${mean('schisms (total)').toFixed(2)} (to a rebellion ${mean('schisms leading to a rebellion %').toFixed(1)} %), game over ${mean('game over (1 = no believers)').toFixed(2)}`);
  console.log(`player believers every 50 years (mean, ended worlds count as 0): ${[...Array(Math.floor(checkpoints[checkpoints.length - 1] / 50)).keys()].map((i) => Math.round(series.reduce((s, l) => s + (l[i] ?? 0), 0) / series.length)).join(' ')}`);
  const p = (v: number[]) => `${median(v).toFixed(1)} (n=${v.length})`;
  const listHist = (h: Int32Array, from = 1) => [...h].map((n, k) => [k, n] as const).filter(([k, n]) => k >= from && n > 0).map(([k, n]) => `${k}:${n}`).join(' ');
  console.log(`STEP2 SUMMARY ${name}: traits per religion, median at age 50/100/200/300: ${[0, 1, 2, 3].map((i) => p(pool.age[i])).join(' | ')}; religion 0 only: ${[0, 1, 2, 3].map((i) => p(pool.age0[i])).join(' | ')}`);
  console.log(`  trait life, removed (median / mean years): ${p(pool.life)} / ${(pool.life.reduce((a, b) => a + b, 0) / Math.max(1, pool.life.length)).toFixed(1)}; faded by themselves: ${p(pool.decay)}`);
  console.log(`  rival gods per world: ${pool.awakened.join(' ')}; worlds without one: ${pool.noRival}; first awakening (median year): ${p(pool.firstAwake)}; life of dead gods (median): ${p(pool.godLife)}; casts per god (median): ${p(pool.castsPerGod)}`);
  console.log(`  casts by ability: ${[...pool.casts].map((n, k) => (n ? `${ABILITIES[k].name} ${n}` : '')).filter(Boolean).join(', ') || '-'}`);
  console.log(`  harmful hits on the player by ability: ${[...pool.hits].map((n, k) => (n ? `${ABILITIES[k].name} ${n}` : '')).filter(Boolean).join(', ') || '-'}`);
  console.log(`  stack k reached (cast count by k): ${listHist(pool.stack)}; highest k per world: ${pool.maxStack.join(' ')}; k at expiry: ${listHist(pool.endStack)}`);
  console.log(`  game overs: ${pool.over.length ? pool.over.join(' ; ') : 'none'}`);
  if (outArg) writeFileSync(outArg.slice(4).replace(/\.json$/, `-${name}.json`), JSON.stringify(result));
}
