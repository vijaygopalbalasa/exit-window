// One place for request-field limits, shared by every route that accepts them.
export const FCM_TOKEN = /^[A-Za-z0-9_:.\-]{1,4096}$/;
export const validFcmToken = (t) => typeof t === "string" && FCM_TOKEN.test(t);
export const validAddress = (a) => typeof a === "string" && a.length >= 32 && a.length <= 44 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(a);
// A signed SIWS message is well under 1 KB; allow double base64 encoding with room to spare.
export const validSignedMessage = (m) => typeof m === "string" && m.length >= 1 && m.length <= 8192;
export const validSignature = (s) => typeof s === "string" && s.length >= 1 && s.length <= 512;
