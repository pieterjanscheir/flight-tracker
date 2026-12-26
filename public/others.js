// Everything that isn't a plane: ships, Belgian trains, space stations, and the rain layer.
export function others(ctx) {
  const { $, el, show, reset, later, tab, go, getJson, chips, distance, bearing, move, direct, num, ago, duration, clock, compass, plain, setLine, setEnds, fit, setThings, locate, map, remember } = ctx;
  const active = id => ctx.current() === id;
  const heading = (title, note) => [el('h2', { textContent: title }), note && el('p', { className: 'soft', textContent: note })];
  const row = (query, a, b, c, d, late) => el('li', {}, el('button', { className: 'row', type: 'button', onclick: () => go(query) }, el('b', { textContent: a }), el('b', { textContent: b, className: late ? 'late' : '' }), el('span', { textContent: c }), el('span', { textContent: d })));
  const stat = (label, value, small) => value == null ? null : el('div', {}, el('dt', { textContent: label }), el('dd', {}, value, small && el('small', { textContent: small })));
  const share = title => el('button', { className: 'link', type: 'button', id: 'share', textContent: 'Share', onclick: async () => {
    try { if (navigator.share) await navigator.share({ title, url: location.href }); else { await navigator.clipboard.writeText(location.href); $('share').textContent = 'Link copied'; } } catch { /* closed */ }
  } });
  const title = (name, sub) => el('div', { className: 'flight' }, el('div', {}, el('h2', { textContent: name }), el('p', { className: 'soft', textContent: sub })), share(name));
  // Loads now and again every few seconds, for as long as this view is open.
  function repeat(id, seconds, load, busy) {
    let worked = false;
    (async function again() {
      if (!active(id)) return;
      if (!document.hidden) {
        try { await load(); worked = true; }
        catch (err) { console.error(err); if (active(id) && !worked) show(...heading(busy, 'Trying again in a moment.')); }
      }
      if (active(id)) later(again, document.hidden ? 3000 : seconds * 1000);
    })();
  }

  // ---- Ships
  const KIND = t => t >= 60 && t < 70 || t >= 40 && t < 50 ? 'Passenger ship' : t >= 70 && t < 80 ? 'Cargo ship' : t >= 80 && t < 90 ? 'Tanker' : t === 30 ? 'Fishing boat' : t === 31 || t === 32 || t === 52 ? 'Tug' : t === 50 ? 'Pilot boat' : t === 51 ? 'Rescue boat' : t === 35 ? 'Military ship' : t === 55 ? 'Police boat' : 'Ship';
  const GROUPS = { passenger: ['Passenger', 'Passenger ship'], cargo: ['Cargo', 'Cargo ship'], tanker: ['Tankers', 'Tanker'], fishing: ['Fishing', 'Fishing boat'] };
  const COVER = 'Covers Norway, the North Sea near it, and the Baltic around Finland. Belgium isn’t covered.';
  const shipName = s => s.name ?? `Ship ${s.mmsi}`;
  async function loadShips() {
    const { ships, missing } = await getJson('api/ships', 2);
    return { missing, ships: ships.map(([mmsi, name, type, lat, lon, speed, course, length, destination, time]) => ({ id: String(mmsi), mmsi, name, kind: KIND(type), lat, lon, speed, course, length, destination, time })) };
  }
  const shipNow = s => s.speed > .5 && s.course != null ? { ...s, ...move(s, s.course, s.speed * 1.852 * Math.min(900_000, Math.max(0, Date.now() - s.time)) / 3600_000) } : s;
  const shipThing = (s, on) => ({ ...shipNow(s), icon: 'ship', label: shipName(s), track: s.course ?? 0, on, query: { ship: s.id } });
  const shipRow = s => row({ ship: s.id }, shipName(s), s.speed > .5 ? `${num(s.speed * 1.852)} km/h` : 'Not moving', [s.kind, s.length && `${s.length} m`].filter(Boolean).join(', '), s.destination ? `to ${s.destination}` : '');

  function shipsView(q) {
    const id = reset('ship'), wanted = plain(q);
    tab('ship'); $('ship').value = /^\d{9}$/.test(q) ? '' : q;
    document.title = q ? `Ships: ${q}` : 'Ships right now';
    show(...heading('Looking for ships…'));
    let group = 'passenger', limit = 30, first = true, chosen = null;
    repeat(id, 60, async () => {
      const { ships, missing } = await loadShips();
      if (!active(id)) return;
      const one = /^\d{9}$/.test(q) ? ships.find(s => s.id === q) ?? chosen : null;
      if (/^\d{9}$/.test(q)) {
        if (!one) { setThings(ships.map(s => shipThing(s, false))); return show(...heading('This ship isn’t in range', COVER), chips([{ label: 'See all ships', query: { ship: '' } }])); }
        chosen = one;
        const at = shipNow(one), name = shipName(one);
        document.title = name;
        if (first) { remember(name, { ship: q }); map?.easeTo({ center: [at.lon, at.lat], zoom: 9 }); first = false; }
        setThings(ships.map(s => shipThing(s, s.id === q)));
        return show(title(name, one.kind), el('h3', { textContent: one.speed > .5 ? 'Under way' : 'Not moving' }),
          el('dl', {}, stat('Speed', one.speed != null ? `${num(one.speed * 1.852)} km/h` : null, `${(one.speed ?? 0).toFixed(1)} knots`), stat('Heading', one.course != null && one.speed > .5 ? compass(one.course) : null, `${one.course}°`), stat('Length', one.length ? `${one.length} m` : null)),
          one.destination && [el('h3', { textContent: 'Destination' }), el('p', { textContent: one.destination }), el('p', { className: 'soft', textContent: 'Typed in by the crew, often as a port code.' })],
          el('p', { className: 'soft gap', textContent: `Last signal ${ago((Date.now() - one.time) / 1000)} ago. MMSI ${one.mmsi}.` }), el('div', { className: 'gap' }, chips([{ label: 'See all ships', query: { ship: '' } }])));
      }
      const draw = () => {
        const list = (q ? ships.filter(s => s.name && plain(s.name).includes(wanted)) : ships.filter(s => s.kind === GROUPS[group][1] && s.speed > .5)).sort((x, y) => (y.length ?? 0) - (x.length ?? 0));
        const on = new Set(q ? list.map(s => s.id) : []);
        setThings(ships.map(s => shipThing(s, on.has(s.id))));
        show(...heading(q ? `${list.length} ${list.length === 1 ? 'ship' : 'ships'} called “${q}”` : `${num(ships.length)} ships in range`, COVER + (missing.length ? ` ${missing[0]} can’t be reached right now.` : '')),
          !q && el('div', { className: 'chips', role: 'group' }, Object.entries(GROUPS).map(([k, [label]]) => { const b = el('button', { type: 'button', className: k === group ? 'main' : '', textContent: label, onclick: () => { group = k; limit = 30; draw(); } }); b.setAttribute('aria-pressed', k === group); return b; })),
          !q && el('p', { className: 'soft gap', textContent: 'On the move, longest first.' }),
          el('ul', { className: 'list' }, list.slice(0, limit).map(shipRow)),
          list.length > limit && el('div', { className: 'chips' }, el('button', { type: 'button', textContent: `Show all ${num(list.length)}`, onclick: () => { limit = Infinity; draw(); } })));
        if (first && map) { if (list.length === 1) map.easeTo({ center: [list[0].lon, list[0].lat], zoom: 8 }); else map.easeTo({ center: [13, 63], zoom: innerWidth < 760 ? 2.6 : 3.7 }); }
        first = false;
      };
      draw();
    }, 'Ship positions are busy');
  }

  // ---- Belgian trains
  const RAIL = 'https://api.irail.be/v1/';
  let stations = null;
  const loadStations = () => stations ??= getJson(`${RAIL}stations?format=json&lang=en`, 2).then(d => {
    const list = d.station.map(s => ({ id: s.id, name: s.name, local: s.standardname, find: plain(`${s.name} ${s.standardname}`).replace(/[^a-z0-9]+/g, ' ') }));
    $('stations').replaceChildren(...list.map(s => el('option', { value: s.name })));
    return list;
  }).catch(err => { stations = null; throw err; });
  const isTrain = q => /^[A-Z]{0,4}\s?\d[\d\s]*$/i.test(q);
  const zone = 'Europe/Brussels', at = s => clock(s * 1000, zone);
  const lateText = s => s >= 60 ? `+${Math.round(s / 60)} min` : '';
  const trainName = v => (v.shortname ?? v.name).replace('BE.NMBS.', '');

  function stationView(q) {
    const id = reset('train');
    tab('train'); $('train').value = q;
    show(...heading(`Looking for ${q}…`));
    let station = null;
    repeat(id, 60, async () => {
      if (!station) {
        const list = await loadStations(), want = plain(q).replace(/[^a-z0-9]+/g, ' ').trim();
        station = list.find(s => plain(s.name) === plain(q)) ?? list.find(s => s.find.startsWith(want)) ?? list.find(s => s.find.includes(want)) ?? { none: true };
        if (!active(id)) return;
        if (!station.none) { $('train').value = station.name; remember(station.name, { train: station.name }); }
      }
      if (station.none) return show(...heading(`No station called “${q}”`, 'Only stations served by Belgian trains are listed.'));
      const d = await getJson(`${RAIL}liveboard?id=${station.id}&format=json&lang=en`, 2);
      if (!active(id)) return;
      const place = { lat: +d.stationinfo.locationY, lon: +d.stationinfo.locationX, city: station.name };
      document.title = `Trains from ${station.name}`;
      setEnds([place]);
      if ($('view').dataset.at !== station.id) { $('view').dataset.at = station.id; map?.easeTo({ center: [place.lon, place.lat], zoom: 11 }); }
      const list = [d.departures?.departure ?? []].flat().filter(t => +t.time + +t.delay > Date.now() / 1000 - 90), late = list.filter(t => +t.delay >= 360).length, gone = list.filter(t => t.canceled !== '0').length;
      show(...heading(`Trains from ${station.name}`, list.length ? [`${list.length} in the next hour`, late && `${late} more than 5 minutes late`, gone && `${gone} canceled`].filter(Boolean).join(', ') + '.' : 'No trains in the next hour.'),
        el('ul', { className: 'list' }, list.map(t => row({ train: t.vehicle.replace('BE.NMBS.', '') }, t.station, t.canceled !== '0' ? 'Canceled' : [at(+t.time), lateText(+t.delay)].filter(Boolean).join(' '), trainName(t.vehicleinfo), t.platform && t.platform !== '?' ? `platform ${t.platform}` : '', t.canceled !== '0' || +t.delay >= 60))));
    }, 'Train times are busy');
  }

  function trainView(q) {
    const id = reset('train'), code = q.toUpperCase().replace(/\s/g, '');
    tab('train'); $('train').value = q;
    show(...heading(`Looking for ${q}…`));
    let first = true;
    repeat(id, 30, async () => {
      const res = await fetch(`${RAIL}vehicle?id=${encodeURIComponent(code)}&format=json&lang=en`, { signal: AbortSignal.timeout(20_000) });
      if (!active(id)) return;
      if (res.status === 404) return show(...heading(`Train ${q} isn’t running today`, 'Check the number on your ticket or in the station, such as IC 1518.'));
      if (!res.ok) throw new Error(res.status);
      const d = await res.json(), now = Date.now() / 1000;
      if (!active(id)) return;
      const stops = d.stops.stop.map(s => ({ name: s.station, lat: +s.stationinfo.locationY, lon: +s.stationinfo.locationX, city: s.station, planned: +(s.scheduledDepartureTime || s.time), arrive: +(s.scheduledArrivalTime || s.time) + +(s.arrivalDelay || 0), leave: +(s.scheduledDepartureTime || s.time) + +(s.departureDelay || 0), delay: +(s.departureDelay || s.arrivalDelay || s.delay || 0), canceled: s.canceled !== '0', platform: s.platform }));
      stops.at(-1).delay = +(d.stops.stop.at(-1).arrivalDelay || d.stops.stop.at(-1).delay || 0); stops.at(-1).planned = stops.at(-1).arrive - stops.at(-1).delay;
      const run = stops.filter(s => !s.canceled), name = trainName(d.vehicleinfo), a = stops[0], b = stops.at(-1);
      let state, pos = null, next = null;
      if (!run.length) state = 'Canceled';
      else if (now < run[0].leave) { state = `Leaves ${run[0].name} at ${at(run[0].leave)}`; pos = run[0]; next = run[0]; }
      else if (now >= run.at(-1).arrive) { state = `Arrived in ${run.at(-1).name}`; pos = run.at(-1); }
      else {
        const i = run.findLastIndex(s => s.leave <= now), from = run[i], to = run[i + 1];
        next = to;
        if (now >= to.arrive) { state = `In ${to.name}`; pos = to; }
        else {
          const part = Math.min(1, Math.max(0, (now - from.leave) / Math.max(30, to.arrive - from.leave)));
          pos = { ...move(from, bearing(from, to), distance(from, to) * part), track: bearing(from, to) };
          state = `Between ${from.name} and ${to.name}`;
        }
      }
      document.title = `${name}: ${state}`;
      setLine('ahead', stops);
      setEnds(stops.length > 1 ? [a, b] : [a]);
      setThings(pos ? [{ ...pos, id: name, icon: 'train', label: name, track: 0, on: true }] : []);
      if (first) { first = false; remember(name, { train: code }); fit(stops); }
      const delay = next?.delay ?? run.at(-1)?.delay ?? 0;
      show(title(name, `${a.name} to ${b.name}`), el('h3', { textContent: state }),
        run.length && el('p', { className: delay >= 60 ? 'late' : '', textContent: delay >= 60 ? `${Math.round(delay / 60)} min late` : 'On time' }),
        next && now < run.at(-1).arrive && el('div', { className: 'arrive' }, el('b', { textContent: at(run.at(-1).arrive) }), el('span', { className: 'soft', textContent: `Expected in ${run.at(-1).name}. ${duration((run.at(-1).arrive - now) / 60)} left.` })),
        el('h3', { textContent: 'Stops' }),
        el('ul', { className: 'list' }, stops.map(s => { const li = row({ train: s.name }, s.name, s.canceled ? 'Canceled' : [at(s.planned), lateText(s.delay)].filter(Boolean).join(' '), s === next ? 'Next stop' : s.leave < now ? 'Passed' : '', s.platform && s.platform !== '?' ? `platform ${s.platform}` : '', s.canceled || s.delay >= 60); if (s.leave < now && s !== next) li.classList.add('past'); return li; })),
        el('p', { className: 'soft gap', textContent: 'Belgian trains don’t share a live location, so the place on the map is worked out from the timetable and the delay.' }));
    }, 'Train times are busy');
  }
  function trainStart() {
    reset('train'); tab('train'); $('train').value = ''; document.title = 'Belgian trains';
    loadStations().catch(() => {});
    map?.easeTo({ center: [4.6, 50.65], zoom: innerWidth < 760 ? 6.2 : 7.3 });
    show(...heading('Belgian trains', 'Search a station to see departures and delays, or a train to see where it is.'), chips(['Brussels-Central', 'Brussels Airport - Zaventem', 'Antwerp-Central', 'Ghent-Sint-Pieters', 'Bruges', 'Leuven', 'Liège-Guillemins'].map(n => ({ label: n, query: { train: n } }))));
  }

  // ---- Space stations
  const CRAFT = { iss: { name: 'International Space Station', short: 'ISS', note: 'About as long as a football pitch.' }, tiangong: { name: 'Tiangong', short: 'Tiangong', note: 'The Chinese space station.' } };
  let orbits = null;
  const loadOrbits = () => orbits ??= Promise.all([import('https://unpkg.com/satellite.js@6.0.1/dist/satellite.es.js'), getJson('api/space', 2)]).then(([sat, data]) => ({ sat, rec: Object.fromEntries(Object.entries(data).map(([k, d]) => [k, sat.json2satrec(d)])) })).catch(err => { orbits = null; throw err; });
  function whereIs({ sat, rec }, key, t) {
    const date = new Date(t), out = sat.propagate(rec[key], date), gmst = sat.gstime(date), g = sat.eciToGeodetic(out.position, gmst), v = out.velocity;
    return { lat: sat.degreesLat(g.latitude), lon: sat.degreesLong(g.longitude), height: g.height, kmh: Math.hypot(v.x, v.y, v.z) * 3600, eci: out.position, gmst };
  }
  const D = Math.PI / 180;
  function sunAt(t) { // direction of the sun, good to about a hundredth of a degree
    const n = t / 86400_000 + 2440587.5 - 2451545, g = (357.528 + .9856003 * n) * D, l = (280.46 + .9856474 * n + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * D, e = 23.439 * D;
    return { x: Math.cos(l), y: Math.cos(e) * Math.sin(l), z: Math.sin(e) * Math.sin(l) };
  }
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  // Passes you can see: high enough, dark where you are, and the station still in sunlight.
  function passes(o, key, me, days = 5) {
    const { sat } = o, spot = { latitude: me.lat * D, longitude: me.lon * D, height: 0 }, found = [];
    let now = null, near = false;
    for (let t = Math.ceil(Date.now() / 30_000) * 30_000, end = t + days * 86400_000; t < end && found.length < 6; t += near ? 5000 : 30_000) {
      const w = whereIs(o, key, t), look = sat.ecfToLookAngles(spot, sat.eciToEcf(w.eci, w.gmst)), high = look.elevation / D;
      let seen = false;
      near = high > 0;
      if (high > 10) {
        const sun = sunAt(t), side = me.lon * D + w.gmst, up = { x: Math.cos(me.lat * D) * Math.cos(side), y: Math.cos(me.lat * D) * Math.sin(side), z: Math.sin(me.lat * D) };
        const along = dot(w.eci, sun), away = Math.sqrt(Math.max(0, dot(w.eci, w.eci) - along * along));
        seen = Math.asin(dot(up, sun)) / D < -6 && (along > 0 || away > 6371);
      }
      if (seen) { now ??= { start: t, from: look.azimuth / D, high: 0 }; now.end = t; now.to = look.azimuth / D; if (high > now.high) now.high = high; }
      else if (now) { if (now.end - now.start >= 60_000 && now.high >= 15) found.push(now); now = null; }
    }
    return found;
  }

  function spaceView(key) {
    const id = reset('space'), about = CRAFT[key];
    tab('space'); document.title = about.name;
    for (const b of $('form-space').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.craft === key);
    show(...heading(`Looking for ${about.short}…`));
    const facts = el('dl', { className: 'facts' }), over = el('p', { className: 'soft' }), sky = el('div'), list = el('div');
    let first = true, lineAt = 0;
    const ask = el('button', { className: 'bell main', type: 'button', textContent: 'When can I see it?', onclick: async () => {
      ask.disabled = true; list.replaceChildren(el('p', { className: 'soft', textContent: 'Finding where you are…' }));
      try {
        const me = await locate(), found = passes(await loadOrbits(), key, me);
        if (!active(id)) return;
        const day = t => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(t);
        list.replaceChildren(...(found.length ? [el('p', { className: 'soft', textContent: 'If the sky is clear, look for a bright, steady dot that moves without blinking. Your location stays on your device.' }), el('ul', { className: 'list' }, found.map(p => el('li', {}, el('div', { className: 'row' }, el('b', { textContent: `${day(p.start)}, ${clock(p.start)}` }), el('b', { textContent: duration((p.end - p.start) / 60_000) }), el('span', { textContent: `from ${compass(p.from)} to ${compass(p.to)}` }), el('span', { textContent: p.high > 60 ? 'almost overhead' : p.high > 35 ? 'high in the sky' : 'low in the sky' })))))]
          : [el('p', { className: 'soft', textContent: 'You can’t see it from where you are in the next 5 days. That’s normal, try again next week.' })]));
      } catch { list.replaceChildren(el('p', { className: 'soft', textContent: 'Your location isn’t available. Allow it for this site in your browser’s settings, then try again.' })); }
      ask.disabled = false;
    } });
    repeat(id, 2, async () => {
      const o = await loadOrbits(), t = Date.now(), p = whereIs(o, key, t);
      if (!active(id)) return;
      if (first) { show(title(about.name, about.note), el('h3', { textContent: 'Right now' }), over, facts, sky, el('h3', { textContent: 'See it yourself' }), ask, list); map?.easeTo({ center: [p.lon, p.lat], zoom: innerWidth < 760 ? 1 : 2 }); first = false; }
      if (t - lineAt > 60_000) {
        const path = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => whereIs(o, key, t + (a + i) * 60_000));
        lineAt = t; setLine('flown', path(-30, 0)); setLine('ahead', path(0, 92));
      }
      over.textContent = `Over ${Math.abs(p.lat).toFixed(1)}° ${p.lat > 0 ? 'north' : 'south'}, ${Math.abs(p.lon).toFixed(1)}° ${p.lon > 0 ? 'east' : 'west'}. The dotted line is its next trip around the Earth.`;
      facts.replaceChildren(stat('Height', `${num(p.height)} km`), stat('Speed', `${num(p.kmh)} km/h`), stat('One orbit', `${num(2 * Math.PI / o.rec[key].no)} min`));
      setThings([{ ...p, id: key, icon: 'space', label: about.short, track: 0, on: true }]);
    }, 'The orbit data is busy');
  }

  // ---- Rain
  let rainOn = false;
  async function drawRain() {
    if (!map || !ctx.mapReady()) return;
    if (map.getLayer('rain')) map.removeLayer('rain');
    if (map.getSource('rain')) map.removeSource('rain');
    if (!rainOn) return;
    const d = await getJson('https://api.rainviewer.com/public/weather-maps.json', 2), last = d.radar.past.at(-1);
    if (!rainOn || map.getSource('rain')) return;
    map.addSource('rain', { type: 'raster', tiles: [`${d.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png`], tileSize: 256, maxzoom: 7, attribution: '<a href="https://www.rainviewer.com">RainViewer</a>' });
    map.addLayer({ id: 'rain', type: 'raster', source: 'rain', paint: { 'raster-opacity': .65 } }, 'night');
  }
  if (map) map.addControl({
    onAdd() {
      const button = el('button', { type: 'button', className: 'rain', title: 'Show rain', textContent: 'Rain', onclick: () => { rainOn = !rainOn; button.setAttribute('aria-pressed', rainOn); drawRain().catch(() => { rainOn = false; button.setAttribute('aria-pressed', false); }); } });
      button.setAttribute('aria-pressed', false);
      return this.box = el('div', { className: 'maplibregl-ctrl maplibregl-ctrl-group' }, button);
    },
    onRemove() { this.box.remove(); },
  }, 'top-right');
  setInterval(() => { if (rainOn && !document.hidden) drawRain().catch(() => {}); }, 600_000);

  // ---- Search boxes
  $('form-ship').onsubmit = e => { e.preventDefault(); $('ship').blur(); go({ ship: $('ship').value.trim() }); };
  $('form-train').onsubmit = e => { e.preventDefault(); $('train').blur(); go({ train: $('train').value.trim() }); };
  $('train').onfocus = () => loadStations().catch(() => {});
  for (const b of $('form-space').querySelectorAll('button')) b.onclick = () => go({ space: b.dataset.craft });

  return {
    drawRain,
    open(p) {
      const text = k => (p.get(k) ?? '').trim().slice(0, 60);
      if (p.has('ship')) shipsView(text('ship'));
      else if (p.has('train')) { const q = text('train'); if (!q) trainStart(); else if (isTrain(q)) trainView(q); else stationView(q); }
      else if (p.has('space')) spaceView(Object.hasOwn(CRAFT, p.get('space')) ? p.get('space') : 'iss');
      else return false;
      return true;
    },
  };
}
