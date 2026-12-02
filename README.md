# Stream Host (Cloudflare Pages + Functions + KV)

Your Twitch chat in a sidebar, with a player that shows another stream when you
(or your mods) tell it to. If your own channel goes live, the site redirects to it.

    public/index.html              the site (player + your chat)
    functions/api/host.js          GET current host; set/clear it from a Twitch chat bot
    functions/api/discord.js       Discord slash-command endpoint (/host, /unhost)
    functions/api/top.js           top live Twitch channels for the ribbon above chat
    functions/lib/channel.js       shared helpers
    register-discord-commands.sh   one-time Discord command registration

## Hosting Twitch vs AngelThump streams
Plain names are Twitch. Prefix with `angelthump:` (or `at:`) for AngelThump:

    !host shroud                 -> Twitch
    !host angelthump:somename    -> AngelThump
    /host channel:at:somename    -> AngelThump (Discord)
    jexetic.com/#angelthump:somename   -> AngelThump (personal link, just for that visitor)

Full URLs also work in the chat/Discord commands (twitch.tv/name, angelthump.com/name).
The AngelThump embed address lives in the PLAYERS object in public/index.html
(https://player.angelthump.com/?channel=NAME). If AngelThump changes it, edit it there.

## How it works
- The current host is stored in Cloudflare KV, so anyone loading the page gets it.
- The page checks /api/host on load, then every ~45s while the tab is visible.
- A #channel link (yourdomain.com/#shroud) overrides the host for that visitor only.
- If your channel is live, visitors are redirected to twitch.tv/yourchannel.
  Add ?noredirect to the URL to disable that while testing.

## 1. Edit
MY_CHANNEL is already set to "jexetic" in public/index.html.

## 2. Deploy
Cloudflare dashboard -> Workers & Pages -> Create -> Pages.
- Git: leave build command empty, set build output directory to `public`.
- Or CLI, from this folder (so `functions/` is included):
      npx wrangler pages deploy public --project-name stream-host
Then add your custom domain under the project's Custom domains tab.

## 3. KV + secrets
1. Storage & Databases -> KV -> create a namespace (e.g. host-state).
2. Pages project -> Settings -> Bindings -> add KV namespace, variable name exactly `HOST_KV`.
3. Settings -> Variables and Secrets -> add as secrets:
       HOST_KEY               long random string (used by the Twitch chat command)
       DISCORD_PUBLIC_KEY     from the Discord developer portal (General Information)
       DISCORD_ALLOWED_USERS  optional, comma-separated Discord user IDs
4. Redeploy so the bindings and secrets take effect.

## 3b. Top-streams ribbon (Twitch API keys)
The ribbon above chat lists the most-watched live Twitch channels; clicking one loads it
on your site for that visitor only (same as a #channel link). "Home" returns to the
normal stream. It needs a free Twitch developer app:
1. https://dev.twitch.tv/console -> Applications -> Register Your Application.
2. Name: anything unique. OAuth Redirect URL: http://localhost . Category: Website Integration.
   Client Type: Confidential.
3. Open the app -> copy the Client ID, then click "New Secret" and copy the secret.
4. In Cloudflare (Pages project -> Settings -> Variables and Secrets) add as secrets:
       TWITCH_CLIENT_ID
       TWITCH_CLIENT_SECRET
5. Redeploy. Check https://jexetic.com/api/top - you should see a list of streams.
If the keys are missing or Twitch is unreachable, the ribbon simply stays hidden.
Tweak LANGUAGE (default "en", "" = all) and LIMIT in functions/api/top.js.

## 4. Twitch chat command (mods only)
Make the commands mod-only in your chat bot. Replace HOST_KEY with your secret.

Nightbot:
    !host    ->  $(urlfetch https://jexetic.com/api/host?key=HOST_KEY&channel=$(querystring))
    !unhost  ->  $(urlfetch https://jexetic.com/api/host?key=HOST_KEY&channel=off)

StreamElements:
    ${customapi.https://jexetic.com/api/host?key=HOST_KEY&channel=${1}}

Fossabot:
    $(customapi https://jexetic.com/api/host?key=HOST_KEY&channel=$(1))

The key is visible to anyone who can see the command list. To rotate it, change
HOST_KEY in Cloudflare and update the bot commands.

## 5. Discord
1. https://discord.com/developers/applications -> New Application.
2. Copy the Public Key into the DISCORD_PUBLIC_KEY secret (and redeploy).
3. General Information -> Interactions Endpoint URL: https://jexetic.com/api/discord
   Discord verifies it on save, so deploy first.
4. Invite it to your server (replace APP_ID):
   https://discord.com/oauth2/authorize?client_id=APP_ID&scope=applications.commands
5. Bot tab -> copy the token, then register the commands once:
       APP_ID=... BOT_TOKEN=... ./register-discord-commands.sh
If you already registered the commands, re-running the script is optional (it only updates the
description text to mention AngelThump).
By default the commands require the "Manage Server" permission. Adjust under
Server Settings -> Integrations, and/or set DISCORD_ALLOWED_USERS.

## Testing
- Read current host:  https://jexetic.com/api/host
- Set from a browser: https://jexetic.com/api/host?key=HOST_KEY&channel=somechannel
- Clear:              https://jexetic.com/api/host?key=HOST_KEY&channel=off
- Open the site with ?noredirect while you're live.

## Limits and notes (Cloudflare free plan)
- Each host poll = 1 Function request + 1 KV read; both capped at 100,000/day.
  The ribbon adds about 20 Function requests per viewer-hour (and the browser/edge cache
  absorbs most Twitch API and KV traffic).
  At ~45s polling that is roughly 1,000+ viewer-hours per day. Static page loads are free.
- Hidden tabs don't poll. If a limit is hit, the page keeps showing the last host
  and commands fail until the daily reset (00:00 UTC).
- KV changes can take up to about a minute to reach every region.
- Twitch embeds only work on the exact domain they load from (the `parent` check),
  so test on your real domain, not by opening the file locally.
