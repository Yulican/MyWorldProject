# MyWorldProject

A sandbox god game for Android. You are the god of a small tribe and can only influence the world indirectly: civilizations grow, migrate, trade and fight on their own, their prayers give you influence, and influence buys gacha abilities that nudge the world.

Design: [`Design Documents/Game Design Gott einer Zivilisation.docx`](Design%20Documents/) (German, kept up to date).

## Tech

- React Native with Expo (dev builds / prebuild), TypeScript strict, React Context + hooks
- Simulation core: TypeScript first, later ported to C++ via JSI. It lives outside React, is deterministic per seed and stores data in flat typed arrays.
- Map rendering: Skia (react-native-skia), hex grid

## Start

```bash
npm install
npm run android    # local dev build (needs Android SDK), or:
npx eas-cli@latest build --profile development --platform android
npm start          # Metro with dev client
npm run typecheck
```

`android/` is generated from `app.json` (Continuous Native Generation) and not committed.

## Test builds

Every pushed branch is built by GitHub Actions ([`.github/workflows/android-build.yml`](.github/workflows/android-build.yml)): `main` gets the phone APK, every other branch a test APK that also runs the performance test below. The APK is published as a pre-release named `Build: <branch>` under the repository's **Releases**; open it on the phone and install the APK. Deleting a branch removes its release.

To keep builds fast, CI compiles native code for 64-bit ARM phones only (`arm64-v8a`), plus `x86_64` for the emulator on test builds, and commits that only touch `Design Documents/`, Markdown files or `LICENSE` don't trigger a build. Local builds are unaffected and still include all CPU types.

Builds are signed with the project keystore from the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`, so new builds install over old ones and keep save data. Without the secrets the APK is debug-signed.

## Playing the god

Your believers in every people give **Faith** as the weeks pass; the **Gacha** button at the top shows your Faith and the price of the next pull and turns green when you can afford one. A pull gives 3 random abilities (Common grey, Rare blue, Epic violet, Legendary gold) as charges in your inventory. Tap a charge, then **Use**: the hexes or peoples you may target glow on the map; tap one (or pick a people in the list), see the area it covers, and **Confirm**. Biome Shift asks whether the land turns wetter or drier. Faith abilities target a religion: pick it in the list or tap a hex where it is held (Covenant of One asks for two religions, one after the other); Sunder the Faith targets a settlement. An invalid target says why and costs no charge. Running effects show in the hex info, the peoples list and the leader panel ("Divine effects") with their stack and the years left: casting the same ability on the same target again stacks it, the duration starts over and it grows stronger ("Fertile Blessing ×4 (2.0×) · 14 y left"; Young Heir and Dynasty's Heir count the successors they cover, a honed trait shows "honed ×2 (2.25×)"). A target with the effect running stays selectable, and the cast bar shows the stack your cast raises. Stacks are shared with the rival gods; burning hexes show flames on the map, and new rivers, lakes and changed land appear in the map once it rests.

The land changes slowly on its own as well: forests spread and recede, dry land turns to steppe or desert and back as the climate drifts, settlements and ruins wear the land down, and fertility, game, fish and wood grow back over the years. The hex details show the **Biome** with its trend (e.g. "Forest · Becoming Plains"), or "Set by the god" for land your Biome Shift fixed. A save from before this change can't be loaded; a new world starts instead.

## Faiths and the Mandate

Every inhabitant follows at most one religion: yours, folk faiths, heresies that split off in one settlement and spread from there, and faiths that merge or die out (16 at most). The **Faiths** button next to **Map** lists the living religions with their believers, peoples, age, tension (Calm, Uneasy, Tense) and traits with level, progress and effects in numbers; tap one and its hexes glow on the map. In **Peoples**, **Faith ›** shows a people's religions, the one it follows, its state faith (the ruler's, also in **Leader ›**), what its faiths do and the satisfaction part **Creed**; **Mandate ›** shows the ruler's legitimacy with its parts, the restless settlements, running countdowns ("may split off at the latest in N years"), vassals and tribute. The hex info shows the settlement's religions and its **loyalty** with its parts; below the threshold it is restless ("May rebel"). When restless settlements outweigh the loyal core, a countdown begins, and at its end they rebel, become a vassal (own color, its border drawn double with the outer line in its ruler's color) or make peace. A faith with many believers for long may awaken a **rival god** (at most 3 at once): it gathers Faith from its believers and casts abilities as you do, on any people, yours too, and dies with its faith. The Faiths panel tags such a religion "Rival god" (yours "Your faith") but shows neither its Faith nor its charges; its awakening and death pause the game with a chronicle dialog. Religions have up to 39 traits in 10 themes and more slots with age, beyond them through abilities. Saves from before religions, or from before rival gods, can't be loaded; a new world starts instead.

Settlements build **shrines** and, in towns of 100 and more, upgrade them to **temples** (at most one per hex; the capital first under Temple Splendor). A shrine or temple serves the religion that holds the hex (55 % to start, it is lost below 45 %): its believers resist conversion better, its pull grows (a temple's reaches the 6 neighbors too) and their Creed rises; without such a majority it stands "unattended" and does nothing. From zoom ×2, in the Political mode, the map shows a small spire (shrine) or gable on columns (temple) in the religion's color, grey when unattended, pale while being built or repaired, broken when in ruins. The hex info names it ("Shrine · Sun Faith · Hold +15 % · Pull +10 %", "Temple (unattended)", "Shrine (building)", "Shrine ruin"), the Faiths panel and a people's **Faith ›** count them ("Temples: n · Shrines: n"). The trait **Idol Breakers** smashes the shrines and temples of other faiths in the land of its peoples, leaving no ruin, and builds no temples itself. Saves from before shrines and temples can't be loaded.

## Map modes

The **Map** button next to **Peoples** opens the list of map modes; exactly one is active. **Political** is the standard map. **Satisfaction**, **Population**, **Supply** (load of a settlement's food, water or space, switchable in the bar) and **Fertility** (the food and water a hex really yields in people, buildings included, and wood and stone in percent, also on free land) dim the terrain and color each hex in fixed steps; **Deposits** marks every deposit with a dot in its own kind's color (listed in the bar by category). **Faith** colors each settlement by its strongest religion (yours in gold), shaded by its share, or (**Your faith**) by the share of your religion with the percent as a number. **Loyalty** colors settlements from red (restless, below 45) to green; restless ones get a red frame around their number and settlements in a running countdown a white ring around their bloc. The bar at the top of the map names the mode, shows its colors with the step limits and has a **Political** button to go back. From zoom 1.15 settlements show their value as a number (satisfaction, inhabitants, load in percent); Borders, seat flags, siege frames and armies stay visible in every mode, and tapping a hex opens the same panel as always. The mode is saved with the world; a new world starts in Political. The map redraws its tiles for a new mode or new values only while it rests.

## Saving

There is one saved world. The game saves it on its own when the app goes to the background and every 2 minutes while the game runs; when you open the app again, the saved world continues where you left it and starts running on your first tap. The **Menu** button on the map pauses the game and shows the saved world's age and save time, with **Save** (overwrites the saved world), **Load** (asks first: unsaved progress is lost) and **New World** (**Save & New World**, **New World** without saving, or **Cancel**). After a new world, the first autosave asks **Overwrite saved world?**; **Keep old save** leaves the saved world alone and turns autosave off for this world until you press Save. A saved world from another game version, or a damaged one, isn't loaded: a short message says so and a new world starts (the old file stays until the next save replaces it).

## Performance test

Every push to a feature branch runs the map benchmark on Android emulators (job `benchmark`; the release notes show the results) in twelve scenarios in parallel (young worlds; worlds after 300 simulated years; those with every settlement a big city with a shrine or temple; those after every settlement but the capitals rose up; those with trade everywhere; those with all borders open and free trade between all peoples; those with seats of government, government buildings and soldiers everywhere; those with three rebellions and two blocks of allies at war, 32 army markers and at least 6 siege frames on the map; those where the god cast charges of all 31 abilities (several stacked 4 deep) and keeps fires burning, stacks growing, biomes shifting and rivers springing during the swipes, with the natural biome changes running accelerated; those where the autosave runs over and over during the swipes and the save is loaded back once per world; those where the map mode cycles through all modes during the swipes; those with all 16 religion slots taken, 3 rival gods casting, vassals and Mandate countdowns, a shrine in every settlement and a temple in every capital, shown in the Faith, Loyalty and Political modes; all others run in the Political mode): 5 random worlds at zoom ×2, 80 swipes each at 1500 pt/s in all 8 directions; every swipe needs ≥ 60 fps and no frame over 25 ms. A change is only done when all pass; see `AGENTS.md`. The benchmark is started by opening the app with the benchmark link, e.g. `adb shell am start -d "myworld://benchmark?scenario=young"`; the results go to logcat (`MYWORLD_BENCH` lines).

## Structure

```
src/
  bench/       mandatory map performance benchmark
  sim/         simulation core, plain TypeScript (no React): hex grid, noise, world generation
    society/   inhabitants, civilizations and culture; one tick = one week
  map/         Skia map rendering: pre-recorded pictures, vector biome icons, territories, pan/zoom/tap
  state/       stores that hold simulation state outside React, game clock
  components/  reusable UI building blocks
  context/     UI state (AppContext)
  hooks/       custom hooks
  screens/     screens
  theme/       colors, spacing
tools/         dev tools (world preview PNGs)
Design Documents/
  sim-prototyp/  performance prototype of the simulation core (placeholder rules)
```

```bash
npm test                 # simulation tests (Node)
npm run world:preview    # renders worlds to world-previews/*.png with stats
npx tsx tools/renderWorld.ts out 1 2 3 --size=128   # specific seeds and size
npx tsx tools/renderWorld.ts out 1 --years=150      # simulate 150 years, draw civilizations
```
