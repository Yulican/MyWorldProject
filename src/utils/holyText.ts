import { HOLY, Trait, type HexHoly } from '../sim';

// Texts for shrines and temples (Requirement Religion 18.3, 18.4) and the traits that touch them.

const pct = (f: number) => `${Math.round(f * 1000) / 10} %`;
const years = (y: number) => {
  const n = Math.max(1, Math.ceil(y));
  return `${n} year${n === 1 ? '' : 's'}`;
};

/**
 * The hex panel's line: "Shrine · Sun Faith · Hold +15 % · Pull +10 %", "Temple (unattended)",
 * "Shrine (building)", "Temple (repair)", "Shrine ruin"; a running temple upgrade adds "· temple in 2 years".
 */
export function hexHolyText(h: HexHoly): string {
  if (h.phase === 'ruin') return `${h.kind} ruin`;
  if (h.phase === 'building') return `${h.kind} (building)`;
  if (h.phase === 'repair') return `${h.kind} (repair)`;
  const upgrade = h.phase === 'upgrading' ? ` · temple in ${years(h.upgradeYears)}` : '';
  if (!h.attended) return `${h.kind} (unattended)${upgrade}`;
  return `${h.kind} · ${h.religionName} · Hold +${h.hold} % · Pull +${h.pull} %${upgrade}`;
}

/** "Temples: 2 · Shrines: 7" (Faiths panel, a people's Faith). */
export function holyCountText(temples: number, shrines: number): string {
  return `Temples: ${temples} · Shrines: ${shrines}`;
}

/** What a trait does with shrines and temples at `level` (1-3), one line each; [] for the others. */
export function holyTraitLines(trait: number, level: number): string[] {
  switch (trait) {
    case Trait.IdolBreakers: {
      const chance = level >= 3 ? HOLY.idol3 : level === 2 ? HOLY.idol2 : HOLY.idol1;
      return [
        `Where at least ${pct(HOLY.idolShare)} of a people follow it, smashes foreign shrines in its land: each ${pct(chance)} a year, temples ${pct(chance * HOLY.idolTemple)}, ×${HOLY.idolConquest} in a year of conquest; no ruin is left`,
        'Builds shrines, never temples',
      ];
    }
    case Trait.TempleSplendor: {
      const cost = level >= 3 ? HOLY.splendor3 : level === 2 ? HOLY.splendor2 : HOLY.splendor1;
      return ['The capital builds a shrine, then a temple, first', `Temple cost −${pct(1 - cost)}`];
    }
    case Trait.SacredTithe:
      return [`Temples count for the income check: +${HOLY.tithe * 50} points each, at most +${HOLY.titheMax * 50}`];
    case Trait.AsceticVows:
    case Trait.HermitMonks:
      return ['Builds shrines, never temples; its upkeep factor holds for shrines too'];
    case Trait.MissionaryZeal:
    case Trait.WanderingProphets:
      return ["Its pull multiplies with its temples' pull"];
    default:
      return [];
  }
}
