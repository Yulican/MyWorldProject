# Requirement: Zufriedenheit pro Siedlung

Status (Chronik-Dialog nur noch für wichtige Einträge, noch nicht umgesetzt): **Umgesetzt auf Branch `feature/settlement-satisfaction`, Zahlen kalibriert** (siehe „Kalibrierung“ am Ende; die Regeln mit allen Werten stehen im Game-Design-Dokument, Abschnitt 5). Die Zahlen sind Startwerte. Vor der
Umsetzung werden sie per Simulation kalibriert (siehe „Abnahme“) und dir
noch einmal vorgelegt. Spieltexte sind Englisch („Satisfaction“).

Abhängigkeit: das Gebäude-Feature der anderen Session (Vorrat pro Siedlung,
Slots, Bau, Unterhalt, Ruinen). Die Komfortgebäude hier nutzen dieses System
und kommen in dessen Katalog. Deshalb wird dieses Feature erst nach dem
Gebäude-Feature umgesetzt.

**Änderung durch den Krieg (`Requirement Krieg.md`, Abschnitt 8):** Ein Aufstand wird nicht mehr direkt ein neues Volk. Die unzufriedenen Siedlungen bleiben normaler Teil des Reichs, bis ihre Stärke zusammen größer ist als die des Mutterlands; dann werden sie ein unabhängiges Volk und erklären den Krieg. „Erfolgreiche Revolution“ gilt, wenn sie den Krieg gewinnen (und unabhängig bleiben). „Verlorene Revolution“ ist das Mutterland, das den Krieg verliert (Rebellen bleiben unabhängig), −5 wie bisher; verlieren die Rebellen, werden sie annektiert und bekommen „erobert“. Die Rebellensiedlungen wechseln mit der Erklärung den Besitzer; bei Sieg wird je zusammenhängender Gruppe ein Volk (miteinander verbündet), ohne Mindestgröße. Abgeschnittene Gebiete spalten sich weiter direkt ab, ohne Krieg. Neuer Teilwert „Besieged“ (belagerter Sitz, Phase 3b): −40. Neuer Teilwert „erobert“: −15, klingt über 10 Jahre ab, im eroberten Bezirk. Der Abschnitt „Abspaltung“ unten beschreibt ab Phase 5a die Rebellion und markiert den heutigen Stand. Entschieden: „unzufrieden“ = Zufriedenheit < 0 (die 5-Jahres-Regel entfällt für Aufstände), die Rebellen müssen nicht zusammenhängen und werden bei Sieg mehrere verbündete Völker (`Requirement Krieg.md`, Abschnitte 8 und 13).

**Änderung durch Anführer (`Requirement Anführer.md`, entschieden, in Runde 3 gemessen):** Neuer Teilwert **„Leader“** in jeder Siedlung des Volks: Summe der Zufriedenheitswirkungen von Attributen und Ziel des Anführers, begrenzt auf ±8. Chronik-Einträge der Anführer (Amtsantritt, Tod, neues Attribut, Ziel erreicht) stehen still in der Liste (Abschnitt 5).

## 1. Der Wert

- Pro bewohntem Hex gibt es einen Wert von −100 bis +100.
- Der **Zielwert** ist die Summe benannter Teilwerte (Begriffssystem, wie bei
  Nahrung, Wasser und Platz). Die Hexfeld-Info zeigt jeden Teilwert einzeln.
- Der **tatsächliche Wert** folgt dem Zielwert träge: um 25 % des Abstands
  pro Jahr. Er wird vierteljährlich berechnet, also um etwa 6,9 % pro
  Quartal.
- Eine neue Siedlung (Expansion) übernimmt keinen Wert. Ihr Wert wird neu
  berechnet und startet direkt beim eigenen Zielwert.
- Speicher: flache Arrays pro Hex für den Wert und die Jahre im Minus. Damit
  bleibt das Feature leicht nach C++ portierbar.

## 2. Teilwerte

| Teilwert | Startwert (Vorschlag) | Bemerkung |
|---|---|---|
| Nahrung fehlt | −100 × Anteil des fehlenden Bedarfs | nur Abzug; gedeckt = 0 |
| Wasser fehlt | −100 × Anteil des fehlenden Bedarfs | nur Abzug |
| Platz fehlt | −100 × Anteil des fehlenden Bedarfs | nur Abzug |
| Enge | ab 80 % der Kapazität linear bis −5 bei 100 % | bewusst schwach (kalibriert, vorher −10) |
| Anbindung | +10 bis 0,5 Reisekosten vom nächsten Regierungssitz des eigenen Volks, linear bis −20 ab 4 Reisekosten (über Straßen kostet ein Hex meist 0,5) | ersetzt die alte Entfernungsregel; Regierungssitz = Hauptstadt oder lokaler Regierungssitz (3b) |
| Komfort: Gebäude | bis +15 | siehe 3a |
| Komfort: Luxusgüter | +5 je abgedecktem Gut, bis +15 | siehe 3c |
| Neuer Stamm | +10, klingt über 10 Jahre ab | nur im neuen Volk |
| Erfolgreiche Revolution | +20, klingt über 10 Jahre ab | zusätzlich zum Wert eines neuen Stamms |
| Verlorene Revolution | −5, klingt über 10 Jahre ab | alle Siedlungen des alten Volks; klein, kann aber Randsiedlungen weiter destabilisieren (bestätigt); eine weitere verlorene Revolution erneuert den Malus, statt ihn zu stapeln |

Folgen dieser Zahlen:
- Eine voll versorgte Siedlung ohne Komfort liegt nahe der Hauptstadt bei
  etwa +10 bis 0 und am Rand bei bis zu −30.
- Komfort hebt Randsiedlungen wieder ins Plus.
- Die Abspaltung trifft also vor allem schlecht angebundene Siedlungen ohne
  Komfort, und Siedlungen in Not.

## 3. Komfort

### 3a. Komfortgebäude (allgemein, aus Holz und Stein)

Sie sind überall baubar und kommen in den Gebäudekatalog: mit Slot, Kosten,
Unterhalt und Ruine nach 2 Jahren ohne Unterhalt.

| Gebäude (Arbeitstitel) | Baustoff | Wirkung |
|---|---|---|
| Versammlungsplatz | Holz | Komfort für 50 Einwohner |
| Badehaus | Stein, braucht Wasserüberschuss | Komfort für 100 Einwohner |

**Schrein und Tempel** (Glaubensgebäude, `Requirement Religion.md` §18) sind **kein Komfort**: sie geben den Teilwert „Creed“ (+1 Schrein, +2 Tempel für die Gläubigen der Mehrheitsreligion des Hexfelds, nur wenn „betreut“; Deckel ±8) und gehören in den Katalog mit Slot, Unterhalt und Ruine nach 2 Jahren (Startwerte, Simulation ausstehend).

- Teilwert: +15 × Anteil der Einwohner, die mit Komfort versorgt sind.
- Kosten und Unterhalt legt der Gebäudekatalog fest.
- Die Bauentscheidung bleibt „was am meisten bringt“. Komfortgebäude werden
  gebaut, wenn die Siedlung unzufrieden ist und die Grundbedürfnisse gedeckt
  sind.

### 3b. Lokaler Regierungssitz

Ein Gebäude für die Anbindung. Für den Teilwert „Anbindung“ zählt die
Reiseentfernung zum **nächsten Regierungssitz** des eigenen Volks: zur
Hauptstadt oder zu einem lokalen Regierungssitz.

- Er kommt in den Gebäudekatalog: teuer in Holz und Stein, mit hohem
  Unterhalt und 1 Slot. Zur Ruine wird er wie jedes Gebäude nach 2 Jahren
  ohne Unterhalt, dann wirkt er nicht mehr.
- Er braucht einen Mindestabstand zur Hauptstadt und zu anderen
  Regierungssitzen (Startwert: so weit, dass sich die Bereiche mit +10 nicht
  überschneiden). So entsteht kein Sitz in jeder Siedlung.
- Gebaut wird er von einer Siedlung mit genug Vorrat, wenn ihn viele
  Siedlungen des Volks in seiner Reichweite brauchen. Gemessen wird das an
  der Summe der verbesserten Anbindung über diese Siedlungen.
- Die Siedlung mit dem Sitz kann trotzdem abtrünnig werden, nur die
  Hauptstadt nicht.
- Spaltet sich ein Bund mit einem oder mehreren lokalen Regierungssitzen ab,
  wird der Sitz mit den meisten Einwohnern die Hauptstadt des neuen Volks.
  Ohne Sitz im Bund wird es die größte Siedlung.
- Der Sitz bleibt bestehen, wenn sein Hex das Volk wechselt, und wirkt dann
  für das neue Volk. Das gilt bei beiden Arten der Abspaltung, und wenn ein
  anderes Volk den Sitz als Ruine repariert.

### 3c. Luxusgüter aus Sondervorkommen

Ein Gebäude im Hex mit dem Vorkommen baut das Gut ab. Das Gut kommt in den
Vorrat der Siedlung, und die Einwohner verbrauchen es jährlich. Das ist die
Grundlage für den späteren Handel.

| Vorkommen | Gebäude zum Abbau | Ø pro Welt* | Gut |
|---|---|---|---|
| Salt | Saline | 6 | Salz |
| Spices | Gewürzgarten | 5 | Gewürze |
| Gems | Edelsteinmine | 3 | Edelsteine |
| Gold | Goldmine | 3 | Gold (Schmuck); **ab Krieg Phase 0 kein Luxusgut mehr** (siehe unten) |
| Marble | Marmorbruch | 4 | Marmor |
| Wild horses | Pferdezucht | 6 | Pferde |

**Ab Krieg Phase 0 (Entscheidung, Code hat bis dahin noch 6 Luxusgüter):** Gold ist kein Luxusgut mehr und gibt keinen Komfort (+5 entfällt). Beim Abbau wird es direkt zu Geld der Siedlung (`Requirement Regionale Rohstoffe.md`, Abschnitt 10). Es bleiben 5 Luxusgüter; der Komfort-Teilwert („+5 je abgedecktem Gut, bis +15“) bleibt, die Auswirkung auf die Zufriedenheit wird in der Simulation geprüft.

\* gezählt in 8 erzeugten Welten mit je etwa 2.000 Landhexes.

- Jahresbedarf: 1 Einheit je 100 Einwohner und Gut (anfangs 1 je 20; nach
  dem Test im Spiel gesenkt, damit ein Abbaugebäude mehrere Städte
  versorgt).
- Teilwert: +5 je Gut, dessen Jahresbedarf aus dem Vorrat gedeckt ist,
  höchstens +15. Die Vielfalt zählt, nicht die Menge. Das macht den Handel
  später wertvoll.
- **Wichtig:** Ohne Handel profitiert nur die eine Siedlung auf dem
  Vorkommen. Das sind etwa 27 von 2.000 Landhexes. Bis zum Handel kommt der
  allgemeine Komfort deshalb aus den Gebäuden in 3a.
- Nicht als Komfortgüter vorgesehen:
  - Kupfer, Zinn und Eisen gehören zur späteren Werkzeug-Stufe.
  - Heilige Quelle, Heiliger Hain, Meteorit und Alte Ruinen sind keine
    Komfortgüter; als heilige Stätten gehören sie zur Zukunft der Religion
    (`Requirement Religion.md` §13). Der Glaube wirkt über Religionen
    (Teilwert „Creed“) und über Schrein und Tempel (§18 dort).
  - Schwemmland und Fischgründe sind Nahrung.

## 4. Wirkungen

**Geburten und Erträge**
- Geburtenrate × (1 + 0,25 × Zufriedenheit/100), also ±25 %.
- Erträge × (1 + 0,2 × Zufriedenheit/100), also ±20 %. Gemeint ist der
  Abbau von Holz, Stein und Luxusgütern.
- Nahrung, Wasser und Platz sind ausgenommen, sonst droht eine
  Abwärtsspirale (unzufrieden → weniger Nahrung → noch unzufriedener).
  (bestätigt)

**Abwandern**
1. **Früher losziehen:** Eine Siedlung unter 0 schickt Gruppen von 25 Leuten
   los, auch unterhalb der Kapazität. Die Chance pro Jahr wächst mit der
   Unzufriedenheit: bei −100 eine Gruppe pro Jahr.
2. **Ziele:**
   - Expansion wie heute: nur in freie Nachbarhexes, mit neuer Straße.
   - Neu, Abwanderung: in bestehende Siedlungen mit freier Kapazität, die
     über Straßen erreichbar sind (Reichweite nach Reisekosten). Das gilt
     für Siedlungen des eigenen Volks und für fremde Völker.
3. **Wahl des Ziels:** zufriedenere Ziele werden bevorzugt.

Wer in fremdes Gebiet abwandert, wird dort angesiedelt und gehört dann zu
dem Volk. Der Glaube bleibt unverändert. Fremde Völker nehmen Zuwanderer
vorerst immer auf; später entscheidet die Außenpolitik.

**Abspaltung**

*Ab Mandat (Entscheidung Nutzer, Entwurf `Requirement Mandat.md`): Die Stärkeprüfung und die Schwelle „Zufriedenheit < 0“ entfallen. Die Zufriedenheit geht als Teil (`clamp(0,5 × Zufriedenheit, −30, +15)`) in die **Loyalität** der Siedlung ein (§2 dort); Aufstände entstehen über Blöcke und Countdown, Ausgang Unabhängigkeit (Rebellenkrieg), Autonomie (Vasall) oder Versöhnung. „Anbindung“ bleibt als Zufriedenheitsteil, **zählt aber solange das Mandat läuft nur ×0,5** (Doppelzählung mit der Reichweite gelöst, Satz „ab“, simuliert, freigegeben zur Umsetzung (Schritt 1)). Der Teilwert „Heresy“ entfällt als Zufriedenheitsteil und wird Teil der Loyalität.*

*Ab Krieg Phase 5a (Entscheidung, bis dahin gilt der Code wie unten „Heutiger Stand“):*
- Ein Aufstand ist eine **Rebellion** (`Requirement Krieg.md`, Abschnitt 8). Eine Siedlung ist **unzufrieden**, wenn ihre Zufriedenheit aktuell < 0 ist (keine 5-Jahres-Regel, kein Bund, keine Mindestgröße; die Hauptstadt nie).
- Unzufriedene Siedlungen bleiben normaler Teil des Reichs, bis ihre Stärke zusammen (Soldaten + Miliz von 2,5 % der Einwohner) größer ist als die des Mutterlands (mit dessen Bündnissen und Pakten, ohne die Soldaten der Rebellen). Dann werden sie mit der Erklärung unabhängig (ein Volk je zusammenhängender Gruppe, miteinander verbündet) und führen Krieg.
- Die Hauptstadt jeder Gruppe ist der Sitz mit den meisten Einwohnern, sonst die größte Siedlung (Sitz-Status ohne Gebäude).
- Der Glaube bleibt unverändert. Das neue Volk zählt nicht zum Limit von 9 Völkern.
- Teilwerte: Neuer Stamm +10 ab der Erklärung; Erfolgreiche Revolution +20 bei Sieg der Rebellen; Verlorene Revolution −5 für das Mutterland bei Rebellensieg; erobert −15 für annektierte Rebellen (Abschnitt 2).
- **Abgeschnittene Gebiete** bleiben wie bisher: Sie werden nach der Schonfrist direkt ein eigenes Volk, ohne Krieg. Die alte Entfernungsregel ist entfernt.

*Heutiger Stand (bis Krieg Phase 5a):*
- Eine Siedlung wird **abtrünnig**, wenn sie 5 Jahre am Stück unter 0 liegt. Es gibt keine zusätzlichen Abzüge vorher.
- Abtrünnige Siedlungen desselben Volks, die über Straßen zusammenhängen, bilden einen **Bund**. Ein Bund spaltet sich ab, wenn er mindestens 3 Siedlungen oder 100 Einwohner hat.
- Zufriedene Siedlungen bleiben in ihrem Volk, auch wenn sie zwischen abtrünnigen liegen.
- Die Hauptstadt des neuen Volks ist der lokale Regierungssitz mit den meisten Einwohnern im Bund, sonst die größte Siedlung (siehe 3b).
- Der Glaube bleibt unverändert. Das neue Volk zählt nicht zum Limit von 6 Völkern (ab Krieg Phase 3: 9 Völker, `Requirement Krieg.md`, Abschnitt 15).
- Teilwerte: siehe Neuer Stamm und Revolution in Abschnitt 2.
- Einzelne abtrünnige Siedlungen ohne Bund spalten sich nicht ab. Sie verlieren Leute durch Abwanderung.

## 5. Chronik-Dialog (zentrale Funktion)

- Nur wichtige Chronik-Einträge öffnen einen Dialog, und das Spiel pausiert:
  Gründung, neues Volk (neuer Stamm), Aufstand, Abspaltung (auch abgeschnittener
  Gebiete), Volk verschwunden, Spielende (eigener Screen), erster Kontakt,
  Grenze geschlossen, Kriegserklärung, Frieden (jedes Kriegsende, auch das
  einer Rebellion), neues Bündnis (`Requirement Krieg.md`) und Herrschaftswechsel eines
  Anführers (`Requirement Anführer.md`). Die Liste ist
  fest, es gibt keine Einstellung.
- Alle anderen Einträge stehen nur still in der Chronik-Liste: kein Dialog,
  keine Pause, kein Banner, keine Ungelesen-Markierung. Das sind
  Steueränderungen, alle Handelsabkommen (geschlossen, gebrochen, beendet,
  ausgelaufen), Migrationsabkommen (geschlossen, beendet), Freihandel,
  Grenze geöffnet, die erste Werkstatt eines Volks, Kriegsbeitritt eines
  Verbündeten, Belagerung, Besetzung, Verteidigungspakte (geschlossen,
  beendet) und Bündnisse herabgestuft oder beendet.
- Jeder Eintrag bleibt in der Chronik; die Zählung der Einträge für die
  Messwerte ändert sich nicht.
- Der Dialog enthält die Zeitsteuerung (Pause und Geschwindigkeiten). Beim
  Schließen läuft das Spiel mit der Einstellung weiter, die dort gewählt
  ist: vorher gelaufen → läuft weiter; im Dialog Pause gewählt → bleibt
  pausiert.
- Der Dialog zeigt das Jahr und den Text.
- Ein Knopf „Go to“ zentriert die Karte auf die betroffene Zelle und wählt
  sie aus. Dazu bekommt jeder Eintrag eine Zelle. Das betrifft die 6
  heutigen Arten: Gründung, Abspaltung abgeschnittener Gebiete, Abspaltung,
  Volk verschwunden, neuer Stamm und Spielende.
- Kommen mehrere wichtige Einträge gleichzeitig, werden sie nacheinander gezeigt.
- **„Close all“ (entschieden):** Stehen **mehr als eine** Meldung an (ein Dialog ist offen und mindestens eine weitere wartet), zeigt der Dialog zusätzlich einen Knopf „Close all“. Er schließt alle anstehenden Meldungen auf einmal; bei nur einer Meldung ist er nicht sichtbar. Die Einträge bleiben in der Chronik-Liste nachlesbar. Beim Schließen gilt die Zeitsteuerung wie oben. Anlass: Herrschaftswechsel der Anführer (`Requirement Anführer.md`, Abschnitt 8) erzeugen für alle Völker Dialoge.
- Im Benchmark werden keine Dialoge geöffnet und das Spiel nicht pausiert.

## 6. Anzeige

- Hexfeld-Info: die Zufriedenheit mit allen Teilwerten, die Jahre im Minus,
  die Luxusgüter im Vorrat und die Komfortgebäude.
- Völker-Panel: die durchschnittliche Zufriedenheit pro Volk.
- Keine Anzeige auf der Karte. Ein eigener Kartenmodus ist später denkbar,
  gehört aber nicht zu diesem Feature.

## 7. Performance und Benchmark
- **Kartenmodus (`Requirement Kartenmodi.md`):** Der Modus „Satisfaction“ färbt bewohnte Hexe nach dem Wert (−100…+100) mit Zahl und rotem „May rebel“-Rand bei Wert < 0.

- Rechnung vierteljährlich pro Hex, in flachen Arrays. Die Straßensuche für
  die Anbindung läuft einmal pro Quartal und Volk, von allen Regierungssitzen
  gleichzeitig, oder nur, wenn sich das Straßennetz oder die Sitze geändert
  haben.
- Ziel: Ein simuliertes Jahr kostet höchstens 1,3-mal so viel wie heute.
- Das aged-Szenario (300 Jahre) enthält das Feature automatisch. Alle
  Szenarien müssen bestehen.

## 8. Abnahme

- Tests für Teilwerte, Trägheit, Abwanderung, Bundbildung, Abspaltung und
  den Chronik-Dialog.
- Kennzahlen aus 12 Testwelten nach 100, 200 und 300 Jahren, die ins
  Design-Dokument kommen:
  - Durchschnitt und Verteilung der Zufriedenheit,
  - Abspaltungen und Größe der Bünde,
  - Gruppen, die abgewandert sind (eigenes und fremdes Volk).
- Die Startwerte oben werden damit kalibriert und dir vorgelegt.
- Das Design-Dokument wird aktualisiert.

## Entscheidungen

Alle Fragen sind beantwortet:
- Die Hauptstadt spaltet sich nie ab.
- Nahrung, Wasser und Platz sind von den Ertrags-Effekten ausgenommen.
- Die verlorene Revolution gibt −5.
- Lokale Regierungssitze sind die Bezugspunkte der Anbindung.
- Neue Siedlungen berechnen ihre Zufriedenheit neu.
- Der Chronik-Dialog enthält die Zeitsteuerung.
- Die Komfortgebäude und Luxusgüter bleiben wie oben, Marmor ist ein
  Komfortgut.
- Fremde Völker nehmen Zuwanderer vorerst immer auf.
- Abgespaltene Regierungssitze werden die Hauptstadt des neuen Volks.
- Regierungssitze bleiben bestehen, wenn ihr Hex das Volk wechselt.

Nächster Schritt: Sobald das Gebäude-Feature im Code ist, werden die
Startwerte per Simulation kalibriert und mit den Kennzahlen vorgelegt. Erst
nach der Bestätigung wird umgesetzt.

## Kalibrierung (12 Testwelten, `npx tsx tools/satisfactionStats.ts`)

Geändert gegenüber den Startwerten:
- **Enge −5 statt −10.** Mit −10 lagen volle Siedlungen nahe der Hauptstadt
  genau bei 0, weil Siedlungen erst bei Überfüllung aussiedeln. Schon
  kleinste Schwankungen führten zu Revolutionen.
- **Verlorene Revolution stapelt sich nicht.** Gestapelte −5 lösten
  Kettenreaktionen aus, mit bis zu 22 Völkern in einer Welt.
- **Anbindung 0,5 bis 4 Reisekosten statt „nah bis weit“.** Reiche sind
  über Straßen eng verbunden: Die halbe Strecke liegt bei 1,25, die längste
  bei 4,75. Mit 10 als „weit“ blieb jede Siedlung im Plus, und nichts
  passierte.
- **Mindestabstand eines neuen Regierungssitzes: 1 Reisekosten.** Der Sitz
  lohnt sich ab 40 Punkten Anbindung, die die Siedlungen zusammen gewinnen.
- **Abwanderung:** Ziele müssen über Straßen in höchstens 8 Reisekosten
  erreichbar und mindestens 10 Punkte zufriedener sein.

Ergebnis nach 300 Jahren, im Mittel (Spanne):

| Kennzahl | mit Zufriedenheit | ohne |
|---|---|---|
| Menschen | 3.400 (1.580–6.480) | 3.860 |
| Siedlungen | 47 | 50 |
| Völker | 7,1 (4–11) | 5,2 |
| Revolutionen | 1,7 (0–7), meist einzelne große Städte (100-Menschen-Regel) | – |
| Abgewanderte Gruppen | 2,8, davon 0,3 zu fremden Völkern | – |
| Zufriedenheit der Siedlungen | Median +7, 10 % unter +1,7, 6 % unter 0 | – |
| Komfortgebäude / Regierungssitze / Luxusgut-Betriebe | 21,5 / 1,2 / 0,2 | – |
| Rechenzeit unter Node | 1,5 ms pro simuliertem Jahr | 1,8 ms |

Nach 100 und 200 Jahren gibt es noch keine Revolution; die ersten kommen,
wenn Reiche groß genug für schlecht angebundene Ränder sind. Die Rechenzeit
ist gesunken, weil die Expansion die überfüllten Felder jetzt einmal sucht
statt einmal pro Volk.


## Nachtrag: Regierungssitze und Ausbreitung (mit dem Handel)

Die Regeln für Regierungssitze, den Ausbreitungsstopp bei Anbindung unter
−15 und „Zufriedenheit zuerst“ (unter 5) sind im Requirement Handel,
Abschnitt 12, beschrieben; sie ersetzen hier die alte Sitzplanung (drei
schlechtest angebundene Siedlungen, Bezahlung nur aus dem eigenen Vorrat,
Unterhalt nur aus der eigenen Ernte).

## Nachtrag: Religion (Entwurf)

Neuer Teilwert **„Creed“** (Wirkungen der Religionen im Volk, Grenze ±8, vorläufig) neben „Leader“ und „Divine“; Chronik-Einträge zu Religionen (Gründung, Spaltung, Verschmelzung, Tod nur wichtig, wenn die Religion einen Gott hat, sonst still; Eigenschaften still), siehe `Requirement Religion.md` §4.4, §9. Der Glaube bleibt bei neuen Völkern unverändert; Rebellenvölker gründen keine eigene Religion (entschieden, dort §3); eine Glaubensspaltung kann zu einer Rebellion führen (**ab Mandat über die Loyalität, nicht mehr über einen Zufriedenheitsteil: der Teilwert „Heresy“ unten ist ersetzt**, `Requirement Mandat.md` §8); alt: neuer Teilwert **„Heresy“**: −6 in jeder Siedlung des Gründervolks der Tochterreligion, klingt linear über 30 Jahre ab, eigene Grenze −10, skaliert durch Religions-Eigenschaften (Inquisition, Open Gates, Syncretic Spirit senken; Holy War, Steadfast Flock erhöhen), endet bei Verschmelzung; die Rebellion läuft über die bestehende Stärkeprüfung (`Requirement Krieg.md` §8), die Rebellen behalten ihren Glauben, Chronik „Rebellion over faith“ (`Requirement Religion.md` §6.4). Zahlen vorläufig. **Erweiterung (Nutzer entschieden, Startwerte):** der Pool wächst auf 38 Eigenschaften (Zufriedenheitswerte der Nr. 25–38 siehe `Requirement Religion.md` §4.2), Grenze ±8 bleibt; der Teilwert „Divine“ (±15, §7.6 Gacha) wirkt mit gestapelten Fähigkeiten (Grateful Hearts/Restless Spirits ×f(k), `Requirement Gacha.md` §7.1a); die Grenze bleibt, **die Simulation prüft**, ob sie durch Stapel (auch von Rivalen) greift.

## Nachtrag: Mandat (Entwurf)

Die Rebellion läuft über **Loyalität, Legitimität und Reichweite** statt über die Stärkeprüfung (`Requirement Mandat.md`). Zufriedenheit < 0 macht eine Siedlung nicht mehr „unzufrieden im Sinn der Rebellion“; der „May rebel“-Marker im Zufriedenheits-Kartenmodus zieht in den neuen Modus „Loyalty“ um (`Requirement Kartenmodi.md`). Die Fähigkeit „Decree of Grace“ (Gacha Nr. 31) und „Grateful Hearts“ wirken auf Legitimität/Loyalität. Teil „Heresy“: Nachtrag Religion oben ist ersetzt durch den Loyalitätsteil „Glaube“ (`Requirement Mandat.md` §2, §8; Gewicht 45, Deckel −50; Heresy ist **kein Zufriedenheitsteil** mehr, Satz „ab“). Vasallen bekommen „Neuer Stamm“ +10, kein „Erfolgreiche/Verlorene Revolution“.
