import assert from 'node:assert/strict';
import test from 'node:test';
import { Trait, type HexHoly } from '../sim';
import { holyCountText, holyTraitLines, hexHolyText } from './holyText';

const base: HexHoly = {
  kind: 'Shrine',
  phase: 'standing',
  religion: 2,
  religionName: 'Sun Faith',
  attended: true,
  hold: 15,
  pull: 10,
  upgradeYears: 0,
};

test('the hex panel names the building, its religion and what it does (Requirement Religion 18.4)', () => {
  assert.equal(hexHolyText(base), 'Shrine · Sun Faith · Hold +15 % · Pull +10 %');
  assert.equal(hexHolyText({ ...base, kind: 'Temple', hold: 30, pull: 25 }), 'Temple · Sun Faith · Hold +30 % · Pull +25 %');
  const unattended = { ...base, religion: -1, religionName: '', attended: false, hold: 0, pull: 0 };
  assert.equal(hexHolyText({ ...unattended, kind: 'Temple' }), 'Temple (unattended)');
  assert.equal(hexHolyText({ ...unattended, phase: 'building' }), 'Shrine (building)');
  assert.equal(hexHolyText({ ...unattended, phase: 'repair', kind: 'Temple' }), 'Temple (repair)');
  assert.equal(hexHolyText({ ...unattended, phase: 'ruin' }), 'Shrine ruin');
  assert.equal(hexHolyText({ ...base, phase: 'upgrading', upgradeYears: 1.4 }), 'Shrine · Sun Faith · Hold +15 % · Pull +10 % · temple in 2 years');
  assert.equal(holyCountText(2, 7), 'Temples: 2 · Shrines: 7');
});

test('Idol Breakers and the traits about temples tell what they do at their level', () => {
  const idol = holyTraitLines(Trait.IdolBreakers, 2);
  assert.match(idol[0], /each 40 % a year, temples 20 %, ×3 in a year of conquest/);
  assert.equal(idol[1], 'Builds shrines, never temples');
  assert.match(holyTraitLines(Trait.TempleSplendor, 3)[1], /Temple cost −30 %/);
  assert.match(holyTraitLines(Trait.TempleSplendor, 1)[1], /Temple cost −7.5 %/);
  assert.match(holyTraitLines(Trait.SacredTithe, 1)[0], /\+0.5 points each, at most \+2/);
  assert.deepEqual(holyTraitLines(Trait.HolyWar, 3), []);
});
