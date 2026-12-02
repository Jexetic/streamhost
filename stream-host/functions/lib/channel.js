// Shared helpers for reading/writing the "currently hosted" channel in KV.
const KEY = "current-host";

// Accepts "name", "@name", "twitch.tv/name", "https://www.twitch.tv/name"
export function normalize(input) {
  if (!input) return null;
  let s = String(input).trim().toLowerCase();
  s = s.replace(/^@/, "").split(/[?#]/)[0].replace(/\/+$/, "");
  s = s.split("/").pop();
  return /^[a-z0-9_]{3,25}$/.test(s) ? s : null;
}

export const isClear = v => ["off", "none", "reset", "home", "clear"].includes(String(v || "").trim().toLowerCase());

export async function getHost(env) {
  const v = await env.HOST_KV.get(KEY, "json");
  return v || { channel: null, by: null, at: null };
}

export async function setHost(env, channel, by) {
  if (channel === null) {
    await env.HOST_KV.delete(KEY);
    return { channel: null, by, at: Date.now() };
  }
  const v = { channel, by, at: Date.now() };
  await env.HOST_KV.put(KEY, JSON.stringify(v));
  return v;
}

export function safeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
