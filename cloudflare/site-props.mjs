// Import or inline this helper into the existing betwise-api Worker.
// Add before the old route dispatch: if (url.pathname.startsWith("/api/site-props/")) return siteProps(request, env, ctx);
const SITE_ORIGIN = "https://dustincgbt.github.io";
const ODDS_ORIGIN = "https://data.unabated.com";
const MARKETS = Object.freeze({
  nba: { id: 646, name: "Free throws made" },
  nfl: { id: 14, name: "Passing yards" }
});
const inflight = new Map();
let lastOddsStart = 0;
const values = (o) => o && typeof o === "object" ? Object.values(o) : [];
const unwrap = (x) => x && x.success !== false ? (x.data ?? x) : null;

function trackedLink(source, code) {
  try {
    const url = new URL(source);
    if (url.origin !== "https://www.gambly.com" ||
        !/^\/deeplink\/odds\/\d+\/\d+\/(?:_|-?\d+(?:\.\d+)?)$/.test(url.pathname) ||
        url.username || url.password) return null;
    url.searchParams.set("utm_campaign", code);
    return url.toString();
  } catch { return null; }
}

function formatProps(board, people, books, league, code, now = Date.now()) {
  const rows = [], seen = new Set(), market = MARKETS[league];
  for (const group of values(board?.odds?.[league]?.periodTypes?.game?.pregame)) {
    if (group.betTypeId !== market.id || group.betSubType || !Number.isFinite(Date.parse(group.eventStart)) ||
        Date.parse(group.eventStart) <= now) continue;
    for (const side of values(group.sides)) {
      const player = people[side.personId];
      const playerName = [player?.firstName, player?.lastName].filter(Boolean).join(" ").trim();
      if (!playerName || ![0, 1].includes(side.sideIndex)) continue;
      for (const line of values(side.marketSourceLines)) {
        if (line.disabled || line.statusId !== 1 || !Number.isFinite(line.points) ||
            !Number.isInteger(line.price) || Math.abs(line.price) < 100) continue;
        const link = trackedLink(line.deepLink, code);
        if (!link || seen.has(link)) continue;
        seen.add(link);
        const book = books[line.marketSourceId];
        rows.push({
          player: playerName,
          matchup: String(group.eventName ?? "").slice(0, 100),
          startsAt: group.eventStart,
          side: side.sideIndex === 0 ? "Over" : "Under",
          line: line.points, price: line.price,
          book: String(book?.displayName ?? book?.name ?? "Sportsbook").slice(0, 55),
          href: link
        });
      }
    }
  }
  return rows.sort((a,b) => Date.parse(a.startsAt)-Date.parse(b.startsAt) ||
    a.player.localeCompare(b.player)).slice(0, 600);
}

export async function siteProps(request, env, ctx) {
  const url = new URL(request.url);
  const match = /^\/api\/site-props\/(nba|nfl)$/.exec(url.pathname);
  const headers = { "Access-Control-Allow-Origin": SITE_ORIGIN, "Content-Type": "application/json" };
  const fail = (message, status = 503, extra = {}) =>
    Response.json({ message }, { status, headers: {...headers,...extra} });
  if (request.method !== "GET") return fail("Method not allowed.", 405);
  if (!match) return fail("Unknown league.", 404);
  const code = String(env.UNABATED_PARTNER_CODE ?? "").trim();
  if (!/^[A-Za-z0-9_.~-]{1,100}$/.test(code) || !env.UNABATED_API_KEY) {
    return fail("This feed is not configured. Manual entry is still available.");
  }
  const league = match[1], market = MARKETS[league], cache = caches.default;
  const key = new Request(url.origin + "/cache/site-props/v1/" + league + "/" + code);
  try {
    const cached = await cache.match(key);
    if (cached) return cached;
    if (inflight.has(key.url)) return (await inflight.get(key.url)).clone();
    const job = (async () => {
      const upstreamHeaders = { "X-Api-Key": env.UNABATED_API_KEY, Accept: "application/json" };
      const segment = "/market/" + league + "/props";
      async function metadata(type) {
        const metaKey = new Request(url.origin + "/cache/site-props/meta/v1/" + league + "/" + type);
        const hit = await cache.match(metaKey);
        if (hit) return hit.json();
        const r = await fetch(ODDS_ORIGIN + segment + "/" + type, { headers: upstreamHeaders });
        if (!r.ok) return null;
        const obj = unwrap(await r.json());
        if (!obj) return null;
        const byId = Object.fromEntries(values(obj).filter(x => x && (x.id ?? x.marketSourceId ?? x.personId) != null)
          .map(x => [x.id ?? x.marketSourceId ?? x.personId, x]));
        const result = Object.keys(byId).length ? byId : obj;
        ctx.waitUntil(cache.put(metaKey, Response.json(result, { headers: { "Cache-Control":"public, max-age=3600" } })).catch(() => {}));
        return result;
      }
      // Cache misses for either league share a cooldown in this isolate.
      // Provider 429s can still happen across isolates; do not auto-refetch.
      if (Date.now() - lastOddsStart < 5500) return fail("Odds are refreshing. Try again in a few seconds.", 503, {"Retry-After":"6"});
      lastOddsStart = Date.now();
      const odds = await fetch(ODDS_ORIGIN + segment + "/odds?betTypeId=" + market.id, { headers: upstreamHeaders });
      if (!odds.ok) {
        return fail("The odds provider is temporarily unavailable.", 503,
          odds.status === 429 ? {"Retry-After":odds.headers.get("Retry-After") ?? "6"} : {});
      }
      const board = unwrap(await odds.json());
      if (!board?.odds) return fail("The odds provider returned an unexpected response.");
      const [people, books] = await Promise.all([metadata("people"),metadata("sources").catch(() => null)]);
      if (!people || Object.keys(people).length===0) {
        if (Object.keys(board.odds).length === 0) return Response.json({league,market:market.name,rows:[]},{headers});
        return fail("Player names are temporarily unavailable.");
      }
      const rows = formatProps(board, people, books ?? {}, league, code);
      const asOf = typeof board.lastUpdated === "number" ? new Date(board.lastUpdated).toJSON() : null;
      const res = Response.json({league,market:market.name,asOf,rows},
        {headers:{...headers,"Cache-Control":"public, max-age=90"}});
      await cache.put(key,res.clone()).catch(() => {});
      return res;
    })();
    inflight.set(key.url,job);
    try { return (await job).clone(); }
    finally { inflight.delete(key.url); }
  } catch {
    return fail("The odds feed is temporarily unavailable. Manual entry is still available.");
  }
}
