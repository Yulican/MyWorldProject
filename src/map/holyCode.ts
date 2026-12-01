import { HolyKind, HolyPhase, NO_RELIGION, holyKind, holyPhase, holyReligion, type Simulation } from '../sim';

/**
 * Shrines and temples as the map draws them (Requirement Religion 18.4): one
 * byte per hex, copied with every map snapshot (worldStore.mapWar.holy).
 * Bits 0-1 the kind (0 none, 1 shrine, 2 temple), bits 2-3 the look, bits 4-7
 * the attended religion (only with HolyLook.Attended).
 */
export const HolyLook = {
  /** Standing (also a shrine whose temple upgrade runs) and attended: the religion's color. */
  Attended: 0,
  /** Standing, but no religion holds 55 % of the hex: grey. */
  Unattended: 1,
  /** Being built or repaired: pale. */
  Works: 2,
  /** A ruin: broken, in the ruins' color. */
  Ruin: 3,
} as const;

export function holyCode(kind: number, look: number, religion: number): number {
  if (kind === HolyKind.None) return 0;
  return kind | (look << 2) | (look === HolyLook.Attended ? (religion & 15) << 4 : 0);
}

export function codeKind(code: number): number {
  return code & 3;
}

export function codeLook(code: number): number {
  return (code >> 2) & 3;
}

export function codeReligion(code: number): number {
  return code >> 4;
}

/** The map byte of hex `cell` (allocates nothing). */
export function holyCodeOf(sim: Simulation, cell: number): number {
  const kind = holyKind(sim, cell);
  if (kind === HolyKind.None) return 0;
  const phase = holyPhase(sim, cell);
  if (phase === HolyPhase.Ruin) return holyCode(kind, HolyLook.Ruin, 0);
  if (phase === HolyPhase.Building || phase === HolyPhase.Repair) return holyCode(kind, HolyLook.Works, 0);
  const r = holyReligion(sim, cell);
  return r === NO_RELIGION ? holyCode(kind, HolyLook.Unattended, 0) : holyCode(kind, HolyLook.Attended, r);
}

/** Fills `out` (one byte per hex) from the simulation; returns whether anything changed. */
export function fillHolyCodes(sim: Simulation, out: Uint8Array): boolean {
  let changed = false;
  for (let c = 0; c < out.length; c++) {
    const code = holyCodeOf(sim, c);
    if (out[c] !== code) {
      out[c] = code;
      changed = true;
    }
  }
  return changed;
}
