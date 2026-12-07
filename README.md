# Betwise

Mobile-friendly player research website.

### Private research slip counts

On the production domain only, adding the first pick to an empty slip counts one build.
Further picks, refreshes, restored slips, practice slips, and wagers are not
counted. This is an aggregate of builds, not unique visitors. Global Privacy
Control and Do Not Track are honored. The application stores daily counts only
(no picks or visitor identifiers) and there is no public read endpoint.

Create a free Cloudflare D1 database, initialize it with
`analytics/slip-build-counts.sql`, and bind it to the production Pages project
as `SLIP_METRICS` before deploying. Keep request logging off for the counter.
In the authenticated D1 console, view daily totals and the lifetime total:
```sql
SELECT utc_day, total FROM slip_build_counts ORDER BY utc_day DESC;
SELECT COALESCE(SUM(total), 0) AS slips_built FROM slip_build_counts;
```

DraftKings transfers are counted when a validated outbound handoff is opened.
QuickPickBot is counted separately when someone uses the slip's Pikkit link.
A click is not confirmation of a sportsbook arrival or wager. The site cannot
see the sportsbook selected inside Pikkit. Count those opens as Pikkit, not
FanDuel or any other sportsbook, unless a future authorized integration
reports the final choice. No user-level link is stored between the counters.
```sql
SELECT destination, SUM(total) AS outbound_opens
FROM slip_destination_counts GROUP BY destination ORDER BY destination;
```
