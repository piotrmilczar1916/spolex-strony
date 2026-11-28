export interface EncPayload {
  v: 1;
  salt: string;
  iv: string;
  ct: string;
}

export class WrongPasswordError extends Error {
  constructor() {
    super('Nieprawidłowe hasło');
  }
}

const DEFAULT_ITERATIONS = 600_000;
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const b64 = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson(data: unknown, password: string, iterations = DEFAULT_ITERATIONS): Promise<EncPayload> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iterations);
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

export async function decryptJson<T>(payload: EncPayload, password: string, iterations = DEFAULT_ITERATIONS): Promise<T> {
  const key = await deriveKey(password, unb64(payload.salt), iterations);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(payload.iv) }, key, unb64(payload.ct));
  } catch {
    throw new WrongPasswordError();
  }
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export function generatePassword(): string {
  const groups: string[] = [];
  const rnd = crypto.getRandomValues(new Uint32Array(16));
  for (let g = 0; g < 4; g++) {
    let s = '';
    for (let i = 0; i < 4; i++) s += ALPHABET[rnd[g * 4 + i] % ALPHABET.length];
    groups.push(s);
  }
  return groups.join('-');
}
