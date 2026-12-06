(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BGTeamInjuries = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const day = 864e5;
  const unavailable = /^(?:out|doubtful|questionable|day[- ]to[- ]day|injured(?: reserve| list)?|physically unable to perform|pup|not injury related|suspension|suspended|inactive|(?:7|10|15|60)[- ]day il)$/i;
  const longTerm = /injured reserve|injured list|pup|day il|physically unable/i;
  const nonInjury = /coach.s decision|suspens|not injury related|rest|personal|assignment|not with team|ineligib/i;
  const str = value => typeof value === 'string' ? value.trim() : '';
  function dateOnly(value) {
    const date = str(value).match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/)?.[1];
    const time = date ? Date.parse(date + 'T00:00:00Z') : NaN;
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? date : '';
  }
  function normalize(entries, now = Date.now()) {
    const today = new Date(now).toISOString().slice(0, 10);
    const rows = new Map();
    for (const entry of Array.isArray(entries) ? entries : []) {
      const athlete = entry?.athlete;
      const name = str(athlete?.displayName || athlete?.fullName);
      const status = str(entry?.status);
      const reported = Date.parse(entry?.date);
      const reason = str(entry?.details?.type);
      if (!name || !status || !Number.isFinite(reported) || reported > now + day) continue;
      const date = dateOnly(entry.details?.returnDate);
      const estimate = date >= today && date >= dateOnly(entry.date) && !nonInjury.test(status + ' ' + reason) ? date : '';
      // A newer Active report supersedes an older unavailable report.
      const key = name.toLocaleLowerCase();
      if (reported < (rows.get(key)?.reported ?? -Infinity)) continue;
      const recent = now - reported <= (longTerm.test(status) ? 180 : 21) * day;
      rows.set(key, {reported, row: unavailable.test(status) && (recent || estimate) ? {
        name, status, reason: /^(?:not specified|undisclosed)$/i.test(reason) ? '' : reason,
        estimate, reportedDate:dateOnly(entry.date)
      } : null});
    }
    return [...rows.values()].map(x => x.row).filter(Boolean).sort((a,b) => a.name.localeCompare(b.name));
  }
  function teamRows(data, id, now) {
    if (!Array.isArray(data?.injuries) || String(data.team?.id) !== String(id)) return null;
    return normalize(data.injuries, now);
  }
  function rosterRows(players, now) {
    return normalize(players.flatMap(player => Array.isArray(player.injuries)
      ? player.injuries.map(injury => ({...injury, athlete:{displayName:player.name}})) : []), now);
  }
  function mount({panel, list, status, note, endpoint, get, context}) {
    const cache = new Map(), ttl = 5 * 60 * 1000;
    const format = new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'});
    const label = str => format.format(new Date(str + 'T00:00:00Z'));
    const element = (name,text) => {const el=panel.ownerDocument.createElement(name);el.textContent=text;return el};
    let token = 0;
    async function render() {
      const request = ++token, {league, id, players, loading} = context();
      list.replaceChildren();
      status.textContent = '';
      note.hidden = true;
      if (!panel.open || panel.hidden || !id) return;
      const key = league + '/' + id;
      let result = cache.get(key);
      if (!result || result.until < Date.now()) {
        status.textContent = 'Loading team injury report…';
        result = {until: Date.now() + ttl, promise: get(endpoint + league + '/injuries?team=' + encodeURIComponent(id), {
          signal: AbortSignal.timeout(9000)
        }).then(data => teamRows(data,id)).catch(() => null)};
        cache.set(key,result);
      }
      const feedRows = await result.promise;
      if (request !== token || !panel.open || panel.hidden) return;
      if (feedRows === null) result.until = Math.min(result.until, Date.now() + 30000);
      const fallback = rosterRows(context().players || players || []);
      const rows = feedRows?.length ? feedRows : fallback;
      if (!rows.length) {
        status.textContent = loading && fallback.length === 0 && context().loading
          ? 'Checking roster injury notes…'
          : feedRows === null ? 'Injury report unavailable. Game availability is unconfirmed.'
          : 'No current injury or out entries reported. Game availability is unconfirmed.';
        return;
      }
      status.textContent = rows.length + (rows.length === 1 ? ' player reported' : ' players reported');
      note.textContent = (feedRows?.length ? 'ESPN team injury report.' : 'ESPN roster injury notes.') + ' Return dates are estimates, not guarantees.';
      note.hidden = false;
      for (const row of rows) {
        const li = element('li','');
        const name = element('strong',row.name);
        li.append(name);
        if (row.estimate) li.append(element('span',' · Est. return: ' + label(row.estimate)));
        const detail = element('small',row.status + (row.reason ? ' · ' + row.reason : '') +
          (row.reportedDate ? ' · Reported ' + label(row.reportedDate) : ''));
        li.append(detail);
        list.append(li);
      }
    }
    panel.addEventListener('toggle',render);
    return {render};
  }
  return {normalize, teamRows, rosterRows, mount};
});
