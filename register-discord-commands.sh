#!/usr/bin/env bash
# One-time: registers /host and /unhost. Usage:
#   APP_ID=123 BOT_TOKEN=xxxx ./register-discord-commands.sh
set -e
curl -sS -X PUT "https://discord.com/api/v10/applications/$APP_ID/commands" \
  -H "Authorization: Bot $BOT_TOKEN" -H "Content-Type: application/json" \
  -d '[
    {"name":"host","description":"Show another stream on the site","type":1,
     "default_member_permissions":"32",
     "options":[{"type":3,"name":"channel","description":"Twitch name, or angelthump:name for AngelThump","required":true}]},
    {"name":"unhost","description":"Go back to the home stream","type":1,
     "default_member_permissions":"32"}
  ]'
echo
