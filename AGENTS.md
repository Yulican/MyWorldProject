This is an Expo/React Native mobile game (Android only), a sandbox god game. Prioritize mobile performance. The game design lives in `Design Documents/` (German) and must be kept up to date when design decisions change. Game text is English.

## Working with agents

The user talks only with the main session about requirements and decisions. To keep its context small, the main session coordinates and delegates the work to the specialized agents in `.claude/agents/`; it doesn't read code, logs or long documents itself:

| Step | Agent |
|---|---|
| Design: requirement in `Design Documents/`, open details | `designer` |
| Simulation: numbers over 12+ worlds, before/after | `sim-analyst` |
| Implementation in the simulation core (`src/sim/`, tests, stats tools) | `sim-engineer` |
| Implementation in the app (map, panels, store, benchmark scenarios, Expo/CI) | `app-engineer` |
| CI result after a push, "is a run still going?" | `ci-watcher` |
| Benchmark failures, performance | `perf-engineer` |

- The main session discusses with the user (in German), briefs an agent with everything it needs (agreed rule, numbers, branch, files), and relays the agent's short report. It asks the user before every push and pushes itself; agents only commit locally.
- Independent tasks run in parallel; a code task and its design question are not split across agents that edit the same files at once.
- A feature that spans both goes `sim-engineer` first, then `app-engineer` with the former's report; never both at once on the same branch.
- `.claude/topic-map.md` maps every topic to its code, tests, requirement, stats tool and benchmark scenario; agents read it instead of searching, and keep it up to date.
- Small questions the main session can answer from the conversation need no agent.

## Project architecture

- The simulation core is plain TypeScript with no React or React Native imports. It is deterministic per seed, stores data in flat typed arrays and will later be ported to C++ via JSI, so keep it port-friendly.
- Simulation state lives outside React. React Context only holds UI-related state.
- The map renders compact per-hex snapshots, not individual inhabitants.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npm run typecheck           # app + tests/tools
npm test                    # simulation and map logic tests (Node)
npm run world:preview       # render generated worlds to PNG to check the generator
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run typecheck and tests before declaring any task done.

## Navigation

- The app currently has a single screen rendered from `App.tsx` (`src/screens/`). No router is set up yet; decide on one when a second screen is needed.

## Builds and testing

- Every change happens on its own branch with a descriptive name that says what the feature or fix is, in lowercase kebab-case with a type prefix, e.g. `feature/buildings`, `feature/settlement-satisfaction`, `fix/benchmark-frame-spikes`. No generic or generated names like `ccr-ba68a483-8xlwdq`; if your session hands you such a branch, ask the user before working on it under a different name. The name also names the test release (`build-<branch>`).
- Pushing a feature branch makes GitHub Actions (`.github/workflows/android-build.yml`) build one test APK (job `test-apk`), run the map benchmark with it on emulators (job `benchmark`, one per scenario in parallel) and publish the APK as the pre-release `build-<branch>` (job `test-release`, also when a benchmark fails); the user installs that on their phone to test. On `main`, job `release` builds the phone APK only.
- `test-apk` only rebuilds native code when the Expo native fingerprint changed (dependencies, `app.json`, config plugins). Otherwise it takes the cached native APK and swaps in the new JS bundle (`scripts/swap-js-bundle.sh`, byte-identical to a full build). If the JS ever imports images or other assets, that script fails on purpose and must learn to swap them.
- CI passes the CPU architectures as `-PreactNativeArchitectures`: `arm64-v8a` (phone) on `main`, `arm64-v8a,x86_64` (phone + emulator) on feature branches. Don't hard-code CPU architectures in `app.json` or config plugins; when adding a native library, make sure it supports arm64-v8a and x86_64.
- Commits that only touch `Design Documents/`, `*.md` or `LICENSE` don't trigger a build. To get an APK anyway, run the workflow manually (`workflow_dispatch`).
- EAS is not used for builds.

## Mandatory performance test

Every push to a feature branch runs the map benchmark in CI (job `benchmark` in `.github/workflows/android-build.yml`, rules in `src/bench/benchmark.ts`; the app starts it when opened with the link `myworld://benchmark?scenario=young|aged|cities|unrest|trade|diplomacy|government|war|gacha|save|modes|faiths`):

- 5 random worlds, zoom ×2, map speed 1500 pt/s, 10 swipes in each of the 8 directions (N, NE, E, SE, S, SW, W, NW) = 80 swipes per world, with the simulation running at its default speed and territories on the map.
- Twelve scenarios, run in parallel: `young` (new worlds), `aged` (each world simulated for 300 years first: many peoples, territories and roads), `cities` (aged, and every settlement a big city with ruins around it, with a shrine in it, a temple in the seats of government and capitals (`placeHoly`)), `unrest` (aged, and every settlement but the capitals rose up: the most peoples and borders) `trade` (aged, and every settlement a trade center, every coast a harbor and goods to sell: the most merchants) `diplomacy` (aged, and every border open with free trade between all peoples: dashed borders everywhere, merchants abroad) and `government` (aged, and seats of government and government buildings everywhere, barracks, shooting ranges and stables first: flags on the map, government traders on their way, soldiers trained and paid everywhere) and `war` (the unrest and government setups, then a rebellion of all other settlements in the three strongest realms, then two blocks of allies (by strength, alternately; alliances within each block), the n-th of one block at war with the n-th of the other, the allies joining with an army each, every army gathered at once, every attacker besieging its goal seat; with leaders the worlds field about 21–32 real armies, so map-only decoy markers that keep marching along land routes fill up to the worst case of 32 armies on the map, and map-only siege frames on seats of peoples at war keep at least 6 frames on the map: army markers, siege frames and red dashed war borders everywhere) and `gacha` (aged, then the god casts charges of all 31 abilities around the map's center, where the view swipes: wild fires, great rivers and lakes, biome shifts both ways, a slot more on every settlement and fewer on every third (the slot arrays grow), fertile and exhausted soil, droughts, new deposits, every people ability on every people and the leader abilities on every leader, heresies sown near the center, a new faith sparked in the two largest peoples, Lost and Blessed Doctrine on every religion, Covenant of One on the two smallest, Decree of Grace on every people with unrest; stacks (Gacha 7.1a): Fertile Blessing, every people effect but Doubt, Honed Mind and the heirs cast 4 times on the same targets, Drought twice; during the swipes the game clock keeps casting (`setBenchTick`): new fires while fewer than 24 hexes burn, burnt plains turned back into forest, biomes flipped back and forth, a new river each year and every 17 weeks a running Fertile Blessing or Grateful Hearts stacked once more, and the natural biome check runs accelerated (every land hex every 5 ticks instead of every 5 years, `checkBiomesFast` in 8 slices between ticks, as many per frame as fit the frame budget), so terrain tiles, fires and ruins are redrawn throughout, only while the map rests) and `save` (aged, and during the swipes the sliced autosave runs over and over (the game clock stands still in its frames, as in the real autosave; the next save starts once the clock completed a tick), each save written to the benchmark's own file in the cache, never the player's slot; once per world after 40 swipes, while the map rests, the last save is read back, checked to be the world saved and loaded the way "Load" does (the map is built anew); the job also fails if a load doesn't give the world saved) and `modes` (aged, and during the swipes the map mode cycles through all modes and sub-modes, one switch every 5 swipes made between two swipes (Satisfaction, Population, Supply ×3, Fertility ×4, Deposits, Faith ×2 (Religions, Your faith), Loyalty, then Political): dimmed terrain, colored hexes and numbers on settlements in the tiles, redrawn only while the map rests) and `faiths` (aged, then heresies sown in every people's settlements and new faiths sparked until all 16 religion slots are taken, rival gods awakened in the largest religions until 3 live, each given 2 charges of every ability and Faith for 3 pulls, so each casts once a year during the swipes, the far third of the two largest realms broken away as their vassals (double borders), the far half of the settlements of the next four realms restless at loyalty 20 so the Mandate starts their countdowns, and a standing shrine in every settlement and a temple in every capital (`placeHoly`, drawn in the Political part) (`spreadFaiths.ts`); the map shows Faith · Religions for 27 swipes, then Loyalty (countdown rings, restless frames), then Political). All other scenarios run in the Political mode. The benchmark never reads or writes the player's save and doesn't autosave.
- **Every single swipe** must reach **≥ 60 fps** and have **no frame over 25 ms**.

Rules for every agent and every change:

- Agents have no phone, and the APK is only built by a push, so pushing your own branch is how the test runs. After pushing, wait for both `benchmark` jobs.
- **Never push to the remote without the user's approval** for that push. Commit locally and ask; an approval covers only the push it was given for.
- Never push while a pipeline run for the branch is still in progress, unless the user explicitly approves that push. A new push cancels the running run and makes the feedback loop longer. Commit locally, wait for the run to finish, then push.
- A task is not done, and its branch must not be merged into `main`, until the whole run passes (both `benchmark` jobs). If it fails, keep optimizing and push again; don't hand the task back as finished.
- Never weaken the thresholds, skip swipes or worlds, or disable the job to get it green. Only the user changes the rules.
- New features extend the benchmark (new scenarios in `src/bench/`); all scenarios must always pass.
- The failing swipes, their seeds and directions, and what else happened in the app during them, are in the job summaries and the `benchmark-results-<scenario>` artifacts. When the app crashes or hangs, the crash cause from logcat (exception, signal and backtrace, low-memory kills, ANR, the app's last log lines) is printed to the job log and summary (`scripts/crash-report.sh`). The benchmark is started by opening the app with the benchmark link, e.g. `adb shell am start -d "myworld://benchmark?scenario=young"`; the results go to logcat (`MYWORLD_BENCH` lines).

## Rules

- Discuss every change to game logic (simulation rules, balancing, what the player sees happen) with the user before implementing it: describe the planned rule and its open details, and wait for the user's go. Pure bug fixes that restore agreed behavior, performance work and tooling don't need this.
- Before starting new measures to change observed behavior (in simulations, prototypes or code), align them with the user: say what you observed, which measures you propose and with which numbers, and wait for the go. This also holds mid-task, e.g. when a simulation shows a problem.
- Game logic changes go **design → simulation → implementation**:
  1. Design: agree on the rule with the user and write it into the requirement in `Design Documents/`.
  2. Simulation: try it with its numbers as parameters over many worlds (`tools/*Stats.ts`, 12 worlds at least) and show the user how it affects settlement growth, trade and diplomacy, compared with before, so the numbers can be tuned together.
  3. Implementation: finish it (tests, panel texts, docs, benchmark) with the numbers the user chose.
- The `android/` directory is generated (Continuous Native Generation). Never create or edit it by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:android` locally, or `eas build --profile development --platform android`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
