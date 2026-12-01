import assert from 'node:assert/strict';
import test from 'node:test';
import { HolyKind, HolyPhase, createSimulation, generateWorld, holyKind, holyPhase, placeHoly, stepSimulation, TICKS_PER_YEAR } from '../sim';
import { HolyLook, codeKind, codeLook, codeReligion, fillHolyCodes, holyCode } from './holyCode';

test('a shrine or temple fits one byte: kind, look and the attended religion', () => {
  assert.equal(holyCode(HolyKind.None, HolyLook.Attended, 3), 0);
  for (const kind of [HolyKind.Shrine, HolyKind.Temple]) {
    for (const look of [HolyLook.Attended, HolyLook.Unattended, HolyLook.Works, HolyLook.Ruin]) {
      for (const r of [0, 7, 15]) {
        const code = holyCode(kind, look, r);
        assert.ok(code > 0 && code < 256);
        assert.equal(codeKind(code), kind);
        assert.equal(codeLook(code), look);
        assert.equal(codeReligion(code), look === HolyLook.Attended ? r : 0);
      }
    }
  }
});

test('the map bytes follow the simulation: a placed temple shows, and only changes are reported', () => {
  const sim = createSimulation(generateWorld({ seed: 5 }));
  for (let t = 0; t < 40 * TICKS_PER_YEAR; t++) stepSimulation(sim);
  const out = new Uint8Array(sim.world.cellCount);
  fillHolyCodes(sim, out);
  assert.equal(fillHolyCodes(sim, out), false, 'nothing changed');
  let cell = -1;
  for (let c = 0; c < sim.world.cellCount && cell < 0; c++) if (sim.cellPop[c] > 0) cell = c;
  assert.ok(cell >= 0);
  // The other kind than what stands there (a young world may have its first shrine already).
  const kind = holyKind(sim, cell) === HolyKind.Temple ? HolyKind.Shrine : HolyKind.Temple;
  assert.ok(placeHoly(sim, cell, kind === HolyKind.Temple, true));
  assert.equal(holyPhase(sim, cell), HolyPhase.Standing);
  assert.equal(fillHolyCodes(sim, out), true);
  assert.equal(codeKind(out[cell]), kind);
  const look = codeLook(out[cell]);
  assert.ok(look === HolyLook.Attended || look === HolyLook.Unattended);
  if (look === HolyLook.Attended) assert.equal(codeReligion(out[cell]), sim.religion.holy.att[cell]);
});
