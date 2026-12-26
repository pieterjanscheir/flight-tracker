// More things to follow: weather balloons and shared bikes. Both are asked straight from the browser.
export function more(kit) {
  const { el, show, reset, tab, go, getJson, chips, distance, bearing, num, ago, compass, setLine, setEnds, fit, setThings, locate, map, remember, active, heading, row, stat, title, repeat, link } = kit;
  const pan = (lon, lat, zoom) => { map?.easeTo({ center: [lon, lat], zoom }); if (innerWidth <= 760) scrollTo({ top: 0 }); };

  // ---- Weather balloons
  const SONDES = 'https://api.v2.sondehub.org/sondes', source = () => el('p', { className: 'soft gap' }, 'Received by volunteers of ', link('SondeHub', 'https://sondehub.org'), ' (', link('CC BY-SA 2.0', 'https://creativecommons.org/licenses/by-sa/2.0/'), ').');
  const balloon = (id, v) => ({ id, lat: +v.lat, lon: +v.lon, high: +v.alt, climb: v.vel_v, speed: v.vel_h, heading: v.heading, temp: v.temp, humidity: v.humidity, type: v.subtype ?? v.type, time: Date.parse(v.datetime) });
  const silent = b => Date.now() - b.time > 600_000;
  const doing = b => silent(b) ? b.high < 3000 ? 'Probably landed' : 'Out of range' : b.climb == null ? 'In the air' : b.climb > 1 ? 'Going up' : b.climb < -1 ? 'Coming down' : b.high < 3000 ? 'Probably landed' : 'Floating';
  const height = b => b.high >= 1000 ? `${(b.high / 1000).toFixed(1)} km high` : `${num(b.high)} m high`;
  const mark = (b, on) => ({ ...b, icon: 'balloon', label: b.id, track: 0, on, query: { balloon: b.id } });

  function balloonsView() {
    const id = reset('space');
    tab('route'); document.title = 'Weather balloons';
    show(...heading('Looking for weather balloons…'));
    let first = true;
    repeat(id, 60, async () => {
      const list = Object.entries(await getJson(`${SONDES}?last=10800`, 2)).map(([k, v]) => balloon(k, v)).filter(b => Number.isFinite(b.lat) && Number.isFinite(b.lon) && Number.isFinite(b.high));
      if (!active(id)) return;
      const up = list.filter(b => !silent(b) && doing(b) !== 'Probably landed');
      list.sort((x, y) => up.includes(y) - up.includes(x) || y.high - x.high);
      setThings(list.map(b => mark(b, up.includes(b))));
      if (first) { first = false; map?.easeTo({ center: list[0] ? [list[0].lon, list[0].lat] : [10, 35], zoom: innerWidth < 760 ? .8 : 1.6 }); }
      show(title(up.length ? `${up.length} weather ${up.length === 1 ? 'balloon' : 'balloons'} in the air` : 'No weather balloons in the air', 'They measure the air up to about 30 km high, burst, and fall back on a parachute. Most go up around midnight and noon UTC. This list goes back 3 hours.'),
        el('ul', { className: 'list' }, list.map(b => row({ balloon: b.id }, b.id, height(b), doing(b), silent(b) ? `${ago((Date.now() - b.time) / 1000)} ago` : b.temp > -120 && b.temp < 60 ? `${Math.round(b.temp)}°C` : ''))), source());
    }, 'The balloon data is busy');
  }

  function balloonView(q) {
    const id = reset('space');
    tab('route'); document.title = `Weather balloon ${q}`;
    show(...heading(`Looking for balloon ${q}…`));
    let first = true;
    repeat(id, 30, async () => {
      const found = (await getJson(`${SONDES}/telemetry?duration=6h&serial=${encodeURIComponent(q)}`, 2))[q];
      if (!active(id)) return;
      const path = Object.values(found ?? {}).map(v => balloon(q, v)).filter(b => Number.isFinite(b.lat) && Number.isFinite(b.lon)).sort((x, y) => x.time - y.time), b = path.at(-1);
      const back = el('div', { className: 'gap' }, chips([{ label: 'See all weather balloons', query: { balloon: '' } }]));
      if (!b) return show(...heading(`Balloon ${q} hasn’t been heard in the past 6 hours`), back);
      const top = Math.max(...path.map(p => p.high)), begin = path[0];
      setLine('flown', path); setThings([mark(b, true)]);
      if (first) { first = false; if (path.length > 3) fit(path); else map?.easeTo({ center: [b.lon, b.lat], zoom: 7 }); }
      show(title(`Weather balloon ${q}`, [b.type && `Type ${b.type}`, `followed for ${ago((b.time - begin.time) / 1000)}`].filter(Boolean).join(', ')), el('h3', { textContent: doing(b) }),
        el('dl', { className: 'facts' }, stat('Height', b.high >= 1000 ? `${(b.high / 1000).toFixed(1)} km` : `${num(b.high)} m`, `highest ${(top / 1000).toFixed(1)} km`), stat(b.climb < 0 ? 'Falling' : 'Rising', b.climb != null && !silent(b) ? `${Math.abs(b.climb).toFixed(1)} m/s` : null), stat('Drifting', b.speed != null && !silent(b) ? `${num(b.speed * 3.6)} km/h` : null, b.heading != null && `to the ${compass(b.heading)}`), stat('Outside', b.temp > -120 && b.temp < 60 ? `${Math.round(b.temp)}°C` : null, b.humidity >= 0 && b.humidity <= 100 && `${Math.round(b.humidity)}% humidity`), stat('Travelled', `${num(distance(begin, b))} km`, 'in a straight line')),
        el('p', { className: 'soft gap', textContent: `Last signal ${ago((Date.now() - b.time) / 1000)} ago.${silent(b) && b.high >= 3000 ? ' Receivers lose a balloon when it sinks below the horizon, so it may be on the ground by now.' : ''}` }), back, source());
    }, 'The balloon data is busy');
  }

  // ---- Shared bikes
  const BIKES = 'https://api.citybik.es/v2/networks', CITIES = { Antwerp: 'velo-antwerpen', Brussels: 'villo', Ghent: 'donkey-gh', Namur: 'li-bia-velo', 'Around Brussels': 'nextbike-vlaamse-rand' };
  let networks = null;
  const stationsOf = async key => { const { network } = await getJson(`${BIKES}/${encodeURIComponent(key)}`, 1); const name = network.name.replace(/^./, c => c.toUpperCase()); return { name, list: network.stations.filter(s => s.latitude && s.longitude).map(s => ({ id: s.id, name: s.name, lat: s.latitude, lon: s.longitude, bikes: s.free_bikes ?? 0, places: s.empty_slots, electric: s.extra?.ebikes, time: Date.parse(s.timestamp.replace('+00:00Z', 'Z')), system: name })) }; };
  const cityChips = () => el('div', { className: 'chips' }, el('button', { type: 'button', className: 'main', textContent: 'Bikes near me', onclick: () => go({ bikes: 'me' }) }), Object.entries(CITIES).map(([label, k]) => el('button', { type: 'button', textContent: label, onclick: () => go({ bikes: k }) })));
  const bikeRow = (s, right) => el('li', {}, el('button', { className: 'row', type: 'button', onclick: () => pan(s.lon, s.lat, 16) }, el('b', { textContent: s.name }), el('b', { textContent: `${s.bikes} ${s.bikes === 1 ? 'bike' : 'bikes'}`, className: s.bikes ? '' : 'late' }), el('span', { textContent: [s.electric > 0 && `${s.electric} electric`, s.places != null && `${s.places} free ${s.places === 1 ? 'place' : 'places'}`].filter(Boolean).join(', ') }), el('span', { textContent: right })));
  const drawBikes = (list, near) => setThings(list.map(s => ({ ...s, icon: 'bike', label: String(s.bikes), track: 0, on: near.has(s) })));
  const bikeSource = list => el('p', { className: 'soft gap' }, `Counted ${ago((Date.now() - Math.max(...list.map(s => s.time))) / 1000)} ago. From `, link('CityBikes', 'https://citybik.es'), '.');

  async function bikesView(q) {
    const id = reset('space');
    tab('route'); document.title = 'Shared bikes';
    if (!q) return show(...heading('Shared bikes', 'See where bikes are free right now.'), cityChips(), el('p', { className: 'soft gap' }, 'From ', link('CityBikes', 'https://citybik.es'), ', which covers more than 700 systems worldwide. “Near me” works for all of them.'));
    let me = null, keys = [q], first = true;
    if (q === 'me') {
      show(...heading('Finding where you are…', 'Allow location access if your browser asks.'));
      try { me = await locate(); } catch { return active(id) && show(...heading('Your location isn’t available', 'Allow location for this site in your browser’s settings, or choose a city.'), cityChips()); }
      if (!active(id)) return;
      setEnds([{ ...me, city: 'You' }]);
    }
    show(...heading('Looking for bikes…'));
    repeat(id, 120, async () => {
      if (me) {
        networks ??= (await getJson(`${BIKES}?fields=id,location`, 2)).networks;
        keys = networks.map(n => ({ id: n.id, km: distance(me, { lat: n.location.latitude, lon: n.location.longitude }) })).filter(n => n.km < 40).sort((x, y) => x.km - y.km).slice(0, 3).map(n => n.id);
      }
      const found = (await Promise.allSettled(keys.map(stationsOf))).filter(r => r.status === 'fulfilled').map(r => r.value);
      if (!active(id)) return;
      if (keys.length && !found.length) throw new Error('no bike data');
      let list = found.flatMap(f => f.list);
      if (me) list = list.map(s => ({ ...s, km: distance(me, s) })).filter(s => s.km < 5).sort((x, y) => x.km - y.km); else list.sort((x, y) => y.bikes - x.bikes);
      if (!list.length) return show(...heading(me ? 'No shared bikes within 5 km' : 'No stations found', 'Choose a city instead.'), cityChips());
      const rows = list.slice(0, 20), total = list.reduce((n, s) => n + s.bikes, 0);
      drawBikes(list, new Set(rows));
      if (first) { first = false; if (me) fit([me, ...rows.slice(0, 5)]); else { fit(list); remember(`${found[0].name} bikes`, { bikes: q }); } }
      show(title(me ? 'Bikes near you' : found[0].name, me ? 'Nearest first. Distances are in a straight line, and your location stays on your device.' : `${num(total)} bikes free at ${num(list.length)} stations. Fullest first, the rest are on the map.`),
        el('ul', { className: 'list' }, rows.map(s => bikeRow(s, me ? `${s.km < 1 ? `${Math.round(s.km * 100) * 10} m` : `${s.km.toFixed(1)} km`} ${compass(bearing(me, s))}` : ''))), el('h3', { textContent: 'Somewhere else' }), cityChips(), bikeSource(list));
    }, 'The bike data is busy');
  }

  return {
    open(p) {
      if (p.has('balloon')) { const q = p.get('balloon').replace(/[^\w-]/g, '').slice(0, 30); if (q) balloonView(q); else balloonsView(); }
      else if (p.has('bikes')) bikesView(p.get('bikes').toLowerCase().replace(/[^\w-]/g, '').slice(0, 60));
      else return false;
      return true;
    },
  };
}
