// GET /api/top -> { streams: [{ login, name, viewers, game }] }  (top live Twitch streams)
// Needs secrets TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET (see README).
const LANGUAGE = "en";      // only show streams in this language; set to "" for all languages
const LIMIT = 12;           // how many channels to show in the ribbon
const CACHE_SECONDS = 120;  // results are cached at the edge, so Twitch is only called ~once per 2 min

const TOKEN_KEY = "twitch-app-token";

const fail = (status, msg) =>
  new Response(JSON.stringify({ error: msg }), {
    status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

async function getToken(env, forceNew = false) {
  if (!forceNew) {
    const cached = await env.HOST_KV.get(TOKEN_KEY);
    if (cached) return cached;
  }
  const r = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.TWITCH_CLIENT_ID,
      client_secret: env.TWITCH_CLIENT_SECRET,
      grant_type: "client_credentials",
    }),
  });
  if (!r.ok) throw new Error(`token request failed (${r.status})`);
  const d = await r.json();
  // refresh an hour before it expires (KV minimum TTL is 60s)
  await env.HOST_KV.put(TOKEN_KEY, d.access_token, { expirationTtl: Math.max(60, (d.expires_in || 3600) - 3600) });
  return d.access_token;
}

async function fetchStreams(env, token) {
  const qs = new URLSearchParams({ first: String(LIMIT) });
  if (LANGUAGE) qs.set("language", LANGUAGE);
  return fetch(`https://api.twitch.tv/helix/streams?${qs}`, {
    headers: { Authorization: `Bearer ${token}`, "Client-Id": env.TWITCH_CLIENT_ID },
  });
}

export async function onRequest({ request, env, waitUntil }) {
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) return fail(503, "not configured");

  const cache = caches.default;
  const cacheKey = new Request(new URL("/api/top", request.url).toString());
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  try {
    let r = await fetchStreams(env, await getToken(env));
    if (r.status === 401) r = await fetchStreams(env, await getToken(env, true)); // token revoked/expired
    if (!r.ok) return fail(502, `twitch error (${r.status})`);
    const d = await r.json();
    const streams = (d.data || []).map(s => ({
      login: s.user_login, name: s.user_name, viewers: s.viewer_count, game: s.game_name || "",
    }));
    const res = new Response(JSON.stringify({ streams }), {
      headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
    });
    waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  } catch (e) {
    return fail(502, "lookup failed");
  }
}
