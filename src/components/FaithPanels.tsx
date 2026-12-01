import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  MANDATE,
  RELIGION,
  RIVALS,
  TickPart,
  civFaith,
  civMandate,
  livingCivilizations,
  religionsOf,
  simulationYear,
  type CivFaithInfo,
  type CivMandate,
  type ReligionInfo,
  type Simulation,
  type Term,
} from '../sim';
import { RELIGION_COLORS } from '../map/palette';
import { colors, spacing } from '../theme';
import { holyCountText, holyTraitLines } from '../utils/holyText';

// The faith panels (Requirement Religion 9, Mandat 9): the world's religions ("Faiths" button), a people's
// "Faith ›" and "Mandate ›" from the peoples panel. What they show is read from the simulation once per year
// (and after a cast), not with every map snapshot the panels re-render for: the readers allocate.

/** The god's doing (traits given by Blessed Doctrine). */
const GOD_TEXT = '#b07cff';
const TENSE_TEXT = '#ff9b7a';
const UNREST_TEXT = '#ff7a7a';

/** Re-reads once per year (after the year's last part) and after every cast or pull. */
function useYearKey(sim: Simulation): string {
  const year = simulationYear(sim);
  const settled = sim.part === TickPart.Start;
  const charges = sim.gacha.charges.reduce((n, c) => n + c, 0);
  // A rival god awakes or dies at the year's start, and casts once a year (Requirement Religion 12).
  const gods = `${sim.gods.alive.join('')}:${sim.gods.casts.reduce((n, c) => n + c, 0)}`;
  return `${year}:${settled ? 1 : 0}:${charges}:${gods}:${sim.religion.version}:${sim.mandate.version}`;
}

/** The color of a religion slot on the map (Faith · Religions). */
export const religionColor = (r: number) => RELIGION_COLORS[r] ?? '#ffffff';

type FaithsProps = {
  sim: Simulation;
  onClose: () => void;
  /** The religion whose hexes the map highlights (-1 none). */
  focus: number;
  onFocus: (religion: number) => void;
};

/** Every living religion: believers, peoples, age, traits with level and effects, tension, god. Tap one: its hexes glow. */
export function FaithsPanel({ sim, onClose, focus, onFocus }: FaithsProps) {
  const key = useYearKey(sim);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key says when the religions changed
  const religions = useMemo(() => religionsOf(sim), [sim, key]);
  const [open, setOpen] = useState(-1);
  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Faiths</Text>
          <Text style={styles.subtitle}>
            {religions.length} religion{religions.length === 1 ? '' : 's'} · tap one to see where it is held
          </Text>
        </View>
        <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.scroll}>
        {religions.length === 0 && <Text style={styles.line}>No religion is alive.</Text>}
        {religions.map((r) => (
          <ReligionBlock
            key={r.id}
            religion={r}
            focused={focus === r.id}
            expanded={open === r.id}
            onPress={() => {
              setOpen(open === r.id ? -1 : r.id);
              onFocus(focus === r.id ? -1 : r.id);
            }}
          />
        ))}
        <Text style={styles.note}>
          A religion gains a trait every {RELIGION.newEvery} years while it has a free slot (more slots with age);
          its traits grow through what its peoples live through and act on every people by the share that follows it.
          Tension grows with wars between its peoples and with its size; a tense faith may split, and a heresy spreads
          from one settlement. Small faiths die out; related ones may merge. A faith of {RIVALS.awakeBelievers} believers or
          more for {RIVALS.awakeYears} years may awaken a rival god (at most {RIVALS.maxRivals} at once): it gathers Faith
          from its believers and casts abilities as you do, on any people, yours too. It dies with its faith.
        </Text>
      </ScrollView>
    </View>
  );
}

function ReligionBlock({ religion: r, focused, expanded, onPress }: { religion: ReligionInfo; focused: boolean; expanded: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.block, focused && styles.blockFocused]}>
      <View style={styles.rowHeader}>
        <View style={[styles.swatch, { backgroundColor: religionColor(r.id) }]} />
        <Text style={styles.name}>{r.name}</Text>
        <Text style={[styles.tag, r.god === 'You' && styles.tagYou, r.god === 'Rival god' && styles.tagRival]}>
          {r.god === 'You' ? 'Your faith' : r.god === 'Rival god' ? 'Rival god' : 'No god'}
        </Text>
      </View>
      <Text style={styles.line}>
        {r.believers} believers ({pct(r.share)} of all people) · {r.age} year{r.age === 1 ? '' : 's'} old
        <Text style={r.tensionLabel === 'Tense' ? styles.tense : styles.muted}>{` · ${r.tensionLabel} (${r.tension})`}</Text>
      </Text>
      {r.parentName !== '' && (
        <Text style={styles.line}>{r.heresy ? `A heresy of the ${r.parentName}` : `Split from the ${r.parentName}`}</Text>
      )}
      <Text style={styles.muted}>
        {r.peoples.length > 0 ? r.peoples.map((p) => `${p.name} ${pct(p.share)}`).join(' · ') : 'No people follows it yet'}
      </Text>
      <Text style={styles.muted}>{holyCountText(r.temples, r.shrines)}</Text>
      <Text style={styles.muted}>
        {r.traits.length > r.slots ? `Traits ${r.traits.length} (${r.slots} slots, ${r.traits.length - r.slots} more from the gods)` : `Traits ${r.traits.length}/${r.slots}`}
        {r.traits.length < r.slots ? ` · next trait in ${r.yearsToNextTrait} year${r.yearsToNextTrait === 1 ? '' : 's'}` : ''}
        {r.traits.length > 0 && !expanded ? ` · ${r.traits.map((t) => `${t.name} ${roman(t.level)}`).join(', ')}` : ''}
      </Text>
      {expanded &&
        r.traits.map((t) => (
          <View key={t.id} style={styles.trait}>
            <Text style={styles.item}>
              {t.name} {roman(t.level)}
              {t.byGod && <Text style={styles.godTag}>{'  by a god'}</Text>}
              <Text style={styles.about}>{`  ${t.theme} · ${t.about}`}</Text>
            </Text>
            <Text style={styles.status}>
              {t.level < 3 ? `Progress to level ${t.level + 1}: ${Math.max(0, t.progress)} %` : 'Highest level'}
            </Text>
            {t.effects.map((e, i) => (
              <Text key={i} style={styles.effect}>
                {e}
              </Text>
            ))}
            {holyTraitLines(t.id, t.level).map((e, i) => (
              <Text key={`h${i}`} style={styles.effect}>
                {e}
              </Text>
            ))}
          </View>
        ))}
    </Pressable>
  );
}

type PeopleProps = { sim: Simulation; onClose: () => void };

/** A row of peoples to choose from, the player's first. */
function usePeopleChoice(sim: Simulation) {
  const civs = livingCivilizations(sim).sort(
    (a, b) => Number(b.worshipsPlayer) - Number(a.worshipsPlayer) || b.population - a.population,
  );
  const [chosen, setChosen] = useState(civs[0]?.id ?? 0);
  const self = sim.civs[chosen] ? chosen : (civs[0]?.id ?? 0);
  const chips = (
    <ScrollView horizontal style={styles.chips} contentContainerStyle={styles.chipRow} showsHorizontalScrollIndicator={false}>
      {civs.map((civ) => (
        <Pressable key={civ.id} onPress={() => setChosen(civ.id)} style={[styles.chip, civ.id === self && styles.chipActive]}>
          <View style={[styles.swatchSmall, { backgroundColor: civ.color }]} />
          <Text style={styles.chipText}>{civ.name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
  return { self, chips, people: sim.civs[self]?.name ?? '' };
}

/** "Faith ›" of a people: its religions, the one it follows, the state faith, the effects that act, Creed and trust. */
export function PeopleFaithPanel({ sim, onClose }: PeopleProps) {
  const { self, chips, people } = usePeopleChoice(sim);
  const key = useYearKey(sim);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key says when the faith changed
  const faith = useMemo(() => (self ? civFaith(sim, self) : null), [sim, self, key]);
  return (
    <View style={styles.panel}>
      <PanelHeader title="Faith" onClose={onClose} />
      {chips}
      <ScrollView style={styles.scroll}>{faith ? <FaithBlock faith={faith} people={people} /> : <Text style={styles.line}>No people chosen.</Text>}</ScrollView>
    </View>
  );
}

function FaithBlock({ faith, people }: { faith: CivFaithInfo; people: string }) {
  return (
    <>
      <Text style={styles.line}>
        {faith.follows >= 0 ? `The ${people} follow the ${faith.followsName}.` : `The ${people} follow no single faith.`}
      </Text>
      <Text style={styles.line}>
        State faith: {faith.stateFaith >= 0 ? `the ${faith.stateFaithName}` : 'none'}
        <Text style={styles.muted}>{'  '}the ruler’s faith</Text>
      </Text>
      <Text style={styles.line}>
        Creed {signed(faith.creed, 1)}
        <Text style={styles.muted}>{'  '}the part “Creed” of satisfaction in every settlement (at most ±{RELIGION.creedCap})</Text>
      </Text>
      <Text style={styles.line}>
        {holyCountText(faith.temples, faith.shrines)}
        <Text style={styles.muted}>{'  '}standing in their land</Text>
      </Text>
      <Text style={styles.section}>Religions</Text>
      {faith.shares.length === 0 && <Text style={styles.muted}>Nobody believes in a religion.</Text>}
      {faith.shares.map((s) => (
        <View key={s.religion} style={styles.rowHeader}>
          <View style={[styles.swatchSmall, { backgroundColor: religionColor(s.religion) }]} />
          <Text style={styles.line}>
            {s.name} {pct(s.share)}
          </Text>
        </View>
      ))}
      <Text style={styles.section}>What their faiths do</Text>
      {faith.effects.length === 0 && <Text style={styles.muted}>Nothing yet: their faiths have no traits.</Text>}
      {faith.effects.map((e, i) => (
        <Text key={i} style={styles.effect}>
          {e}
        </Text>
      ))}
      {faith.trust.length > 0 && (
        <>
          <Text style={styles.section}>Trust from faith</Text>
          {faith.trust.map((t) => (
            <View key={t.civ} style={styles.termRow}>
              <Text style={styles.termLabel}>Towards the {t.name}</Text>
              <Text style={styles.termValue}>{signed(t.value, 1)}</Text>
            </View>
          ))}
        </>
      )}
      <Text style={styles.note}>
        Each trait acts by the share of the people that follows its religion. A people follows a religion once most of
        it believes in it; the state faith is the ruler’s, and settlements of another faith lose loyalty (Mandate).
      </Text>
    </>
  );
}

/** "Mandate ›" of a people: legitimacy with parts, restless settlements, countdowns, vassals and tribute. */
export function MandatePanel({ sim, onClose }: PeopleProps) {
  const { self, chips, people } = usePeopleChoice(sim);
  const key = useYearKey(sim);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key says when the Mandate changed
  const mandate = useMemo(() => (self ? civMandate(sim, self) : null), [sim, self, key]);
  return (
    <View style={styles.panel}>
      <PanelHeader title="Mandate" onClose={onClose} />
      {chips}
      <ScrollView style={styles.scroll}>
        {mandate ? <MandateBlock mandate={mandate} people={people} /> : <Text style={styles.line}>No people chosen.</Text>}
      </ScrollView>
    </View>
  );
}

function MandateBlock({ mandate: m, people }: { mandate: CivMandate; people: string }) {
  return (
    <>
      {m.vassalOf > 0 && (
        <Text style={styles.line}>
          Vassal of the {m.vassalOfName}
          <Text style={styles.muted}>{`  pays tribute ${round1(m.tributePaid)} this year`}</Text>
        </Text>
      )}
      <Text style={styles.section}>Legitimacy {signed(m.legitimacy, 1)}</Text>
      {m.legitimacyTerms.map((t, i) => (
        <TermRow key={i} term={t} />
      ))}
      <Text style={styles.section}>Unrest</Text>
      <Text style={[styles.line, m.restless > 0 && styles.unrest]}>
        {m.restless === 0 ? 'No settlement is restless.' : `${m.restless} restless settlement${m.restless === 1 ? '' : 's'} (may rebel)`}
      </Text>
      {m.countdowns.map((c, i) => (
        <Text key={i} style={[styles.line, styles.unrest]}>
          {c.settlements} settlement{c.settlements === 1 ? '' : 's'} may split off at the latest in {c.latestIn} year
          {c.latestIn === 1 ? '' : 's'}
          {c.overFaith ? ', over their faith' : ''}
        </Text>
      ))}
      {m.vassals.length > 0 && (
        <>
          <Text style={styles.section}>Vassals</Text>
          {m.vassals.map((v) => (
            <View key={v.civ} style={styles.termRow}>
              <Text style={styles.termLabel}>The {v.name}</Text>
              <Text style={styles.termValue}>tribute {round1(v.tribute)}</Text>
            </View>
          ))}
          <View style={styles.termRow}>
            <Text style={styles.termLabel}>Tribute received this year</Text>
            <Text style={styles.termValue}>{round1(m.tributeGot)}</Text>
          </View>
        </>
      )}
      <Text style={styles.note}>
        Every settlement of the {people} has a loyalty: reach of the capital and seats, satisfaction, faith, the ruler’s
        legitimacy and a garrison. Below {MANDATE.threshold} it turns restless. When the restless settlements outweigh
        half of the loyal core, a countdown of {MANDATE.countdownMin}–{MANDATE.countdownMin + MANDATE.countdownRoll} years
        begins; then they break away (a rebellion), become a vassal that pays {Math.round(MANDATE.tribute * 100)} % tribute,
        or make peace with their rulers. Decree of Grace buys time.
      </Text>
    </>
  );
}

function PanelHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <View style={styles.header}>
      <Text style={[styles.title, styles.headerText]}>{title}</Text>
      <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
        <Text style={styles.closeText}>✕</Text>
      </Pressable>
    </View>
  );
}

function TermRow({ term }: { term: Term }) {
  return (
    <View style={styles.termRow}>
      <Text style={styles.termLabel}>{term.label}</Text>
      <Text style={styles.termValue}>{signed(term.value, 1)}</Text>
    </View>
  );
}

const pct = (share: number) => `${Math.round(share * 100)} %`;
const round1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
const roman = (level: number) => (level >= 3 ? 'III' : level === 2 ? 'II' : 'I');
const signed = (v: number, digits: number) => {
  const text = Math.abs(v).toFixed(digits);
  return Number(text) === 0 ? `±${text}` : `${v < 0 ? '−' : '+'}${text}`;
};

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.sm,
    maxHeight: '60%',
    backgroundColor: colors.panel,
    borderRadius: 14,
    padding: spacing.md,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start' },
  headerText: { flex: 1 },
  title: { color: colors.panelText, fontSize: 20, fontWeight: '700' },
  subtitle: { color: colors.panelMuted, fontSize: 13, marginTop: 2 },
  close: { padding: spacing.xs },
  closeText: { color: colors.panelMuted, fontSize: 18 },
  scroll: { marginTop: spacing.sm },
  chips: { marginTop: spacing.sm, flexGrow: 0 },
  chipRow: { gap: spacing.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm, height: 32, borderRadius: 16, backgroundColor: colors.barTrack },
  chipActive: { borderWidth: 2, borderColor: colors.accent },
  chipText: { color: colors.panelText, fontSize: 13, fontWeight: '600' },
  block: { paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.barTrack },
  blockFocused: { backgroundColor: colors.barTrack, borderRadius: 8 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  swatchSmall: { width: 12, height: 12, borderRadius: 6 },
  name: { color: colors.panelText, fontSize: 16, fontWeight: '700' },
  tag: { color: colors.panelMuted, fontSize: 12 },
  tagYou: { color: colors.accent, fontWeight: '600' },
  tagRival: { color: GOD_TEXT, fontWeight: '600' },
  line: { color: colors.panelText, fontSize: 13, marginTop: 4 },
  muted: { color: colors.panelMuted, fontSize: 12, marginTop: 2 },
  tense: { color: TENSE_TEXT },
  unrest: { color: UNREST_TEXT },
  section: { color: colors.panelText, fontSize: 13, fontWeight: '700', marginTop: spacing.sm },
  trait: { paddingVertical: spacing.xs },
  item: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  about: { color: colors.panelMuted, fontSize: 12, fontWeight: '400' },
  godTag: { color: GOD_TEXT, fontSize: 11, fontWeight: '700' },
  status: { color: colors.panelMuted, fontSize: 12, marginTop: 2 },
  effect: { color: colors.panelText, fontSize: 12, paddingLeft: spacing.md, paddingVertical: 1 },
  termRow: { flexDirection: 'row', paddingLeft: spacing.md, paddingVertical: 1 },
  termLabel: { color: colors.panelMuted, fontSize: 12, flex: 1 },
  termValue: { color: colors.panelMuted, fontSize: 12, fontVariant: ['tabular-nums'] },
  note: { color: colors.panelMuted, fontSize: 11, marginTop: spacing.sm, fontStyle: 'italic' },
});
