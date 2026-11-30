import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acknowledgeChronicle,
  advanceYears,
  closeAllChronicle,
  createNewWorld,
  getGameState,
  nextShown,
  setResumeSpeed,
  shownAfter,
  shownInDialog,
} from './worldStore';

// The store's clock runs on requestAnimationFrame, which Node lacks: no frames here.
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = () => 0;

test('"Close all" closes every waiting chronicle dialog at once and resumes at the chosen speed', () => {
  createNewWorld(42);
  advanceYears(40);
  const { sim, chronicleSeen } = getGameState();
  assert.ok(sim);
  const length = sim.chronicle.length;
  const waiting = shownAfter(sim, chronicleSeen);
  assert.ok(waiting >= 2, `several dialogs waiting (${waiting})`);
  assert.equal(getGameState().speed, 0);

  // "Next" shows the following one and stays paused.
  acknowledgeChronicle();
  const next = getGameState().chronicleSeen;
  assert.equal(next, nextShown(sim, chronicleSeen + 1));
  assert.equal(shownAfter(sim, next), waiting - 1);
  assert.equal(getGameState().speed, 0);

  setResumeSpeed(3);
  closeAllChronicle();
  const after = getGameState();
  assert.equal(after.chronicleSeen, length);
  assert.equal(nextShown(sim, after.chronicleSeen), length, 'no dialog left');
  assert.equal(after.speed, 3);
  assert.equal(sim.chronicle.length, length, 'entries stay in the chronicle list');
});

test("a rival god's awakening and death are dialogs with a hex to go to (Requirement Religion 12.4)", async () => {
  const { Ab, awaken, castAbility, livingCivilizations } = await import('../sim');
  const { godDies } = await import('../sim/society/gods');
  createNewWorld(42);
  advanceYears(40);
  const { sim } = getGameState();
  assert.ok(sim);
  const st = sim.religion;
  let r = st.alive.findIndex((a, i) => i > 0 && a === 1);
  if (r < 0) {
    const people = livingCivilizations(sim).sort((a, b) => b.population - a.population)[0];
    sim.gacha.charges[Ab.SparkOfANewFaith]++;
    assert.ok(castAbility(sim, Ab.SparkOfANewFaith, people.id));
    r = st.alive.findIndex((a, i) => i > 0 && a === 1);
  }
  assert.ok(r > 0, 'a religion besides yours');
  awaken(sim, r);
  const woke = sim.chronicle[sim.chronicle.length - 1];
  assert.match(woke.text, /^A rival god awoke in the /);
  assert.ok(shownInDialog(woke), `important with a hex (${woke.cell})`);
  godDies(sim, r, false);
  const died = sim.chronicle[sim.chronicle.length - 1];
  assert.match(died.text, /^The god of the .* has died\.$/);
  assert.ok(shownInDialog(died), `important with a hex (${died.cell})`);
});
