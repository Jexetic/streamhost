# Stream Host (Cloudflare Pages + Functions + KV)

Your chat (Twitch, or a Discord channel) in a sidebar, with a player that shows another stream when you
(or your mods) tell it to. If your own channel goes live, the site redirects to it.

    public/index.html              the site (player + your chat)
    functions/api/host.js          GET current host; set/clear it from a Twitch chat bot
    functions/api/discord.js       Discord slash-command endpoint (/host, /unhost)
    functions/api/list.js          the manual channel list for the ribbon above chat
    functions/lib/channel.js       shared helpers
    register-discord-commands.sh   one-time Discord command registration

## Hosting Twitch, Kick and AngelThump streams
Plain names are Twitch. Prefix with `kick:` (or `k:`) for Kick, `angelthump:` (or `at:`) for AngelThump:

    !host shroud                 -> Twitch
    !host kick:somename          -> Kick
    !host angelthump:somename    -> AngelThump
    /host channel:kick:somename  -> Kick (Discord)
    jexetic.com/#kick:somename   -> Kick (personal link, just for that visitor)

Full URLs also work in the chat/Discord commands (twitch.tv/name, kick.com/name, angelthump.com/name).
Embed addresses live in the PLAYERS object in public/index.html:
  Twitch      https://player.twitch.tv/?channel=NAME&parent=YOURDOMAIN&muted=true
  Kick        https://player.kick.com/NAME?autoplay=true&muted=true
  AngelThump  https://player.angelthump.com/?channel=NAME&muted=true
Players start muted (START_MUTED in public/index.html) so autoplay works in Firefox;
viewers unmute with the player controls. If a platform changes its address, edit it there. Kick channel names that contain an
underscore may need a hyphen instead (use the name as it appears in the kick.com URL).

## Discord chat in the sidebar (optional)
The sidebar can show a Discord channel instead of Twitch chat, using WidgetBot (free third-party service).
1. Add the bot to your server: https://add.widgetbot.io/ (you need Manage Server permission).
2. In your server run the bot's /setup command and follow the prompts. Add your domain
   (jexetic.com) as an allowed site if it asks.
3. In Discord: User Settings -> Advanced -> Developer Mode on. Then right-click your server
   and choose Copy Server ID, and right-click the channel and choose Copy Channel ID.
4. Paste both into DISCORD_SERVER_ID and DISCORD_CHANNEL_ID in public/index.html and commit.
Leave either empty to go back to Twitch chat. Visitors only see channels that @everyone can
read; to let people post without a Discord account, enable guest posting in WidgetBot's /setup.
The embed address is https://e.widgetbot.io/channels/SERVER_ID/CHANNEL_ID.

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

## 3b. The ribbon list (manual, edited from chat)
The ribbon above chat shows a list of channels you choose. Clicking one loads it on your
site for that visitor only (same as a #channel link); "Home" returns to the normal stream.
The list lives in the same KV namespace (no extra setup) and is changed with a
comma-separated string. Plain names are Twitch; use kick:name / at:name for the others:

    shroud, kick:xqc, at:somename

Make these mod-only Fossabot commands (replace HOST_KEY):

    !setlist     $(customapi https://jexetic.com/api/list?key=HOST_KEY&set=$(querystring))
    !addlist     $(customapi https://jexetic.com/api/list?key=HOST_KEY&add=$(querystring))
    !removelist  $(customapi https://jexetic.com/api/list?key=HOST_KEY&remove=$(querystring))
    !list        $(customapi https://jexetic.com/api/list?format=text)        <- anyone can use

    !setlist shroud, kick:xqc, at:somename     replaces the whole list
    !setlist off                               empties it (ribbon hides)
    !addlist pokimane                          adds one
    !removelist shroud                         removes one

Commas or spaces both work as separators, duplicates are dropped, invalid names are ignored
(and listed in the reply), and the list holds up to 30 channels. The ribbon is hidden
while the list is empty. Changes reach viewers within a few minutes. Test in a browser:
    https://jexetic.com/api/list
    https://jexetic.com/api/list?key=HOST_KEY&set=shroud,kick:xqc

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
  The ribbon list adds about 20 Function requests per viewer-hour (cached at the edge and in the
  browser, so it rarely touches KV).
  At ~45s polling that is roughly 1,000+ viewer-hours per day. Static page loads are free.
- Hidden tabs don't poll. If a limit is hit, the page keeps showing the last host
  and commands fail until the daily reset (00:00 UTC).
- KV changes can take up to about a minute to reach every region.
- Twitch embeds only work on the exact domain they load from (the `parent` check),
  so test on your real domain, not by opening the file locally.
