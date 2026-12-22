// MeWhenBowling league stats. Reads data/<season>.json, and data/latest.json names the newest season; every filter lives in the URL so views can be shared.
(async () => {
  const page = document.getElementById('page');
  const status = document.getElementById('status');

  const h = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
    }
    e.append(...kids.filter(x => x != null && x !== false));
    return e;
  };
  const num = n => n == null ? '–' : n.toLocaleString('en-US');
  const avg = n => n == null ? '–' : n.toFixed(1);
  const day = (s, year) => new Date(s + 'T12:00:00').toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: year ? 'numeric' : undefined});

  // Every link carries its season: match links in the path, other views in ?season=. Without one, it's the newest.
  let d, index;
  const wantedSeason = () => {
    const [path, params] = location.hash.replace(/^#\/?/, '').split('?');
    const key = path.startsWith('match/') ? path.split('/')[1] : new URLSearchParams(params).get('season');
    return index.seasons.some(s => s.season === key) ? key : index.season;
  };
  try {
    const load = async name => {
      const r = await fetch(`data/${name}.json`, {cache: 'no-cache'});
      if (!r.ok) throw new Error(r.status);
      return r.json();
    };
    index = await load('latest');
    d = await load(wantedSeason());
  } catch (e) {
    status.textContent = "Scores didn't load. Refresh to try again.";
    return;
  }
  status.textContent = `${d.label}, through week ${d.through_week} (${day(d.through_date, true)})`;

  // Data
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const matches = d.weeks.flatMap(w => w.matches.map(m => ({week: w.week, date: w.date, sides: m})));
  const nights = b => matches.flatMap(m => m.sides.flatMap((s, i) => s.team !== b.team ? [] :
    s.bowlers.filter(x => (x.sub_for || x.name) === b.name).map(x => ({...x, week: m.week, date: m.date, opponent: m.sides[1 - i].team}))));
  const summary = list => {
    const games = list.flatMap(n => n.games), pins = games.reduce((a, b) => a + b, 0);
    return {games: games.length, average: games.length ? pins / games.length : null,
      high_game: games.length ? Math.max(...games) : null, high_series: list.length ? Math.max(...list.map(n => n.series)) : null};
  };
  const bowled = list => list.filter(n => !n.absent && !n.sub_for);
  const bowlers = d.bowlers.map(b => ({name: b.name, team: b.team, nights: nights(b)}));
  const teams = d.standings.map((t, i) => {
    const wins = matches.reduce((n, m) => {
      const k = m.sides.findIndex(s => s.team === t.team);
      return k < 0 ? n : n + m.sides[k].games.filter((g, j) => g > m.sides[1 - k].games[j]).length;
    }, 0);
    return {...t, rank: i + 1, wins};
  });
  const teamNames = teams.map(t => t.team).sort((a, b) => a.localeCompare(b));

  // URL state
  let view = 'overview', args = [], q = new URLSearchParams(), draw = () => {};
  const link = (v, params, season = d.season) => {
    const s = new URLSearchParams(params);
    s.set('season', season);
    return `#/${v}?${s}`;
  };
  const set = changes => {
    for (const [k, v] of Object.entries(changes)) if (v === '' || v == null) q.delete(k); else q.set(k, v);
    history.replaceState(null, '', link(view, q));
    draw();
  };
  const teamLink = t => h('a', {href: link('team', {name: t})}, t);
  const bowlerLink = b => h('a', {class: 'who', href: link('bowler', {name: b.name, team: b.team})}, b.name);

  // Controls
  const select = (key, label, options) => {
    const s = h('select', {onchange: () => set({[key]: s.value})}, ...options.map(([v, text]) => h('option', {value: v}, text)));
    s.value = q.get(key) ?? '';
    if (s.selectedIndex < 0) { s.value = ''; q.delete(key); }
    return h('label', {}, label, s);
  };
  const teamSelect = () => select('team', 'Team', [['', 'All teams'], ...teamNames.map(t => [t, t])]);
  const clear = () => h('button', {type: 'button', class: 'clear', onclick: () => { history.replaceState(null, '', link(view, {})); route(); }}, 'Clear filters');

  // Sortable table. cols: {key, label, value(row), cell(row), left, first: 1 to sort ascending first}
  const table = (cols, rows, start, label) => {
    const col = cols.find(c => c.key === q.get('sort')) || cols.find(c => c.key === start);
    const dir = q.get('dir') === 'asc' ? 1 : q.get('dir') === 'desc' ? -1 : col.first || -1;
    const cmp = (a, b) => {
      const x = col.value(a), y = col.value(b);
      return typeof x === 'string' ? x.localeCompare(y) : (x ?? -1) - (y ?? -1);
    };
    const head = cols.map(c => h('th', {scope: 'col', class: c.left && 'l', 'aria-sort': c === col && (dir > 0 ? 'ascending' : 'descending')},
      h('button', {type: 'button', 'data-key': c.key, onclick: event => {
        const next = c === col ? -dir : c.first || -1;
        const same = () => [...page.querySelectorAll(`th button[data-key="${c.key}"]`)];
        const at = same().indexOf(event.currentTarget);
        set({sort: c.key, dir: next > 0 ? 'asc' : 'desc'});
        same()[at]?.focus({preventScroll: true});
      }}, c.label)));
    const body = [...rows].sort((a, b) => dir * cmp(a, b)).map(r => h('tr', {class: r.absent && 'absent'},
      ...cols.map(c => h('td', {class: c.left ? 'l' : c === col && 'key'}, c.cell ? c.cell(r) : num(c.value(r))))));
    return h('div', {class: 'scroll'}, h('table', {'aria-label': label}, h('thead', {}, h('tr', {}, ...head)), h('tbody', {}, ...body)));
  };

  const matchHash = m => `#/match/${d.season}/${m.week}/${m.sides.map(s => slug(s.team)).join('-vs-')}`;
  const icon = path => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const linkIcon = icon('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>');
  const doneIcon = icon('<path d="M5 12.5l5 5L19.5 7"/>');
  const copyButton = m => {
    const show = done => { b.innerHTML = done ? doneIcon : linkIcon; b.title = done ? 'Copied' : 'Copy link'; b.setAttribute('aria-label', b.title); b.classList.toggle('done', done); };
    const b = h('button', {type: 'button', class: 'copy', onclick: async () => {
      const url = location.origin + location.pathname + matchHash(m);
      try { await navigator.clipboard.writeText(url); show(true); setTimeout(() => show(false), 2000); }
      catch (e) { prompt('Copy this link', url); }
    }});
    show(false);
    return b;
  };
  const matchTable = m => {
    const rows = m.sides.flatMap((s, i) => [
      h('tr', {class: 'team'}, h('th', {scope: 'row', class: 'l'}, teamLink(s.team)),
        ...s.games.map((g, j) => h('td', {class: g > m.sides[1 - i].games[j] && 'win'}, g)), h('td', {}, num(s.total)), h('td', {}, s.points)),
      ...s.bowlers.map(b => {
        const known = bowlers.find(x => x.name === b.name && x.team === s.team);
        return h('tr', {class: b.absent && 'absent'},
          h('td', {class: 'l'}, known ? bowlerLink(known) : b.name, b.absent && h('small', {}, 'absent'), b.sub_for && h('small', {}, `sub for ${b.sub_for}`)),
          ...b.games.map(g => h('td', {}, g)), h('td', {}, b.series), h('td', {}));
      })]);
    return h('div', {class: 'match'},
      h('table', {'aria-label': `Week ${m.week}: ${m.sides[0].team} against ${m.sides[1].team}`},
        h('thead', {}, h('tr', {}, h('th', {scope: 'col', class: 'l'}, h('div', {class: 'bar'},
          view === 'match' ? h('span', {}, `Week ${m.week}, ${day(m.date)}`) : h('a', {href: matchHash(m)}, `Week ${m.week}, ${day(m.date)}`), copyButton(m))),
          ...['1', '2', '3', 'Total', 'Pts'].map(t => h('th', {scope: 'col'}, t)))), h('tbody', {}, ...rows)));
  };

  const spot = {division: 'Division leader', wild_card: 'Wild card'};
  const card = (label, value, sub) => h('div', {class: 'card'}, h('p', {}, label), h('strong', {}, value), h('p', {}, sub));

  const views = {
    overview() {
      draw = () => {};
      const all = bowlers.map(b => ({...b, ...summary(bowled(b.nights))})).filter(b => b.games);
      const games = all.reduce((n, b) => n + b.games, 0), pins = all.reduce((n, b) => n + b.average * b.games, 0);
      const top = key => [...all].sort((a, b) => b[key] - a[key]);
      const board = (title, rows, more) => h('section', {class: 'board'}, h('h3', {}, title),
        h('ol', {}, ...rows.map(([who, small, value]) => h('li', {}, h('span', {}, who, small && h('small', {}, small)), h('b', {}, value)))),
        h('a', {class: 'more', href: more}, 'See all'));
      const five = (key, show) => top(key).slice(0, 5).map(b => [bowlerLink(b), teamLink(b.team), show(b[key])]);
      const game = top('high_game')[0], series = top('high_series')[0], first = teams[0];
      return [h('h2', {}, 'Season overview'),
        h('div', {class: 'cards'}, card('Most points', first.points, teamLink(first.team)), card('League average', avg(pins / games), `${num(games)} games`),
          card('High game', game.high_game, bowlerLink(game)), card('High series', series.high_series, bowlerLink(series))),
        h('div', {class: 'boards'},
          board('Standings', teams.slice(0, 5).map(t => [teamLink(t.team), null, t.points]), link('standings')),
          board('Top averages', five('average', avg), link('bowlers')),
          board('High games', five('high_game', num), link('bowlers', {sort: 'high_game', dir: 'desc'})),
          board('High series', five('high_series', num), link('bowlers', {sort: 'high_series', dir: 'desc'})))];
    },

    standings() {
      const out = h('div'), grouped = d.conferences?.length;
      const list = (rows, rank, label) => table([
        {key: 'rank', label: '#', value: rank, first: 1},
        {key: 'team', label: 'Team', value: t => t.team, cell: t => h('span', {}, teamLink(t.team), t.playoff && h('small', {class: 'in'}, spot[t.playoff])), left: true, first: 1},
        {key: 'points', label: 'Points', value: t => t.points},
        {key: 'wins', label: 'Games won', value: t => t.wins},
        {key: 'pins', label: 'Total pins', value: t => t.pins},
      ], rows, 'rank', label);
      draw = () => {
        if (!grouped || q.get('by') === 'league') return out.replaceChildren(list(teams, t => t.rank, 'Whole league'));
        out.replaceChildren(...d.conferences.map(c => h('section', {class: 'conference'}, h('h3', {}, `${c.name} Conference`),
          ...c.divisions.flatMap(v => [h('h4', {}, `${v} Division`), list(teams.filter(t => t.conference === c.name && t.division === v), t => t.division_rank, `${v} Division`)]))));
      };
      return [h('h2', {}, 'Standings'), h('p', {class: 'note'}, 'One point per game won, plus one for winning the most games.'),
        grouped && h('p', {class: 'note'}, `Each division winner makes the playoffs, plus the top two other teams in each conference. Spots shown are as of week ${d.through_week}.`),
        grouped && h('div', {class: 'filters'}, select('by', 'Show', [['', 'By division'], ['league', 'Whole league']])), out].filter(Boolean);
    },

    bowlers() {
      const out = h('div'), count = h('p', {class: 'note', role: 'status'});
      const search = h('input', {type: 'search', autocomplete: 'off', oninput: () => set({q: search.value})});
      search.value = q.get('q') || '';
      const weeks = d.weeks.map(w => [String(w.week), `Week ${w.week}, ${day(w.date)}`]);
      draw = () => {
        const text = (q.get('q') || '').trim().toLowerCase(), team = q.get('team'), min = +q.get('min') || 1;
        const ends = [+q.get('from') || weeks[0][0], +q.get('to') || weeks.at(-1)[0]].map(Number).sort((a, b) => a - b);
        const rows = bowlers.filter(b => (!team || b.team === team) && b.name.toLowerCase().includes(text))
          .map(b => ({...b, ...summary(bowled(b.nights).filter(n => n.week >= ends[0] && n.week <= ends[1]))})).filter(b => b.games >= min);
        count.textContent = `${rows.length} of ${bowlers.length} bowlers, ${ends[0] === ends[1] ? `week ${ends[0]}` : `weeks ${ends[0]} to ${ends[1]}`}. Absences don't count.`;
        out.replaceChildren(rows.length ? table([
          {key: 'name', label: 'Bowler', value: b => b.name, cell: b => { const s = h('span', {}, bowlerLink(b)); s.append(h('small', {}, teamLink(b.team))); return s; }, left: true, first: 1},
          {key: 'average', label: 'Average', value: b => b.average, cell: b => avg(b.average)},
          {key: 'high_game', label: 'High game', value: b => b.high_game},
          {key: 'high_series', label: 'High series', value: b => b.high_series},
          {key: 'games', label: 'Games', value: b => b.games},
        ], rows, 'average', 'Bowlers') : h('p', {class: 'empty'}, 'No bowlers match these filters.'));
      };
      return [h('h2', {}, 'Bowlers'), h('div', {class: 'filters'}, h('label', {}, 'Name', search), teamSelect(),
        select('from', 'From', [['', 'Season start'], ...weeks]), select('to', 'To', [['', 'Latest week'], ...weeks]),
        select('min', 'Games bowled', [['', 'Any'], ...[6, 12, 18, 24].map(n => [String(n), `${n} or more`])]), clear()), count, out];
    },

    results() {
      const out = h('div');
      if (!q.has('week')) q.set('week', q.has('team') ? 'all' : d.through_week);
      const weeks = [...d.weeks].reverse().map(w => [String(w.week), `Week ${w.week}, ${day(w.date)}`]);
      draw = () => {
        const week = +q.get('week'), team = q.get('team');
        const list = matches.filter(m => (!week || m.week === week) && (!team || m.sides.some(s => s.team === team))).sort((a, b) => b.week - a.week);
        out.replaceChildren(...list.length ? list.map(matchTable) : [h('p', {class: 'empty'}, 'No matches for these filters.')]);
      };
      return [h('h2', {}, 'Results'), h('div', {class: 'filters'}, select('week', 'Week', [['all', 'All weeks'], ...weeks]), teamSelect(), clear()),
        h('p', {class: 'note'}, 'Game wins are highlighted. An absent bowler gets a write-in score that counts for the team only.'), out];
    },

    match() {
      const m = matches.find(x => matchHash(x) === `#/match/${args.join('/')}`);
      if (!m) return missing('match');
      draw = () => {};
      const [a, b] = m.sides;
      const result = a.points === b.points ? `Tied ${a.points} to ${b.points}` :
        a.points > b.points ? `${a.team} won ${a.points} to ${b.points}` : `${b.team} won ${b.points} to ${a.points}`;
      return [h('h2', {}, `${a.team} vs ${b.team}`), h('p', {class: 'note'}, d.label), h('p', {class: 'line'}, `${result} on points.`), matchTable(m)];
    },

    team() {
      const t = teams.find(x => x.team === q.get('name'));
      if (!t) return missing('team');
      const out = h('div');
      const played = matches.filter(m => m.sides.some(s => s.team === t.team)).map(m => ({week: m.week, ...m.sides.find(s => s.team === t.team)}));
      const best = value => played.reduce((a, b) => value(b) > value(a) ? b : a);
      const game = best(s => Math.max(...s.games)), series = best(s => s.total);
      draw = () => out.replaceChildren(table([
        {key: 'name', label: 'Bowler', value: b => b.name, cell: bowlerLink, left: true, first: 1},
        {key: 'average', label: 'Average', value: b => b.average, cell: b => avg(b.average)},
        {key: 'high_game', label: 'High game', value: b => b.high_game},
        {key: 'high_series', label: 'High series', value: b => b.high_series},
        {key: 'games', label: 'Games', value: b => b.games},
      ], bowlers.filter(b => b.team === t.team).map(b => ({...b, ...summary(bowled(b.nights))})), 'average', `${t.team} bowlers`));
      return [h('h2', {}, t.team), h('p', {class: 'note'}, `${t.division ? `${t.conference} Conference, ${t.division} Division. ` : ''}${num(t.pins)} total pins over ${played.length} weeks.`),
        t.playoff && h('p', {class: 'line in'}, `In a playoff spot: ${spot[t.playoff].toLowerCase()}`),
        h('div', {class: 'cards'}, t.division ? card('Division place', t.division_rank, `${t.rank} of ${teams.length} overall`) : card('Place', t.rank, `of ${teams.length} teams`), card('Points', t.points, `${t.wins} of ${played.length * 3} games won`),
          card('High team game', Math.max(...game.games), `Week ${game.week}`), card('High team series', num(series.total), `Week ${series.week}`)),
        h('h3', {}, 'Bowlers'), out,
        h('h3', {}, 'Matches'), ...matches.filter(m => m.sides.some(s => s.team === t.team)).reverse().map(matchTable)].filter(Boolean);
    },

    bowler() {
      const b = bowlers.find(x => x.name === q.get('name') && x.team === q.get('team'));
      if (!b) return missing('bowler');
      const s = summary(bowled(b.nights)), out = h('div');
      let pins = 0, games = 0;
      const rows = b.nights.map(n => {
        if (!n.absent && !n.sub_for) { pins += n.series; games += n.games.length; }
        return {...n, absent: n.absent || !!n.sub_for, why: n.sub_for ? `${n.name} subbed` : n.absent ? 'absent' : null, after: games ? pins / games : null};
      });
      draw = () => out.replaceChildren(table([
        {key: 'week', label: 'Week', value: n => n.week, cell: n => { const c = h('span', {}, `${n.week}, ${day(n.date)}`); if (n.why) c.append(h('small', {}, n.why)); return c; }, left: true},
        ...[0, 1, 2].map(i => ({key: `g${i + 1}`, label: `${i + 1}`, value: n => n.games[i]})),
        {key: 'series', label: 'Series', value: n => n.series},
        {key: 'after', label: 'Average', value: n => n.after, cell: n => avg(n.after)},
      ], rows, 'week', `${b.name} by week`));
      return [h('h2', {}, b.name), h('p', {class: 'note'}, teamLink(b.team)),
        h('p', {class: 'line'}, `${avg(s.average)} average over ${s.games} games. High game ${num(s.high_game)}, high series ${num(s.high_series)}.`), out,
        h('p', {class: 'note'}, 'Average is the season average after that week.')];
    },
  };
  const missing = what => { draw = () => {}; return [h('h2', {}, `No such ${what}`), h('p', {class: 'note'}, h('a', {href: link('standings')}, 'Back to standings'))]; };

  // Teams and bowlers change between seasons, so switching goes to the matching main page.
  const tab = () => ({team: 'standings', bowler: 'bowlers', match: 'results'}[view] || view);
  const seasonMenu = document.getElementById('season'), seasonSelect = seasonMenu.querySelector('select');
  seasonSelect.append(...index.seasons.map(s => h('option', {value: s.season}, s.label)));
  seasonSelect.value = d.season;
  seasonSelect.onchange = () => { location.hash = link(tab(), {}, seasonSelect.value); };
  seasonMenu.hidden = false;
  document.querySelectorAll('nav a').forEach(a => { a.href = link(a.dataset.view); });

  const route = () => {
    if (wantedSeason() !== d.season) { location.reload(); return; }
    const [path, s] = location.hash.replace(/^#\/?/, '').split('?');
    const [v, ...rest] = path.split('/');
    args = rest;
    view = Object.hasOwn(views, v) ? v : 'overview';
    q = new URLSearchParams(s);
    // Pin the season in the address bar too. The bare home page stays bare, so bookmarks of it follow the newest season.
    if (location.hash && view !== 'match' && q.get('season') !== d.season) {
      q.set('season', d.season);
      history.replaceState(null, '', link(view, q));
    }
    page.replaceChildren(...views[view]());
    draw();
    document.querySelectorAll('nav a').forEach(a => a.dataset.view === tab() ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  };
  addEventListener('hashchange', () => { route(); const top = document.querySelector('nav').offsetTop; if (scrollY > top) scrollTo(0, top); });
  route();
  page.hidden = false;
})();
