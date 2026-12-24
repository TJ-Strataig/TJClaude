// Passkeys (WebAuthn) in de browser: omzetten tussen wat de server stuurt (JSON) en wat de browser verwacht.

export const passkeysSupported = () => !!(window.PublicKeyCredential && navigator.credentials?.create);

/** Kan dit apparaat zelf een passkey maken (Face ID, vingerafdruk, pincode)? */
export async function canCreateHere() {
  if (!passkeysSupported()) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}

function toBuffer(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)).buffer;
}
const fromBuffer = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const withIds = (list) => (list || []).map((c) => ({ ...c, id: toBuffer(c.id) }));

function toJson(cred) {
  const r = cred.response;
  return {
    id: cred.id,
    rawId: fromBuffer(cred.rawId),
    type: cred.type,
    clientExtensionResults: cred.getClientExtensionResults(),
    response: {
      clientDataJSON: fromBuffer(r.clientDataJSON),
      ...(r.attestationObject
        ? { attestationObject: fromBuffer(r.attestationObject), transports: r.getTransports?.() ?? [] }
        : { authenticatorData: fromBuffer(r.authenticatorData), signature: fromBuffer(r.signature), ...(r.userHandle ? { userHandle: fromBuffer(r.userHandle) } : {}) }),
    },
  };
}

function friendly(e) {
  if (e?.name === "NotAllowedError") return new Error("Geannuleerd, of het duurde te lang. Probeer het opnieuw.");
  if (e?.name === "InvalidStateError") return new Error("Op dit apparaat staat al een passkey voor je account.");
  return new Error("Je apparaat kon de passkey niet gebruiken. Probeer het opnieuw.");
}

export async function createPasskey(o) {
  try {
    return toJson(await navigator.credentials.create({
      publicKey: { ...o, challenge: toBuffer(o.challenge), user: { ...o.user, id: toBuffer(o.user.id) }, excludeCredentials: withIds(o.excludeCredentials) },
    }));
  } catch (e) { throw friendly(e); }
}

export async function usePasskey(o) {
  try {
    return toJson(await navigator.credentials.get({ publicKey: { ...o, challenge: toBuffer(o.challenge), allowCredentials: withIds(o.allowCredentials) } }));
  } catch (e) { throw friendly(e); }
}

/** Naam waaraan je de passkey later herkent in Profiel. */
export function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "Passkey";
}
