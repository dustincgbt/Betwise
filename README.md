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

Pikkit QuickPickBot opens are counted when someone uses the slip’s Pikkit
link. A click is not a confirmed sportsbook arrival or wager. The site cannot
see which sportsbook is selected inside Pikkit. Older destination totals in
D1 are retained, but no longer displayed or collected.
```sql
SELECT * FROM slip_counter_summary;
```
