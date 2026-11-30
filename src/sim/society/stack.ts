// Stacking of the god's abilities ("Design Documents/Requirement Gacha.md" 7.1a): every further cast of the same
// ability on the same target raises the stack k of the running effect by one; its strength is the deviation from
// the base value x f(k) (additive: value x f, multiplicative: factor^f). No maximum. A leaf module (no imports), so
// gacha.ts, leaderRules.ts and leaderInfo.ts share one formula.

/** f(k) = 1 + STACK_LOG * log2(k) (Requirement Gacha 7.1a). */
export const STACK_LOG = 0.5;

/** Strength factor of a stack of k casts: 1, 1.5, 1.79, 2, ... 2.5 at k = 8; 1 for k <= 1. */
export function stackFactor(k: number): number {
  return k <= 1 ? 1 : 1 + STACK_LOG * Math.log2(k);
}

/** base^f, exactly `base` for f = 1 (an unstacked effect keeps its value bit for bit). */
export function stackPow(base: number, f: number): number {
  return f === 1 ? base : Math.pow(base, f);
}

/** Upper end of the Uint16 stack counters (the counter saturates instead of wrapping; never reached in play). */
export const STACK_MAX = 65535;
