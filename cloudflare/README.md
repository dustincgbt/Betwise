# Compact Better Gamblers site feed
The site fetches only after the reader opens Sportsbook player props and clicks Load props.
Supported pregame full-game markets: NBA free throws made (646) and NFL passing yards (14).
The original Worker routes are intentionally preserved. The site does not place bets.

## Before merging the site PR
1. Add the `siteProps` helper to the existing Cloudflare Worker and route `/api/site-props/*` to it before the existing route dispatch. When pasting as a single file, inline the module source and remove `export` from the helper's declaration; retain the existing default export.
2. Set `UNABATED_PARTNER_CODE` in Cloudflare to the public campaign value (without the `?utm_campaign=` prefix). Keep the existing API key in its secret binding; do not put it in GitHub.
3. Test both endpoints from a non-production Worker version. Make odds checks at least six seconds apart. Verify HTTP status, participant names, priced lines, tracking suffix and payload size. Then deploy the Worker and verify the public response has the expected CORS origin.
4. Merge the site when the endpoints work. Check the published GitHub Pages UI, manual entry, and a real tracked link as described by [Unabated](https://docs.unabated.com/guides/deep-links). Do not place a wager.

The response cache and cooldown are per Cloudflare location/isolate, not a global scheduler. The frontend does not poll and upstream rate limiting is surfaced without automatic retries. If traffic needs a global request budget, move upstream fetches behind a single coordinator before increasing coverage or refresh frequency.
