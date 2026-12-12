// The family word unlocks the GitHub key stored in login.json. The key itself is
// never in the repo in readable form. Used by the page and by scripts/setup.js.
const enc = new TextEncoder();

export const toB64 = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
export const fromB64 = text => Uint8Array.from(atob(text.replace(/\s/g, '')), c => c.charCodeAt(0));

// Phones like to add capitals and spaces; neither should stop anyone logging in.
const tidy = word => String(word).normalize('NFC').toLowerCase().replace(/\s+/g, '');

async function keyFrom(word, salt) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(tidy(word)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 }, raw,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(token, word) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(word, salt), enc.encode(token));
  return { salt: toB64(salt), iv: toB64(iv), data: toB64(new Uint8Array(data)) };
}

/** The GitHub key, or null when the word is wrong. */
export async function unseal(sealed, word) {
  const key = await keyFrom(word, fromB64(sealed.salt));
  try {
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv) }, key, fromB64(sealed.data));
    return new TextDecoder().decode(data);
  } catch {
    return null;
  }
}
