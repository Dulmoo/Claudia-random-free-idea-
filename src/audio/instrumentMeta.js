// Instrument catalogue (labels, colours). The actual synthesis lives in instruments.js.

export const INSTRUMENTS = [
  { id: 'marimba', label: 'Marimba', group: 'Melodie', hue: 28 },
  { id: 'glocken', label: 'Glockenspiel', group: 'Melodie', hue: 190 },
  { id: 'bell', label: 'FM-Glocke', group: 'Melodie', hue: 275 },
  { id: 'pluck', label: 'Zupfsaite', group: 'Melodie', hue: 130 },
  { id: 'kalimba', label: 'Kalimba', group: 'Melodie', hue: 330 },
  { id: 'epiano', label: 'E-Piano', group: 'Melodie', hue: 8 },
  { id: 'pad', label: 'Flächenklang', group: 'Melodie', hue: 245 },
  { id: 'bass', label: 'Bass', group: 'Melodie', hue: 350 },
  { id: 'pling', label: 'Synth-Pling', group: 'Melodie', hue: 160 },
  { id: 'kick', label: 'Bassdrum', group: 'Schlagzeug', hue: 355, perc: true },
  { id: 'snare', label: 'Snare', group: 'Schlagzeug', hue: 45, perc: true },
  { id: 'hat', label: 'Hi-Hat', group: 'Schlagzeug', hue: 58, perc: true },
  { id: 'ohat', label: 'Offene Hi-Hat', group: 'Schlagzeug', hue: 72, perc: true },
  { id: 'clap', label: 'Klatschen', group: 'Schlagzeug', hue: 318, perc: true },
  { id: 'tom', label: 'Tom', group: 'Schlagzeug', hue: 18, perc: true },
  { id: 'wood', label: 'Holzblock', group: 'Schlagzeug', hue: 38, perc: true },
];

/** Internal effect sounds that cannot be chosen in the UI. */
export const SFX_IDS = ['whoosh'];

const byId = new Map(INSTRUMENTS.map((i) => [i.id, i]));

export const instrumentById = (id) => byId.get(id) ?? null;
export const isPercussion = (id) => !!byId.get(id)?.perc;
export const isValidInstrument = (id) => id === 'none' || byId.has(id);
export const hueForInstrument = (id, fallback = 210) => byId.get(id)?.hue ?? fallback;
