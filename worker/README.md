# Better Gamblers sportsbook handoff adapter
Run node --test worker/worker.test.mjs. The existing Cloudflare Worker keeps
its original handlers and secret bindings. Add draftkings-worker.mjs as an ES
module (or inline it without its export); before existing method guards in
the fetch handler, insert these lines:

    const handoff = await bgDraftKings(request, env, ctx, (q,e,c) => worker.fetch(q,e,c));
    if (handoff) return handoff;

The callback uses the current compact /api/site-props/:league feed. Test
the new routes in an unpublished Worker before promoting, then confirm
the existing props and test on an installed DraftKings app. Never publish
the QA-only diagnostic routes.

## Public Cloudflare Pages hostname

Both public frontends use the same Worker. The DraftKings adapter allow-lists
the exact `https://better-gamblers.pages.dev` origin; GitHub Pages and the
existing private preview remain allowed. Do not allow all Pages previews or
lookalike hostnames.

For the legacy compact site-props route, keep the original shared odds cache.
Apply the new site's response header **after** obtaining the cached or fresh
response, not inside its cache:

```js
if (url.pathname.startsWith("/api/site-props/")) {
  const response = await siteProps(request, env, ctx, (req) => worker.fetch(req, env, ctx));
  const headers = new Headers(response.headers);
  if (request.headers.get("Origin") === "https://better-gamblers.pages.dev") {
    headers.set("Access-Control-Allow-Origin", "https://better-gamblers.pages.dev");
  }
  headers.append("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
```

The Pages project uses Direct Upload. Package only the public frontend, not
worker source, tests, or environment files:

```sh
git archive --format=zip --output=../better-gamblers-pages.zip HEAD -- \\
  *.html *.css *.js team-data
```

Publish the ZIP to the production deployment of the existing Pages project,
then check the public site, both allowed origins and the exact-pick handoff.
Leave the GitHub Pages site available for visitors' locally saved slips and
watchlists.
