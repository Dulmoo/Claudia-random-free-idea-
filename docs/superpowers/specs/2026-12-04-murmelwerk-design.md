# Murmelwerk – Designdokument

Stand: 2026-12-04 · Status: umgesetzt

## Absicht

Eine Web-App, in der man **Klang-Murmelmaschinen** baut: Murmeln rollen durch selbst gebaute Konstruktionen, und jede Berührung erzeugt einen Ton. Die Faszination liegt darin, dass aus einfacher Physik Melodien, Rhythmen und Klangteppiche entstehen – und dass man sie live umbauen kann.

Das Projekt entstand aus der Vorgabe „völlig freie Hand“. Gewählt wurde ein Thema, das **Physik, Audio-Synthese, Editor-UX und Rendering** in einem Produkt verbindet, vollständig ohne Fremdbibliotheken auskommt und sich automatisiert gut testen lässt (deterministische Simulation).

## Ziele

- Sofort verständlich und lohnend: Startbildschirm → ein Klick → es klingt.
- Eigene Physik-Engine mit glaubwürdigem Rollen, stabil bei hohen Geschwindigkeiten.
- Musikalisch sinnvoll statt Geräuschbrei: Tonleitern, Tempo, Quantisierung.
- Vollwertiger Editor: Werkzeuge, Eigenschaften, Undo/Redo, Mehrfachauswahl, Teilen, Import/Export.
- Reproduzierbarkeit: dieselbe Maschine klingt immer gleich (Share-Link, WAV-Export).
- Läuft ohne Build, ohne Abhängigkeiten, auch als eine einzelne HTML-Datei.

## Nicht-Ziele

- Keine 3D-Physik, keine Soft-Bodies, keine Netzwerk-Funktionen oder Konten.
- Kein Mehrspur-Sequencer oder DAW-Ersatz; Musik entsteht ausschließlich aus Maschinenereignissen.
- Keine Sample-Bibliothek: Klänge werden synthetisiert.

## Anti-Ziele (wäre ein Fehlschlag, selbst wenn es technisch läuft)

- Dauerhaft stille oder „tote“ Maschinen (jede Galerie-Maschine und jede Zufallsmaschine muss klingen – per Test abgesichert).
- Ton-Salat durch zu viele gleichzeitige Stimmen oder Clipping.
- Timing-Jitter durch Abhängigkeit von der Frame-Rate.

## Ansätze, die erwogen wurden

| Ansatz | Vorteil | Nachteil | Entscheidung |
|---|---|---|---|
| **A: Eigene Physik + Web-Audio-Synthese, Vanilla-ES-Module** | volle Kontrolle, deterministisch, null Abhängigkeiten, headless testbar | mehr Eigenleistung | **gewählt** |
| B: Matter.js/Box2D + Tone.js | schneller am Start | Fremdcode, schwer deterministisch zu machen, weniger „aus einem Guss“, größere Datei | verworfen |
| C: Reiner Sequencer mit Murmel-Optik | einfach, Timing perfekt | verfehlt den Reiz echter Physik | verworfen |

Innerhalb von A wurden zwei Detailentscheidungen getroffen:

1. **Rollen über Drehimpuls** (Murmel als Scheibe mit Trägheitsmoment ½mr², Coulomb-Reibung am Kontakt) statt einfacher Dämpfung. Teurer, aber Bewegung und Verteilung der Aufprallstärken wirken natürlich.
2. **Zeit-Domäne der Quantisierung = Simulationszeit.** Ereignisse werden in Simulationszeit auf ein Raster gerundet und erst dann in Audio-Zeit umgerechnet. So klingt Live-Wiedergabe und Offline-Render identisch, auch bei geänderter Wiedergabegeschwindigkeit.

## Architektur

```
Maschine (JSON) ─compile→ Physik-Welt ─Ereignisse→ Mapping ─→ Audio-Engine (live)
      ▲                        │                       └────→ Offline-Renderer → WAV
   Editor/Panels               └──────→ Renderer (Canvas)
```

- **Daten zuerst:** Die Maschine ist ein schlichtes JSON-Objekt (`settings` + `elements[]`). Jede Eingabequelle (Editor, Preset, Generator, Link, Datei) erzeugt es, jede Ausgabe (Physik, Renderer, Audio, Export) liest es. `deserialize` bereinigt *alles* (Bereiche, doppelte IDs, unbekannte Typen), damit fremde Eingaben nie die App zerstören.
- **Bauteil-Registry:** `ELEMENTS` beschreibt jedes Bauteil einmal (Parameter-Schema, Physik-Geometrie, Hit-Test, Griffe). Das Eigenschaften-Panel, die Validierung und die Physik-Kompilierung werden daraus abgeleitet – ein neues Bauteil braucht nur einen Eintrag plus Zeichenfunktion.
- **Physik:** fester Schritt 1/240 s, Collider als Kreise und Kapseln (statisch oder kinematisch, parametrisiert durch Drehung/Pendel), Uniform-Grid-Broadphase, Murmel-Murmel über Spatial Hash, Durchtunnelungsschutz über die Vorposition, zwei Kollisionsdurchläufe. Murmeln, die sich nicht mehr bewegen, lösen sich nach acht Sekunden auf; im Kreislauf-Modus wird die Wiedereintrittsgeschwindigkeit begrenzt, damit sich keine Energie aufschaukelt.
- **Tempokopplung:** Spenderintervalle, Windmühlenumdrehungen und Schlägelpendel sind in Schlägen definiert. Die Beat-Box nutzt zusätzlich die Fallzeit (≈ 1 Beat) als „Wartezeit“, sodass Schlagzeugtreffer auf dem Raster landen (per Test < 30 ms Abweichung).
- **Audio:** Stimmen sind reine Funktionen `(ctx, ziel, zeit, frequenz, lautstärke)` und laufen unverändert auf `AudioContext` und `OfflineAudioContext`. Master-Kette: Eingang → Trocken/Hall/Ping-Pong-Echo → Master → Kompressor → Analyser. Stimmenlimit schützt vor Überlast.
- **UI:** Ein zentraler `App`-Controller besitzt Zustand und Modell; `Editor` (Zeiger/Tastatur), `Panels` (Eigenschaften), `Renderer` (Canvas) sind austauschbare Teile. Undo/Redo arbeitet mit Snapshots (Maschinen sind klein), jede Geste erzeugt genau einen Undo-Punkt.

## Qualitätssicherung

- **96 Unit-/Integrationstests** (Physik-Invarianten, Tonleitern/Mapping, Modellvalidierung, Codec, Undo, DSP-Funktionen, Presets laufen und klingen, Generator-Zuverlässigkeit über viele Seeds).
- **19 E2E-Tests** in Headless-Chromium: keine Konsolenfehler, alle Presets starten und erzeugen Töne, Zeichnen/Auswählen/Verschieben/Löschen/Undo, Tastenkürzel, Zoom/Pan (Maus und Touch-Pinch), Share-Link-Round-Trip, JSON- und WAV-Export (Header, Länge, nicht stumm), Autosave, mobile Ansicht und die gebaute Einzeldatei per `file://`.
- `tools/analyze.mjs` misst die „Gesundheit“ einer Maschine (Ereignisse pro Sekunde, Murmelbilanz, ob die zweite Hälfte so lebendig ist wie die erste).

## Dem Umsetzer überlassen / eigene Entscheidungen

- Kosmetik: Farbpalette (dunkles Neon, Cyan/Pink), Glas-Murmeln, Leuchtspuren.
- Standardwerte (z. B. Quantisierungs-Toleranz `QUANT_GRACE = 0.3`, Stimmenlimit 56 live / 160 offline).
- Sprache der Oberfläche: Deutsch.

## Mögliche Erweiterungen

MIDI-Ausgabe, Sample-Import, Maschinen-Bibliothek mit Community-Upload, Kollaboratives Bauen, weitere Bauteile (Federn, Trampolin, Seile).
