// Scales and pitch helpers. Pure functions, no Web Audio.

export const SCALES = {
  pentMajor: { name: 'Pentatonik Dur', steps: [0, 2, 4, 7, 9] },
  pentMinor: { name: 'Pentatonik Moll', steps: [0, 3, 5, 7, 10] },
  major: { name: 'Dur (Ionisch)', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: 'Moll (Äolisch)', steps: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { name: 'Dorisch', steps: [0, 2, 3, 5, 7, 9, 10] },
  lydian: { name: 'Lydisch', steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { name: 'Mixolydisch', steps: [0, 2, 4, 5, 7, 9, 10] },
  harmonicMinor: { name: 'Harmonisch Moll', steps: [0, 2, 3, 5, 7, 8, 11] },
  hirajoshi: { name: 'Hirajoshi', steps: [0, 2, 3, 7, 8] },
  blues: { name: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
  wholeTone: { name: 'Ganztonleiter', steps: [0, 2, 4, 6, 8, 10] },
  chromatic: { name: 'Chromatisch', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

export const SCALE_IDS = Object.keys(SCALES);

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B', 'H'];

const BASE_MIDI = 60; // degree 0 of the root sits around middle C

/** Scale degree (can be negative) + octave offset -> MIDI note number. */
export function degreeToMidi(scaleId, root, degree, octave = 0) {
  const steps = (SCALES[scaleId] ?? SCALES.major).steps;
  const n = steps.length;
  const deg = Math.round(degree);
  const oct = Math.floor(deg / n);
  const idx = ((deg % n) + n) % n;
  const rootOffset = root <= 6 ? root : root - 12; // keep the key centred around middle C
  return BASE_MIDI + rootOffset + 12 * (oct + Math.round(octave)) + steps[idx];
}

export const midiToFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export function noteName(midi) {
  const m = Math.round(midi);
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}
