// Share-link codec: machine -> compact URL-safe string (deflate-raw + base64url when available).

import { deserialize, serialize } from '../machine/model.js';

export function bytesToB64url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlToBytes(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

const hasCompression = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

/** "z…" = compressed, "j…" = plain JSON bytes. */
export async function encodeMachine(machine) {
  const raw = new TextEncoder().encode(serialize(machine));
  if (hasCompression()) return `z${bytesToB64url(await pipe(raw, new CompressionStream('deflate-raw')))}`;
  return `j${bytesToB64url(raw)}`;
}

export async function decodeMachine(code) {
  if (typeof code !== 'string' || code.length < 2) throw new Error('Leerer oder ungültiger Link.');
  const kind = code[0];
  const body = code.slice(1);
  if (!/^[A-Za-z0-9_-]+$/.test(body)) throw new Error('Ungültige Zeichen im Link.');
  let bytes = b64urlToBytes(body);
  if (kind === 'z') {
    if (!hasCompression()) throw new Error('Dieser Browser kann komprimierte Links nicht öffnen.');
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  } else if (kind !== 'j') {
    throw new Error('Unbekanntes Link-Format.');
  }
  return deserialize(new TextDecoder().decode(bytes));
}
