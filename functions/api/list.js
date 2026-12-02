import { parseTarget, label, isClear, safeEqual } from "../lib/channel.js";

// The ribbon list: a manual list of channels kept in KV.
//
// Public:
//   GET /api/list                 -> { items: [{ platform, channel }] }   (used by the page)
//   GET /api/list?format=text     -> "shroud, kick:xqc, ..."              (for a chat command)
// Needs ?key=HOST_KEY:
//   GET /api/list?key=K&set=a,b,kick:c    replace the whole list ("off" empties it)
//   GET /api/list?key=K&add=a,b           add channels
//   GET /api/list?key=K&remove=a,b        remove channels
const KEY = "ribbon-list";
const MAX_ITEMS = 30;
const CACHE_SECONDS = 60;

const text = (s, status = 200) =>
  new Response(s.length > 380 ? s.slice(0, 377) + "..." : s, {
    status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });

const same = (a, b) => a.platform === b.platform && a.channel === b.channel;
const fmt = items => (items.length ? items.map(label).join(", ") : "(empty)");

// "shroud, kick:xqc  at:foo" -> { items, bad }   (commas and spaces both work as separators)
function parseList(str) {
  const items = [], bad = [];
  for (const raw of String(str || "").split(/[\s,]+/).filter(Boolean)) {
    const t = parseTarget(raw);
    if (!t) { bad.push(raw); continue; }
    if (!items.some(i => same(i, t))) items.push(t);
  }
  return { items, bad };
}

export async function onRequest({ request, env, waitUntil }) {
  const p = new URL(request.url).searchParams;
  const writing = p.has("set") || p.has("add") || p.has("remove");
  const cacheKey = new Request(new URL("/api/list", request.url).toString());

  // ---- public reads ----
  if (!writing && !p.has("key")) {
    if (p.get("format") === "text") {
      return text(fmt((await env.HOST_KV.get(KEY, "json")) || []));
    }
    const cache = caches.default;
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const items = (await env.HOST_KV.get(KEY, "json")) || [];
    const res = new Response(JSON.stringify({ items }), {
      headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
    });
    waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  }

  // ---- writes (need the key) ----
  if (!env.HOST_KEY || !safeEqual(p.get("key"), env.HOST_KEY)) return text("Unauthorized", 401);

  let current = (await env.HOST_KV.get(KEY, "json")) || [];
  if (!writing) return text(`List (${current.length}): ${fmt(current)}`);

  let bad = [];
  if (p.has("set")) {
    const raw = p.get("set").trim();
    if (!raw) return text("Usage: set a, b, kick:c   (or: set off)", 400);
    if (isClear(raw)) {
      current = [];
    } else {
      const r = parseList(raw);
      if (!r.items.length) return text(`No valid channels. Ignored: ${r.bad.join(", ")}`, 400);
      current = r.items; bad = r.bad;
    }
  } else if (p.has("add")) {
    const r = parseList(p.get("add"));
    if (!r.items.length) return text(`No valid channels to add.${r.bad.length ? " Ignored: " + r.bad.join(", ") : ""}`, 400);
    for (const t of r.items) if (!current.some(c => same(c, t))) current.push(t);
    bad = r.bad;
  } else {
    const r = parseList(p.get("remove"));
    current = current.filter(c => !r.items.some(t => same(c, t)));
    bad = r.bad;
  }

  const capped = current.length > MAX_ITEMS;
  current = current.slice(0, MAX_ITEMS);
  if (current.length) await env.HOST_KV.put(KEY, JSON.stringify(current));
  else await env.HOST_KV.delete(KEY);
  await caches.default.delete(cacheKey); // refresh this region's cache right away

  let msg = `List now has ${current.length}: ${fmt(current)}`;
  if (capped) msg += ` (max ${MAX_ITEMS})`;
  if (bad.length) msg += ` | Ignored: ${bad.join(", ")}`;
  return text(msg);
}
