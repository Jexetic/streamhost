import { parseTarget, label, setHost } from "../lib/channel.js";

const reply = (content, ephemeral = false) =>
  new Response(JSON.stringify({ type: 4, data: { content, flags: ephemeral ? 64 : 0 } }),
    { headers: { "Content-Type": "application/json" } });

const hex = s => new Uint8Array(s.match(/../g).map(h => parseInt(h, 16)));

async function verify(publicKey, signature, timestamp, body) {
  try {
    const data = new TextEncoder().encode(timestamp + body);
    try {
      const key = await crypto.subtle.importKey("raw", hex(publicKey), { name: "Ed25519" }, false, ["verify"]);
      return await crypto.subtle.verify("Ed25519", key, hex(signature), data);
    } catch {
      const alg = { name: "NODE-ED25519", namedCurve: "NODE-ED25519" };
      const key = await crypto.subtle.importKey("raw", hex(publicKey), alg, false, ["verify"]);
      return await crypto.subtle.verify("NODE-ED25519", key, hex(signature), data);
    }
  } catch {
    return false;
  }
}

export async function onRequestPost({ request, env }) {
  const sig = request.headers.get("X-Signature-Ed25519");
  const ts = request.headers.get("X-Signature-Timestamp");
  const body = await request.text();
  if (!sig || !ts || !env.DISCORD_PUBLIC_KEY || !(await verify(env.DISCORD_PUBLIC_KEY, sig, ts, body))) {
    return new Response("Bad signature", { status: 401 });
  }

  const i = JSON.parse(body);
  if (i.type === 1) return new Response(JSON.stringify({ type: 1 }), { headers: { "Content-Type": "application/json" } }); // PING

  if (i.type === 2) { // slash command
    const user = (i.member && i.member.user) || i.user;

    // Optional hard allow-list on top of Discord's own command permissions
    const allow = (env.DISCORD_ALLOWED_USERS || "").split(",").map(s => s.trim()).filter(Boolean);
    if (allow.length && !allow.includes(user.id)) return reply("You're not allowed to do that.", true);

    if (i.data.name === "unhost") {
      await setHost(env, null, `discord:${user.username}`);
      return reply("Back to the home stream.");
    }
    if (i.data.name === "host") {
      const opt = (i.data.options || []).find(o => o.name === "channel");
      const target = parseTarget(opt && opt.value);
      if (!target) return reply("That doesn't look like a valid channel. Use `name` for Twitch, `kick:name`, `at:name` for AngelThump, or `yt:ID` for YouTube (channel ID starting with UC, or a video ID).", true);
      await setHost(env, target, `discord:${user.username}`);
      return reply(`Now hosting **${label(target)}**.`);
    }
  }
  return reply("Unknown command.", true);
}
