# Requirement: Religion

Stand: **simuliert, freigegeben zur Umsetzung (Schritt 2)**; **Abschnitt 18 und Idol Breakers (Nr. 39) simuliert und eingefroren (18.7)**; zuvor **neu: Abschnitt 18 „Schrein und Tempel“ und Eigenschaft Nr. 39 „Idol Breakers“ (Pool jetzt 39, 24 Ausschlusspaare; Regeln vom Nutzer entschieden, Zahlen Startwerte, Simulation ausstehend; 4.2, 18.6)**; zuvor: simuliert, freigegeben zur Umsetzung (Schritt 2) (Ergebnisse: Abschnitt 17); zuvor: (Chronik-Regel 9 angepasst) simuliert, freigegeben zur Umsetzung (Schritt 1); **Erweiterung „38 Eigenschaften, mehr Plätze, Stapeln der Fähigkeiten“ (Abschnitte 4.1–4.3, 8, 10–12): in Schritt 2 simuliert und freigegeben, Zahlen siehe 17** (24 Welten, Kandidat „ab“). Alle Zahlen dieses Dokuments für Schritt 1 (Abschnitte 2–11) sind der eingefrorene Satz „ab“ (Ergebnisse: Abschnitt 16); Feinschliff nur noch in der Umsetzung mit `sim-analyst`. Abschnitt 8 (Gacha-Fähigkeiten 26–30) und Schritt 2 (Abschnitt 12, Rivalen-Götter: Regeln vom Nutzer entschieden, Zahlen Startwerte, Simulation ausstehend) bleiben Entwurf mit vorläufigen Zahlen; mit „Offen:“ markierte Punkte sind noch nicht entschieden. Grundregeln vom Nutzer entschieden: Religion als eigenes Objekt (höchstens 16, eine je Einwohner), Eigenschaften-Pool nach dem Muster der Anführer-Attribute, Ausbreitung, Spaltung und Verschmelzung auch für die Religion des Spielers, Tod, Spaltung beginnt in EINER Siedlung (6.1), Heresy über die Loyalität (Mandat, `Requirement Mandat.md`), Glaube im Vertrauen (6a), Heiliger Krieg (6b), Rivalen-Götter als Schritt 2. Ablauf: Design → Simulation (`sim-analyst`) → Umsetzung. Spieltexte sind Englisch („Faith“, „Faiths“, „Religion“, Namen der Eigenschaften).

**Erweiterung (Nutzer entschieden, Zahlen Startwerte, Simulation ausstehend):** (1) Pool **38 statt 24 Eigenschaften** in 10 Themen (neu: 25–32 je eine pro bisherigem Thema, Themen „Lore“ und „Guilds & Craft“ mit 33–38; 4.2, 4.3: 21 Ausschlusspaare). (2) Plätze: natürlich bis **7** (Religion 0 bis **9**), durch Fähigkeiten **ohne Maximum** (4.1). (3) Fähigkeiten **stapeln** (`Requirement Gacha.md` §7.1a), „Ersetzen statt Stapeln“ entfällt (8, 12.2). Die Abschnitte 14–16 beschreiben den eingefrorenen Satz „ab“ (24 Eigenschaften) und gelten für die Erweiterung als Ausgangsstand; die Zahlen des Satzes „ab“ bleiben, bis `sim-analyst` die Erweiterung gemessen hat.

Baut auf `Game Design Gott einer Zivilisation` (Abschnitte 5, 7, 8 und 9: Glaube, Gott, Rivalen, Spielende), `Requirement Anführer.md` (Hebelsatz, Attribute als Vorbild), `Requirement Gacha.md` (Faith, Pool, Gott-Schicht, Andacht §7.7), `Requirement Zufriedenheit.md`, `Requirement Diplomatie.md`, `Requirement Krieg.md`, `Requirement Kartenmodi.md` und `Requirement Speichern und Laden.md` auf.

## 1. Ziel

Heute ist Glaube ein Wert je Bewohner **an den Spieler-Gott** (`faith` 0..1, Gläubiger ab 0,5, `BELIEVER_FAITH`), ohne Inhalt: der Glaube macht nur Faith und das Spielende. Neu: Glaube ist der Glaube **an eine Religion**. Jede Religion ist ein eigenes Objekt mit **Eigenschaften** (Abschnitt 4), die wie die Attribute der Anführer **deutlich prägen**, wie ein Volk sich verhält (Krieg, Handel, Siedeln, Ordnung, Zufriedenheit, Ausbreitung). Religionen entstehen, wachsen, ändern ihre Eigenschaften, spalten sich, verschmelzen und sterben. Der Spieler ist der Gott **einer** Religion; er beeinflusst alle Religionen über neue Fähigkeiten (Abschnitt 8). In Schritt 2 bekommen Religionen ohne Spieler eigene Götter, die wie der Spieler Faith sammeln und Fähigkeiten einsetzen (Abschnitt 12).

Der Einfluss soll **spürbar** sein: zwei Völker mit gleicher Lage und verschiedener Religion verhalten sich verschieden, und eine Bekehrung oder Spaltung kann ein Volk kippen. Die Wirkung ist wie bei den Anführern stark gewollt, aber durch Deckel begrenzt (4.4).

## 2. Religion als Objekt

- **Höchstens 16 Religionen** zugleich (Index 0..15, `MAX_RELIGIONS`, vorläufig; Plätze toter Religionen werden wiederverwendet, wie `resetWarCiv` bei Völkern).
- **Eine Religion je Einwohner** (`religion`, `Uint8`, 255 = keine) plus der bestehende Glaubenswert `faith` (0..1) **an diese Religion**; Gläubiger = `faith ≥ 0,5`. Einwohner mit Glaube < 0,5 „schwanken“ (zählen nicht als Gläubige, behalten aber die Religion), unter 0,2 verlieren sie die Religion (255).
- **Religion 0 ist die Religion des Spielers** (sein Gott, Schritt 1 und 2). Sie ist keine Ausnahme der Regeln: sie kann Eigenschaften gewinnen und verlieren, sich spalten, verschmelzen (6) und hat Tod und Spielende wie bisher (Game Design Abschnitt 9: keine Gläubigen des Spieler-Gottes → Spielende; Tod der Religion: Abschnitt 7).
- Eine Religion hat: Name, Gründungsjahr, Gründervolk, Eigenschaften (4.1), Zähler der Gläubigen je Volk, Anspannung (6.1), Zustand (lebt/tot), Gott (Spieler, keiner, später Rivale).
- **Name (entschieden):** „Faith of the <Gründervolk>“ (bei Wiederholung römischer Zähler: „… II“), bis es eine Namensliste für Religionen gibt.
- **Gläubigenzählung:** je Religion und Volk (16 × 9 Zahlen), jährlich neu aus den Bewohnern (so oft wie `sim.believers` heute); der Faith-Zufluss des Spielers rechnet mit den Gläubigen von **Religion 0** (`Requirement Gacha.md` §2: 0,001 je Gläubigem und Tick).
- **Anbetung:** Ein Volk **folgt einer Religion** (`majorReligion`), sobald mindestens 55 % seiner Bevölkerung Gläubige dieser Religion sind, und verliert sie unter 45 % (Hysterese wie `Requirement Gacha.md` §7.7, jetzt für alle Religionen). Das ersetzt `worships(civ, god)`: Folgen, die an der Anbetung des Spielers hingen (Andacht des Anführers, Hebel `devotion`), hängen an „Volk folgt Religion 0“.

## 3. Entstehung

Eine Religion entsteht auf vier Wegen (Plätze vorausgesetzt, sonst entsteht nichts):

1. **Start:** Die Welt beginnt mit **Religion 0** (der Startstamm, 75–100 % Gläubige; Eigenschaften nach 4.5).
2. **Volksglaube:** Sind in einem Volk mit mindestens 100 Einwohnern **mindestens 30 %** der Bevölkerung ohne Religion oder schwankend, und das **5 Jahre in Folge**, gründet sich mit **5 % je Jahr** eine neue Religion: Alle ohne Religion und alle schwankenden Einwohner dieses Volks nehmen sie mit Glauben 0,6 an. Gründervolk = dieses Volk; Eigenschaften nach 4.5. (Zahlen vorläufig.)
3. **Spaltung** einer bestehenden Religion (Abschnitt 6.1).
4. **Fähigkeit** „Spark of a New Faith“ (Abschnitt 8).

**Entschieden (Nutzer):** Rebellenvölker gründen **keine** eigene Religion; der Glaube bleibt beim Aufstand unverändert (`Requirement Zufriedenheit.md`). Eine **Spaltung des Glaubens kann aber zu einer Rebellion führen** (Abschnitt 6.4, Heresy); die Rebellen behalten ihre Religion.

**Mindestgläubige bei Gründung (entschieden): 20**, für jeden Gründungsweg (sonst würde die Religion nach der Schonfrist sofort sterben, Abschnitt 7). Bei der Spaltung sichert das die Saat (≥ 40 Gläubige in der Siedlung × 50 %, 6.1); für Töchter gilt eine längere Schonfrist (7).

## 4. Eigenschaften (Traits)

Das Vorbild sind die 25 Attribute der Anführer (`Requirement Anführer.md` §4): ein **Pool**, aus dem jede Religion einige bekommt; jede Eigenschaft ändert Hebel; Ausschlusspaare; sie kommen aus Erlebtem oder Zufall; sie wachsen und gehen wieder.

### 4.1 Aufbau

| Regel | Startwert |
|---|---|
| Pool | **38 Eigenschaften** in 10 Themen: War, Fertility, Order, Mission, Openness, Asceticism, Ancestors, Sea & Wandering (je 4) sowie Lore und Guilds & Craft (je 3); die Nummern 1–24 sind der bisherige Satz, 25–38 neu. **Mit Nr. 39 „Idol Breakers“ (entschieden, 4.2) ist der Pool 39 und Lore hat 4** (die Zahlen „38“ der Slot-Arrays und Prüfungen gelten jetzt als 39) |
| Plätze | **2 bei Gründung, dann +1 je 20 Jahre Alter** (Alter 20: 3, 40: 4, 60: 5, 100: 7); natürlich **höchstens 7**, die Religion des Spielers (Religion 0) **höchstens 9** (Alter 140). **Über Fähigkeiten** (Blessed Doctrine, Spark of a New Faith, Sunder the Faith, Verschmelzung) gibt es **kein Maximum**: begrenzt nur durch die Größe des Pools (39) und die Ausschlusspaare (4.3). Die Slot-Arrays haben **je Religion 39 Plätze**, Größe = Pool (Eigenschafts-Id als Index) |
| Stufen | jede Eigenschaft hat eine **Stufe 1–3**: Stufe 1 wirkt zu **×0,5**, Stufe 2 zu **×1,0**, Stufe 3 zu **×1,5** der Abweichung vom Grundwert (additiv: Abweichung × Faktor; multiplikativ: Faktor^Stufenfaktor, wie Honed Mind, `Requirement Gacha.md` §7.8). Die Tabelle 4.2 nennt die Wirkung bei **Stufe 2** |
| Fortschritt | je Eigenschaft ein Fortschritt 0..100 zur nächsten Stufe (4.5) |
| Ausschlusspaare | 4.3: eine Religion bekommt nie zwei einander ausschließende Eigenschaften (auch nicht über Spaltung, Verschmelzung oder Gott) |
| Anzahl im Mittel | zu Beginn 2, im Alter von 60 Jahren 5, im Alter von 100 Jahren 7; Religionen sind also **verschieden, aber nie leer** |

### 4.2 Pool (39)

„Wirkung“ nennt die Hebel (`L.*`, `Requirement Anführer.md` §9) bei Stufe 2 und volle Anhängerschaft (4.4 skaliert mit dem Anteil im Volk). **R-Hebel** sind Hebel der Religion selbst (4.4, Abschnitt 5): `pull` (Anziehung auf Nachbarn), `carry` (Glaube, den Siedler, Händler und Soldaten mitnehmen), `hold` (Widerstand gegen Bekehrung und Vergessen), `devotion` (Andacht je Jahr), `suppress` (Druck auf Fremdgläubige), `merge` und `schism` (Faktoren der Chancen in 6).

| Nr. | Name | Thema | Wirkung (Stufe 2) | Kommt dazu durch (60 % Erlebtes, 4.5) | Schließt aus |
|---|---|---|---|---|---|
| 1 | Holy War | War | Kriegswurf +10 Punkte; Stärke ×1,10; Zufriedenheit −1 | Kriege (erklärt oder geführt), gewonnener Krieg, **Fremdglaube ≥ 20 % im Volk** (Nachbarn fremden Glaubens); Gründerkultur Warlike; Gründer-Attribut Warmonger | 2, 34 |
| 2 | Peacemakers | War | Kriegswurf ×0,6; Grenze öffnen schon 5 Vertrauen früher; Zufriedenheit +1 (Vertrauen nur über „Faith“, 6a) | Frieden (10 Jahre ohne Krieg); Gründer Pacifist | 1, 3, 25 |
| 3 | Martyrs' Creed | War | Schlachtverluste ×0,8; Aufgabe bei 30 % statt 40 %; Sold ×0,9; Kriegsmüdigkeit +2 | verlorener Krieg, belagerter Sitz; Gründer Stubborn | 2 |
| 4 | Fertility Rites | Fertility | Geburtenrate ×1,08; Zufriedenheit +1 | Frieden, neue Siedlungen; Gründerkultur Farming | 16 |
| 5 | Harvest Covenant | Fertility | Nahrungsernte ×1,08 (`L.food`) | Hunger/Not; Gründerkultur Farming | – |
| 6 | Hearth Blessing | Fertility | Wegkosten des Siedelns ×1,2; Zufriedenheit +2; Geburtenrate ×1,03 | Hunger/Not, Frieden; Gründer Homebody | 23 |
| 7 | Divine Mandate | Order | Rebellionsschwelle ×1,2; Einkommensprüfung +2,5 Punkte; Zufriedenheit −0,5 (Wirkung **halbiert**) | Aufstand im eigenen Reich; Gründer Tyrant/Iron Fist | – |
| 8 | Alms and Mercy | Order | Zufriedenheit +1,5; Sicherheitsabstand der Steuern +2,5 (Wirkung **halbiert**) | Hunger/Not, Frieden; Gründer Beloved/Generous | 9, 38 |
| 9 | Sacred Tithe | Order | Einkommensprüfung +5 Punkte; Zufriedenheit −1 (Wirkung **halbiert**); **Tempel (18) zählen für die Einkommensprüfung: +0,5 Punkte je Tempel, höchstens +2** | Handelserfolg, neue Gebäude; Gründer Tax Hawk | 8 |
| 10 | Missionary Zeal | Mission | `pull` ×1,5 (multipliziert sich mit dem `pull` der Tempel, 18), `carry` ×2; Kriegswurf +3 Punkte; **darf Heilige Kriege erklären** (6b) | neue Siedlungen, Handelserfolg, Pakt, gewonnener Krieg; Gründer Devout | 12 |
| 11 | Inquisition | Mission | `suppress` 0,03 (Abschnitt 5); Rebellionsschwelle ×1,2; Zoll auf Fremde ×1,5; Zufriedenheit −3 | Aufstand, Fremdglaube ≥ 20 % im Volk, Krieg; Gründer Iron Fist | 13, 15, 29 |
| 12 | Steadfast Flock | Mission | `hold` ×1,6; Grenze schließen 5 Vertrauen früher; Zufriedenheit +1 | Bedrängnis (Gläubige an andere Religionen verloren, verfolgt, erobert); Gründer Xenophobe | 10, 13, 28 |
| 13 | Open Gates | Openness | Grenze öffnen 5 Vertrauen früher; `hold` ×0,8; Fremdglaube wird nicht unterdrückt; Zufriedenheit +1 (Vertrauen nur über „Faith“, 6a) | Handelserfolg, Pakt, Frieden; Gründer Silver Tongue | 11, 12, 35 |
| 14 | Pilgrim Roads | Openness | Händlerlast ×1,15, Fahrtweite ×1,15, Menge eines Handelsabkommens ×1,2; `carry` ×1,5 | Handelserfolg; Gründer Merchant Prince | – |
| 15 | Syncretic Spirit | Openness | `merge` ×3, `schism` ×0,5; Zufriedenheit +1 (Vertrauen nur über „Faith“, 6a) | Fremdglaube ≥ 20 % im Volk, durchgeführte Verschmelzung | 11 |
| 16 | Ascetic Vows | Asceticism | Unterhalt aller Gebäude ×0,85; Reserve ×1,5; Geburtenrate ×0,95; `devotion` +0,01; Zufriedenheit −1; **Schrein/Tempel (18): nur Schreine, nie Tempel; der Unterhaltsfaktor ×0,85 gilt auch für Schreine** | Hunger/Not; Gründer Frugal | 4, 17, 26 |
| 17 | Temple Splendor | Asceticism | Zufriedenheit +3; Unterhalt ×1,1; Hauptstadt zuerst ausbauen; `devotion` +0,01; **Schrein und Tempel (18): die Hauptstadt baut zuerst Schrein, dann Tempel; Tempel-Baukosten −15 % (Stufe 2) / −30 % (Stufe 3)** | Handelserfolg, Stadtstufe der Hauptstadt steigt; Gründer Builder | 16, 30 |
| 18 | Stoic Endurance | Asceticism | Kriegsmüdigkeit +3; Erschöpfung +3 Jahre; Rebellionsschwelle ×1,2 | Hunger/Not, verlorener Krieg | – |
| 19 | Ancestor Veneration | Ancestors | `hold` ×1,3; Erbe eines Attributs 50 → 80 % (Anführer, Nachfolge); Zufriedenheit +2 | Herrscherwechsel, Frieden | – |
| 20 | Spirit Guardians | Ancestors | Verteidigungsbonus im eigenen Land +20 %; Stärke +5 %; Zufriedenheit +1 | belagerter Sitz, Schlacht im eigenen Land | – |
| 21 | Ancestral Wisdom | Ancestors | Baukosten ×0,95, Bauzeit ×0,95 (Wirkung **halbiert**) | Herrscherwechsel, Frieden (die Regel „Religion älter als 40 Jahre zählt als Ereignis“ ist **entfernt**) | – |
| 22 | Sea Gods | Sea & Wandering | Fahrtweite ×1,15; Händlerverluste ×0,7 | Handelserfolg über Häfen; Gründerkultur Seafaring | – |
| 23 | Wayfarers' Faith | Sea & Wandering | Überlast-Faktor des Siedelns 1,0 → 0,97, Wegkosten ×0,85; `carry` ×1,5; Zufriedenheit −1 | neue Siedlungen; Gründerkultur Wandering; Gründer Pioneer | 6 |
| 24 | Omen Readers | Sea & Wandering | bei Katastrophe (Feuer, Dürre, Überflutung, Hunger) auf den Hexfeldern der Gläubigen: Glaube +0,05 statt Verlust; Doubt wirkt nur halb; Zufriedenheit +2 | Katastrophen, Eingriffe des Gottes auf das Land der Gläubigen | – |
| 25 | Crusader Banners | War | Stärke ×1,05 in fremdem Land; `carry` ×1,3 über Soldaten; Kriegsmüdigkeit +1 | Kriege (erklärt oder geführt), gewonnener Krieg | 2 |
| 26 | First Fruits | Fertility | Nahrungsernte ×1,04; Reserve ×1,2 | Hunger/Not, Frieden | 16 |
| 27 | Law of the Land | Order | Rebellionsschwelle ×1,1; Zufriedenheit +1; Heresy-Loyalitätsanteil („Glaube“, 6.4) ×0,8 | Aufstand im eigenen Reich, Herrscherwechsel | 30 |
| 28 | Wandering Prophets | Mission | `carry` ×1,6, `pull` ×1,2 (multipliziert sich mit dem `pull` der Tempel, 18); Wegkosten des Siedelns ×0,9 | neue Siedlungen, Handelserfolg | 12 |
| 29 | Interfaith Councils | Openness | Pakt-Chance höher, Grenze öffnen 5 Vertrauen früher; `merge` ×1,5 | Pakt, Handelserfolg | 11 |
| 30 | Hermit Monks | Asceticism | `devotion` +0,02; Unterhalt aller Gebäude ×0,92; Zufriedenheit −0,5; **Schrein/Tempel (18): nur Schreine, nie Tempel; der Unterhaltsfaktor ×0,92 gilt auch für Schreine** | Hunger/Not | 17, 27 |
| 31 | Hall of Elders | Ancestors | Rebellionsschwelle ×1,05; `hold` ×1,15; Loyalität +1 bei Herrscherwechsel | Herrscherwechsel, Frieden | – |
| 32 | Tide Priests | Sea & Wandering | Fahrtweite ×1,1; Verteidigung an Küsten +10 %; Katastrophenschaden ×0,8 | Handelserfolg über Häfen, Katastrophen | – |
| 33 | Scribes' Order | Lore | Bauzeit ×0,9 (Wirkung **halbiert**); Menge eines Handelsabkommens ×1,1 (**halbiert**); `devotion` +0,01 | Handelserfolg, Herrscherwechsel | 35 |
| 34 | Oracle's Counsel | Lore | Kriegswurf ×0,9; Doubt wirkt nur halb; Zufriedenheit +1 | Katastrophen, Frieden | 1 |
| 35 | Forbidden Knowledge | Lore | `hold` ×1,3, `schism` ×1,3; Baukosten ×0,92; Zufriedenheit −1 | Bedrängnis (Pressure), Hunger/Not | 33, 13 |
| 36 | Guild Blessing | Guilds & Craft | Händlerlast ×1,1; Zoll auf Fremde ×0,9; Handelswert +3 % | Handelserfolg | 38 |
| 37 | Artisans' Patron | Guilds & Craft | Baukosten ×0,92; Unterhalt ×1,05; Zufriedenheit +1 | Handelserfolg, neue Gebäude | – |
| 38 | Miser's Faith | Guilds & Craft | Einkommensprüfung +3 Punkte; Sold ×0,9; Zufriedenheit −1 | Handelserfolg, Hunger/Not | 36, 8 |
| 39 | Idol Breakers (18.6; **eingefroren**) | Lore | Zerstört Schreine und Tempel **anderer** Religionen im Land von Völkern mit ≥ 50 % Anhängern (**ohne Ruine**: das Gebäude verschwindet, der Platz ist wieder frei): je Jahr und Gebäude **20 % / 40 % / 60 %** (Stufe 1/2/3), Tempel halb so oft, im Jahr der Eroberung ×3; baut selbst **keine Tempel**, Schreine ja; `devotion` +0,01 („der Glaube hält fester“); Zufriedenheit +1 (Eiferer); **Los-Gewicht 4 bei der Ziehung (4.5)** | **Jeder Krieg** des Volks, Fremdglaube ≥ 20 % im Volk, gewonnener Krieg; Gründer Iron Fist/Xenophobe | 13, 17, 29 |

**Handels- und Baueffekte halbiert (`tradeScale` 0,5, entschieden):** Die Abweichungen der Hebel Händlerlast, Fahrtweite, Menge eines Handelsabkommens, Händlerverluste, Zoll auf Fremde, Baukosten und Bauzeit (Pilgrim Roads, Sea Gods, Inquisition, Ancestral Wisdom, Temple Splendor, Tide Priests, Scribes' Order, Guild Blessing, Artisans' Patron usw.; bei Scribes' Order zusätzlich die genannte Halbierung) werden in der Hebelschicht „Glaube“ zusätzlich mit 0,5 multipliziert. Die Tabelle nennt die Werte vor dieser Skalierung; bei Ancestral Wisdom wirken beide Halbierungen (die Tabellenwerte und `tradeScale`). **Heresy ist kein Zufriedenheitsteil mehr**, er geht nur in die Loyalität (Mandat); „Creed“ bleibt.

Anmerkung: Die Wirkungen sind absichtlich **groß genug, um im Panel und im Verhalten sichtbar zu sein** (Kriegswurf 10 → 20 %, Geburtenrate ±8 %). Der Satz ist in Runde „ab“ simuliert (Abschnitt 16); die Zufriedenheitswerte sind der Teilwert „Creed“ (4.4).

### 4.3 Ausschlusspaare (24)

1/2, 2/3, 4/16, 6/23, 8/9, 10/12, 11/13, 11/15, 12/13, 16/17 (bisher) und **11 neue**: 2/25, 12/28, 16/26, 11/29, 17/30, 27/30, 33/35, 13/35, 1/34, 36/38, 8/38. Nr. 39 bringt **3 weitere Paare (39/13, 39/17, 39/29)**, zusammen 24. Zusätzlich gilt für Gründung und Spaltung: die Eigenschaft einer Religion passt nie zu ihrer Gegenseite aus dem Gründer-Attribut (kein Holy War für einen Pacifist-Gründer).

### 4.4 Wirkung auf Völker (Hebel, Anteil, Deckel)

- **Anhängeranteil:** Für Volk *c* und Religion *r* ist `share(c, r)` = Gläubige von *r* in *c* geteilt durch die Bevölkerung von *c* (0..1). Eine Eigenschaft wirkt im Volk **mit diesem Anteil**: additive Hebel: Σ über Religionen `share × Abweichung`; multiplikative Hebel: Π `Faktor^share`. Ein Volk mit 30 % Holy War und 60 % Peacemakers bekommt also eine Mischung (und wird innerlich uneins: Zufriedenheit, 5).
- **Hebelsatz „Glaube“** (`faithLev`, Volk × Hebel, neutral 0 bzw. 1 wie `LEVERS`): eine **dritte Schicht** neben Anführer und Gott; `combineLevers` (`leaders.ts`) kombiniert sie (additiv addiert, multiplikativ multipliziert). Neu berechnet **jährlich** (nach der Gläubigenzählung) und bei jeder Änderung einer Eigenschaft, nie in der Entscheidung selbst.
- **Deckel:** Die harten Deckel aus `Requirement Anführer.md` §3 gelten auf dem **kombinierten** Satz (Kriegswurf höchstens 40 %, 2×-Schwelle nie unter 1,2×, „erklärt nie selbst Krieg“ schlägt jede Erhöhung). Die Zufriedenheitswirkung aller Religionen eines Volks bildet einen **eigenen Teilwert „Creed“** (`Requirement Zufriedenheit.md`, neben „Leader“ und „Divine“) mit **Grenze ±8** (entschieden; Wirkung **linear mit dem Anhängeranteil**, Simulation prüft), unabhängig von den ±8 des Anführers und den ±15 von „Divine“.
- **R-Hebel** wirken nicht auf Völker, sondern auf die Religion selbst (Ausbreitung, Spaltung): Grundwert 1 (`pull`, `carry`, `hold`, `merge`, `schism`) bzw. 0 (`devotion`, `suppress`); je Religion aus Stufen berechnet.
- **Andacht:** Der bisherige Andacht-Summand (0,02 × Kultur „Devout“ plus Hebel `devotion` des Anführers, nur für Anhänger des Spieler-Gottes) gilt jetzt für **die Anhänger jeder Religion in einem Volk, das ihr folgt**, plus `devotion` der Religion; Vergessen −0,005 gilt für Einwohner einer Religion, der das Volk nicht folgt (`Requirement Gacha.md` §7.7).

### 4.5 Entstehen und Wachsen der Eigenschaften

**Bei Gründung (2 Eigenschaften):**
- **1. Eigenschaft:** 50 % aus dem **Attribut des Anführers** des Gründervolks (Spalte „Gründer“ in 4.2; hat er keins, gilt die Kultur), sonst aus der **stärksten Kultur** des Gründervolks (`culture`: Warlike → War, Seafaring → Sea & Wandering, Farming → Fertility, Wandering → Sea & Wandering, Devout → Mission oder Asceticism), eine zufällige Eigenschaft des Themas. **Los-Gewicht:** jede Eigenschaft hat 1 Los, **Idol Breakers 4** (gilt für alle Ziehungen, auch Zufall unter allen).
- **2. Eigenschaft:** zu 60 % aus den **Ereignissen des Gründervolks** der letzten 10 Jahre (Ereignisart mit den meisten Ereignissen, Spalte „Kommt dazu durch“), sonst Zufall unter allen. Ausgeschlossene und vorhandene werden nie gezogen.
- Die erste Eigenschaft startet auf **Stufe 2**, die zweite auf **Stufe 1**.
- **Religion 0 (Start):** wie oben mit dem Startvolk (ohne Ereignisse: Zufall).
- **Gespaltene Religion:** erbt die Eigenschaften der Mutter (6.1).

**Erlebtes (Ereignisse je Religion):** Gezählt werden Ereignisse in Völkern, in denen die Religion mindestens 25 % Anteil hat: **War** (Krieg erklärt oder gegen das Volk erklärt), **WarWon**, **WarLost** (Krieg verloren, Sitz belagert, Bezirk verloren), **Uprising**, **Hardship** (Hunger, Zufriedenheit < 0), **Trade** (neues Handels-/Freihandelsabkommen, Hafen), **Pact**, **Settled** (neue Siedlung, ab 2 im Jahr), **Peace** (10 Jahre ohne Krieg), **Disaster** (Feuer, Dürre, Überflutung, Eingriffe des Gottes auf das Land), **Foreign** (Fremdglaube ≥ 20 % im Volk), **Pressure** (≥ 5 % der Gläubigen im Jahr an andere Religionen verloren, verfolgt oder erobert), **Succession** (Herrscherwechsel). Das entspricht den Ereignisarten der Anführer (`Ev`, `Requirement Anführer.md` §4 „Erlebtes“).

**Wachsen (jährlich je Eigenschaft):**
- Jedes Ereignis aus der Spalte „Kommt dazu durch“ gibt **+10 Fortschritt** (höchstens +25 je Jahr).
- Jedes Jahr ohne ein solches Ereignis **−0,5** (Eigenschaften müssen genährt werden; vorher −2); ein **Gegenereignis** gibt **−4** (vorher −8): Holy War: Peace; Peacemakers: War als Angreifer; Martyrs' Creed: Peace; Fertility Rites, Harvest Covenant: Hunger/Not; Divine Mandate: kein Aufstand seit 20 Jahren; Open Gates: Pressure; Missionary Zeal: Pressure; Sacred Tithe: Hunger/Not; Temple Splendor: Hunger/Not; Idol Breakers: Pakt (18.6).
- Fortschritt ≥ 100: **Stufe +1** (höchstens 3), Fortschritt 40. Fortschritt < 0: **Stufe −1**, Fortschritt 60; auf Stufe 1 fällt die Eigenschaft **weg** (der Platz wird frei).

**Neue Eigenschaften (alle 10 Jahre je Religion, eigene Uhr):**
- Ist ein Platz frei (Plätze nach Alter, 4.1): Ziehung zu **60 % aus Erlebtem** der letzten 10 Jahre (Ereignisart mit den meisten Ereignissen, Gleichstand: die jüngste; Eigenschaft gleichverteilt aus deren Liste), zu 40 % Zufall unter allen. Ausschlüsse und vorhandene nie. Neue Eigenschaften starten auf Stufe 1, **Fortschritt 50** (Schritt 2; Schritt 1: 60; vorher 0: ein einziges stilles Jahr löschte sie sofort).
- Ist kein Platz frei: Hat eine Ereignisart **≥ 10 Ereignisse in 10 Jahren** und die Religion kein Thema dazu, ersetzt die neue Eigenschaft mit **50 %** die schwächste der Stufe 1 (mit dem geringsten Fortschritt). Sonst nichts.
- **Mehrere Völker:** Ein Ereignis wird jeder Religion mit ≥ 25 % Anteil im betroffenen Volk gutgeschrieben, so dass Religionen **verschiedene Geschichten** haben (eine Religion im Kriegsvolk wird kriegerisch, dieselbe im Handelsvolk handelsfreundlich). Das erzeugt auch Spannung für die Spaltung (6.1).
- **Chronik:** „… gains <Eigenschaft>“, „… loses <Eigenschaft>“ stille Einträge (kein Dialog), ein Eingriff des Gottes mit „by the god“.

## 5. Ausbreitung, Bekehrung, Unterdrückung

Heute folgt der Glaube den Nachbarn (`pull` = (Nachbarglaube − eigener Glaube) × 0,1 je Jahr, `simulation.ts`). Neu je Hexfeld: der örtliche Druck der Religionen.

- **Druck:** Für Einwohner *i* auf Hexfeld *h* ist der Druck der Religion *r*: `Anteil von r auf h und den 6 Nachbarn × pull(r)`. Der Glaube des Einwohners an seine Religion folgt dem örtlichen Anteil seiner Religion (wie bisher mit 0,1 je Jahr), gebremst durch `hold` seiner Religion (Druck ÷ `hold`).
- **Bekehrung:** Schwankende und religionslose Einwohner (Glaube < 0,5 bzw. 255) nehmen die Religion mit dem höchsten Druck an (Glaube 0,5, wenn der Druck ≥ 0,2 ist; sonst bleiben sie ohne). Gläubige einer anderen Religion wechseln nur, wenn ihr Glaube durch Vergessen/Druck unter 0,2 fiel (dann religionslos, dann wie oben). Ein Wechsel ist also ein Weg über das Schwanken, nie ein Sprung.
- **Mission (Missionary Zeal, Pilgrim Roads, Wayfarers' Faith):** `pull` und `carry` der Religion. `carry` ist der Anteil des Glaubens, den **Siedler, Händler und Soldaten** am Zielort setzen: die Abwanderer behalten ihre Religion (`Requirement Diplomatie.md`: „der Glaube der Abwanderer bleibt unverändert“); Händler und heimkehrende Soldaten geben ihren Glauben mit `carry` auf das Hexfeld (Druck + 0,05 × `carry` je Besuch; vorläufig).
- **Standhaftigkeit (Steadfast Flock, Ancestor Veneration, Open Gates senkt):** `hold` der Religion.
- **Unterdrückung (Inquisition):** In einem Volk, das einer Religion mit `suppress` folgt (≥ 55 %), verlieren Einwohner anderer Religionen zusätzlich `suppress` Glauben je Jahr (0,03 bei Stufe 2); sie wechseln über das Schwanken zur herrschenden Religion. Folge über die Hebel: Zufriedenheit −3 und Rebellionsschwelle ×1,2 (Tabelle 4.2). Open Gates schließt es aus.
- **Zwischen Völkern:** Wirkt nur über Nachbarhexfelder, Siedler, Händler und Soldaten, nicht über Entfernung. Eine Eroberung (Krieg) ändert die Religion der Bewohner nicht sofort; die Bezirke des Siegers geben örtlichen Druck.
- **Ansteckung der Tochterreligion** zwischen Nachbarsiedlungen (κ ≈ 0,10, Missionary Zeal ×1,5, Inquisition/Open Gates heilen): siehe 6.4.
- Alle Zahlen Startwerte. **Jährliche** Rechnung im Schritt des Volks; je Einwohner nur wenige Operationen (nach dem Muster des bestehenden Glaubensschritts).

## 6. Spaltung und Verschmelzung

Gilt für **alle** Religionen, auch für die des Spielers.

### 6.1 Spaltung (Schisma)

- **Anspannung** je Religion (0..100, Anzeige „Calm / Uneasy / Tense“): wächst durch Gläubige in **Völkern, die miteinander im Krieg** sind (+5 je Jahr je Kriegspaar), durch Gläubige in Völkern, die **sich durch Aufstand abspalteten** (+10 einmal), durch **verschiedene Geschichten** (Ereignisse der Völker laufen auseinander: +2 je Jahr je Eigenschaft, die in einem Volk Stufe ≥ 2 hat und in dem anderen fehlt), durch Größe (+1 je Jahr ab 4 Völkern); sinkt −3 je Jahr sonst. Syncretic Spirit `schism` ×0,5, Steadfast Flock ×0,7, Inquisition ×0,7, Ancestor Veneration ×0,8.
- **Chance je Jahr:** `0,5 % + 1 Punkt je 10 Anspannung über 40`, × `schism`, höchstens 15 %. Nur Religionen mit **mindestens 2 Völkern** (je ≥ 20 Gläubige; so schon im Entwurf, im Prototyp unverändert übernommen) und **nur, wenn ein Platz (16) frei ist**.
- **Ablauf (entschieden, Nutzer: die Spaltung beginnt in EINER Siedlung):** Es wird **keine ganze Volksgruppe** mehr bekehrt. Bei der Auslösung (Chance oben) entsteht die **Tochterreligion in einer einzigen Siedlung** und breitet sich von dort aus (6.1a).
  - **Ort (freigegeben, Satz „ab“):** Zufallswahl unter allen Siedlungen mit **≥ 40 Gläubigen der Mutterreligion**, **ohne die Hauptstädte** (Sitze der Reiche; sie bleiben die Anker der Mutter), gewichtet mit `w = min(3; Gläubige/40) × (1 + min(2; Entfernung zur Hauptstadt in Hexfeldern/6) + 1 [Nachbarsiedlung eines fremden Volks im Umkreis von 8 Hexfeldern oder Grenzsiedlung] + 1 [Loyalität < 50 oder ehemals abgespalten/erobert])`. Ferne, fremdberührte, unruhige Siedlungen sind also die Brutstätten; es gibt keinen Sonderfall für Kriegsvölker (sie fallen über Entfernung und Unruhe ohnehin auf). Gründervolk = Volk dieser Siedlung.
  - **Geburt:** Eigenschaften wie bisher: die der Mutter, **eine wird getauscht** (die schwächste fällt weg; eine neue nach der Ziehung 4.5 aus den Ereignissen **dieses Volks**, Stufe 1), die übrigen behalten Stufen. Gründungsjahr = heute, `parent` = Mutter. Die Tochter hat keinen Gott (6.3).
  - **Saat:** Von den Gläubigen der Mutter in der Siedlung (Siedlungsfeld und die 6 Nachbarfelder) wechseln **50 %** zur Tochter (Glaube 0,6; zuerst die mit dem niedrigsten Glauben, dann Felder um das Zentrum). Das ergibt bei ≥ 40 Gläubigen **mindestens 20 Gläubige**: die Mindestzahl bei Gründung (3) bleibt unverändert **20**.
  - **Anspannung** der Mutter sinkt nach der Spaltung um **30** (Startwert).
  - **Grenze für gleichzeitige Tochterreligionen:** höchstens **2** junge (jünger als 30 Jahre, noch nicht „gesiegt“, 6.1b; freigegeben) Töchter je Mutter zugleich, damit der 16er-Deckel nicht flutet; zusätzlich gilt wie bisher: **nur bei freiem Platz** (16). Ist keiner frei, bleibt die Anspannung hoch (keine Spaltung). Weil Töchter nun oft sterben (6.1b), wird der Deckel seltener zum Engpass.
  - **Verschmelzungssperre:** Mutter und Tochter verschmelzen **30 Jahre lang nicht von selbst** (6.2); „Covenant of One“ geht weiterhin.
  - **Chronik:** „A heresy arises in a settlement of the <Volk>: the <Name>.“ (Siedlungen haben keine Namen; wichtig mit Dialog nur, wenn die Mutter einen Gott hat, Regel in 9; sonst still); Name der Tochter wie 2.
- Die Fähigkeit „Sunder the Faith“ (Abschnitt 8) sät **sofort eine Tochter in der gewählten Siedlung** (Ort fest statt Zufall; Mindestzahl **20** Gläubige der Religion in der Siedlung statt 40; Saat 50 %; sonst Ablauf wie oben).

### 6.1a Ausbreitung der Tochterreligion (Heresy, Ansteckung)

Der **Anteil der Tochterreligion** je Siedlung (`d`) wird jährlich so fortgeschrieben (Regel für die Simulation, Startwerte; die Einwohner wechseln über das Schwanken wie 5, der Siedlungsanteil ist die Rechengröße):

- **Ansteckung:** `d += κ × min(1; Quellen / 2) × pull(Tochter) / hold(herrschende Religion der Siedlung) × max(0; Mittel(d der Nachbarsiedlungen) − d)`, **κ = 0,10**; `Quellen` = Zahl der Nachbarsiedlungen im Umkreis mit Anteil ≥ 10 % (eine einzelne Quelle wirkt also nur halb, ab 2 Quellen voll). Nachbarsiedlungen: die Siedlungen im Umkreis von **8 Hexfeldern** (Auslegung; dazu `carry` über Siedler, Händler, Soldaten, 5), **auch über Reichsgrenzen**. Die Ansteckung wirkt nur **in** die Siedlung hinein (kein Rückfluss durch Mittelwertbildung, sonst verdünnt sich die Saat und die Tochter stirbt allein durch Verdünnung); ein Anteil ≥ 10 % einer Siedlung zählt als Ansteckungsquelle (Satz „ab“, Kasten unten). **Missionary Zeal ×1,5** (`pull`).
- **Junge Töchter (Satz „ab“):** Während der **15 Schonjahre** (6.1b) **verblasst der Glaube ihrer Gläubigen nicht** (kein Vergessen −0,005), und solange die Tochter **jung** ist (jünger als 30 Jahre, noch nicht „gesiegt“) hat sie **`hold` ×2** (sie ist schwer zurückzubekehren). Danach gelten die normalen Regeln.
- **Bremse/Heilung:** `hold` (Steadfast Flock, Ancestor Veneration) verlangsamt; **Inquisition**: in einem Reich, dessen Staatsreligion `suppress` hat, `d −= suppress` je Jahr (5; Stufe 2: 0,03); **Open Gates** ×0,5 auf die Ansteckung **der Gegenseite** (Tochter und Mutter haben es: heilt bzw. bremst); Anteile unter **5 %** verlöschen in der Siedlung (bei jungen Töchtern gilt das Verblassen-Verbot oben nur für den Einzelglauben, nicht für diese Schwelle) (die Einwohner gehen über das Schwanken zurück zur herrschenden Religion).
- **Reaktion des Mutterreichs:** Inquisition (`suppress`, s. o.), **Divine Mandate** (Schwelle `L.rebel` ×1,2: die Siedlungen bleiben länger loyal), sonst keine eigene Aktion; ein Krieg gegen die Rebellen ist nur der normale Rebellenkrieg (Mandat §6).
- **Folge:** Das Gefälle „Glaube“ (6.4) senkt die Loyalität in jeder Siedlung mit Tochteranteil; hier setzen Blöcke, Countdown und Ausgang an (Mandat §4–§6).

### 6.1b Wie die Tochter endet

- **Besiegt:** (a) **stirbt** nach 7 (< 20 Gläubige oder die 0,5 %-Weltregel; **Anpassung für Töchter:** Schonfrist **15 statt 5 Jahre**, und **in den ersten 40 Jahren zählt nur „< 20 Gläubige“**, nicht die 0,5 %-Weltregel, weil eine Ein-Siedlungs-Saat fast immer unter 0,5 % der Welt liegt); (b) **zurückbekehrt/unterdrückt** (Inquisition, Open Gates, Prophet's Light der Mutter: alle Anteile unter 5 %, dann stirbt sie wie (a)); (c) **verschmolzen** (6.2 nach der Sperre, oder Covenant of One).
- **Gesiegt:** Die Tochter ist **Staatsreligion** eines Reichs, sobald dessen **Anführer sie annimmt**: bei der **Nachfolge** (der Erbe zieht seinen Glauben nach den Anteilen der Tochter in Hauptstadt und Reich, `Requirement Anführer.md` §6a, Mandat §8) oder in der Amtszeit über ein Attribut (Opportunist, Weak Hand). Ein Reich, das die Tochter anfangs nur an der Peripherie hat, kippt also erst, wenn sie bis zur Hauptstadt stark genug ist, um einen Thronwechsel zu gewinnen; die Mutterreligion wird dann zur Abweichung. Oder sie siegt über die **Rebellion**: der Block mit Tochtermehrheit wird **unabhängig** (eigenes Volk, erster Anführer zieht den Glauben nach Mehrheit der Hauptstadt) oder **Vasall** (Autonomie, Mandat §6/§7); bei **Versöhnung** bleibt die Tochter in der Siedlung, **keine Rückbekehrung** (Entscheidung Nutzer), bis die Heilung (6.1a) sie zurückdrängt. „Gesiegt“ beendet die Obergrenze der jungen Töchter (6.1) und die Sonderregeln der Schonfrist.
- **Chronik:** Verlöschen („The <Tochter> heresy fades“) und Sieg wichtig nur bei einer Religion mit Gott (Regel in 9), sonst still; Sieg („<Tochter> becomes the faith of <Volk>“, „Rebellion over faith“ wie 6.4).

### 6.2 Verschmelzung (Synkretismus)

- Zwei Religionen verschmelzen, wenn sie in **mindestens einem Volk beide ≥ 25 % Anteil** haben, das **10 Jahre in Folge**; Chance **3 % je Jahr**, × `merge` beider (Syncretic Spirit ×3; Inquisition und Steadfast Flock blockieren: ×0). Nur zwischen Religionen, deren Völker nicht im Krieg miteinander sind. **Mutter und Tochter** verschmelzen nach einer Spaltung 30 Jahre lang nicht von selbst (6.1).
- **Ergebnis:** Die **größere** (nach Gläubigen) bleibt bestehen, ihr Gott bleibt Gott (Schritt 2: der Gott der kleineren **stirbt**, seine Ladungen sind verloren, Abschnitt 7); alle Einwohner der kleineren wechseln mit ihrem Glauben. Eigenschaften: die der größeren plus **eine** der kleineren (Ziehung 4.5, ohne Ausschlüsse; Stufe 1; ist kein Platz frei, entfällt sie). Chronik: wichtig nur, wenn eine der beiden Religionen einen Gott hat (Regel in 9), sonst still.
- Die Fähigkeit „Covenant of One“ (Abschnitt 8) verschmilzt zwei gewählte Religionen sofort (Ausschlüsse der Voraussetzungen entfallen).

### 6.3 Spaltung und Verschmelzung der Religion des Spielers

- **Spaltung der Religion 0:** Die **neue Religion hat den Spieler nicht als Gott**: Sie ist eine Religion ohne Gott (Schritt 1) bzw. mit der Chance auf einen Rivalen-Gott (Schritt 2, Abschnitt 12). Die Tochter entsteht in **einer** Siedlung (6.1); der Spieler **verliert Gläubige nur in dem Maß, wie sie sich ausbreitet** (6.1a), für Faith und für die Siegbedingung (Game Design Abschnitt 9: der Spieler-Gott stirbt nur, wenn Religion 0 keine Gläubigen mehr hat; ein Rest bleibt, sonst Spielende). Sein Faith-Zufluss sinkt entsprechend.
- Die Spaltung wird **angekündigt**: Anspannung „Tense“ (ab 70) erscheint im Faiths-Panel in der Religion 0 und als stiller Chronik-Eintrag („Unrest in your faith“), so dass der Spieler gegensteuern kann (Frieden zwischen den Völkern, Fähigkeiten wie Prophet's Light, Covenant of One, ein Eigenschafts-Eingriff). Die Spaltung selbst ist ein wichtiger Eintrag mit Dialog („A heresy arises in a settlement of the <Volk>: the <Name>.“); **danach hat der Spieler Zeit zu reagieren**: Prophet's Light auf die Siedlungen der Tochter, Covenant of One auf Mutter und Tochter, Frieden. Die Regeln 6.1–6.1b gelten unverändert für Religion 0; die Faith-Karte (9) zeigt die Ausbreitung.
- **Verschmelzung der Religion 0:** Verschmilzt sie mit einer anderen, **bleibt Religion 0 immer bestehen** (auch wenn die andere größer ist): deren Gläubige werden Gläubige des Spielers, und deren Eigenschaft kommt dazu (6.2). Der Spieler gewinnt damit Faith.
- **Entschieden (Nutzer):** Der Spieler kann eine Spaltung seiner Religion **nur über Fähigkeiten** verhindern oder zurücknehmen (Covenant of One auf die abgespaltene Religion, Prophet's Light, Eigenschafts-Eingriffe); keine eigene Spielregel.

### 6.4 Ketzerei und Rebellion über den Glauben (Heresy)

Entschieden (Nutzer): eine Spaltung kann zu einer Rebellion führen, **ohne eigenen Rebellionsmechanismus**: Der Glaube wirkt als Teil der **Loyalität** der Siedlung (`Requirement Mandat.md` §2, §8). Gilt auch für die Spaltung der Religion des Spielers und für Spaltungen durch „Sunder the Faith“. **Ersetzt** den Teilwert „Heresy“ in der Zufriedenheit (relativ −15 bzw. −6 über 30 Jahre) **und** die ×0,1-Stärkeregel der Simulation: Beides entfällt (Entscheidung Nutzer); Heresy ist **kein Zufriedenheitsteil** mehr, sondern nur Teil „Glaube“ der Loyalität (Mandat).

- **Staatsreligion** = der **Glaube des Anführers** (Entscheidung Nutzer; Anführer §6a, Mandat §8; vorher größter Anteil im Reich). **Abweichung** einer Siedlung = Anteil ihrer Einwohner mit einer anderen Religion; Loyalitätsteil **„Glaube“ = −45 × Abweichung** (Gewicht vorher 30; Gefälle: `0,7 × eigener Anteil + 0,3 × Mittel der Nachbarsiedlungen im Umkreis von 3 Hexfeldern`; Deckel **−50**, vorher −35). Er gilt in **jeder Siedlung, deren Einwohner eine fremde Religion tragen**, wem sie auch gehört, wirkt also vor allem dort, wo sich die Tochterreligion ausbreitet (Mutterland und Nachbarvölker), vor allem dort, wo sich die Tochter ausbreitet, auch in der Heimatsiedlung der Saat selbst (6.1).
- **Ausbreitung (Ansteckung):** Der **Anteil der Tochterreligion** je Siedlung bewegt sich jährlich zum **Mittel der Nachbarsiedlungen** mit **κ ≈ 0,10**, gebremst durch `hold` der herrschenden Religion; **Missionary Zeal ×1,5** (`pull`); **Inquisition** (`suppress`) und **Open Gates** heilen (Bekehrung zurück bzw. ×0,5). Abschnitt 5 liefert `pull`/`hold`/`carry`; die genaue Regel und der **Ausgangspunkt in einer Siedlung** stehen in 6.1/6.1a (Entscheidung Nutzer).
- **Rebellion:** Es gibt **keine eigene Prüfung** mehr. Siedlungen mit Loyalität unter der Schwelle (`45 / L.rebel`, vorher 25) bilden Blöcke; Countdown und Ausgang (Unabhängigkeit mit Rebellenkrieg, Autonomie als Vasall, Versöhnung) laufen nach `Requirement Mandat.md` §4–§6, mit Zufall. **Die Rebellen behalten ihre Religion** (Tochterreligion, 3), es ist ein normaler Rebellenkrieg (Krieg §8). Chronik: wichtiger Eintrag **„Rebellion over faith“** (statt „Rebellion“), wenn „Glaube“ im Block der größte negative Teil ist. Ein Block mit überwiegend fremder Religion wählt häufiger Unabhängigkeit (Ausgangsgewicht, Mandat §5).
- **Skalierung durch Eigenschaften** (Faktoren auf das Gewicht 45, nach Anhängeranteil gemischt, 4.4; Deckel bleiben): **Inquisition ×0,5 und `suppress`**; **Open Gates ×0,5**; **Syncretic Spirit ×0,5**; **Holy War ×1,3**; **Steadfast Flock ×1,2**; **Divine Mandate** (Rebellionsschwelle ×1,2, Tabelle 4.2) wirkt über die Schwelle (`L.rebel`), kein eigener Faktor.
- **Endet** bei Verschmelzung der Tochter- mit der Mutterreligion (die Abweichung fällt mit dem Glaubenswechsel auf 0). Kein Sonderfall für Völker, die die Religion später übernehmen (die Abweichung folgt dem Anteil).
- **Simulationsziel:** 10–30 % der Spaltungen führen zu einer Rebellion (11, Punkt 4); Gemessen im Satz „ab“: 9 % (95-%-Spanne 4–15 %, 24 Welten, Abschnitt 16); Zahlen (45 / 0,7–0,3 / −50 / κ 0,10 / Faktoren) sind eingefroren. **Verworfen:** eine eigene „Heresy-Block-Regel“ (Blöcke mit Glaubensabweichung bevorzugt); es gilt nur der Teil „Glaube“ der Loyalität. **Verworfen:** die ×0,1-Stärkeregel und jede Zwangsbekehrung (6b: nur milde Bekehrung).

### 6.4a Andere Völker treten der Glaubensrebellion bei

Entschieden (Nutzer): zusätzlich zum Gründervolk können **andere Völker der Glaubensrebellion beitreten**. Umsetzung (Auslegung, Startwerte) mit den **bestehenden Beitrittsregeln** (`Requirement Krieg.md` §7, Kriegsbeitritt 4b), nur bei Kriegsbeginn einer „Rebellion over faith“ (6.4), also beim Ausgang **Unabhängigkeit** (beim Ausgang Autonomie, `Requirement Mandat.md` §6, gibt es keinen Krieg und keinen Beitritt):

- **Auf der Seite der Rebellen:** ein Volk, das nicht im Krieg ist und dessen **Mehrheit (> 50 % der Bevölkerung) die Tochterreligion** der Rebellen hält, tritt bei, wenn sein **Vertrauen zum Rebellenvolk ≥ 40** ist und die **Angreifer-Seite-Stärkeregel** (Krieg §7: gemeinsame Stärke der Seite größer als die der Gegenseite) erfüllt ist.
- **Auf der Seite des Mutterlands:** ein Volk, dessen **Mehrheit die Mutterreligion** hält und dessen **Vertrauen zum Mutterland ≥ 40** ist, tritt bei (wie die Verteidiger-Seite, ohne Stärkeregel). Pakt- und Bündnispartner treten wie bisher bei (Krieg §7); ein Volk mit Bindung zu beiden Seiten tritt keiner Seite bei.
- Armee, Obergrenzen (4 je Volk, 32 auf der Karte), keine Beute, +10 Vertrauen beim Partner, Friede der Hauptparteien beendet den Krieg für alle: wie Krieg §7. Kein neuer Rebellionsmechanismus, nur eine zusätzliche Beitrittsbedingung (Glaube statt Bündnis).
- Chronik: stiller Eintrag „<Volk> joins the faith rebellion“. Gilt auch für die Religion des Spielers.

## 6a. Glaube in der Diplomatie

Entschieden (Nutzer): Glaubensunterschiede ändern das **Vertrauen** (`Requirement Diplomatie.md` §1), und Eigenschaften heben oder senken die Meinung über andere Religionen. Zahlen: Satz „ab“ (simuliert, freigegeben zur Umsetzung).

- **Neuer Vertrauens-Teilwert „Faith“** (gerichtet: A über B, jährlich nach der Gläubigenzählung, nicht abklingend, sondern dauerhaft nach dem Stand). Er kommt in die Tabelle der Teilwerte neben „Abkommen“ und „Ereignisse“ und wird im Diplomatie-Panel einzeln gezeigt.
- **Basiswert je Religionspaar** *(r von A, s von B)*: **gleiche Religion +4** (vorher +8), **verwandte Religionen** (Mutter und Tochter, Schwestern aus derselben Mutter; dazu hält jede Religion die Mutter `parent`) **0 als Basis, durch Eigenschaften verschoben** (siehe `kin`: kann positiv oder negativ werden), **fremde Religion −8**. Einwohner ohne Religion zählen 0.
- **Anteile:** `Faith(A→B) = Σ_r Σ_s share(A,r) · share(B,s) · w(r,s)`; `share` wie 4.4 (Gläubige durch Bevölkerung). Zwei Völker mit je 100 % derselben Religion: +4; je 100 % verschiedener fremder Religionen: −8. Das Gewicht `w(r,s)` für Verwandte ist `kin(A)` (nächster Punkt), nicht mehr fest.
- **Eigenschaften (Volk A, Hebel des Glaubens, nach Anteil gemischt, 4.4):** zwei multiplikative Hebel (neutral 1) und ein **additiver** Hebel: `bond` (×, auf den positiven Teil, gleiche Religion), `xeno` (×, auf den negativen Teil, Fremde) und **`kin`** (**additiv**, neutral 0, Gewicht für Verwandte; **Entschieden (Nutzer):** verwandte Religionen sind je nach Eigenschaften freundlich **oder** feindlich, als „Ketzer“ sogar feindlicher als Fremde). `kin(A) = Σ Anteil · Verschiebung der Eigenschaft`, Stufen skalieren wie 4.1, Grenze für `kin` **−16 bis +8**. Pro Eigenschaft (Stufe 2, Startwerte):

| Eigenschaft | `bond` | `kin` (additiv) | `xeno` |
|---|---|---|---|
| Open Gates | 1 | +3 | ×0,5 (Fremde −8 → −4) |
| Syncretic Spirit | 1 | +6 | ×0,5 |
| Peacemakers | 1 | +3 | ×0,7 |
| Pilgrim Roads | 1 | +1 | ×0,8 (Kontakt auf der Handelsstraße) |
| Inquisition | 1 | −14 (Ketzer, feindlicher als Fremde −12) | ×1,5 (−8 → −12) |
| Holy War | ×1,2 | −10 | ×1,5 |
| Steadfast Flock | ×1,3 | −6 | ×1,3 |
| Missionary Zeal, übrige | 1 | 0 | 1 |

  Gemischte Völker (tolerante und orthodoxe Eigenschaften zugleich) mitteln sich nach Anteil; Ausschlusspaare 4.3 verhindern die schlimmsten Widersprüche. Stufen skalieren die Abweichung wie 4.1; Missionary Zeal ändert hier bewusst nichts (er wirkt über `pull`, 5). Für die Eigenschaften 25–38 gilt: **Interfaith Councils** hat `kin` +3, `xeno` ×0,7 (wie Peacemakers, Stufe 2; Auslegung, passend zu `merge` ×1,5 und Pakt-Chance); alle übrigen neuen Eigenschaften ändern `bond`, `kin` und `xeno` nicht (Satz „ab“ für 1–24 unverändert).
- **Deckel:** Teilwert „Faith“ **−16 bis +12** nach den Faktoren (unten −16, damit „Ketzer“ unter Inquisition feindlicher als Fremde bleiben können; Deckel unverändert aus dem Entwurf). Bündnisse (Vertrauen ≥ 80) und Pakte (≥ 40) werden damit unter gleichem Glauben leichter, unter fremdem Glauben schwerer; die Schwellen der Diplomatie ändern sich nicht (Kalibrierung, 11).
- **Keine pauschalen Vertrauensboni mehr (Satz „ab“):** Die festen Vertrauensboni von Open Gates (+6), Peacemakers (+5) und Syncretic Spirit (+3) sind **entfernt** (Doppelzählung); Vertrauen aus Religion kommt nur noch über den Teilwert „Faith“ (`bond`, `kin`, `xeno`). Die übrigen Wirkungen dieser Eigenschaften (Grenze früher öffnen/schließen usw.) bleiben.
- **Nicht in dieser Regel:** Gefahr (bleibt Stärke), Zoll und Handelsmengen (nur über 4.2), Krieg (heiliger Krieg: siehe 6b, Beitritt zur Rebellion über den Glauben: 6.4a).

## 6b. Heiliger Krieg

Entschieden (Nutzer): angenommen; Zahlen: Satz „ab“ (simuliert). Ergänzung in `Requirement Krieg.md` §6 (Kriegsziel „Holy war“).

- **Voraussetzung:** Die **Mehrheitsreligion des Angreifers** hat die Eigenschaft **Holy War, Inquisition oder Missionary Zeal** (Stufe ≥ 1 (Missionary Zeal neu im Satz „ab“), nach Anhängeranteil gemischt, 4.4; zählt, wenn der Anteil der Anhänger mit der Eigenschaft ≥ 50 % ist). Entschieden (Nutzer).
- **Erklärung:** Neues Kriegsziel „Holy war“ in Krieg §6: über die normale jährliche Erklärung (10 %-Wurf, nur gegen Nachbarn, Waffenstillstand und „schon im Krieg“ gelten), aber die **Stärkeprüfung ist 1,5× statt 2×**, und nur gegen einen Nachbarn mit **fremder Mehrheitsreligion** (nicht gleicher Glaube). Zielsitz und Nutzen wie Krieg §6. **Abklingzeit 30 Jahre je Angreifer-Religion.**
- **Eroberung:** Die Eroberung gilt wie Krieg §6 (Bezirk wechselt den Besitzer, „erobert“ −15), dazu **Bekehrung mild**: Gläubige fremden Glaubens im Bezirk **−0,3 Glaube** (Glaubensverlust, 5), und der Besatzer bekommt **10 Jahre lang +0,15 Ausbreitungsdruck** (`pull`, 5) im Bezirk. Entschieden (Nutzer): mild, **keine Zwangsbekehrung** (die Variante mit Zwangsbekehrung wurde simuliert und **verworfen**).
- **Beitritt:** Völker mit der **Mehrheitsreligion des Angreifers** und **Vertrauen ≥ 40** zum Angreifer dürfen dem Angreifer beitreten (**mit 50 % der Armee**, wie Krieg §7); Armee, Obergrenzen und Chronik wie dort. Sonst gelten die Beitrittsregeln von Krieg §7 unverändert.
- **Aufgabe:** Der Angreifer gibt erst auf, wenn er **unter 30 % statt 40 %** der Stärke des Gegners hat (er kämpft hartnäckiger); der Verteidiger wie Krieg §6.
- **Rückkopplung auf Eigenschaften:** jeder heilige Krieg des Angreifers gibt der Religion **Holy War +10** (Ereignis, wie 4.5; Gewinn und Obergrenze wie dort); ein **verlorener heiliger Krieg** gibt **Steadfast Flock oder Martyrs' Creed** (je +10, Wahl nach Zufall unter den nicht ausgeschlossenen, 4.3).
- **Religion des Spielers:** gleiche Regeln. Ein Volk des Spielers erklärt heilige Kriege nur, wenn die Mehrheitsreligion Holy War, Inquisition oder Missionary Zeal hat (kein Sonderfall, wie jeder Krieg: der Spieler erklärt nicht selbst).
- **Zukunft (nicht in dieser Regel):** Kriegsziel „Befreiung von Glaubensgenossen“ (Kriegserklärung gegen ein Volk, das Gläubige der eigenen Religion unterdrückt).
- **Simulationsziele:** heilige Kriege sind selten und beeinflussen die Karte (z. B. höchstens 15–25 % aller Kriege); keine Dauerkriege einer Religion (Abklingzeit); Anspannung der Religion (Spaltung, 6.1) nicht außer Kontrolle.

## 7. Tod der Religion

- Eine Religion **stirbt**, wenn **weniger als 0,5 % aller Einwohner der Welt** (vorher 1 %) oder **weniger als 20 Gläubige** ihr anhängen, und das **2 Jahre in Folge** (jährlich geprüft). Neu gegründete Religionen haben eine **Schonfrist von 5 Jahren** (in dieser Zeit wird nicht auf Tod geprüft) und brauchen **mindestens 20 Gläubige bei Gründung** (Abschnitt 3). Entschieden (Nutzer). **Töchter einer Spaltung:** Schonfrist 15 Jahre, in den ersten 40 Jahren nur die Regel „< 20 Gläubige“ (6.1b).
- **Folgen:** Alle Einwohner der Religion (Schwankende) verlieren sie (255). Der **Gott stirbt mit ihr** (Schritt 2), **sofort**, seine Ladungen sind **verloren** (Rivalen); Eintrag in der Chronik (wichtig nur bei Religionen mit Gott, Regel in 9, sonst still), der Platz wird frei. Die Religion des Spielers stirbt nur über die Siegbedingung: keine Gläubigen mehr = Spielende, unverändert.
- Der Tod der Religion ist **endgültig**; „vergessene Götter“ siehe Abschnitt 13.

## 8. Neue Fähigkeiten (5)

Neue Kategorie **Faiths** (Ziel: eine Religion; Wahl in der Liste „Faiths“ oder Antippen eines Hexfelds, dann die dort stärkste Religion, ggf. Wahl). Sie hängen **an den Pool des Gachas** (`Requirement Gacha.md` §6: **30 statt 25 Fähigkeiten**, jede einmal im Pool, Ids 26–30 angehängt: `ABILITIES` append only). Stufen mit den Gewichten 50/30/15/5: Pool danach **Common 7, Rare 11, Epic 9, Legendary 3**; erwarteter Anteil der Religions-Fähigkeiten an einer Ziehung ≈ 9 % (jede dritte Ziehung enthält ≈ eine). Alle Zahlen vorläufig.

| Nr. | Name | Stufe | Ziel | Wirkung |
|---|---|---|---|---|
| 26 | Blessed Doctrine | Epic | Religion | gibt der Religion eine **zufällige** Eigenschaft (Ausschlüsse gelten, nicht schon vorhandene) auf **Stufe 2**; über die natürlichen Plätze hinaus erlaubt (**kein Maximum**, nur Pool 38 und Ausschlusspaare, 4.1); ist die Religion die des Spielers, ist die Eigenschaft ebenso zufällig (kein Wählen). **Sind alle möglichen Eigenschaften schon vorhanden** (oder ausgeschlossen), hebt sie stattdessen **eine zufällige Eigenschaft um eine Stufe** an (nicht über Stufe 3; Fortschritt 40); nur wenn auch alle auf Stufe 3 stehen, ist die Religion ein unzulässiges Ziel |
| 27 | Lost Doctrine | Rare | Religion | entfernt eine **zufällige** Eigenschaft der Religion (nicht die einzige: unzulässig bei 1 Eigenschaft); der Platz wird frei |
| 28 | Sunder the Faith | Epic | Siedlung | sät **sofort eine Tochterreligion in einer gewählten Siedlung** (6.1: Ort fest, Saat 50 %, breitet sich nach 6.1a aus); Ziel ist die Siedlung (Antippen), die Religion ist die dort stärkste; auch auf die eigene Religion erlaubt (der Spieler wirft selbst); unzulässig ohne freien Religionsplatz oder ohne ≥ 20 Gläubige dieser Religion in der Siedlung (Hauptstädte erlaubt) |
| 29 | Spark of a New Faith | Epic | Volk | gründet in dem Volk **sofort eine neue Religion** (Eigenschaften nach 4.5 aus dem Gründervolk); **25 %** der Einwohner nehmen sie an (zuerst die religionslosen und schwankenden, dann Hexfelder um die Hauptstadt) mit Glauben 0,6; unzulässig ohne freien Religionsplatz oder bei weniger als 80 Einwohnern (25 % müssen mindestens 20 Gläubige ergeben, Abschnitt 3). Die Religion hat **keinen Gott** (Schritt 2: Kandidat für einen Rivalen-Gott) |
| 30 | Covenant of One | Legendary | zwei Religionen | **verschmilzt** zwei gewählte Religionen sofort (auch Mutter und Tochter während einer Ketzerei: beendet sie; 6.2: die größere bleibt; mit Religion 0 bleibt Religion 0); zwei Zielwahlen nacheinander; unzulässig bei weniger als zwei Religionen |

- Die bestehenden **Prophet's Light** (Glaube der Einwohner +0,15, Andacht +0,03) und **Doubt** (−0,15 an alle Religionen) wirken jetzt auf den Glauben an die **jeweilige** Religion: Light auf Religion 0 (bzw. die des wirkenden Gottes, Schritt 2), Doubt auf alle Religionen im Volk.
- **Stapelregel:** Fähigkeiten **stapeln** nach `Requirement Gacha.md` §7.1a (Spieler und Rivalen-Götter gleich); Einmal-Wirkungen wirken jedes Mal; ein Eingriff erzeugt einen stillen Chronik-Eintrag („You cast … on …“, mit „by the god“ bei Eigenschaften).
- **Kosten und Pool:** unverändert (`pullPrice`, 3 je Ziehung, Dubletten erlaubt). `gachaStats` und der Benchmark `gacha` werden um die 5 Fähigkeiten erweitert (Abschnitt 11).

## 9. Anzeige (Schritt 1)

- **Faiths-Panel:** Knopf „Faiths“ (neben Gacha und Map). Liste der lebenden Religionen: Name, Gläubige (Zahl und Anteil an der Bevölkerung), Völker, Alter, **Eigenschaften mit Stufe und Wirkung in Zahlen** (wie „Leader ›“, `Requirement Anführer.md` §8; Fortschritt zur nächsten Stufe, „Years to next trait“), Anspannung (Calm/Uneasy/Tense), Gott („You“, „None“, später „Rival god“). Antippen einer Religion: Karte hebt ihre Hexfelder hervor.
- **Peoples-Panel:** Untermenü **„Faith ›“**: die Religionen im Volk mit Anteil, die folgende Religion, die **tatsächlichen Hebelwirkungen** („War chance +4 points from Holy War 40 %“) und der Teilwert „Creed“. Hexfeld-Info: Religion und Anteil im Hexfeld, Zufriedenheit mit dem Teilwert „Creed“ neben „Leader“ und „Divine“.
- **Karten-Modus „Faith“** (`Requirement Kartenmodi.md`, Runde 2): Untermodi **„Religions“** (Farbe je Religion, Schattierung nach Anteil im Hexfeld; 16 Farben, Religion 0 in Gold) und **„Your faith“** (Anteil der Religion 0 in Stufen, Zahl in Prozent, wie die Zufriedenheitsmodi). Liest nur vorhandene Werte (Anteil je Hexfeld aus den Bewohnern, jährlich aktualisiert); eine junge Tochterreligion (6.1) zeigt ihre Ausbreitung Siedlung für Siedlung (kleine Saat in „Religions“ sichtbar, eigene Farbe).
- **Chronik** (`Requirement Zufriedenheit.md` §5): **Eine Regel (Entscheidung des Nutzers):** Einträge zu Religionen (Gründung, Spaltung, Verlöschen/Sieg der Tochter, Verschmelzung, Tod) sind nur **wichtig (Dialog mit Pause)**, wenn die beteiligte Religion einen **Gott** hat: jetzt die Religion des Spielers (Religion 0), in Schritt 2 auch Religionen von Rivalen-Göttern (bei Verschmelzung: eine der beiden). Alle übrigen Einträge zu Religionen gehen **still** in die Chronik. Dass das Gründervolk den Spieler anbetet, macht einen Eintrag nicht wichtig. Spaltung „A heresy arises in a settlement of the <Volk>: the <Name>.“ (6.1); Spaltung angekündigt: still. **Verlöschen und Sieg einer Tochter (Entscheidung des Nutzers):** wichtig, wenn die Tochter **oder ihre Mutter** einen Gott hat (so zeigen auch Abspaltungen vom Glauben des Spielers einen Dialog). **„The ruler of the <Volk> adopts the <Glaube>.“** zählt als Glaubenseintrag: wichtig, wenn der **neue oder der bisherige** Glaube einen Gott hat; dass das Volk den Spieler anbetet, zählt nicht. Still: Eigenschaft gewonnen/verloren/Stufe, Volk folgt einer Religion, Einsatz der Fähigkeiten. Mit „Go to“ auf das Gründervolk.
- Alle Texte Englisch.

## 10. Datenhaltung

- Je Einwohner: `religion` (`Uint8`) neben `faith` (`Float32`). Je Hexfeld: Gläubige je Religion nicht gespeichert (aus den Bewohnern, jährlich neu; nur Anzeige und Druck).
- Je Religion (16 Plätze, flache Typed Arrays): Zustand, Name-Index, Gründungsjahr, Gründervolk, Eigenschaften (je Religion 39 Plätze; Index = Eigenschafts-Id, Stufe/Fortschritt, `Uint8`/`Int8`), Ereigniszähler (je Ereignisart, 13), Anspannung, Alter-Uhr für neue Eigenschaften, Gott (Spieler/keiner, später Rivale). Je Religion × Volk: Gläubige (16 × 9 `Int32`). Hebelsatz `faithLev` (Volk × Hebel, `Float32`), R-Hebel je Religion.
- Eigener Zufallsgenerator „faith“ (deterministisch, verschiebt keine anderen Folgen; Schritt 2 „gods“).
- **Speichern/Laden:** Neue Felder gehören in den Spielstand, die Formatversion `SAVE_VERSION` wird erhöht (`Requirement Speichern und Laden.md` §8); ältere Spielstände werden abgelehnt. **Erweiterung 38 Eigenschaften und Stapeln:** die Slot-Arrays wachsen (38 statt 7 Plätze je Religion) und die Effektliste bekommt den Stapelzähler (Gacha §9): **weitere Erhöhung von `SAVE_VERSION`** (spätestens mit der Umsetzung der Erweiterung; Spielstände mit dem alten Format werden abgelehnt). Der Zustand der Anzeige (Panel, Modus) siehe `Requirement Kartenmodi.md` §7.
- Kern ohne React, portierbar (flache Arrays), wie die Anführer.

## 11. Performance, Benchmark, Simulation

- Laufende Kosten: eine jährliche Zählung der Gläubigen je Religion und Volk (ein Durchlauf über die Einwohner, wie `believers` heute), Hebelrechnung je Volk (16 Religionen × 39 Eigenschaften, nur bei Änderung), Ereigniszähler (kleine Zähler), Druck je Hexfeld im bestehenden jährlichen Glaubensschritt. Keine neue Karten-Neuzeichnung außer im Modus „Faith“ (Neuzeichnen nur, wenn die Karte ruht, `modes`-Szenario).
- **Benchmark (Pflicht):** `modes` bekommt die neuen Untermodi; `gacha` bekommt Ladungen der 5 neuen Fähigkeiten; `unrest` und `war` prüfen Spaltungen und viele Religionen (16 aktive, jede in mehreren Völkern: Setup `spreadFaiths.ts`); alle Szenarien bleiben grün (60 fps, kein Frame über 25 ms).
- **Simulation (`sim-analyst`, 12 Welten, 300 Jahre, gegen den Stand ohne Religionen; Tool geplant: `tools/religionStats.ts`):**
  1. **Zahl der Religionen** über die Zeit, Gründungswege (Volksglaube, Spaltung, Fähigkeit), Tod, Lebensdauer (Ziel: 3–8 lebende Religionen, keine dauerhafte 16/16, Religion 0 überlebt in ≥ 90 % der Welten bis Jahr 300).
  2. **Eigenschaftsverteilung**: wie viele je Religion, Stufen, Verteilung der 38 (keine fehlende, keine dominante; die 14 neuen im Vergleich zu den 24 alten), Abschluss der Ereigniswege.
  3. **Wirkung auf Völker**: Kriege, Bündnisse, Handel, Siedlungswachstum, Rebellionen gegen den Stand ohne Eigenschaften (Warmonger-/Pacifist-artige Völker sichtbar verschieden; Deckel wirken); Zufriedenheit „Creed“ (Spanne ±8 erreicht?).
  4. **Spaltung und Verschmelzung**: Häufigkeit, Anteil der Religion 0 (Spaltung der Spielerreligion in ≤ 30 % der Welten bis Jahr 300 und Spielende-Risiko; Anspannung als Warnung brauchbar); **Heresy** (jetzt Loyalitätsteil, Mandat): 10–30 % der Spaltungen enden in einer Rebellion (Unabhängigkeit oder Autonomie, 6.4); **Faith-Vertrauen (6a):** Verteilung des Teilwerts, Bündnisse und Pakte nach gleichem/fremdem Glauben, Doppelung mit den Vertrauens-Eigenschaften.
  5. **Parameter** (Startwerte siehe Abschnitte 3–7): Volksglaube-Schwellen (30 % / 5 Jahre / 5 %), Fortschrittspunkte (+10 / −0,5 / −4, neue Eigenschaft 50), Plätze (2 + Alter/20, natürlich höchstens 7, Religion 0 höchstens 9), Spaltungschance, Verschmelzungschance, Todesschwelle (0,5 % / 20 Gläubige / 2 Jahre / Schonfrist 5), Druck und Bekehrung (0,1 / 0,2), `suppress` 0,03, Stufenfaktoren (0,5/1/1,5), Faith-Verlust bei Spaltung der Religion 0.
  6. Gacha: Verteilung der Ziehungen mit 31 Fähigkeiten, Wirkung der 5 neuen (Eingriffe auf Eigenschaften, Spaltung, Verschmelzung).
  7. **Stapeln** (Gacha §7.1a): Verteilung der Stapelhöhen bei Spieler und Rivalen, Ausreißer (Teilwert „Divine“ ±15 erreicht? Hebel an natürlichen Grenzen?), Wirkung von Rivalen-Stapeln auf Völker des Spielers; Eigenschaften über 7 Plätze hinaus (Blessed Doctrine in Serie): Größe der Hebelwirkung, Deckel 4.4 wirken?

## 12. Schritt 2: Rivalen-Götter

Stand: **simuliert, freigegeben zur Umsetzung (Schritt 2)**; die Zahlen dieses Abschnitts sind final (Ergebnisse: Abschnitt 17). Schritt 2 setzt Schritt 1 voraus (Religionen mit Eigenschaften laufen). Rivalen werden **wie der Spieler** behandelt, ohne Sonderregel gegen den Spieler. Der Pool hat **31 Fähigkeiten** (25 + 5 Religions-Fähigkeiten, Abschnitt 8, + Decree of Grace, `Requirement Mandat.md`).

### 12.1 Erwachen

- Eine Religion **ohne Gott** bekommt einen **Rivalen-Gott**, wenn sie **mindestens `AWAKE_BELIEVERS` = 150 Gläubige** hat, das **`AWAKE_YEARS` = 15 Jahre in Folge**, und weniger als **`MAX_RIVALS` = 3** Rivalen leben (Startwerte, Simulation ausstehend). Fällt die Zahl unter die Schwelle, beginnt die Zählung neu.
- **Mehrere Kandidaten:** Qualifizieren sich in einem Jahr mehr Religionen als Plätze frei sind, erwacht zuerst die **größte** Religion (nach Gläubigen); bei Gleichstand die **ältere**.
- Religion 0 hat den Spieler als Gott. Eine **Abspaltung** (Schisma) bekommt **keinen** Gott von der Mutter: **der Gott bleibt bei der Mutter**; die Tochter erwacht nur nach den Regeln hier.
- **Verschmelzung:** Der Gott der **größeren** Religion bleibt, der Gott der kleineren **stirbt** (Ladungen verloren).
- **Tod der Religion (7):** Der Gott **stirbt sofort**, seine Ladungen sind **verloren**, der Platz (`MAX_RIVALS`) wird frei.
- Das Spielende bleibt unverändert: keine Gläubigen des Spieler-Gottes → Ende.

### 12.2 Faith, Ladungen, Einsatz

- Ein Rivale sammelt **Faith wie der Spieler** (0,001 je Gläubigem seiner Religion und Tick) und zieht zum **selben Preis** (`75 · n^1,8`) aus **demselben Pool** (alle 31 Fähigkeiten). **Eigener Ziehungszähler `pulls` je Gott, Start 0**; Faith und `charges` je Gott (Gott-Index, `Requirement Gacha.md` §2).
- **Ziehen:** automatisch, sobald der Gott sich die nächste Ziehung leisten kann. **Einsatz:** höchstens **1 Einsatz je Gott und Jahr**. Alles läuft **jährlich** mit dem eigenen Zufallsstrom **„gods“** (RNG, deterministisch je Seed).
- **Dieselben Fähigkeitsregeln wie beim Spieler** (Zielprüfer, Gott-Schicht, **Stapeln** nach `Requirement Gacha.md` §7.1a: Spieler und Rivalen teilen einen Stapel je Fähigkeit und Ziel, nur Prophet's Light je Gott). **Keine Wiederholungssperre:** ein Gott darf dieselbe Fähigkeit auf dasselbe Ziel erneut einsetzen, solange sie noch wirkt (der Stapel wächst, die Dauer beginnt neu). **Kein Deckel** für schädliche Fähigkeiten gegen ein einzelnes Volk. Er darf auf **alle** Völker wirken, auch auf die des Spielers.
- **Kriege:** Es gibt **keine Sonderregel**. Völker erklären Kriege nur nach den bestehenden Regeln; Götter beeinflussen Kriege nur über die **Ziele ihrer Fähigkeiten** (Feinde = Völker im Krieg mit den Völkern des Gottes usw.). Die Idee eines „Heiliger-Krieg-Gewichts“ ist **verworfen** (der Heilige Krieg 6b bleibt davon unberührt). Götter kämpfen nicht selbst.

### 12.3 Verhalten aus den Eigenschaften

Das Verhalten folgt **aus den Eigenschaften** der Religion des Gottes, wie beim Anführer aus seinen Attributen. Je Fähigkeit und Ziel gibt jede Eigenschaft Gewichte; Grundgewicht jeder Fähigkeit 1; die Gewichte mehrerer Eigenschaften werden **multipliziert** (Stufe skaliert die Abweichung wie 4.1); Zufall nach Gewicht (RNG „gods“). **Eigene Völker** = Völker mit ≥ 40 % Anteil der Religion; **Feindvölker** = Völker im Krieg mit eigenen Völkern, sonst Völker mit dem niedrigsten **Faith-Vertrauen** (6a) zu den eigenen. Die **Zielwahl** nutzt Faith-Vertrauen und Kriege; die Tabelle gibt die Tendenz je Thema:

| Thema | Bevorzugte Fähigkeiten (Gewicht ×2–×4) | Zielwahl |
|---|---|---|
| War | Wild Fire, Restless Spirits, Mark of Weakness, Doubt; Gift of Trait für eigene Anführer | Feindvölker, deren Land; eigene Anführer |
| Fertility | Fertile Blessing, Fruitful Waters; Lean Years, Exhausted Soil auf Fremde | eigene Völker; Fremde mit dem höchsten Anteil anderer Religionen |
| Order | Grateful Hearts, Honed Mind, Young Heir, Wide Foundations | eigene Völker und Anführer, Hauptstädte |
| Mission | Prophet's Light, Doubt, Spark of a New Faith, Blessed Doctrine, Sunder the Faith | Völker mit hohem religionslosem Anteil bzw. mit fremder Mehrheit; Spaltung fremder Religionen |
| Openness | Golden Harvest, Wanderlust, Covenant of One | eigene Völker; Verschmelzung mit Nachbarreligionen |
| Asceticism | Prophet's Light auf eigene Völker, Lost Doctrine auf fremde Religionen | eigene Gläubige; Religionen mit vielen Eigenschaften |
| Ancestors | Long Life, Dynasty's Heir, Brittle Crown auf Feinde | eigene und feindliche Anführer |
| Sea & Wandering | Great River, Wanderlust, Biome Shift, Rich Vein | Küsten- und Handelsvölker; Land zwischen eigenen Völkern |
| Lore | Prophet's Light, Honed Mind | eigene Völker und Anführer |
| Guilds & Craft | Golden Harvest, Rich Vein | eigene Völker, Handelsvölker; Land mit Sondervorkommen |

Die genaue Tabelle (je Eigenschaft × Fähigkeit) legt die Umsetzung an **einer Stelle** ab (`GOD_WEIGHTS` je Thema, **10 Themen** mit Lore und Guilds & Craft); die Zahlen sind in Schritt 2 simuliert und freigegeben (17). Unzulässige Kombinationen (Zielprüfer) werden übersprungen; findet der Gott kein Ziel, behält er die Ladung.

### 12.4 Anzeige und Chronik

- **Faiths-Panel:** zeigt „Rival god“ (dass es einen Gott gibt), **nicht** Faith oder Ladungen. Die Karte zeigt nichts Neues.
- **Chronik:** Erwachen und Tod eines Gottes sind **wichtige** Einträge (`hasGod`-Ereignisse, „A rival god awoke in …“, „The god of … has died“). Einsätze sind **still** (kein Eintrag); ihre Folgen erscheinen in der Chronik nach den bestehenden Regeln der jeweiligen Fähigkeit.

### 12.5 Speichern, Simulation

- **Speichern:** Zustand je Gott (Religion, Faith, `pulls`, `charges`, Jahreszähler des Erwachens je Religion, RNG „gods“) gehört in den Spielstand; `SAVE_VERSION` wird mit Schritt 2 erhöht (`Requirement Speichern und Laden.md`).
- **Simulation (`sim-analyst`):** Häufigkeit des Erwachens, Zahl der Rivalen im Lauf der Zeit, Einsätze je Gott und Jahr, Wirkung auf Völker des Spielers, Spielende durch Rivalen (Doubt, Restless Spirits in Serie: bewusst **ohne** Deckel, nur messen), Verhältnis der Einsätze zu den Eigenschaften, Einfluss auf Kriege über die Ziele. Parameter: `AWAKE_BELIEVERS`, `AWAKE_YEARS`, `MAX_RIVALS`, `GOD_WEIGHTS`, Einsatzrate (1 je Jahr).
- **Offen:** keine; Zahlen simuliert und freigegeben (17).

## 13. Zukunft (nicht in Schritt 1 und 2)

- **Vergessene Götter:** Ein toter Gott soll später nicht endgültig verschwinden: Spuren (Ruinen, heilige Stätten wie `HolySpring`, `SacredGrove`, `AncientRuins`) könnten eine Religion wieder erwecken; eigene Regeln folgen später.
- **Einfluss von Religion auf Diplomatie:** Vertrauen jetzt in Abschnitt 6a (Entwurf); **heilige Kriege** als Kriegsgrund bleiben Zukunft (Vorschlag liegt dem Hauptprozess vor, nicht eingetragen).
- **Heilige Stätten** (`HolySpring`, `SacredGrove`, `AncientRuins`, `Meteorite`) als Gebäude, Pilger als Händlerart. (**Schrein und Tempel** sind kein Zukunftsthema mehr: Abschnitt 18.)
- Duelle der Götter, Bündnisse zwischen Göttern, Eigenschaften mit mehr als 3 Stufen, Religionsnamen aus einer Liste.

## 14. Abhängigkeiten

- `Requirement Gacha.md`: §7.1a (Stapeln, ersetzt „Ersetzen statt Stapeln“), §6 (31 statt 25 Fähigkeiten), §7.7 (Anbetung, Light/Doubt je Religion), §13 (Rivalen-Götter jetzt hier); Hebelsatz „Gott“ und Glaube (3 Schichten).
- `Requirement Anführer.md`: Hebelsatz `L`, Attribute als Vorbild und Gründer-Eigenschaften (4.2), Erbe 50 → 80 % (Ancestor Veneration), Hebel `devotion`.
- `Requirement Zufriedenheit.md`: Teilwerte „Creed“ (nun auch durch die Eigenschaften 25–38), „Divine“ (Stapel, ±15) und „Heresy“, Chronik, Völker ohne eigene Religion.
- `Requirement Mandat.md`: Rebellion über den Glauben (6.4) läuft über Loyalität, Block und Countdown (Stärkeprüfung entfällt); `Requirement Krieg.md` §8: Rebellenkrieg bei Unabhängigkeit; §7: Beitritt anderer Völker über den Glauben (6.4a); §6: Kriegsziel „Holy war“ (6b).
- `Requirement Diplomatie.md`: Hebel Vertrauen/Grenzen/Zoll, Glaube der Abwanderer, Teilwert „Faith“ im Vertrauen (6a).
- `Requirement Krieg.md`: Hebel Kriegswurf, Aufgabe, Verluste, Erschöpfung, Verteidigung; Ereignisse (Krieg gewonnen/verloren).
- `Requirement Handel.md`, `Requirement Zentralregierung.md`: Hebel Händlerlast, Fahrtweite, Unterhalt, Einkommensprüfung.
- `Requirement Kartenmodi.md`: neuer Modus „Faith“ (Runde 2).
- `Requirement Speichern und Laden.md`: neue Felder, `SAVE_VERSION` (Erweiterung: Slots 38, Stapelzähler; Schrein/Tempel, 18.5).
- Game Design Abschnitte 5, 7, 8, 9 (Glaube, Gott, Rivalen, Spielende; .docx/.pdf): Abschnitt 7a im .docx nachgetragen (kurze Zusammenfassung); das .pdf ist noch nicht neu erzeugt.

## 15. Entschieden und offen

Entschieden (Nutzer, jüngste Runde): **Die Spaltung beginnt in EINER Siedlung** und breitet sich von dort aus, bis sie besiegt ist (stirbt, zurückbekehrt, verschmolzen) oder über Rebellion, Staatsreligion über den Anführer, Unabhängigkeit oder Vasallenschaft siegt (6.1–6.1b). Ort, Saat 50 %, Ansteckungsformel, Schonfristen für Töchter, Grenze 2 junger Töchter je Mutter, Mutter-Tochter-Verschmelzungssperre 30 Jahre sind im **Satz „ab“ simuliert und freigegeben (16)**; **ebenfalls entschieden (Nutzer): die Staatsreligion folgt dem Anführer (Anführer §6a); Rückbekehrung bei Versöhnung entfällt.** Grund: die ganze-Volk-Spaltung ließ keinen Glaubenskonflikt im Reich zu (Simulation: Glaubensrebellionen ≈ 1,6 % der Spaltungen, Ziel 10–30 %).

Entschieden (Nutzer): Religion als eigenes Objekt, höchstens 16, eine je Einwohner; Eigenschaften-Pool statt fester Werte (Muster der Anführer-Attribute); alle Religionen, auch die des Spielers, können sich spalten und verschmelzen; Ausbreitung, Bekehrung, Unterdrückung über Eigenschaften; Tod bei < 0,5 % der Einwohner (Simulation: vorher 1 %) oder < 20 Gläubigen 2 Jahre in Folge, der Gott stirbt mit; Schritt 1 ohne Götter, Schritt 2 Rivalen; Rivalen mit Faith, Preis, Pool und Fähigkeiten wie der Spieler; Verhalten aus den Eigenschaften; kein Sonderfall für die Völker des Spielers; Spielende unverändert; ein toter Gott stirbt sofort, Ladungen verloren; vergessene Götter in die Zukunft.

Ebenfalls entschieden (Nutzer, später): Schonfrist neuer Religionen 5 Jahre und mindestens 20 Gläubige bei Gründung (3, 7); Rebellenvölker gründen keine eigene Religion (3); Spaltung der Spielerreligion nur über Fähigkeiten verhinderbar/rücknehmbar (6.3); Creed-Deckel ±8, linear mit dem Anteil, Simulation prüft (4.4); Rivalen-Anzeige nur „Rival god“ (12.4); Namen „Faith of the <Volk>“ (2).

Ebenfalls entschieden (Nutzer): Spaltung kann zu einer Rebellion führen, jetzt über die Loyalität (Teil „Glaube“, Mandat), nicht mehr über Zufriedenheit und Stärkeprüfung; die Ansteckung der Tochterreligion (κ 0,10) breitet sie über Nachbarsiedlungen aus; Inquisition und Open Gates heilen (6.4). Glaubensunterschiede ändern das Vertrauen, Eigenschaften heben oder senken die Meinung über andere Religionen (6a, im Grundsatz).

Ebenfalls entschieden (Nutzer, jüngste Runde): Verwandte Religionen sind je nach Eigenschaften freundlich oder feindlich (additiver Hebel `kin`, auch negativ, 6a); bei Heresy treten zusätzlich andere Völker der Rebellion bei (6.4a); Heiliger Krieg mit allen Punkten von 6b, mit Holy War, Inquisition oder Missionary Zeal, Bekehrung bei Eroberung mild.

Ebenfalls entschieden (Nutzer, Erweiterungsrunde): Pool 38 (14 neue Eigenschaften, 11 neue Ausschlusspaare), Plätze natürlich bis 7 (Religion 0 bis 9), über Fähigkeiten ohne Maximum; Stapeln der Fähigkeiten ohne Obergrenze mit Faktor 1 + 0,5·log2(k) (Gacha §7.1a); Rivalen-Götter wählen Feinde ohne Krieg nach dem niedrigsten Faith-Vertrauen (12.3).

Offen (Erweiterung, mit Empfehlung): **(a)** „Religion 0 höchstens 9“ wurde als natürliche Grenze (Alter 140) ausgelegt; Empfehlung: so. **(b)** Die Werte der Eigenschaften 25–38 (vom Nutzer bestätigte Tabelle) sind Startwerte und werden in der Simulation geprüft; die Erlebnisse nutzen nur bestehende Ereignisarten. **(c) Neue Hebel (im Prototyp umgesetzt, Werte siehe 17.3; entschieden):** Verteidigung an Küsten (Tide Priests), Katastrophenschaden (Tide Priests), Stärke nur in fremdem Land (Crusader Banners), Heresy-Gewicht ×0,8 (Law of the Land: Faktor auf das Gewicht 45, 6.4), Loyalität +1 bei Herrscherwechsel (Hall of Elders), Pakt-Chance (Interfaith Councils), Doubt-Halbierung (Oracle's Counsel; Omen Readers hat sie schon), Handelswert +3 % (Guild Blessing).

Offen (nach der Umsetzung, mit Empfehlung):
1. **Kriege (etwa 2×) und Zerfall in 40–70 Völker: gewollt (Nutzer, Schritt 2).** Der Nutzer will viele Rebellionen; große Völker, die in Unruhen zerfallen und von außen langsam aufgefressen werden, sind beabsichtigt. **Verworfen:** Verlängerung des Waffenstillstands nach Unabhängigkeit (T2) und Obergrenze für Völker (T3). Keine Nachjustierung.
2. **Beitrittsschwellen 6.4a** (Mehrheit > 50 %, Vertrauen ≥ 40) und **Heiliger Krieg 6b** (1,5×, 30 %, −0,3 / +0,15 über 10 Jahre, Abklingzeit 30 Jahre, +10): Startwerte im Satz „ab“, in der Umsetzung nachprüfen; „Befreiung von Glaubensgenossen“ ist Zukunft.
3. **Eigenschafts-Tabelle 4.2:** ~~Ob die Halbierung und `tradeScale` bei Ancestral Wisdom zusammen wirken~~ geprüft (Umsetzung wie der simulierte Prototyp): gespeichert sind die Werte vor der Halbierung (×0,9), die Hebelschicht skaliert die Abweichung mit 0,5 (Halbierung) und 0,5 (`tradeScale`), also Baukosten und Bauzeit ×0,9^0,25 ≈ ×0,974 bei Stufe 2 und voller Anhängerschaft.

## 16. Satz „ab“ (eingefroren, Schritt 1) und Ergebnisse

Der Nutzer hat den simulierten Kandidatensatz „ab“ zur Umsetzung freigegeben. Zusammenfassung der **Änderungen gegenüber dem Entwurf** (alle sind in den Abschnitten 3–7, 6a, 6b eingearbeitet):

- **Eigenschaften:** neue Eigenschaften Fortschritt **60** (statt 0; in Schritt 2 auf **50** gesenkt, siehe 17); Abbau **−0,5** je ruhigem Jahr (statt −2); Gegenereignis **−4** (statt −8); Regel „Religion älter als 40 Jahre zählt als Ereignis“ entfernt; Wirkungen von Divine Mandate, Alms and Mercy, Sacred Tithe, Ancestral Wisdom **halbiert**; Handels- und Baueffekte **×0,5** (`tradeScale`); Holy War wächst auch durch Fremdglaube-Nachbarn; Missionary Zeal darf Heilige Kriege erklären.
- **Tod:** < **0,5 %** der Einwohner der Welt (statt 1 %) oder < 20 Gläubige, 2 Jahre in Folge.
- **Spaltung:** Start in einer Siedlung (Saat 50 % der Gläubigen der Mutter in ihr und den Nachbarfeldern, mindestens 40 Gläubige der Mutter, nie die Hauptstadt, Gewichte wie 6.1); Ansteckung nur Zufluss, κ 0,10, Umkreis 8 Hexfelder, Quellen ≥ 10 %, gedämpft mit `min(1; Quellen / 2)`, Anteile < 5 % verlöschen; junge Töchter: 15 Schonjahre ohne Verblassen, `hold` ×2; höchstens 2 junge Töchter je Mutter; eine Religion braucht 2 Völker mit je ≥ 20 Gläubigen, bevor sie sich spalten kann.
- **Vertrauen „Faith“:** gleicher Glaube **+4** (statt +8), fremd −8, verwandt je nach Eigenschaften (`kin`); pauschale Vertrauensboni von Open Gates (+6), Peacemakers (+5), Syncretic Spirit (+3) **entfernt**.
- **Glaube des Anführers** wie `Requirement Anführer.md` §6a; **keine Zwangsbekehrung**.
- **Heresy** ist kein Zufriedenheitsteil mehr, sondern Loyalität (Mandat, Gewicht 45, Deckel −50).
- **Verworfen/entfernt:** ×0,1-Stärkeregel; die probeweisen Prototypen „stehende Miliz“, Training und Unruhe-Ansteckung; Heresy-Block-Regel; Zwangsbekehrung.

**Simulationsergebnis (24 Welten, Jahr 500, Satz „ab“ im Prototyp; Vergleichswerte „gegenüber“ stammen aus dem Vergleichslauf: das Spiel ohne Religionen und Mandat (Stand vor der Umsetzung, mit Stärkeprüfung der Rebellion) auf denselben 24 Seeds):** Spaltungen führen zu einer Rebellion in **9 %** der Fälle (95-%-Spanne 4–15 %, Ziel 10–30 % knapp verfehlt, vom Nutzer so freigegeben); Bevölkerung **+6 %**; lebende Völker **24 gegenüber 14,6**; Bündnisse **37 gegenüber 18**; Kriege **21 gegenüber 9,4**; **0 Spielenden (Game Overs) in 24 Welten**. Alle Zahlen sind damit Startwerte, die in der Umsetzung nachgeprüft werden (Benchmark, `tools/religionStats.ts`).

## 17. Schritt 2 simuliert und freigegeben

Der Nutzer hat Schritt 2 (38 Eigenschaften, mehr Plätze, Stapeln, Interfaith Councils, Rivalen-Götter) nach der Simulation **freigegeben**. Alle Startwerte von Schritt 2 sind **final**.

### 17.1 Entschieden (final)

- **Plätze:** +1 je 20 Jahre, natürlich höchstens 7, Religion 0 höchstens 9, über Fähigkeiten kein Maximum. **Pool:** 38 Eigenschaften, 21 Ausschlusspaare.
- **Interfaith Councils:** `kin` +3 bei Verwandten, ×0,7 bei Fremden (`xeno`).
- **Stapeln:** f(k) = 1 + 0,5·log2(k), ohne Maximum, die Dauer beginnt bei jedem Einsatz neu.
- **Rivalen-Götter:** 150 Gläubige / 15 Jahre / höchstens 3, 1 Einsatz je Jahr, `GOD_WEIGHTS` und Ziele nach 12.3.
- **Neue Eigenschaften:** Startfortschritt (`newProgress`) **60 → 50** (Lebensdauer einer Eigenschaft im Median rund 101 Jahre).
- **Creed-Deckel ±8** bleibt. **Kein Schutz** für das letzte Volk des Spielers. Startwerte der Rivalen-Götter bleiben.
- **Zerfall:** gewollt (siehe 15, Punkt 1): kein verlängerter Waffenstillstand, keine Obergrenze für Völker.

### 17.2 Ergebnisse (24 Welten, Jahr 500, Schritt 1 gegenüber Schritt 2 mit `newProgress` 50)

| Messwert | Schritt 1 | Schritt 2 |
|---|---|---|
| Einwohner | 24,3 k | 27,0 k |
| Völker (Mittel / Median) | 16,7 / 13 | 18,0 / 13,5 (Maximum 48) |
| Kriege | 12,3 | 16,0 |
| Bündnisse | 30,5 | 41,8 |
| Rebellionen | 2,6 | 4,3 |
| Spaltungen | 8,0 | 12,3 |
| Anteil Spielerglaube (Mittel / Median) | 23,5 % / 20 % | 20,4 % / 16 % |
| Spielenden (Game Overs) | 1 von 24 | 2 von 24 |

Rivalen-Götter: im Mittel **rund 3,25 erwachen je Welt** (der erste um Jahr 130), **rund 97 Einsätze je Welt**. Stapel meist k = 1 (Maximum 5); der Deckel „Divine“ (±15) wurde **nie erreicht**. Lebensdauer einer Eigenschaft: **101 Jahre** (Median).

### 17.3 Neue Hebel (8, wie im Prototyp umgesetzt)

| Eigenschaft | Hebel | Wert |
|---|---|---|
| Tide Priests | Verteidigung an eigener Küste | +0,1 |
| Tide Priests | Katastrophenschaden | ×0,8, nur Tote durch Feuer |
| Crusader Banners | Stärke | ×1,05, nur in fremdem Land |
| Law of the Land | Gewicht Heresy (Loyalität, 6.4) | ×0,8 |
| Hall of Elders | Legitimität und Loyalität bei Herrscherwechsel | +1 |
| Interfaith Councils | Schwellen für Pakt und offene Grenze | −5 Vertrauen |
| Oracle's Counsel | Doubt-Wirkung | halbiert (wie Omen Readers) |
| Guild Blessing | Handelswert | ×1,03, vom Käufer im Ausland gezahlt |

### 17.4 Abhängigkeiten

`Requirement Gacha.md` (§7.1a Stapeln, Rivalen-Götter), `Requirement Mandat.md` (Heresy-Gewicht, Loyalität +1, Rebellionen, Zerfall gewollt), `Requirement Krieg.md`, `Requirement Diplomatie.md` (Pakt und offene Grenze −5), `Requirement Handel.md` (Handelswert ×1,03), `Requirement Zufriedenheit.md`, `Requirement Speichern und Laden.md` (`SAVE_VERSION`).

## 18. Schrein und Tempel

Stand: **simuliert (24 Welten, Jahr 500) und vom Nutzer freigegeben; Zahlen eingefroren, bereit zur Umsetzung** (Ergebnisse: 18.7). Die Werte dieses Abschnitts ersetzen die früheren Startwerte (Schrein-Unterhalt 1 Holz, Tempel ab 150 Einwohnern, Creed +1/+2, Idol Breakers 5/10/15 % mit Ruine). Spieltexte Englisch: „Shrine“, „Temple“.

### 18.1 Gebäude, Kosten, Platz

| | Shrine | Temple |
|---|---|---|
| Holz / Stein | 15 / 10 | 30 / 60 |
| Unterhalt im Jahr | **0,5 Holz** | 2 Stein |
| Bauzeit | 1 Jahr | 3 Jahre |
| Voraussetzung | ≥ 40 Einwohner der Siedlung; die Mehrheitsreligion im Hexfeld hat ≥ 50 % | ein Schrein im Hexfeld, **≥ 100 Einwohner**, mindestens kleine Stadt |

- **Der Tempel ist ein Ausbau des Schreins im selben Bauplatz** (kein zweiter Platz); der Schrein wirkt während des Baus weiter. **Höchstens 1 Schrein/Tempel je Hexfeld.** Der Platz zählt für die Stadtstufe wie jedes Gebäude (`Requirement Regionale Rohstoffe.md` §11).
- **Ruine wie alle Gebäude:** nach 2 Jahren ohne Unterhalt; Reparatur zu 50 % der Baukosten. (Von Idol Breakers zerstörte Gebäude hinterlassen **keine** Ruine, 18.6.)
- **Gebaut** wird von der Siedlungs-KI in einem eigenen Schritt `planWorship`, **nach Grundbedürfnissen und Komfort** und nur, wenn die Siedlung es bezahlen kann; **Siedlungen mit starkem Druck von Fremdglauben zuerst**.
- **Siedlungs-KI `planWorship` (eingefroren):** jede Siedlung mit **≥ 40 Einwohnern** darf einen Schrein bauen, nicht nur bedrängte zuerst; sie braucht dafür **das Doppelte der Baukosten im Lager**, damit Wachstumsgebäude ihr Material behalten; Siedlungen mit **≥ 100 Einwohnern** dürfen dafür den **letzten freien Platz** nutzen, kleinere lassen **einen Platz frei**.
- **Grenze:** höchstens **1 Tempel je 3 Siedlungen des Volks**; die **Hauptstadt zählt dabei nicht mit**: sie darf einen Tempel haben, und er zählt nicht gegen die Grenze (bestätigt).
- **Ziel (Simulation):** nach 300 Jahren haben **30–50 % der Siedlungen** (Hauptstädte nicht mitgezählt) einen Schrein oder Tempel, Tempel selten; keine Verdrängung der Komfort- und Wirtschaftsgebäude, Siedlungsgröße und Handel nicht schlechter als ohne.

### 18.2 Wirkung (auf die lokale Mehrheitsreligion)

- Ein Gebäude wirkt für die **Mehrheitsreligion des Hexfelds** (nicht die des Erbauers; nach Eroberung bleibt es stehen und wirkt für die dort stärkste Religion). Hat sie **unter 50 %** (Hysterese: betreut ab 55 %, verliert es unter 45 %), ist das Gebäude **„unattended“** und wirkt nicht (Unterhalt läuft weiter).
- Wirkung (eingefroren; `hold`, `pull` und halbierter Glaubensverlust unverändert):

| | Shrine | Temple |
|---|---|---|
| Widerstand gegen Bekehrung (`hold`) | ×1,15 | ×1,3 |
| Ausbreitungsdruck (`pull`) | ×1,1, nur eigenes Hexfeld | ×1,25, eigenes Hexfeld + 6 Nachbarn |
| Zufriedenheit „Creed“ der Gläubigen der Mehrheitsreligion | **+0,5** | **+1** |
| Glaubensverlust (Vergessen) | – | halbiert |

- Der Deckel von „Creed“ (±8) bleibt. Je Hexfeld wirkt das stärkste Gebäude, keine Addition.
- **Kein Faith-Zufluss für Religion 0** (entschieden).

### 18.3 Eigenschaften

- **Temple Splendor:** die Hauptstadt baut zuerst Schrein, dann Tempel; Tempel-Baukosten −15 % (Stufe 2) / −30 % (Stufe 3); Zufriedenheit +3 und Unterhalt ×1,1 der Eigenschaft gelten weiter.
- **Sacred Tithe:** Tempel zählen für die Einkommensprüfung (+0,5 Punkte je Tempel, höchstens +2).
- **Ascetic Vows, Hermit Monks:** nur Schreine, nie Tempel; ihr Unterhaltsfaktor (×0,85 / ×0,92) gilt auch für Schreine.
- **Missionary Zeal, Wandering Prophets:** ihr `pull` multipliziert sich mit dem `pull` der Tempel.
- **Neues Fortschrittsereignis `K.Built`** („neues Gebäude“, auch Schrein/Tempel; **zählt einmal je 5 fertiggestellte Gebäude je Volk und Jahr**, nicht je Gebäude) für Eigenschaften, die durch „neue Gebäude“ wachsen (Sacred Tithe, Artisans' Patron).

### 18.4 Anzeige

- **Karte:** kleines Symbol auf der Siedlungskachel in der Farbe der Mehrheitsreligion (Schrein: Spitze; Tempel: Giebel mit Säulen), **ab Zoom ×2, nur im Modus Political** (vom Nutzer genehmigt; Performance prüft der Benchmark).
- **Hexfeld-Panel:** „Shrine · <Religion> · Hold +15 %“, „Temple (unattended)“. **Faiths-Panel:** „Temples: n · Shrines: n“. Chronik: Bau und Verlust still.

### 18.5 Datenhaltung, Speichern, Benchmark

- Zwei neue Gebäudearten im Katalog, Zustand „betreut“ je Hexfeld (Hysterese), Ereigniszähler `K.Built`: Teil des Spielstands, **`SAVE_VERSION` wird erhöht** (`Requirement Speichern und Laden.md`). Die Wirkung wird jährlich im Glaubensschritt berechnet; Kern ohne React, flache Arrays.
- **Benchmark:** `faiths` bekommt in jeder Siedlung einen Schrein und in den Hauptstädten Tempel; `cities` enthält die neuen Typen; alle Szenarien bleiben grün.
- **Simulation (`sim-analyst`, 12 Welten, 300 Jahre, mit/ohne):** Anteil der Siedlungen mit Schrein/Tempel (Ziel 18.1), Anteil „unattended“, Creed am Deckel?, Bekehrung, Spaltung, Siedlungswachstum, Handel.

### 18.6 Eigenschaft Nr. 39 „Idol Breakers“ (entschieden, eingefroren)

Siehe Tabelle 4.2, Nr. 39 (Ausschlüsse 13 Open Gates, 17 Temple Splendor, 29 Interfaith Councils). **Thema Lore** (dann 4 Eigenschaften). **Wirkung:** je Jahr und fremdem Schrein/Tempel im Land eines Volks, dessen Anhängeranteil an Idol Breakers **≥ 50 %** ist (4.4): Zerstörungschance **20 / 40 / 60 %** (Stufe 1/2/3), Tempel halb so oft, im Jahr der Eroberung eines Bezirks ×3; Zerstörung = das Gebäude **verschwindet ohne Ruine**, der Bauplatz ist wieder frei, die Opferreligion bekommt „Pressure“; `devotion` +0,01; **eigene Schreine ja, eigene Tempel nie**. **Keine Kopplung an den Heiligen Krieg** (6b) außer dem Faktor ×3 im Eroberungsjahr. `GOD_WEIGHTS`: keine Änderung. **Wachsen:** zusätzliche Quelle ist **jeder Krieg** des Volks (neben Fremdglaube ≥ 20 %, gewonnenem Krieg und den Gründern Iron Fist/Xenophobe); Gegenereignis Pakt unverändert. **Ziehung:** Los-Gewicht **4** (viermal so viele Lose wie andere Eigenschaften, 4.5). Unverändert: Schwelle ≥ 50 % Anhänger, nur eigene Schreine, `devotion` +0,01, Zufriedenheit +1, Ausschlüsse 13/17/29. Pool 39, Slot-Arrays 39 groß.

### 18.7 Ergebnisse der Simulation (24 Welten, Jahr 500, gegenüber ohne Schrein/Tempel)

- Etwa **43 %** der Siedlungen (Hauptstädte nicht mitgezählt) haben einen Schrein oder Tempel; je Welt werden etwa **8 Tempel** gebaut.
- Bevölkerung **−12 %**, Handel **−21 %**.
- Kriege **11,6** (vorher 16,9), Rebellionen **2,8** (4,0), Schismen **8,6** (13,8), Völker **16,4** (19,6).
- Idol Breakers wird von etwa **1,1 Religionen** gehalten und zerstört etwa **6 Gebäude je Welt**.
- Der Nutzer hat diese Kompromisse angenommen; die Zahlen sind damit eingefroren.

### 18.8 Abhängigkeiten

`Requirement Zufriedenheit.md` (§3a, „Creed“), `Requirement Regionale Rohstoffe.md` (Katalog, §11), `Requirement Speichern und Laden.md` (`SAVE_VERSION`), `Requirement Gacha.md` (Faith-Zufluss unverändert), `Requirement Krieg.md` (Eroberung), `Requirement Kartenmodi.md` (Symbol im Modus Political).
