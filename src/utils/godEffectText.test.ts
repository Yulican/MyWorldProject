import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ab, stackFactor, type GodEffect } from '../sim';
import { LEADER } from '../sim/society/leaders';
import { castStackText, effectLabel, effectLine, effectTime, honedText, stackText } from './godEffectText';

const effect = (ability: number, name: string, stack: number, yearsLeft: number, god = 0): GodEffect => ({
  ability,
  name,
  yearsLeft,
  stack,
  factor: stackFactor(stack),
  god,
});

test('a stack shows its count and strength f(k); a single cast "×1" without a factor (Requirement Gacha 7.1a)', () => {
  assert.equal(stackText(1), '×1');
  assert.equal(stackText(2), '×2 (1.5×)');
  assert.equal(stackText(3), '×3 (1.8×)');
  assert.equal(effectLine(effect(Ab.FertileBlessing, 'Fertile Blessing', 4, 14)), 'Fertile Blessing ×4 (2.0×) · 14 y left');
  assert.equal(effectLine(effect(Ab.GoldenHarvest, 'Golden Harvest', 1, 1)), 'Golden Harvest ×1 · 1 y left');
});

test('a fire burns without a stack; the heirs count successors', () => {
  const fire = effect(Ab.WildFire, 'Wild Fire', 1, 0);
  assert.equal(effectLabel(fire), 'Wild Fire');
  assert.equal(effectTime(fire), 'burning now');
  assert.equal(effectLine(effect(Ab.YoungHeir, 'Young Heir', 1, 0)), 'Young Heir · the next successor');
  assert.equal(effectLine(effect(Ab.DynastysHeir, "Dynasty's Heir", 3, 0)), "Dynasty's Heir · the next 3 successors");
});

test("a rival god's Prophet's Light names its god", () => {
  const e = effect(Ab.ProphetsLight, "Prophet's Light", 2, 9, 4);
  assert.equal(effectLine(e, () => 'Sun Path'), "Prophet's Light ×2 (1.5×) of the Sun Path’s god · 9 y left");
  assert.equal(effectLine(effect(Ab.ProphetsLight, "Prophet's Light", 1, 9, 0), () => 'Sun Path'), "Prophet's Light ×1 · 9 y left");
});

test('the cast bar tells the stack a cast raises', () => {
  assert.equal(castStackText(Ab.FertileBlessing, 0), '');
  assert.equal(castStackText(Ab.FertileBlessing, 1), 'running ×1, this cast makes ×2 (1.5×)');
  assert.equal(castStackText(Ab.YoungHeir, 1), 'covers the next successor, this cast makes 2');
  assert.equal(castStackText(Ab.DynastysHeir, 2), 'covers the next 2 successors, this cast makes 3');
});

test('Honed Mind: ×1.5 for one cast, ×1.5 f(k) for more', () => {
  assert.equal(honedText(1, LEADER.honed), 'honed ×1.5');
  assert.equal(honedText(2, LEADER.honed * stackFactor(2)), 'honed ×2 (2.25×)');
  assert.equal(honedText(4, LEADER.honed * stackFactor(4)), 'honed ×4 (3.00×)');
  assert.equal(honedText(undefined, undefined), 'honed ×1.5');
});
