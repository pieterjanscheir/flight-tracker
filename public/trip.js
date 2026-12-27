// For your own trips: which side of the plane gets the sun, what's out of the window, and a log of flights you took.
const RAD = Math.PI / 180;

// Where the sun is, seen from a place: degrees from north and degrees above the horizon.
export function sun(time, { lat, lon }) {
  const d = time / 86400_000 - 10957.5, g = (357.529 + .98560028 * d) * RAD, q = 280.459 + .98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = (23.439 - 3.6e-7 * d) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const h = (280.46062 + 360.98564737 * d + lon) * RAD - ra, la = lat * RAD;
  return {
    from: (Math.atan2(-Math.sin(h) * Math.cos(dec), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(h)) / RAD + 360) % 360,
    up: Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(h)) / RAD,
  };
}
// Which window something is at, for a plane heading along `track`.
export function side(from, track) {
  const r = ((from - track) % 360 + 360) % 360;
  return r < 15 || r > 345 ? 'ahead' : r > 165 && r < 195 ? 'behind' : r < 180 ? 'right' : 'left';
}
export const flyingTime = km => km * 1.04 / 830 * 60 + 20;

// Follows the sun along the way, minute by minute.
export function sunAlong(path, start, minutes, bearing) {
  const steps = [], events = [];
  for (let m = 0; m < minutes; m++) {
    const at = m / minutes * (path.length - 1), i = Math.min(path.length - 2, Math.floor(at)), p = path[i], next = path[i + 1], part = at - i;
    const turn = ((next.lon - p.lon + 540) % 360) - 180, here = { lat: p.lat + (next.lat - p.lat) * part, lon: p.lon + turn * part };
    const s = sun(start + m * 60_000, here), track = bearing(p, next);
    // From high up you see past the usual horizon, so the sun sets later and rises earlier.
    const edge = -.8 - 2.5 * Math.min(1, m / 20, (minutes - m) / 20), light = s.up > edge;
    steps.push({ light, side: !light ? null : s.up > 65 ? 'overhead' : side(s.from, track) });
    if (m && light !== steps[m - 1].light) events.push({ minute: m, rise: light, side: side(s.from, track) });
  }
  const count = k => steps.filter(s => s.side === k).length;
  return { steps, events, left: count('left'), right: count('right'), dark: steps.filter(s => !s.light).length };
}

// A date and time as shown on a clock in that time zone, as a moment.
export function moment(text, zone) {
  const wall = Date.parse(`${text}Z`);
  const shift = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(t / 60_000) * 60_000; };
  return wall - shift(wall - shift(wall));
}
export const dayIn = (t, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

// Flights in a link: BRU.CAI.20261221.MS726, separated by commas.
const isDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
export const packTrips = list => list.map(t => [t.from, t.to, (t.date ?? '').replaceAll('-', ''), t.number].filter((x, i) => i < 3 || x).join('.')).join(',');
export function readTrips(text, known) {
  return text.toUpperCase().split(',').slice(0, 300).map(part => {
    const [from, to, day = '', number = ''] = part.split('.'), date = day.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
    return known(from) && known(to) && from !== to ? { from, to, date: isDay(date) ? date : null, number: number.replace(/[^A-Z0-9-]/g, '').slice(0, 10) || null } : null;
  }).filter(Boolean);
}

export function trips(ctx) {
  const { el, show, reset, go, chips, distance, bearing, direct, num, duration, clock, setLine, setEnds, fit, country, picker, choice, byCode, airports, place, shareLink, map, current } = ctx;
  const heading = (title, note) => [el('h2', { textContent: title }), note && el('p', { className: 'soft', textContent: note })];
  const stat = (label, value, small) => el('div', {}, el('dt', { textContent: label }), el('dd', {}, value, small && el('small', { textContent: small })));

  function airportField(id, label) {
    const input = el('input', { id, placeholder: 'City or airport', spellcheck: false, autocomplete: 'off' }), list = el('ul', { id: `${id}-list`, hidden: true });
    for (const [k, v] of Object.entries({ role: 'combobox', 'aria-expanded': 'false', 'aria-autocomplete': 'list', 'aria-controls': `${id}-list` })) input.setAttribute(k, v);
    list.setAttribute('role', 'listbox');
    return el('div', { className: 'field' }, el('label', { htmlFor: id, textContent: label }), input, list);
  }
  const dateField = (id, label, type, value) => el('div', { className: 'field' }, el('label', { htmlFor: id, textContent: label }), el('input', { id, type, value, required: true }));

  // ---- Which side to sit
  function seatView(route, at) {
    const id = reset('trip'), [a, b] = route.toUpperCase().split('-').map(c => byCode.get(c));
    document.title = 'Which side to sit?';
    const when = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at) && !Number.isNaN(Date.parse(`${at}Z`)) ? at : `${dayIn(Date.now() + 86400_000)}T10:00`;
    const answer = el('div', { className: 'gap' }), form = el('form', { className: 'trip', autocomplete: 'off' }, airportField('seat-from', 'from'), airportField('seat-to', 'to'), dateField('seat-at', 'departure, local time', 'datetime-local', when), el('button', { className: 'go', textContent: 'Which side?' }));
    show(heading('Which side to sit?', 'For the sunset, or to stay out of the sun.'), form, answer);
    const from = picker('seat-from'), to = picker('seat-to');
    if (a) from.set(choice([a])); if (b) to.set(choice([b]));
    form.onsubmit = e => {
      e.preventDefault();
      const x = from.get()?.list[0], y = to.get()?.list[0], time = form.querySelector('#seat-at').value;
      if (!x || !y || x === y) return form.querySelector(x ? '#seat-to' : '#seat-from').focus();
      go({ seat: `${x.code}-${y.code}`, at: time.slice(0, 16) });
    };
    if (!a || !b || a === b) return;
    const km = distance(a, b), path = direct(a, b), minutes = Math.round(flyingTime(km));
    setEnds([a, b]); setLine('ahead', path); fit(path);
    if (!at) return;
    answer.append(el('p', { className: 'soft', textContent: 'Working it out…' }));
    Promise.all([place(a), place(b)]).then(() => {
      if (id !== current()) return;
      if (!a.now) return answer.replaceChildren(...heading('Can’t look up the local time', 'Check your connection and try again.'));
      const start = moment(when, a.now.zone), way = sunAlong(path, start, minutes, bearing), other = { left: 'right', right: 'left' };
      const seen = way.events.find(e => other[e.side]), name = e => e.rise ? 'sunrise' : 'sunset', more = way.left >= way.right ? 'left' : 'right', most = way[more], least = way[other[more]];
      const [title, note] = seen ? [`Sit on the ${seen.side} for the ${name(seen)}`, `About ${duration(seen.minute)} after takeoff.`]
        : way.dark > minutes * .95 ? ['It’s dark the whole way', 'The side doesn’t matter for the sun.']
        : most < 10 ? ['Either side is fine', 'The sun is ahead, behind or high above you for most of the flight.']
        : most < least * 1.4 ? ['Both sides get the sun', 'It moves from one side to the other on the way.']
        : [`Sit on the ${other[more]} to stay out of the sun`, `It shines in on the ${more} for about ${duration(most)}.`];
      const strip = which => {
        const bar = el('div', { className: 'sunbar' }), runs = [];
        for (const s of way.steps) { const kind = !s.light ? 'dark' : s.side === which ? 'sun' : ''; if (runs.at(-1)?.kind === kind) runs.at(-1).n++; else runs.push({ kind, n: 1 }); }
        bar.append(...runs.map(r => { const i = el('i', { className: r.kind }); i.style.flexGrow = r.n; return i; }));
        bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `Sun on the ${which} for about ${duration(way[which])}`);
        return [el('div', { className: 'between' }, el('span', { textContent: which === 'left' ? 'Left, usually seat A' : 'Right' }), el('span', { textContent: way[which] ? `${duration(way[which])} of sun` : 'no sun' })), bar];
      };
      const end = start + minutes * 60_000, where = { ahead: 'ahead of the plane', behind: 'behind the plane', left: 'on the left', right: 'on the right' };
      answer.replaceChildren(...heading(title, note), el('div', { className: 'sides' }, strip('left'), strip('right'), el('div', { className: 'between' }, el('span', { textContent: `${clock(start, a.now.zone)} ${a.city}` }), el('span', { textContent: b.now ? `about ${clock(end, b.now.zone)} ${b.city}` : `about ${duration(minutes)} later` }))),
        el('p', { className: 'soft key' }, el('i', { className: 'sun' }), 'sun in the window', way.dark > 0 && [el('i', { className: 'dark' }), 'night']),
        ...way.events.map(e => el('p', { className: 'gap-small', textContent: `${e.rise ? 'Sunrise' : 'Sunset'} about ${duration(e.minute)} after takeoff, ${where[e.side]}.` })),
        el('p', { className: 'soft gap', textContent: `Worked out for the shortest way, ${num(km)} km in about ${duration(minutes)}. The real route and a late departure can change it, and clouds aren’t counted.` }));
      if (innerWidth <= 760) answer.scrollIntoView({ block: 'start' });
    });
  }

  // ---- Out of the window, on a flight's own page
  function outside(pos, track, altFt) {
    const s = sun(Date.now(), pos), high = (altFt ?? 0) > 20_000, light = s.up > (high ? -3.3 : -.8), at = side(s.from, track);
    const sky = !light ? s.up > -12 ? 'It’s twilight.' : 'It’s dark.' : s.up > 65 ? 'The sun is high above the plane.' : `The sun is ${{ left: 'on the left', right: 'on the right', ahead: 'ahead', behind: 'behind the plane' }[at]}${s.up < 6 ? ', close to the horizon' : ''}.`;
    const close = airports.filter(p => Math.abs(p.lat - pos.lat) < 2 && p.use > 3).map(p => ({ p, km: distance(pos, p), at: side(bearing(pos, p), track) })).filter(x => x.km < 150);
    const nearest = close.reduce((m, x) => !m || x.km < m.km ? x : m, null);
    const big = which => close.filter(x => x.at === which && x.km > 8 && x.p.city !== nearest.p.city).sort((x, y) => y.p.use - x.p.use)[0];
    const city = x => `${x.p.city}, about ${num(Math.max(10, Math.round(x.km / 10) * 10))} km`;
    const sides = nearest ? ['left', 'right'].map(w => [w, big(w)]).filter(([, x]) => x) : [];
    return [el('h3', { textContent: 'Out of the window' }), el('p', { textContent: `${sky}${nearest ? ` ${nearest.km < 15 ? 'Right by' : `About ${num(Math.round(nearest.km / 10) * 10)} km from`} ${nearest.p.city}, ${country(nearest.p.country)}.` : ''}` }),
      ...sides.map(([w, x]) => el('p', { className: 'soft', textContent: `On the ${w}: ${city(x)}` }))];
  }

  // ---- Flight log, kept in this browser
  const log = () => { try { return JSON.parse(localStorage.getItem('log')) ?? []; } catch { return []; } };
  const same = (x, y) => x.from === y.from && x.to === y.to && x.date === y.date && (x.number ?? '') === (y.number ?? '');
  const inLog = t => log().some(x => same(x, t));
  const store = list => { try { localStorage.setItem('log', JSON.stringify(list.slice(0, 300))); return true; } catch { return false; } };
  const add = list => store([...list.filter((t, i) => !inLog(t) && list.findIndex(x => same(x, t)) === i), ...log()]);
  const toggle = t => inLog(t) ? store(log().filter(x => !same(x, t))) : add([t]);

  function logView(shared) {
    reset('trip');
    document.title = shared ? 'Flights' : 'My flight log';
    const list = (shared ?? log()).filter(t => byCode.has(t.from) && byCode.has(t.to)).map(t => { const a = byCode.get(t.from), b = byCode.get(t.to); return { t, a, b, km: distance(a, b) }; }).sort((x, y) => (y.t.date ?? '').localeCompare(x.t.date ?? ''));
    const km = list.reduce((n, x) => n + x.km, 0), ports = [...new Set(list.flatMap(x => [x.a, x.b]))], lands = new Set(ports.map(p => p.country)), longest = list.reduce((m, x) => !m || x.km > m.km ? x : m, null);
    const pairs = [...new Map(list.map(x => [[x.t.from, x.t.to].sort().join(), x])).values()], paths = pairs.map(x => direct(x.a, x.b));
    setEnds(ports); setLine('ahead', paths);
    // Flights across the world don't fit one frame, so turn the globe to the middle of them.
    const sum = ports.reduce((s, p) => { const la = p.lat * RAD, lo = p.lon * RAD; return [s[0] + Math.cos(la) * Math.cos(lo), s[1] + Math.cos(la) * Math.sin(lo), s[2] + Math.sin(la)]; }, [0, 0, 0]);
    const middle = { lat: Math.atan2(sum[2], Math.hypot(sum[0], sum[1])) / RAD, lon: Math.atan2(sum[1], sum[0]) / RAD };
    if (ports.some(p => distance(p, middle) > 3500)) map?.easeTo({ center: [middle.lon, Math.max(-50, Math.min(50, middle.lat))], zoom: innerWidth <= 760 ? .9 : 1.9 });
    else if (paths.length) fit(paths.flatMap(p => p.filter((_, i) => i % 10 === 0)));
    const day = d => d ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(d)) : 'No date';
    const all = shared && list.every(x => inLog(x.t));
    const share = list.length > 0 && el('button', { className: 'link', type: 'button', textContent: 'Share', onclick: e => shareLink('Flights', `${location.origin}${location.pathname}?trips=${packTrips(list.map(x => x.t))}`, e.target) });
    const form = !shared && el('form', { className: 'trip gap', autocomplete: 'off' }, airportField('log-from', 'from'), airportField('log-to', 'to'), dateField('log-date', 'date', 'date', dayIn(Date.now())), el('button', { className: 'go', textContent: 'Add flight' }));
    show(el('div', { className: 'flight' }, el('h2', { textContent: shared ? `${list.length} ${list.length === 1 ? 'flight' : 'flights'}` : 'My flight log' }), share),
      shared && el('button', { className: 'bell main', type: 'button', disabled: all, textContent: all ? 'In my flight log' : 'Add all to my flight log', onclick: () => { add(list.map(x => x.t)); logView(shared); } }),
      list.length ? el('dl', { className: 'facts' }, stat('Flights', num(list.length)), stat('Distance', `${num(km)} km`, `${(km / 40075).toFixed(1)}× around the Earth`), stat('In the air', `about ${num(list.reduce((n, x) => n + flyingTime(x.km), 0) / 60)} h`), stat('Airports', num(ports.length)), stat('Countries', num(lands.size)), stat('Longest', `${longest.t.from}–${longest.t.to}`, `${num(longest.km)} km`))
        : el('p', { className: 'soft', textContent: shared ? 'This link has no flights in it.' : 'Add flights you took to see them on the map and count the distance. You can also add one from its own page while it’s flying.' }),
      form,
      list.length > 0 && el('ul', { className: 'list' }, list.map(({ t, a, b, km }) => el('li', {}, el('div', { className: 'row' }, el('b', { textContent: `${a.city} to ${b.city}` }), el('b', { textContent: `${num(km)} km` }), el('span', { textContent: [day(t.date), t.number].filter(Boolean).join(', ') }),
        el('span', {}, !shared && el('button', { className: 'link', type: 'button', textContent: 'Remove', ariaLabel: `Remove ${a.city} to ${b.city}, ${day(t.date)}`, onclick: () => { store(log().filter(x => !same(x, t))); logView(); } })))))),
      !shared && el('p', { className: 'soft gap', textContent: 'Kept only in this browser. To move it to another device, share it and open the link there. Distances are the shortest way between the airports.' }));
    if (!form) return;
    const from = picker('log-from'), to = picker('log-to');
    form.onsubmit = e => {
      e.preventDefault();
      const x = from.get()?.list[0], y = to.get()?.list[0], date = form.querySelector('#log-date').value;
      if (!x || !y || x === y) return form.querySelector(x ? '#log-to' : '#log-from').focus();
      if (!isDay(date)) return;
      add([{ from: x.code, to: y.code, date, number: null }]); logView();
      if (innerWidth > 760) document.getElementById('log-from').focus({ preventScroll: true });
    };
  }

  return {
    outside, inLog, toggle, hasLog: () => log().length > 0,
    open(p) {
      if (p.has('seat')) seatView(p.get('seat').slice(0, 9), p.get('at') ?? '');
      else if (p.has('trips')) logView(readTrips(p.get('trips'), c => byCode.has(c)));
      else if (p.has('log')) logView();
      else return false;
      return true;
    },
  };
}
