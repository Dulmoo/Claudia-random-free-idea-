# Murmelwerk

**Eine Klang-Murmelmaschine für den Browser.** Du baust Maschinen aus Rampen, Klangstäben, Xylophonen, Windmühlen, Portalen und Schwerkraftquellen – Murmeln fallen hindurch, und jede Berührung wird zu einem Ton. Aus Physik wird Musik.

Alles ist selbst geschrieben: eigene 2D-Physik-Engine, eigener Synthesizer auf Basis der Web-Audio-API, eigener Editor, eigener Offline-Renderer für WAV-Export. **Keine Laufzeit-Abhängigkeiten, kein Framework** – reines ES2022 in den Modulen unter `src/`.

## Schnellstart

```bash
npm install          # nur für Build und E2E-Tests nötig (esbuild, playwright)
npm start            # Dev-Server → http://localhost:8080
```

Ohne Server geht es auch: `npm run build` erzeugt **`dist/murmelwerk.html`** – eine einzige, eigenständige Datei (≈ 125 KB), die du per Doppelklick öffnen oder irgendwohin hochladen kannst. Die fertig gebaute Datei liegt bereits im Repository.

| Befehl | Zweck |
|---|---|
| `npm start` | Statischer Dev-Server (`PORT=3000 npm start` für anderen Port) |
| `npm test` | 96 Unit-/Integrationstests (Node-Testrunner, ~1 s) |
| `npm run test:e2e` | 19 Browser-Tests in Headless-Chromium (Playwright), Screenshots in `tests/out/` |
| `npm run build` | Einzeldatei `dist/murmelwerk.html` |
| `node tools/analyze.mjs [preset] [sek]` | Gesundheitsbericht einer Maschine (Ereignisse/s, Murmelbilanz) |

> Für `npm run test:e2e` auf einem frischen Rechner einmalig `npx playwright install chromium` ausführen.

## Ausprobieren in 60 Sekunden

1. Seite öffnen, **„Maschine starten“** klicken (Browser geben Ton erst nach einem Klick frei).
2. **Galerie** öffnen und eine der sieben Beispielmaschinen laden – oder **🎲 Würfeln** für eine zufällige, garantiert klingende Maschine.
3. Ein Bauteil anklicken → rechts Instrument, Tonstufe, Drehtempo usw. ändern; **▶** neben dem Instrument spielt es vor.
4. Links ein Werkzeug wählen (z. B. `K` = Klangstab) und auf der Leinwand ziehen. Mit `Strg+Z` machst du alles rückgängig.
5. **Teilen** kopiert einen Link, der die komplette Maschine enthält. **Datei → Als WAV exportieren** rendert die Maschine als Audiodatei.

## Funktionen

**Physik (eigene Engine, deterministisch)**
- Fester Zeitschritt 1/240 s, Murmeln als rotierende Scheiben mit Coulomb-Reibung und Drehimpuls – sie *rollen* wirklich.
- Kollisionen mit Kreisen und Kapseln (statisch oder bewegt: Windmühlen, Schlägel), Murmel-Murmel-Stöße über Spatial Hash, Uniform-Grid-Broadphase, Durchtunnelungsschutz.
- Förderbänder, Schwerkraftquellen (anziehend/abstoßend), Gebläse, Portale, Fänger mit Recycling zum nächsten Spender.
- Randmodi: Abgrund, geschlossener Kasten, Kreislauf (unten raus → oben rein).
- Gleicher Start = gleiche Maschine = gleicher Klang (seedbarer Zufall).

**Musik & Klang (eigener Synthesizer)**
- 16 Instrumente: Marimba, Glockenspiel, FM-Glocke, Zupfsaite (Karplus-Strong), Kalimba, E-Piano, Flächenklang, Bass, Synth-Pling, Bassdrum, Snare, Hi-Hat, Offene Hi-Hat, Klatschen, Tom und Holzblock – dazu ein „Whoosh“-Effekt für Portale.
- 12 Tonleitern (Pentatonik, Dur, Moll, Dorisch, Lydisch, Hirajoshi …), beliebiger Grundton.
- Anschlagstärke aus der Aufprallgeschwindigkeit, Stereoposition aus der Bildschirmposition.
- Effektkette: Hall (synthetische Impulsantwort), Ping-Pong-Echo im punktierten Achtel, Kompressor.
- **Alles ist tempogekoppelt**: Spender, Windmühlen und Schlägel arbeiten in Schlägen. Die **Quantisierung** (¼, ⅛, Triolen, 1/16) rastet Töne ein – so wird aus Zufall ein Groove.

**Editor**
- 13 Bauteiltypen, schemagesteuertes Eigenschaften-Panel, Mehrfachauswahl, Rahmen-Auswahl, Griffe zum Ziehen von Enden/Richtungen.
- Unbegrenztes Rückgängig/Wiederholen, Kopieren/Einfügen/Duplizieren, Pfeiltasten, Zoom/Pan (Maus, Mausrad, Touch-Pinch).
- Autosave im Browser, Import/Export als JSON, Drag-and-drop von Dateien, Teilen per Link (`#m=…`, deflate-komprimiert).
- Offline-WAV-Export (15–120 s, 16 Bit Stereo) – schneller als Echtzeit.
- Zufallsgenerator mit drei Stilen (Kaskade, Plinko, Planetensystem).
- Responsive: auf Handy/Tablet wird das Panel zur Schublade.

**Darstellung**
- Canvas-Renderer mit Glas-Murmeln (rotierende Highlights), Leuchtspuren, Kollisions-Wellen, Notennamen, Spektrum-Anzeige.

## Beispielmaschinen

| Name | Idee |
|---|---|
| Regenharfe | Plinko-Feld aus klingenden Bolzen, drei Spender in unterschiedlichem Takt |
| Marimba-Treppe | Zwei Xylophon-Treppen laufen gegeneinander, am Ende landet alles auf einer Bassdrum |
| Windmühlen-Walzer | Drei Windmühlen im Dreivierteltakt, Trichter halten die Murmeln im Kreislauf |
| Beat-Box | Rhythmus durch Fallzeit: Jede Murmel fällt genau einen Beat lang – ein komplettes Schlagzeug-/Bass-Pattern nur aus Spendern |
| Endlose Kaskade | Vier Xylophone im Zickzack, unten raus = oben rein: ein Endlos-Kanon |
| Portal-Kanon | Zwei Portal-Paare schließen den Kreis zwischen zwei Treppen |
| Planetarium | Null Schwerkraft, Schwerkraftquellen lassen Murmeln um Klang-Ringe kreisen |

## Bedienung

| Taste | Aktion | Taste | Aktion |
|---|---|---|---|
| `Leertaste` | Start/Pause | `Strg+Z` / `Strg+Y` | Rückgängig / Wiederholen |
| `R` | Zurücksetzen | `Strg+D` | Duplizieren |
| `Entf` | Löschen | `Strg+C` / `Strg+V` | Kopieren / Einfügen |
| `Strg+A` | Alles auswählen | `←↑↓→` | Verschieben (Umschalt grob, Alt fein) |
| `0` | Alles zeigen | `+` / `−` | Zoom |
| `?` | Hilfe | `Esc` | Auswahl aufheben |
| `V M X S K T Y B P W H L C A G F O` | Werkzeuge (Auswahl, Murmel, Radierer, Spender, Klangstab, Trommel, Xylophon, Bolzen, Pilz, Windmühle, Schlägel, Rampe, Förderband, Fänger, Schwerkraft, Gebläse, Portal) | | |

## Dateistruktur

```
index.html              App-Seite (Topbar, Werkzeugleiste, Bühne, Panel, Dialoge)
css/style.css           Dunkles Neon-Theme, responsive Layout
src/
  main.js               Einstiegspunkt
  util/                 math, rng (mulberry32), history (Undo/Redo), codec (Share-Links)
  physics/
    collider.js         Kreise/Kapseln, bewegte Collider
    world.js            Physik-Engine: Schritt, Kollisionen, Sensoren, Spender, Ränder
  machine/
    elements.js         Registry der 13 Bauteile: Parameter-Schema, Geometrie, Hit-Test, Griffe
    model.js            Maschinen-Datenmodell, Validierung/Bereinigung, (De-)Serialisierung
    compile.js          Maschine → Physik-Geometrie
    presets.js          Sieben Beispielmaschinen
    random.js           Deterministischer Zufallsgenerator
  sim/simulation.js     Maschine + Welt + Ereignisse; headless nutzbar
  audio/
    scales.js           Tonleitern, Stufe → MIDI → Frequenz
    instrumentMeta.js   Instrumentenliste (Metadaten)
    mapping.js          Ereignis → Klang, Quantisierung
    dsp.js, wav.js      Karplus-Strong, Hall-Impulsantwort, WAV-Encoder
    instruments.js      16 Synthesizer-Stimmen
    engine.js           Echtzeit-Engine, Effektkette, Stimmenlimit
    offline.js          Offline-Renderer (OfflineAudioContext)
  ui/
    app.js              Zentraler Controller (Transport, Undo, Dateien, Dialoge)
    editor.js           Zeiger-/Tastatur-Interaktion der Leinwand
    renderer.js         Canvas-Zeichnung inkl. Thumbnails
    panels.js           Eigenschaften-Panel (aus dem Schema erzeugt)
    tools.js, camera.js, fx.js
tests/                  96 Node-Tests + e2e.mjs (Playwright)
tools/                  serve.mjs (Dev-Server), build.mjs (Einzeldatei), analyze.mjs
dist/murmelwerk.html    Fertig gebaute Einzeldatei
```

## Architektur in Kürze

```
Maschine (JSON)  ──compile──▶  Physik-Welt  ──Ereignisse──▶  Mapping  ──▶  Audio-Engine (live)
     ▲                              │                           │      └──▶  Offline-Renderer (WAV)
     │                              └────────────▶ Renderer (Canvas)
  Editor / Panels
```

- Die **Maschine** ist reine Daten (JSON). Editor, Presets, Zufallsgenerator, Share-Links und Dateien arbeiten alle darauf.
- Die **Physik** läuft mit festem Schritt und kennt keine Uhr – deshalb liefert die headless Simulation exakt dieselben Ereignisse wie die Live-Ansicht. Der WAV-Export nutzt genau das.
- **Ereignisse** (Treffer, Portal, Fang) werden im Mapping zu Klängen (Instrument, MIDI-Note, Lautstärke, Panorama) und – mit Quantisierung – auf der Audio-Uhr eingeplant.

## Technische Entscheidungen

- **Warum kein Framework?** Die Hot-Paths (Physik, Zeichnen, Audio) brauchen volle Kontrolle; die UI ist klein genug für eine schlanke DOM-Hilfsfunktion `h()`.
- **Warum feste Zeitschritte?** Determinismus: Share-Links und WAV-Export reproduzieren exakt, was man live hört.
- **Warum Synthese statt Samples?** Null Downloads, beliebige Tonhöhen, identischer Code live und offline.
- **Warum rollende Murmeln?** Reibung plus Drehimpuls machen die Bewegung glaubwürdig und erzeugen natürliche Variation – das macht die Musik lebendig.

## Browser

Entwickelt und automatisiert getestet mit Chromium (Chrome/Edge); Firefox und Safari sollten dank Standard-APIs funktionieren, sind aber nicht Teil der Testsuite. Benötigt Web Audio, `CompressionStream` (für kurze Share-Links; ohne wird unkomprimiertes JSON verwendet) und `<dialog>`.

## Lizenz

MIT
