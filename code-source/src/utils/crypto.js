// Hachage des mots de passe (PBKDF2-SHA256) et empreintes du journal (SHA-256).
// Aucun mot de passe n'est jamais stocké en clair.

const enc = new TextEncoder();
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPassword(password, saltB64, iterations = 150000) {
  const salt = saltB64 ? fromB64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return { salt: toB64(salt), hash: toB64(bits), iter: iterations };
}

export async function verifyPassword(password, stored) {
  if (!stored || !stored.salt) return false;
  const h = await hashPassword(password, stored.salt, stored.iter);
  return h.hash === stored.hash;
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
