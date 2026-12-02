// Shared helpers for reading/writing the "currently hosted" stream in KV.
const KEY = "current-host";

const ALIASES = {
  twitch: "twitch", tw: "twitch",
  angelthump: "angelthump", at: "angelthump", angel: "angelthump",
  kick: "kick", k: "kick",
  youtube: "youtube", yt: "youtube",
};
const NAME_RE = {
  twitch: /^[a-z0-9_]{3,25}$/,
  angelthump: /^[a-z0-9_-]{2,30}$/,
  kick: /^[a-z0-9_-]{3,25}$/,
  // YouTube: a channel ID (UC + 22 characters, shows that channel's current live stream)
  // or an 11-character video/live ID. Case-sensitive. @handles are NOT supported.
  youtube: /^(UC[A-Za-z0-9_-]{22}|[A-Za-z0-9_-]{11})$/,
};
const LABEL_RE = /^[A-Za-z0-9_.-]{1,30}$/;

// Accepts: "name" (Twitch), "kick:name" / "k:name", "angelthump:name" / "at:name",
// "youtube:UCxxxxxxxxxxxxxxxxxxxxxx" / "yt:VIDEOID11ch", "@name",
// an optional display label "yt:UCxxxx=CoolName" (no spaces), and URLs such as
// "twitch.tv/name", "kick.com/name", "https://angelthump.com/name",
// "https://www.youtube.com/watch?v=ID", "https://youtu.be/ID", "https://www.youtube.com/channel/UCxxxx".
// Returns { platform, channel, label? } or null.
export function parseTarget(input) {
  if (!input) return null;
  let s = String(input).trim();
  if (s.startsWith("@")) s = s.slice(1);
  let platform = "twitch", label;

  if (/^https?:\/\//i.test(s) || /^(www\.|m\.|player\.)?(twitch\.tv|angelthump\.com|kick\.com|youtube\.com|youtu\.be)\//i.test(s)) {
    try {
      const u = new URL(/^https?:/i.test(s) ? s : "https://" + s);
      const host = u.hostname.toLowerCase().replace(/^(www|m|player)\./, "");
      const parts = u.pathname.split("/").filter(Boolean);
      if (host === "youtu.be") { platform = "youtube"; s = parts[0] || ""; }
      else if (host.endsWith("youtube.com")) {
        platform = "youtube";
        s = u.searchParams.get("v") || u.searchParams.get("channel") ||
            (["channel", "embed", "live", "shorts"].includes(parts[0]) ? parts[1] : "") || "";
      }
      else if (host.endsWith("angelthump.com")) { platform = "angelthump"; s = u.searchParams.get("channel") || parts.pop() || ""; }
      else if (host.endsWith("kick.com")) { platform = "kick"; s = parts.pop() || ""; }
      else if (host.endsWith("twitch.tv")) { s = u.searchParams.get("channel") || parts.pop() || ""; }
      else return null;
    } catch { return null; }
  } else {
    const eq = s.indexOf("=");
    if (eq > 0) { label = s.slice(eq + 1); s = s.slice(0, eq); }
    const m = s.match(/^([A-Za-z]+):(.+)$/);
    if (m) {
      const a = ALIASES[m[1].toLowerCase()];
      if (!a) return null;
      platform = a;
      s = m[2].replace(/^@/, "");
    }
  }

  if (platform !== "youtube") s = s.toLowerCase();
  if (!NAME_RE[platform].test(s)) return null;
  if (label !== undefined && !LABEL_RE.test(label)) return null;
  return label ? { platform, channel: s, label } : { platform, channel: s };
}

export const isClear = v => ["off", "none", "reset", "home", "clear"].includes(String(v || "").trim().toLowerCase());

export const label = t => (t.platform === "twitch" ? t.channel : `${t.platform}:${t.channel}`) + (t.label ? `=${t.label}` : "");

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
