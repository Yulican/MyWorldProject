import { Ab, stackFactor, type GodEffect } from '../sim';

// Texts of the gods' running effects for the panels and the cast bar (Requirement Gacha 7.1a: stack and strength,
// "Fertile Blessing ×4 (2.0×) · 14 y left", a single cast "×1" without a factor). Plain functions, no React, so the
// tests run in Node.

/** "×4 (2.0×)", or "×1" for a single cast. */
export function stackText(stack: number, factor = stackFactor(stack)): string {
  const k = Math.max(1, stack);
  return k <= 1 ? '×1' : `×${k} (${factor.toFixed(1)}×)`;
}

/** Young Heir and Dynasty's Heir count successors instead of stacking a strength. */
export const countsSuccessors = (ability: number) => ability === Ab.YoungHeir || ability === Ab.DynastysHeir;

const successors = (n: number) => (n === 1 ? 'the next successor' : `the next ${n} successors`);

/** "Fertile Blessing ×4 (2.0×)"; Young Heir and Dynasty's Heir without a stack (their count is in `effectTime`). */
export function effectLabel(e: GodEffect): string {
  if (countsSuccessors(e.ability)) return e.name;
  if (e.ability === Ab.WildFire && e.yearsLeft <= 0) return e.name;
  return `${e.name} ${stackText(e.stack, e.factor)}`;
}

/** "14 y left", "burning now" (a fire), "the next 2 successors" (Young Heir, Dynasty's Heir). */
export function effectTime(e: GodEffect): string {
  if (countsSuccessors(e.ability)) return successors(Math.max(1, e.stack));
  if (e.yearsLeft <= 0) return e.ability === Ab.WildFire ? 'burning now' : 'ending';
  return `${e.yearsLeft} y left`;
}

/** "Fertile Blessing ×4 (2.0×) · 14 y left"; a rival god's Prophet's Light names its god: "… of the Sun Path's god". */
export function effectLine(e: GodEffect, religionName?: (r: number) => string): string {
  const owner = e.god > 0 && religionName ? ` of the ${religionName(e.god)}’s god` : '';
  return `${effectLabel(e)}${owner} · ${effectTime(e)}`;
}

/**
 * What the cast bar says about the stack a cast raises (`running` = runningStack before the cast): '' when nothing
 * runs; "running ×2 (1.5×), this cast makes ×3 (1.8×)"; for the heirs "covers the next successor, this cast makes 2".
 */
export function castStackText(ability: number, running: number): string {
  if (running <= 0) return '';
  if (countsSuccessors(ability)) return `covers ${successors(running)}, this cast makes ${running + 1}`;
  return `running ${stackText(running)}, this cast makes ${stackText(running + 1)}`;
}

/** Honed Mind on a leader's trait: "honed ×1.5" for one cast, "honed ×2 (2.25×)" for two. */
export function honedText(stack: number | undefined, factor: number | undefined): string {
  const k = stack ?? 1;
  const f = factor ?? 1.5;
  return k <= 1 ? `honed ×${f.toFixed(1)}` : `honed ×${k} (${f.toFixed(2)}×)`;
}
