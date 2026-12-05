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
