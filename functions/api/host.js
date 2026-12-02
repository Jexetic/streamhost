import { parseTarget, isClear, label, getHost, setHost, safeEqual } from "../lib/channel.js";

const text = (s, status = 200) =>
  new Response(s, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
const json = o =>
  new Response(JSON.stringify(o), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// GET  /api/host                                    -> { platform, channel, by, at }  (public, used by the page)
// GET  /api/host?key=SECRET&channel=name            -> host a Twitch channel
// GET  /api/host?key=SECRET&channel=angelthump:name -> host an AngelThump channel
// GET  /api/host?key=SECRET&channel=kick:name       -> host a Kick channel
// GET  /api/host?key=SECRET&channel=yt:UCxxxx       -> host a YouTube channel's live stream (or yt:VIDEOID)
// GET  /api/host?key=SECRET&channel=off             -> clear host
export async function onRequest({ request, env }) {
  const url = new URL(request.url);

  if (!url.searchParams.has("key") && !url.searchParams.has("channel")) {
    return json(await getHost(env));
  }

  if (!env.HOST_KEY || !safeEqual(url.searchParams.get("key"), env.HOST_KEY)) {
    return text("Unauthorized", 401);
  }

  const raw = url.searchParams.get("channel");
  if (isClear(raw)) {
    await setHost(env, null, "twitch");
    return text("Hosting cleared - back to the home stream.");
  }
  const target = parseTarget(raw);
  if (!target) return text("Usage: !host channelname  or  kick:name  or  at:name  or  yt:CHANNEL_OR_VIDEO_ID  (or !unhost)", 400);

  await setHost(env, target, "twitch");
  return text(`Now hosting ${label(target)}`);
}
