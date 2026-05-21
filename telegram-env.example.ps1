$env:TELEGRAM_BOT_TOKEN = "123456789:replace-with-your-bot-token"
$env:TELEGRAM_WEBHOOK_SECRET = "replace-with-a-random-secret"

# If Telegram access requires a local HTTP proxy, keep these.
# If your network can access api.telegram.org directly, you can remove them.
$env:HTTP_PROXY = "http://127.0.0.1:7897"
$env:HTTPS_PROXY = "http://127.0.0.1:7897"

npm run telegram:auto
