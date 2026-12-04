// Toolbar definitions: which tool creates which element, hotkeys, icons and status hints.

const svg = (body) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const TOOLS = [
  { id: 'select', label: 'Auswahl', key: 'v', group: 'Werkzeuge', hint: 'Klicken zum Auswählen, ziehen zum Verschieben, Rahmen aufziehen für Mehrfachauswahl. Entf löscht.', icon: svg('<path d="M5 3l14 8-6 2-3 6z"/>') },
  { id: 'marble', label: 'Murmel setzen', key: 'm', group: 'Werkzeuge', hint: 'Klicken (oder gedrückt halten), um Murmeln von Hand fallen zu lassen.', icon: svg('<circle cx="12" cy="12" r="7"/><path d="M9 9.5a3.5 3.5 0 0 1 3-1.7"/>') },
  { id: 'erase', label: 'Radierer', key: 'x', group: 'Werkzeuge', hint: 'Klicken oder darüberziehen, um Bauteile zu entfernen.', icon: svg('<path d="M4 15l8-9 8 7-5 6H8z"/><path d="M9 20h11"/>') },

  { id: 'emitter', type: 'emitter', label: 'Spender', key: 's', group: 'Quellen', hint: 'Klicken zum Platzieren. Der Pfeil zeigt die Abwurfrichtung (am Griff drehen).', icon: svg('<circle cx="12" cy="8" r="4"/><path d="M12 13v7M9 17l3 3 3-3"/>') },

  { id: 'bar', type: 'bar', label: 'Klangstab', key: 'k', group: 'Klang', hint: 'Ziehen, um einen Stab zu zeichnen. Umschalt = 15°-Winkel.', icon: svg('<path d="M4 17L20 9"/><circle cx="12" cy="13" r="1.4" fill="currentColor"/>') },
  { id: 'drum', type: 'bar', preset: { inst: 'snare', bounce: 0.35 }, label: 'Trommel', key: 't', group: 'Klang', hint: 'Ziehen, um ein Trommelfell zu zeichnen (Klangstab mit Schlagzeug-Klang).', icon: svg('<ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M4 9v7c0 1.7 3.6 3 8 3s8-1.3 8-3V9"/>') },
  { id: 'xylo', type: 'xylo', label: 'Xylophon', key: 'y', group: 'Klang', hint: 'Ziehen: Eine Treppe aus Klangplatten, jede mit der nächsten Tonstufe.', icon: svg('<path d="M3 7h5M8 11h5M13 15h5M18 19h3"/>') },
  { id: 'peg', type: 'peg', label: 'Bolzen', key: 'b', group: 'Klang', hint: 'Klicken, um klingende Bolzen zu setzen.', icon: svg('<circle cx="12" cy="12" r="3.2" fill="currentColor"/><circle cx="12" cy="12" r="7" opacity=".45"/>') },
  { id: 'bumper', type: 'bumper', label: 'Pilz', key: 'p', group: 'Klang', hint: 'Klicken: Ein Bumper, der Murmeln mit Schwung zurückwirft.', icon: svg('<path d="M4 15a8 8 0 0 1 16 0z"/><path d="M10 15v5h4v-5"/>') },
  { id: 'spinner', type: 'spinner', label: 'Windmühle', key: 'w', group: 'Klang', hint: 'Klicken: Rotierende Arme im Takt der Maschine.', icon: svg('<circle cx="12" cy="12" r="1.6"/><path d="M12 10.4V3M13.6 12H21M12 13.6V21M10.4 12H3"/>') },
  { id: 'paddle', type: 'paddle', label: 'Schlägel', key: 'h', group: 'Klang', hint: 'Klicken: Ein pendelnder Arm, der Murmeln im Takt wegkickt.', icon: svg('<circle cx="6" cy="18" r="2"/><path d="M7.5 16.5L19 5"/><path d="M14 4a10 10 0 0 1 6 6" opacity=".5"/>') },

  { id: 'wall', type: 'wall', label: 'Rampe', key: 'l', group: 'Aufbau', hint: 'Ziehen, um eine stumme Rampe zu zeichnen.', icon: svg('<path d="M3 8l18 8"/>') },
  { id: 'conveyor', type: 'conveyor', label: 'Förderband', key: 'c', group: 'Aufbau', hint: 'Ziehen: Das Band transportiert Murmeln in Richtung des Endpunkts.', icon: svg('<rect x="3" y="10" width="18" height="5" rx="2.5"/><path d="M9 12.5h3m-1.2-1.2l1.2 1.2-1.2 1.2" /><path d="M5 18h14" opacity=".4"/>') },
  { id: 'catcher', type: 'catcher', label: 'Fänger', key: 'a', group: 'Aufbau', hint: 'Klicken: Fängt Murmeln ein und schickt sie zum Spender zurück.', icon: svg('<path d="M5 8c0 6 2.5 10 7 10s7-4 7-10"/><path d="M4 8h16"/>') },

  { id: 'well', type: 'well', label: 'Schwerkraft', key: 'g', group: 'Felder', hint: 'Klicken: Eine Quelle, die Murmeln anzieht (negative Stärke stößt ab).', icon: svg('<circle cx="12" cy="12" r="2"/><circle cx="12" cy="12" r="5.5" opacity=".6"/><circle cx="12" cy="12" r="9" opacity=".3"/>') },
  { id: 'fan', type: 'fan', label: 'Gebläse', key: 'f', group: 'Felder', hint: 'Klicken: Pustet Murmeln in eine Richtung (am Griff drehen).', icon: svg('<path d="M4 8h10a3 3 0 1 0-3-3M4 12h14a3 3 0 1 1-3 3M4 16h7"/>') },
  { id: 'portal', type: 'portal', label: 'Portal', key: 'o', group: 'Felder', hint: 'Ziehen: Zwei verbundene Tore – was hineinfällt, kommt am anderen Ende heraus.', icon: svg('<ellipse cx="7" cy="12" rx="3" ry="6"/><ellipse cx="17" cy="12" rx="3" ry="6"/><path d="M10 12h4" stroke-dasharray="1.5 2.5"/>') },
];

export const toolById = (id) => TOOLS.find((t) => t.id === id) ?? null;
export const toolByKey = (key) => TOOLS.find((t) => t.key === key) ?? null;
