// Everything that isn't a plane: ships, Belgian trains, space stations, and the rain layer.
import { more } from './more.js';
export function others(ctx) {
  const { $, el, show, reset, later, tab, go, getJson, chips, distance, bearing, move, direct, num, ago, duration, clock, compass, plain, setLine, setEnds, fit, setThings, locate, map, remember, country, keptThings, toggleThing, trainAlerts } = ctx;
  const active = id => ctx.current() === id;
  const heading = (title, note) => [el('h2', { textContent: title }), note && el('p', { className: 'soft', textContent: note })];
  const row = (query, a, b, c, d, late) => el('li', {}, el('button', { className: 'row', type: 'button', onclick: () => go(query) }, el('b', { textContent: a }), el('b', { textContent: b, className: late ? 'late' : '' }), el('span', { textContent: c }), el('span', { textContent: d })));
  const stat = (label, value, small) => value == null ? null : el('div', {}, el('dt', { textContent: label }), el('dd', {}, value, small && el('small', { textContent: small })));
  const share = title => el('button', { className: 'link', type: 'button', id: 'share', textContent: 'Share', onclick: async () => {
    try { if (navigator.share) await navigator.share({ title, url: location.href }); else { await navigator.clipboard.writeText(location.href); $('share').textContent = 'Link copied'; } } catch { /* closed */ }
  } });
  const title = (name, sub, query) => [el('div', { className: 'flight' }, el('div', {}, el('h2', { textContent: name }), el('p', { className: 'soft', textContent: sub })), share(name)), query && el('div', { className: 'actions' }, saver(name, query))];
  function saver(name, query) {
    const saved = () => keptThings().some(t => JSON.stringify(t.query) === JSON.stringify(query)), text = () => saved() ? 'Remove from my list' : 'Add to my list';
    const button = el('button', { className: 'link', type: 'button', textContent: text(), onclick: () => { toggleThing(name, query); button.textContent = text(); } });
    return button;
  }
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
  const COVER = 'Best around Norway, Finland, Rotterdam and Antwerp. Elsewhere it depends on volunteers’ receivers, and the Belgian coast has hardly any.';
  const shipName = s => s.name ?? `Ship ${s.mmsi}`;
  const HOUR = 3600_000, fleet = new Map(); // every ship seen while this page is open
  const keep = s => { if (!(fleet.get(s.id)?.time >= s.time)) fleet.set(s.id, { ...fleet.get(s.id), ...s }); };
  async function loadNorth() {
    const { ships } = await getJson('api/ships', 2);
    for (const [mmsi, name, type, lat, lon, speed, course, length, destination, time] of ships) keep({ id: String(mmsi), mmsi, name, kind: KIND(type), lat, lon, speed, course, length, destination, time });
  }
  // Open Waters allows web pages to ask it directly, for non-commercial use. Its AISHub and aisstream positions
  // are left out: AISHub no longer allows sharing them from 1 January 2027, and aisstream closes on that day.
  const OPEN = 'https://ais.openwaters.io/v1/vessels', lasting = f => !/^(aishub|aisstream)/.test(f.properties?.source ?? '');
  function fromOpen(f) {
    const p = f.properties;
    if (!f.geometry || !lasting(f) || p.type === 36 || p.type === 37 || (p.kind && p.kind !== 'vessel')) return null;
    const s = { id: String(p.mmsi).padStart(9, '0'), mmsi: p.mmsi, name: p.name ?? null, kind: KIND(p.type ?? 0), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], speed: p.sog ?? null, course: p.cog == null ? null : Math.round(p.cog), length: p.length ?? null, destination: p.destination ?? null, time: Date.parse(p.seen), near: p.near };
    keep(s);
    return s;
  }
  const box = () => {
    const b = map?.getBounds(), c = map?.getCenter() ?? { lat: 51.4, lng: 3.4 };
    const lat = Math.min(4, b ? (b.getNorth() - b.getSouth()) / 2 : 1), lon = Math.min(23 / Math.max(lat, .1), 11, b ? (b.getEast() - b.getWest()) / 2 : 2); // at most 100 square degrees
    return [Math.max(-89, c.lat - lat), Math.max(-180, c.lng - lon), Math.min(89, c.lat + lat), Math.min(180, c.lng + lon)].map(n => n.toFixed(1)).join(',');
  };
  const loadHere = async () => (await getJson(`${OPEN}?bbox=${box()}&max_age=30m&kind=vessel`, 1)).features.forEach(fromOpen);
  const shipNow = s => s.speed > .5 && s.course != null ? { ...s, ...move(s, s.course, s.speed * 1.852 * Math.min(900_000, Math.max(0, Date.now() - s.time)) / HOUR) } : s;
  const shipThing = (s, on) => ({ ...shipNow(s), icon: 'ship', label: shipName(s), track: s.course ?? 0, on, query: { ship: s.id } });
  const shipRow = s => row({ ship: s.id }, shipName(s), s.speed > .5 ? `${num(s.speed * 1.852)} km/h` : 'Not moving', [s.kind, s.length && `${s.length} m`].filter(Boolean).join(', '), s.near ? `near ${s.near.split(',')[0]}` : s.destination ? `to ${s.destination}` : '');
  const link = (textContent, href) => el('a', { textContent, href });
  const credit = aishub => el('p', { className: 'soft gap' }, 'Contains information from the ', link('Open Waters AIS', 'https://openwaters.io/ais/'), ' volunteer database, under the ', link('ODbL', 'https://opendatacommons.org/licenses/odbl/1-0/'), '. Also ', link('Kystverket', 'https://kystdatahuset.no'), ' (', link('NLOD', 'https://data.norge.no/nlod/en/2.0'), ') and ', link('Fintraffic / digitraffic.fi', 'https://www.digitraffic.fi/en/'), ' (', link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'), ').', aishub && ' Part of this track: ', aishub && link('AISHub', 'https://www.aishub.net'), aishub && '.');
  const PLACES = { Belgium: [3.6, 51.35, 7.6], Rotterdam: [4.2, 51.95, 9], 'Strait of Dover': [1.5, 51, 8.5], Norway: [8, 62, 4.2], Finland: [23, 60.2, 5.5] };
  const view = ([lon, lat, zoom], quick) => map?.[quick ? 'jumpTo' : 'easeTo']({ center: [lon, lat], zoom: innerWidth < 760 ? zoom - .8 : zoom });
  const drawFleet = isOn => {
    for (const [id, s] of fleet) if (Date.now() - s.time > HOUR && !isOn(s)) fleet.delete(id);
    setThings([...fleet.values()].map(s => shipThing(s, isOn(s))));
  };
  let onMove = null;
  map?.on('moveend', () => onMove?.());

  function shipsView(q) {
    if (/^\d{9}$/.test(q)) return shipView(q);
    const id = reset('ship');
    tab('ship'); $('ship').value = q;
    document.title = q ? `Ships: ${q}` : 'Ships right now';
    show(...heading('Looking for ships…'));
    if (q) return searchShips(id, q);
    let group = 'all', limit = 30, wait = 0;
    const count = el('h2'), chosen = el('div', { className: 'chips' }), list = el('ul', { className: 'list' }), more = el('div', { className: 'chips' });
    const groups = { all: ['All'], ...GROUPS };
    function draw() {
      if (!active(id)) return;
      drawFleet(() => false);
      const b = map?.getBounds(), here = [...fleet.values()].filter(s => !b || b.contains([s.lon, s.lat]));
      const rows = here.filter(s => s.speed > .5 && (group === 'all' || s.kind === GROUPS[group][1])).sort((x, y) => (y.length ?? 0) - (x.length ?? 0));
      count.textContent = `${num(here.length)} ${here.length === 1 ? 'ship' : 'ships'} on the map`;
      chosen.replaceChildren(...Object.entries(groups).map(([k, [label]]) => { const button = el('button', { type: 'button', className: k === group ? 'main' : '', textContent: label, onclick: () => { group = k; limit = 30; draw(); } }); button.setAttribute('aria-pressed', k === group); return button; }));
      list.replaceChildren(...rows.slice(0, limit).map(shipRow));
      if (!rows.length) list.append(el('li', { className: 'none soft', textContent: 'None on the move here.' }));
      more.replaceChildren(...(rows.length > limit ? [el('button', { type: 'button', textContent: `Show all ${num(rows.length)}`, onclick: () => { limit = Infinity; draw(); } })] : []));
    }
    view(PLACES.Belgium, true);
    onMove = () => { if (!active(id)) return; draw(); clearTimeout(wait); wait = setTimeout(() => active(id) && loadHere().then(draw, () => {}), 900); };
    let shown = false;
    repeat(id, 60, async () => {
      const results = await Promise.allSettled([loadHere(), loadNorth()]);
      if (!active(id)) return;
      if (results.every(r => r.status === 'rejected') && !fleet.size) throw results[0].reason;
      if (!shown) {
        shown = true;
        show(count, el('p', { className: 'soft', textContent: COVER }), el('div', { className: 'chips' }, Object.entries(PLACES).map(([name, at]) => el('button', { type: 'button', textContent: name, onclick: () => view(at) }))), el('h3', { textContent: 'On the move, longest first' }), chosen, list, more, credit());
      }
      draw();
    }, 'Ship positions are busy');
  }

  function searchShips(id, q) {
    const wanted = plain(q);
    let first = true;
    repeat(id, 60, async () => {
      const [found, north] = await Promise.allSettled([q.length > 1 ? getJson(`${OPEN}?kind=vessel&q=${encodeURIComponent(q)}`, 2) : { features: [] }, loadNorth()]);
      if (!active(id)) return;
      if (found.status === 'rejected' && north.status === 'rejected') throw found.reason;
      const hits = new Map((found.value?.features ?? []).map(fromOpen).filter(Boolean).map(s => [s.id, s]));
      for (const s of fleet.values()) if (s.name && plain(s.name).includes(wanted)) hits.set(s.id, { ...hits.get(s.id), ...s });
      const list = [...hits.values()].sort((x, y) => (y.length ?? 0) - (x.length ?? 0));
      drawFleet(s => hits.has(s.id));
      show(...heading(list.length ? `${list.length} ${list.length === 1 ? 'ship' : 'ships'} called “${q}”` : `No ship called “${q}” in range`, COVER), el('ul', { className: 'list' }, list.slice(0, 60).map(shipRow)), el('div', { className: 'gap' }, chips([{ label: 'See ships near Belgium', query: { ship: '' } }])), credit());
      if (first && list.length) { if (list.length === 1) map?.easeTo({ center: [list[0].lon, list[0].lat], zoom: 8 }); else fit(list); }
      first = false;
    }, 'Ship positions are busy');
  }

  function shipView(q) {
    const id = reset('ship');
    tab('ship'); $('ship').value = '';
    show(...heading('Looking for this ship…'));
    let first = true, about = null, track = [], trackAt = 0, aishub = false;
    repeat(id, 60, async () => {
      const [info] = await Promise.allSettled([getJson(`${OPEN}/${q}`, 1), loadNorth()]);
      if (!active(id)) return;
      if (info.value) { fromOpen(info.value); about = info.value.properties; }
      if (Date.now() - trackAt > 300_000) {
        trackAt = Date.now();
        const t = await getJson(`${OPEN}/${q}/track`, 1).catch(() => null), from = t?.attribution ?? t?.properties?.attribution ?? {};
        if (!active(id)) return;
        track = t?.geometry?.type === 'LineString' && !('aisstream' in from) ? t.geometry.coordinates.map(([lon, lat]) => ({ lon, lat })) : [];
        aishub = track.length > 0 && 'aishub' in from;
      }
      const one = fleet.get(q);
      if (!one) return show(...heading('This ship isn’t in range', COVER), chips([{ label: 'See ships near Belgium', query: { ship: '' } }]));
      const at = shipNow(one), name = shipName(one), old = Date.now() - one.time > HOUR, made = about?.particulars ?? {};
      document.title = name;
      if (first) { remember(name, { ship: q }); if (track.length > 5) fit([...track, at]); else map?.easeTo({ center: [at.lon, at.lat], zoom: 9 }); first = false; }
      setLine('flown', track.length ? [...track, at] : []);
      drawFleet(s => s.id === q);
      show(title(name, [one.kind, about?.flag && country(about.flag)].filter(Boolean).join(', '), { ship: q }), el('h3', { textContent: old ? 'Out of range, last known position' : one.speed > .5 ? 'Under way' : 'Not moving' }), about?.near && el('p', { textContent: `Near ${about.near}` }),
        el('dl', { className: 'facts' }, stat('Speed', one.speed != null ? `${num(one.speed * 1.852)} km/h` : null, `${(one.speed ?? 0).toFixed(1)} knots`), stat('Heading', one.course != null && one.speed > .5 ? compass(one.course) : null, `${one.course}°`), stat('Length', one.length ? `${one.length} m` : null), stat('Built', made.year_built ? String(made.year_built) : null), stat('Depth', about?.draught ? `${about.draught} m` : null, 'below the water')),
        one.destination && [el('h3', { textContent: 'Destination' }), el('p', { textContent: one.destination }), el('p', { className: 'soft', textContent: 'Typed in by the crew, often as a port code.' })],
        el('p', { className: 'soft gap', textContent: `${track.length ? 'The line shows the last 24 hours. ' : ''}Last signal ${ago((Date.now() - one.time) / 1000)} ago. MMSI ${one.mmsi}.` }), el('div', { className: 'gap' }, chips([{ label: 'See ships near Belgium', query: { ship: '' } }])), credit(aishub));
    }, 'Ship positions are busy');
  }

  // ---- Belgian trains
  const RAIL = 'https://api.irail.be/v1/';
  // iRail lists most places under one name only.
  const ALSO = { brugge: 'bruges', gent: 'ghent gand', kortrijk: 'courtrai', mechelen: 'malines', leuven: 'louvain', oostende: 'ostend ostende', aalst: 'alost', ieper: 'ypres', roeselare: 'roulers', liege: 'luik', namur: 'namen', mons: 'bergen', tournai: 'doornik', antwerp: 'anvers', dendermonde: 'termonde', tienen: 'tirlemont', veurne: 'furnes', halle: 'hal', oudenaarde: 'audenarde', wavre: 'waver', nivelles: 'nijvel', soignies: 'zinnik', ath: 'aat', arlon: 'aarlen' };
  // A city name alone means its main station.
  const MAIN = { antwerp: 'Antwerp-Central', antwerpen: 'Antwerp-Central', anvers: 'Antwerp-Central', brussels: 'Brussels-Central', brussel: 'Brussels-Central', bruxelles: 'Brussels-Central', ghent: 'Ghent-Sint-Pieters', gent: 'Ghent-Sint-Pieters', gand: 'Ghent-Sint-Pieters', liege: 'Liège-Guillemins', luik: 'Liège-Guillemins', louvain: 'Leuven', charleroi: 'Charleroi-Central', hal: 'Halle', zaventem: 'Brussels Airport - Zaventem', airport: 'Brussels Airport - Zaventem', 'brussels airport': 'Brussels Airport - Zaventem' };
  let stations = null;
  const loadStations = () => stations ??= getJson(`${RAIL}stations?format=json&lang=en`, 2).then(d => {
    const list = d.station.map(s => ({ lat: +s.locationY, lon: +s.locationX, id: s.id, name: s.name, local: s.standardname, find: plain(`${s.name} ${s.standardname}`).replace(/[^a-z0-9]+/g, ' ') })).map(s => {
      const [first, ...rest] = s.find.split(' '), names = (ALSO[first] ?? '').split(' ').filter(Boolean);
      return { ...s, also: names.map(n => [n, ...rest].join(' ').trim()) };
    });
    $('stations').replaceChildren(...list.map(s => el('option', { value: s.name })));
    return list;
  }).catch(err => { stations = null; throw err; });
  const isTrain = q => /^[A-Z]{0,4}\s?\d[\d\s]*$/i.test(q);
  const zone = 'Europe/Brussels', at = s => clock(s * 1000, zone);
  const lateText = s => s >= 60 ? `+${Math.round(s / 60)} min` : '';
  const trainName = v => (v.shortname ?? v.name).replace('BE.NMBS.', '');

  const findStation = async q => {
    const list = await loadStations(), typed = plain(q).replace(/[^a-z0-9]+/g, ' ').trim(), want = plain(MAIN[typed] ?? q).replace(/[^a-z0-9]+/g, ' ').trim();
    return list.find(s => plain(s.name) === plain(MAIN[typed] ?? q)) ?? list.find(s => s.find.startsWith(want)) ?? list.find(s => s.also.some(n => n.startsWith(want))) ?? list.find(s => s.find.includes(want)) ?? null;
  };
  function tripView(q, to) {
    const id = reset('train');
    tab('train'); $('train').value = q; $('dest').value = to;
    show(...heading('Looking for trains…'));
    let a = null, b = null;
    repeat(id, 60, async () => {
      if (!a || !b) {
        [a, b] = await Promise.all([findStation(q), findStation(to)]);
        if (!active(id)) return;
        if (a && b) { $('train').value = a.name; $('dest').value = b.name; remember(`${a.name} to ${b.name} by train`, { train: a.name, dest: b.name }); }
      }
      if (!a || !b) return show(...heading(`No station called “${a ? to : q}”`, 'Only stations served by Belgian trains are listed.'));
      if (a.id === b.id) return show(...heading('Choose two different stations'));
      const res = await fetch(`${RAIL}connections?from=${a.id}&to=${b.id}&format=json&lang=en`, { signal: AbortSignal.timeout(20_000) });
      if (!active(id)) return;
      if (res.status === 404) return show(...heading('No trains found', `iRail has no connection from ${a.name} to ${b.name} right now.`));
      if (!res.ok) throw new Error(res.status);
      const list = [(await res.json()).connection ?? []].flat();
      if (!active(id)) return;
      document.title = `${a.name} to ${b.name}`;
      const spot = s => ({ lat: +s.stationinfo.locationY, lon: +s.stationinfo.locationX, city: s.station });
      if (list.length) {
        const c = list[0], points = [spot(c.departure), ...[c.vias?.via ?? []].flat().map(spot), spot(c.arrival)];
        setLine('ahead', points); setEnds([points[0], points.at(-1)]);
        if ($('view').dataset.at !== a.id + b.id) { $('view').dataset.at = a.id + b.id; fit(points); }
      }
      show(title(`${a.name} to ${b.name}`, 'The next trains, with live delays. Tap one to follow its first train.', { train: a.name, dest: b.name }),
        el('ul', { className: 'list' }, list.map(c => {
          const via = [c.vias?.via ?? []].flat(), out = c.canceled === '1' || c.departure.canceled !== '0' || c.arrival.canceled !== '0' || via.some(v => v.departure?.canceled === '1' || v.arrival?.canceled === '1'), late = +c.departure.delay >= 60 || +c.arrival.delay >= 60;
          const minutes = (+c.arrival.time + +c.arrival.delay - +c.departure.time - +c.departure.delay) / 60, seat = c.departure.platform && c.departure.platform !== '?' ? `, platform ${c.departure.platform}` : '';
          return row({ train: c.departure.vehicle.replace('BE.NMBS.', ''), on: a.id, at: c.departure.time }, `${at(+c.departure.time)} to ${at(+c.arrival.time)}`, out ? 'Canceled' : late ? `${+c.departure.delay >= 60 ? 'leaves' : 'arrives'} ${lateText(+c.departure.delay >= 60 ? +c.departure.delay : +c.arrival.delay)}` : duration(minutes), `${trainName(c.departure.vehicleinfo)}${seat}`, via.length ? `change in ${via.map(v => v.station).join(', ')}` : 'direct', out || late);
        })), el('div', { className: 'gap' }, chips([{ label: 'The other way', query: { train: b.name, dest: a.name } }])));
    }, 'Train times are busy');
  }

  function stationView(q, arriving) {
    const id = reset('train');
    tab('train'); $('train').value = q;
    show(...heading(`Looking for ${q}…`));
    let station = null;
    repeat(id, 60, async () => {
      if (!station) {
        station = await findStation(q) ?? { none: true };
        if (!active(id)) return;
        if (!station.none) { $('train').value = station.name; remember(station.name, { train: station.name }); }
      }
      if (station.none) return show(...heading(`No station called “${q}”`, 'Only stations served by Belgian trains are listed.'));
      const d = await getJson(`${RAIL}liveboard?id=${station.id}&arrdep=${arriving ? 'arrival' : 'departure'}&format=json&lang=en`, 2);
      if (!active(id)) return;
      const place = { lat: +d.stationinfo.locationY, lon: +d.stationinfo.locationX, city: station.name };
      document.title = `Trains ${arriving ? 'to' : 'from'} ${station.name}`;
      setEnds([place]);
      if ($('view').dataset.at !== station.id) { $('view').dataset.at = station.id; map?.easeTo({ center: [place.lon, place.lat], zoom: 11 }); }
      const list = [(arriving ? d.arrivals?.arrival : d.departures?.departure) ?? []].flat().filter(t => +t.time + +t.delay > Date.now() / 1000 - 90), late = list.filter(t => +t.delay >= 360).length, gone = list.filter(t => t.canceled !== '0').length;
      const way = (label, isOn, query) => { const button = el('button', { type: 'button', className: isOn ? 'main' : '', textContent: label, onclick: () => go(query) }); button.setAttribute('aria-pressed', isOn); return button; };
      show(el('div', { className: 'chips way' }, way('Leaving', !arriving, { train: station.name }), way('Arriving', arriving, { train: station.name, way: 'in' })), title(`Trains ${arriving ? 'to' : 'from'} ${station.name}`, list.length ? [`${list.length} in the next hour`, late && `${late} more than 5 minutes late`, gone && `${gone} canceled`].filter(Boolean).join(', ') + '.' : 'No trains in the next hour.', { train: station.name }),
        el('ul', { className: 'list' }, list.map(t => row({ train: t.vehicle.replace('BE.NMBS.', ''), ...(!arriving && { on: station.id, at: t.time }) }, arriving ? `From ${t.station}` : t.station, t.canceled !== '0' ? 'Canceled' : [at(+t.time), lateText(+t.delay)].filter(Boolean).join(' '), trainName(t.vehicleinfo), t.platform && t.platform !== '?' ? `platform ${t.platform}` : '', t.canceled !== '0' || +t.delay >= 60))));
    }, 'Train times are busy');
  }

  // Alert for one train at the station where you get on. Kept outside the page's refreshes, so an open menu stays open.
  function boarding(code, on, active) {
    const box = el('div'), menu = el('select', { id: 'board' }), bell = el('button', { type: 'button', className: 'bell main', id: 'train-bell' }), note = el('p', { className: 'soft' });
    const daily = el('button', { type: 'button', className: 'check', id: 'daily', textContent: 'Every Monday to Friday', onclick: () => { repeat = !repeat; draw(); } });
    let stops = [], busy = false, had = '', repeat = false;
    const chosen = () => ({ code, station: menu.value.split(' ')[0], time: +menu.value.split(' ')[1] });
    const workday = t => !['Sat', 'Sun'].includes(new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: zone }).format(t * 1000));
    const draw = () => {
      const set = trainAlerts.find(chosen());
      bell.disabled = busy; bell.className = set ? 'bell' : 'bell main';
      bell.textContent = busy ? 'One moment…' : set ? set.repeat ? 'Cancel weekday alert' : 'Cancel alert' : 'Alert me about this train';
      daily.hidden = Boolean(set) || busy || !workday(chosen().time); daily.setAttribute('aria-pressed', repeat);
    };
    menu.onchange = () => { note.textContent = ''; draw(); };
    bell.onclick = async () => {
      const train = chosen(), set = trainAlerts.find(train), work = set ? trainAlerts.cancel(set) : trainAlerts.set({ ...train, ...(repeat && !daily.hidden && { repeat: true, label: `${code} from ${menu.selectedOptions[0].textContent}` }) }); // started inside the tap, as iPhones require
      busy = true; note.textContent = ''; draw();
      try { note.textContent = await work; } catch (err) { console.error(err); note.textContent = 'That didn’t work. Check your connection and try again.'; }
      busy = false; draw();
    };
    box.append(el('label', { className: 'soft gap', htmlFor: 'board', textContent: 'I get on at' }), menu, bell, daily, note);
    return { box, open: () => document.activeElement === menu, update(list) {
      stops = list.map(s => [`${s.id} ${s.planned}`, `${s.name}, ${at(s.planned)}`]);
      const now = stops.map(s => s[0]).join();
      if (now !== had) {
        const before = menu.value || stops.find(s => s[0].startsWith(`${on} `))?.[0] || stops.find(([value]) => { const [station, time] = value.split(' '); return trainAlerts.find({ code, station, time: +time }); })?.[0];
        had = now; menu.replaceChildren(...stops.map(([value, textContent]) => el('option', { value, textContent })));
        if (stops.some(s => s[0] === before)) menu.value = before;
      }
      draw();
      return stops.length ? box : null;
    } };
  }
  function trainView(q, on, when) {
    const id = reset('train'), code = q.toUpperCase().replace(/\s/g, '');
    tab('train'); $('train').value = q;
    show(...heading(`Looking for ${q}…`));
    const alertBox = boarding(code, on);
    let first = true;
    repeat(id, 30, async () => {
      if (alertBox.open()) return;
      const res = await fetch(`${RAIL}vehicle?id=${encodeURIComponent(code)}&format=json&lang=en`, { signal: AbortSignal.timeout(20_000) });
      if (!active(id)) return;
      if (res.status === 404) return show(...heading(`Train ${q} isn’t running today`, 'Check the number on your ticket or in the station, such as IC 1518.'));
      if (res.status === 500) { // iRail fails on some trains. Their station boards still work.
        const station = on && (await loadStations()).find(s => s.id === on);
        if (!active(id)) return;
        document.title = q;
        return show(title(q, station && when ? `Leaves ${station.name} at ${at(when)}` : '', { train: code }), station && when > Date.now() / 1000 && alertBox.update([{ id: on, name: station.name, planned: when }]), el('p', { className: 'soft gap', textContent: 'iRail, the source of these times, can’t show the stops of this train right now.' }));
      }
      if (!res.ok) throw new Error(res.status);
      const d = await res.json(), now = Date.now() / 1000;
      if (!active(id)) return;
      const stops = d.stops.stop.map(s => ({ id: s.stationinfo.id, name: s.station, lat: +s.stationinfo.locationY, lon: +s.stationinfo.locationX, city: s.station, planned: +(s.scheduledDepartureTime || s.time), arrive: +(s.scheduledArrivalTime || s.time) + +(s.arrivalDelay || 0), leave: +(s.scheduledDepartureTime || s.time) + +(s.departureDelay || 0), delay: +(s.departureDelay || s.arrivalDelay || s.delay || 0), canceled: s.canceled !== '0', platform: s.platform }));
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
      show(title(name, `${a.name} to ${b.name}`, { train: code }), el('h3', { textContent: state }),
        run.length && el('p', { className: delay >= 60 ? 'late' : '', textContent: delay >= 60 ? `${Math.round(delay / 60)} min late` : 'On time' }),
        next && now < run.at(-1).arrive && el('div', { className: 'arrive' }, el('b', { textContent: at(run.at(-1).arrive) }), el('span', { className: 'soft', textContent: `Expected in ${run.at(-1).name}. ${duration((run.at(-1).arrive - now) / 60)} left.` })),
        alertBox.update(stops.slice(0, -1).filter(s => !s.canceled && s.leave > now)),
        el('h3', { textContent: 'Stops' }),
        el('ul', { className: 'list' }, stops.map(s => { const li = row({ train: s.name }, s.name, s.canceled ? 'Canceled' : [at(s.planned), lateText(s.delay)].filter(Boolean).join(' '), s === next ? 'Next stop' : s.leave < now ? 'Passed' : '', s.platform && s.platform !== '?' ? `platform ${s.platform}` : '', s.canceled || s.delay >= 60); if (s.leave < now && s !== next) li.classList.add('past'); return li; })),
        el('p', { className: 'soft gap', textContent: 'Belgian trains don’t share a live location, so the place on the map is worked out from the timetable and the delay.' }));
    }, 'Train times are busy');
  }
  async function nearStations() {
    const id = reset('train');
    tab('train'); $('train').value = ''; $('dest').value = ''; document.title = 'Stations near me';
    show(...heading('Finding where you are…', 'Allow location access if your browser asks.'));
    let me;
    try { me = await locate(); } catch { return active(id) && show(...heading('Your location isn’t available', 'Allow location for this site in your browser’s settings, then try again.'), chips([{ label: 'Try again', query: { train: '', near: 'me' } }])); }
    try {
      const list = (await loadStations()).filter(s => s.lat && s.lon).map(s => ({ ...s, km: distance(me, s) })).sort((x, y) => x.km - y.km).slice(0, 8);
      if (!active(id)) return;
      const spots = list.map(s => ({ lat: s.lat, lon: s.lon, city: s.name }));
      setEnds([{ ...me, city: 'You' }, ...spots]); fit([me, ...spots.slice(0, 4)]);
      show(...heading('Stations near you', 'Distances are in a straight line. Your location stays on your device.'), el('ul', { className: 'list' }, list.map(s => row({ train: s.name }, s.name, s.km < 1 ? `${Math.round(s.km * 100) * 10} m` : `${s.km < 10 ? s.km.toFixed(1) : num(s.km)} km`, 'See departures', compass(bearing(me, s))))));
    } catch { if (active(id)) show(...heading('Train times are busy', 'Try again in a moment.')); }
  }
  // Weekday alerts, so they can also be canceled after the train has left or at the weekend.
  function weekdayAlerts() {
    const box = el('div'), note = el('p', { className: 'soft' });
    const draw = () => {
      const list = trainAlerts.daily();
      box.replaceChildren(...(list.length ? [el('h3', { textContent: 'Weekday alerts' }), el('ul', { className: 'list' }, list.map(t => el('li', {}, el('div', { className: 'row' }, el('b', { textContent: t.label }), el('button', { type: 'button', className: 'link', textContent: 'Cancel', onclick: async e => {
        e.target.disabled = true;
        try { note.textContent = await trainAlerts.cancel(t); } catch { note.textContent = 'That didn’t work. Check your connection and try again.'; }
        draw();
      } })))))] : []), note);
    };
    draw();
    return box;
  }
  function trainStart() {
    reset('train'); tab('train'); $('train').value = ''; $('dest').value = ''; document.title = 'Belgian trains';
    loadStations().catch(() => {});
    map?.easeTo({ center: [4.6, 50.65], zoom: innerWidth < 760 ? 6.2 : 7.3 });
    const trouble = el('div'), id = ctx.current();
    getJson(`${RAIL}disturbances?format=json&lang=en`, 1).then(d => {
      const list = [d.disturbance ?? []].flat(), item = x => el('details', {}, el('summary', { textContent: x.title }), el('p', { className: 'soft', textContent: x.description }));
      const now = list.filter(x => x.type !== 'planned'), later = list.filter(x => x.type === 'planned');
      if (active(id)) trouble.append(el('h3', { textContent: now.length ? 'Disruptions now' : 'No unplanned disruptions reported' }), ...now.map(item), ...(later.length ? [el('h3', { textContent: 'Planned works' }), ...later.slice(0, 12).map(item)] : []));
    }).catch(() => {});
    show(...heading('Belgian trains', 'Search a station to see departures and delays, two stations to plan a trip, or a train number to see where it is.'), el('div', { className: 'chips' }, el('button', { type: 'button', className: 'main', textContent: 'Stations near me', onclick: () => go({ train: '', near: 'me' }) })), chips(['Brussels-Central', 'Brussels Airport - Zaventem', 'Antwerp-Central', 'Ghent-Sint-Pieters', 'Bruges', 'Leuven', 'Liège-Guillemins'].map(n => ({ label: n, query: { train: n } }))), weekdayAlerts(), trouble);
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

  const markCraft = key => { for (const b of $('form-space').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.craft === key); };
  function launchesView() {
    const id = reset('space');
    tab('space'); markCraft('launches'); document.title = 'Rocket launches';
    show(...heading('Looking for launches…'));
    let first = true;
    repeat(id, 300, async () => {
      const list = (await getJson('api/launches', 2)).launches.filter(l => l.time > Date.now() - 2 * HOUR).sort((x, y) => x.time - y.time);
      if (!active(id)) return;
      const day = t => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(t), exact = l => ['SEC', 'MIN'].includes(l.exact), rough = l => ['HR', 'DAY'].includes(l.exact);
      const when = l => exact(l) ? `${day(l.time)}, ${clock(l.time)}` : l.exact === 'HR' ? `${day(l.time)}, around ${clock(l.time)}` : rough(l) ? day(l.time) : new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(l.time);
      const status = l => l.status === 'Success' ? 'Launched' : /Fail/i.test(l.status ?? '') ? 'Failed' : l.status === 'Hold' ? 'On hold' : l.status === 'In Flight' ? 'In flight now' : exact(l) && l.time > Date.now() && l.time - Date.now() < 48 * HOUR ? `in ${duration((l.time - Date.now()) / 60_000)}` : l.status === 'Go' ? 'Confirmed' : 'Not confirmed';
      setThings(list.map((l, i) => ({ ...l, id: l.id, icon: 'rocket', label: l.name.split(' | ').at(-1), track: 0, on: i === 0 })));
      if (first && list[0]) { first = false; map?.easeTo({ center: [list[0].lon, list[0].lat], zoom: innerWidth < 760 ? 1.4 : 2.4 }); }
      show(...heading(list.length ? 'Next rocket launches' : 'No launches planned', 'Times are in your time zone. Launches often move at the last minute.'),
        el('ul', { className: 'list' }, list.map(l => el('li', {}, el('details', { className: 'row launch' }, el('summary', {}, el('b', { textContent: l.name.replace(' | ', ': ') }), el('span', { textContent: `${when(l)} · ${status(l)}` }), el('span', { textContent: l.place ?? '' })), el('p', { className: 'soft', textContent: [l.by, l.about].filter(Boolean).join('. ') }))))));
    }, 'Launches are busy');
  }

  // ---- Northern lights: NOAA's live map and 3-day forecast
  let glow = null;
  function drawAurora() {
    if (!map || !ctx.mapReady()) return;
    if (map.getLayer('aurora')) map.removeLayer('aurora');
    if (map.getSource('aurora')) map.removeSource('aurora');
    if (!glow) return;
    map.addSource('aurora', { type: 'geojson', data: glow, attribution: '<a href="https://www.swpc.noaa.gov">NOAA</a>' });
    map.addLayer({ id: 'aurora', type: 'fill', source: 'aurora', paint: { 'fill-antialias': false, 'fill-color': ['interpolate', ['linear'], ['get', 'p'], 5, '#3fae5a', 40, '#c9c21f', 80, '#d8432b'], 'fill-opacity': ['interpolate', ['linear'], ['get', 'p'], 5, .25, 40, .7] } }, map.getLayer('night') ? 'night' : undefined);
  }
  // Roughly how strong the activity (Kp, 0 to 9) must be to see it from here, from the distance to the magnetic pole.
  const RAD = Math.PI / 180;
  const needed = p => Math.max(0, Math.round((66.5 - Math.abs(90 - distance(p, { lat: 80.7, lon: -72.7 }) / 6371 / RAD)) / 2.05));
  function auroraView() {
    const id = reset('space');
    tab('space'); markCraft('aurora'); document.title = 'Northern lights';
    show(...heading('Looking at the northern lights…'));
    const answer = el('div');
    let first = true, blocks = [];
    const ask = el('button', { className: 'bell main', type: 'button', textContent: 'Can I see them from here?', onclick: async () => {
      ask.disabled = true; answer.replaceChildren(el('p', { className: 'soft', textContent: 'Finding where you are…' }));
      try {
        const need = needed(await locate()), best = blocks.filter(b => b.kp >= need);
        answer.replaceChildren(el('p', {}, el('b', { textContent: need > 9 ? 'No, you’re too far from the poles.' : best.length ? `Possibly, around ${when(best[0].time)}.` : 'Not in the next three days.' })), need <= 9 && el('p', { className: 'soft', textContent: `From where you are, the activity has to reach about ${need} out of 9. It also has to be dark and clear, away from city lights. Your location stays on your device.` }) || '');
      } catch { answer.replaceChildren(el('p', { className: 'soft', textContent: 'Your location isn’t available. Allow it for this site in your browser’s settings, then try again.' })); }
      ask.disabled = false;
    } });
    const when = t => `${new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(t)} ${clock(t)}`;
    repeat(id, 600, async () => {
      const [live, forecast] = await Promise.all([getJson('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json', 2), getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', 2)]);
      if (!active(id)) return;
      blocks = forecast.map(b => ({ time: Date.parse(`${b.time_tag}Z`), kp: +b.kp })).filter(b => b.time > Date.now() - 3 * HOUR);
      glow = { type: 'FeatureCollection', features: live.coordinates.filter(c => c[2] >= 5 && Math.abs(c[1]) < 89).map(([x, lat, p]) => { const lon = x > 180 ? x - 360 : x; return { type: 'Feature', properties: { p }, geometry: { type: 'Polygon', coordinates: [[[lon - .5, lat - .5], [lon + .5, lat - .5], [lon + .5, lat + .5], [lon - .5, lat + .5], [lon - .5, lat - .5]]] } }; }) };
      drawAurora();
      if (first) { first = false; map?.easeTo({ center: [5, 66], zoom: innerWidth < 760 ? 1.4 : 2.4 }); }
      const now = blocks[0], top = [...blocks].sort((x, y) => y.kp - x.kp)[0], level = kp => kp >= 7 ? 'Strong storm' : kp >= 5 ? 'Storm' : kp >= 4 ? 'Active' : 'Quiet';
      show(title('Northern lights', 'The map shows the chance of seeing them right overhead in the next hour: green is low, red is high. The southern lights are on it too.'),
        el('dl', { className: 'facts' }, stat('Now', now && level(now.kp), now && `${now.kp.toFixed(1)} out of 9`), stat('Peak in 3 days', top && level(top.kp), top && `${top.kp.toFixed(1)}, ${when(top.time)}`)),
        el('p', { className: 'soft', textContent: 'From Belgium you usually need at least 7.' }), ask, answer,
        el('h3', { textContent: 'Forecast' }), el('ul', { className: 'list' }, blocks.map(b => el('li', {}, el('div', { className: 'row' }, el('b', { textContent: when(b.time) }), el('b', { textContent: level(b.kp) }), el('span', { textContent: 'for 3 hours' }), el('span', { textContent: `${b.kp.toFixed(1)} out of 9` }))))),
        el('p', { className: 'soft gap' }, 'Forecast and map from ', link('NOAA', 'https://www.swpc.noaa.gov'), '.'));
    }, 'The forecast is busy');
  }

  // ---- What you can see tonight
  const moonLit = t => { // share of the moon that's lit, from the angle between moon and sun
    const n = t / 86400_000 + 2440587.5 - 2451545, m = (134.963 + 13.064993 * n) * RAD, f = (297.850 + 12.190749 * n) * RAD, g = (357.528 + .9856003 * n) * RAD;
    const apart = f + (6.289 * Math.sin(m) + 1.274 * Math.sin(2 * f - m) + .658 * Math.sin(2 * f) - 2.1 * Math.sin(g)) * RAD;
    return { lit: (1 - Math.cos(apart)) / 2, growing: Math.sin(apart) > 0 };
  };
  async function tonightView() {
    const id = reset('space');
    tab('space'); markCraft('tonight'); document.title = 'What can I see tonight?';
    show(...heading('Finding where you are…', 'Allow location access if your browser asks.'));
    let me;
    try { me = await locate(); } catch { return active(id) && show(...heading('Your location isn’t available', 'Allow location for this site in your browser’s settings, then try again.'), chips([{ label: 'Try again', query: { space: 'tonight' } }])); }
    if (!active(id)) return;
    show(...heading('Looking at the sky…'));
    map?.easeTo({ center: [me.lon, me.lat], zoom: 6 }); setEnds([{ ...me, city: 'You' }]);
    repeat(id, 900, async () => {
      const [weather, orbit, forecast] = await Promise.allSettled([
        getJson(`https://api.open-meteo.com/v1/forecast?latitude=${me.lat.toFixed(1)}&longitude=${me.lon.toFixed(1)}&hourly=cloud_cover&daily=sunrise,sunset&timeformat=unixtime&timezone=auto&past_days=1&forecast_days=3`, 2), loadOrbits(), getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', 2)]);
      if (!active(id)) return;
      if (weather.status === 'rejected') throw weather.reason;
      const now = Date.now(), { hourly, daily } = weather.value, sets = daily.sunset.map(s => s * 1000), rises = daily.sunrise.map(s => s * 1000);
      const end = rises.find(r => r > now && sets.some(s => s < r && r - s < 24 * HOUR)), begin = end && sets.findLast(s => s < end);
      if (!end) return show(...heading('The sun doesn’t set normally where you are', 'This page needs a night to look at.'));
      const from = Math.max(now, begin), clouds = t => hourly.cloud_cover[hourly.time.findLastIndex(h => h * 1000 <= t)] ?? null;
      const word = c => c == null ? 'unknown' : c < 25 ? 'clear' : c < 60 ? 'some clouds' : c < 85 ? 'mostly cloudy' : 'cloudy';
      const hours = hourly.time.map((h, i) => ({ time: h * 1000, cloud: hourly.cloud_cover[i] })).filter(h => h.time + HOUR > from && h.time < end);
      const mean = Math.round(hours.reduce((n, h) => n + h.cloud, 0) / hours.length), best = hours.reduce((x, y) => y.cloud < x.cloud ? y : x), moon = moonLit((from + end) / 2), lit = Math.round(moon.lit * 100);
      const seen = orbit.value ? Object.keys(CRAFT).flatMap(k => passes(orbit.value, k, me, 1).map(p => ({ ...p, name: CRAFT[k].short }))).filter(p => p.start > from && p.start < end).sort((x, y) => x.start - y.start) : null;
      const need = needed(me), blocks = (forecast.value ?? []).map(b => ({ time: Date.parse(`${b.time_tag}Z`), kp: +b.kp })).filter(b => b.time + 3 * HOUR > from && b.time < end), top = Math.max(...blocks.map(b => b.kp));
      show(title('What can I see tonight?', mean < 40 ? 'Good night for it: mostly clear where you are.' : best.cloud < 40 ? `Partly. It’s clearest around ${clock(Math.max(best.time, from))}.` : 'Probably little: clouds are expected all night.'),
        el('dl', { className: 'facts' }, stat('Sunset', clock(begin)), stat('Sunrise', clock(end)), stat('Clouds', `${mean}%`, 'on average'), stat('Moon', `${lit}% lit`, lit > 97 ? 'full moon' : lit < 3 ? 'new moon' : moon.growing ? 'growing' : 'shrinking')),
        el('h3', { textContent: 'Space stations' }),
        seen?.length ? el('ul', { className: 'list' }, seen.map(p => el('li', {}, el('div', { className: 'row' }, el('b', { textContent: `${p.name}, ${clock(p.start)}` }), el('b', { textContent: word(clouds(p.start)) }), el('span', { textContent: `from ${compass(p.from)} to ${compass(p.to)}, ${duration((p.end - p.start) / 60_000)}` }), el('span', { textContent: p.high > 60 ? 'almost overhead' : p.high > 35 ? 'high in the sky' : 'low in the sky' })))))
          : el('p', { className: 'soft', textContent: seen ? 'None pass in the dark where you are tonight.' : 'The orbit data is busy.' }),
        el('h3', { textContent: 'Northern lights' }), el('p', { textContent: !blocks.length ? 'The forecast is busy.' : top >= need ? 'Possible tonight, if it’s clear and dark.' : 'Not expected where you are.' }), blocks.length > 0 && el('p', { className: 'soft', textContent: `The activity peaks at ${top.toFixed(1)} out of 9, and you need about ${Math.min(9, need)}.` }),
        el('h3', { textContent: 'Clouds by hour' }), el('ul', { className: 'list' }, hours.map(h => el('li', {}, el('div', { className: 'row' }, el('b', { textContent: clock(Math.max(h.time, from)) }), el('b', { textContent: `${h.cloud}%` }), el('span', { textContent: word(h.cloud) }))))),
        el('p', { className: 'soft gap' }, 'Clouds from ', link('Open-Meteo', 'https://open-meteo.com'), ', which only gets your location rounded to about 10 km.'));
    }, 'The weather is busy');
  }

  // ---- Earthquakes
  function quakesView() {
    const id = reset('space');
    tab('route'); document.title = 'Earthquakes';
    show(...heading('Looking for earthquakes…'));
    let span = 'day', first = true;
    const SPANS = { day: ['Last 24 hours', '2.5_day', '2.5'], week: ['Last 7 days', '4.5_week', '4.5'] };
    const load = async () => {
      const chosen = span, list = (await getJson(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${SPANS[chosen][1]}.geojson`, 2)).features
        .filter(f => f.properties.type === 'earthquake' && f.properties.mag != null).map(f => ({ id: f.id, mag: f.properties.mag, place: f.properties.place ?? 'Unknown place', time: f.properties.time, tsunami: f.properties.tsunami === 1, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depth: f.geometry.coordinates[2] })).sort((x, y) => y.mag - x.mag);
      if (!active(id) || chosen !== span) return;
      setThings(list.map((q, i) => ({ ...q, icon: 'quake', label: q.mag.toFixed(1), track: 0, on: q.mag >= 5 || i === 0 })));
      if (first) { first = false; map?.easeTo({ center: [list[0]?.lon ?? 0, 15], zoom: innerWidth < 760 ? .8 : 1.6 }); }
      const pick = k => { const button = el('button', { type: 'button', className: k === span ? 'main' : '', textContent: SPANS[k][0], onclick: () => { span = k; load().catch(() => {}); } }); button.setAttribute('aria-pressed', k === span); return button; };
      show(title(`${list.length} earthquakes`, `Magnitude ${SPANS[span][2]} and up, strongest first. Yellow on the map is 5 or more, or the strongest one. Smaller ones outside the US are often missing.`), el('div', { className: 'chips' }, Object.keys(SPANS).map(pick)),
        el('ul', { className: 'list' }, list.map(q => el('li', {}, el('button', { className: 'row', type: 'button', onclick: () => { map?.easeTo({ center: [q.lon, q.lat], zoom: 5 }); if (innerWidth <= 760) scrollTo({ top: 0 }); } }, el('b', { textContent: q.place }), el('b', { textContent: q.mag.toFixed(1), className: q.mag >= 6 ? 'late' : '' }), el('span', { textContent: `${ago((Date.now() - q.time) / 1000)} ago${q.tsunami ? ', check tsunami information' : ''}` }), el('span', { textContent: `${num(Math.max(0, q.depth))} km deep` }))))),
        el('p', { className: 'soft gap' }, 'From the ', link('US Geological Survey', 'https://earthquake.usgs.gov'), '.'));
    };
    repeat(id, 300, load, 'Earthquake data is busy');
  }

  function spaceView(key) {
    const id = reset('space'), about = CRAFT[key];
    tab('space'); document.title = about.name;
    markCraft(key);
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
  $('form-train').onsubmit = e => { e.preventDefault(); $('train').blur(); const dest = $('dest').value.trim(); $('dest').blur(); go({ train: $('train').value.trim(), ...(dest && { dest }) }); };
  $('train').onfocus = $('dest').onfocus = () => loadStations().catch(() => {});
  for (const b of $('form-space').querySelectorAll('button')) b.onclick = () => go({ space: b.dataset.craft });

  const rest = more({ ...ctx, active, heading, row, stat, title, repeat, link });
  return {
    drawRain: () => { drawAurora(); return drawRain(); },
    clear() { if (glow) { glow = null; drawAurora(); } },
    open(p) {
      const text = k => (p.get(k) ?? '').trim().slice(0, 60);
      if (p.has('ship')) shipsView(text('ship'));
      else if (p.has('train')) { const q = text('train'); const dest = text('dest'); if (q && dest) return tripView(q, dest), true; $('dest').value = ''; if (!q && p.has('near')) nearStations(); else if (!q) trainStart(); else if (isTrain(q)) trainView(q, text('on'), +text('at')); else stationView(q, p.get('way') === 'in'); }
      else if (p.get('space') === 'launches') launchesView();
      else if (p.get('space') === 'tonight') tonightView();
      else if (p.get('space') === 'aurora') auroraView();
      else if (p.get('show') === 'quakes') quakesView();
      else if (p.has('space')) spaceView(Object.hasOwn(CRAFT, p.get('space')) ? p.get('space') : 'iss');
      else return rest.open(p);
      return true;
    },
  };
}
