// Shared helpers for reading/writing the "currently hosted" stream in KV.
const KEY = "current-host";

const ALIASES = { twitch: "twitch", tw: "twitch", angelthump: "angelthump", at: "angelthump", angel: "angelthump", kick: "kick", k: "kick" };
const NAME_RE = { twitch: /^[a-z0-9_]{3,25}$/, angelthump: /^[a-z0-9_-]{2,30}$/, kick: /^[a-z0-9_-]{3,25}$/ };

// Accepts: "name" (Twitch), "angelthump:name" / "at:name", "kick:name" / "k:name", "@name",
// "twitch.tv/name", "kick.com/name", "https://angelthump.com/name", "https://player.angelthump.com/?channel=name"
// Returns { platform, channel } or null.
export function parseTarget(input) {
  if (!input) return null;
  let s = String(input).trim().toLowerCase().replace(/^@/, "");
  let platform = "twitch";

  if (/^https?:\/\//.test(s) || /^(www\.|player\.)?(twitch\.tv|angelthump\.com|kick\.com)\//.test(s)) {
    try {
      const u = new URL(/^https?:/.test(s) ? s : "https://" + s);
      const host = u.hostname.replace(/^www\./, "");
      if (host.endsWith("angelthump.com")) platform = "angelthump";
      else if (host.endsWith("kick.com")) platform = "kick";
      else if (!host.endsWith("twitch.tv")) return null;
      s = u.searchParams.get("channel") || u.pathname.split("/").filter(Boolean).pop() || "";
    } catch { return null; }
  } else {
    const m = s.match(/^([a-z]+):(.+)$/);
    if (m) {
      if (!ALIASES[m[1]]) return null;
      platform = ALIASES[m[1]];
      s = m[2].replace(/^@/, "");
    }
  }
  return NAME_RE[platform].test(s) ? { platform, channel: s } : null;
}

export const isClear = v => ["off", "none", "reset", "home", "clear"].includes(String(v || "").trim().toLowerCase());

export const label = t => (t.platform === "twitch" ? t.channel : `${t.platform}:${t.channel}`);

export async function getHost(env) {
  const v = await env.HOST_KV.get(KEY, "json");
  if (!v || !v.channel) return { platform: null, channel: null, by: null, at: null };
  return { platform: v.platform || "twitch", channel: v.channel, by: v.by, at: v.at }; // old entries had no platform
}

export async function setHost(env, target, by) {
  if (!target) {
    await env.HOST_KV.delete(KEY);
    return { platform: null, channel: null, by, at: Date.now() };
  }
  const v = { platform: target.platform, channel: target.channel, by, at: Date.now() };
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
