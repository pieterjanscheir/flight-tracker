import { others } from './others.js';
import { windowView } from './window.js';
import { dayIn, trips } from './trip.js';

const $ = id => document.getElementById(id);
const RAD = Math.PI / 180;
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.flat().filter(k => k != null && k !== false));
  return node;
};
const svg = markup => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstChild; };

// ---- Geography
function distance(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function bearing(a, b) {
  const d = (b.lon - a.lon) * RAD;
  return (Math.atan2(Math.sin(d) * Math.cos(b.lat * RAD), Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(d)) / RAD + 360) % 360;
}
function move(a, deg, km) {
  const d = km / 6371, t = deg * RAD, la = a.lat * RAD;
  const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(t));
  const lon = a.lon + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat)) / RAD;
  return { lat: lat / RAD, lon: (lon + 540) % 360 - 180 };
}
function direct(a, b, steps = 60) {
  const points = [a];
  let at = a, step = distance(a, b) / steps;
  for (let i = 1; i < steps; i++) points.push(at = move(at, bearing(at, b), step));
  return [...points, b];
}
// Lines that cross the date line need longitudes that keep counting past 180.
function coords(points) {
  let last = null;
  return points.map(p => {
    let lon = p.lon;
    if (last != null) { while (lon - last > 180) lon -= 360; while (lon - last < -180) lon += 360; }
    last = lon;
    return [lon, p.lat];
  });
}

// ---- Airports
const airports = (await fetch('airports.json').then(r => r.json())).map(([code, icao, name, city, country, lat, lon, use]) => ({ code, icao, name, city: city || name, country, lat, lon, use }));
const byIcao = new Map(airports.map(a => [a.icao, a])), byCode = new Map(airports.map(a => [a.code, a]));
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
airports.forEach(a => { a.find = plain(`${a.city} ${a.name}`); a.cityKey = `${plain(a.city)}|${a.country}`; });
const countries = new Intl.DisplayNames(['en'], { type: 'region' });
const country = c => { try { return countries.of(c); } catch { return c; } };
const cityGroup = a => airports.filter(b => b.cityKey === a.cityKey && b.use > 20);
const choice = list => ({ list, codes: list.map(a => a.code), name: list[0].city, label: list.length > 1 ? `${list[0].city} (all airports)` : `${list[0].city} (${list[0].code})` });

function searchAirports(text) {
  const q = plain(text.trim());
  if (!q) return [];
  const score = a => a.code.toLowerCase() === q ? 5 : a.icao.toLowerCase() === q ? 4 : a.find.startsWith(q) ? 3 : a.find.includes(` ${q}`) ? 2 : 0;
  const hits = airports.map(a => [score(a), a]).filter(([s]) => s).sort((x, y) => y[0] - x[0] || y[1].use - x[1].use).slice(0, 7).map(([, a]) => a);
  const options = hits.map(a => choice([a]));
  if (hits[0] && hits[0].code.toLowerCase() !== q) {
    const group = cityGroup(hits[0]);
    if (group.length > 1) options.unshift(choice(group));
  }
  return options;
}

function picker(id) {
  const input = $(id), list = $(`${id}-list`);
  let options = [], active = 0, value = null;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const set = v => { value = v; input.value = v?.label ?? ''; close(); };
  function draw() {
    list.replaceChildren(...options.map((o, i) => {
      const a = o.list[0], many = o.list.length > 1;
      const item = el('li', { id: `${id}-${i}`, role: 'option' }, el('b', { textContent: many ? 'All' : a.code }), el('span', {}, many ? `${a.city}, all airports` : a.city, el('small', { textContent: many ? o.codes.join(', ') : `${a.name}, ${country(a.country)}` })));
      item.setAttribute('aria-selected', i === active);
      item.onpointerdown = e => { e.preventDefault(); set(o); };
      return item;
    }));
    list.hidden = !options.length;
    input.setAttribute('aria-expanded', String(!!options.length));
    if (options.length) { input.setAttribute('aria-activedescendant', `${id}-${active}`); list.children[active].scrollIntoView({ block: 'nearest' }); }
  }
  input.oninput = () => { value = null; active = 0; options = searchAirports(input.value); draw(); };
  input.onfocus = () => input.select();
  input.onblur = () => { if (!value && input.value.trim()) set(searchAirports(input.value)[0] ?? null); close(); };
  input.onkeydown = e => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length; draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); set(options[active]); if (id === 'from') $('to').focus(); }
    else if (e.key === 'Escape') close();
  };
  return { set, get: () => { if (!value && input.value.trim()) set(searchAirports(input.value)[0] ?? null); return value; } };
}
const from = picker('from'), to = picker('to');

// ---- Formatting
const num = n => Math.round(n).toLocaleString('en-GB');
const clock = (t, zone) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(t);
const duration = min => { min = Math.max(0, Math.round(min)); const h = Math.floor(min / 60); return h ? `${h} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`; };
const ago = s => s < 90 ? `${Math.max(1, Math.round(s))} seconds` : duration(s / 60);
const compass = d => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(d / 45) % 8];
const nameOf = f => f.number ?? f.callsign ?? f.reg ?? 'Unknown flight';
const WEATHER = [[0, 'clear'], [2, 'partly cloudy'], [3, 'cloudy'], [48, 'fog'], [57, 'drizzle'], [67, 'rain'], [77, 'snow'], [82, 'showers'], [86, 'snow showers'], [99, 'thunderstorm']];

// ---- Map
const dark = matchMedia('(prefers-color-scheme: dark)');
const styleUrl = () => `https://tiles.openfreemap.org/styles/${dark.matches ? 'dark' : 'positron'}`;
let map = null, mapReady = false;
const EMPTY = { type: 'FeatureCollection', features: [] };
const planes = new Map(); // hex -> latest position, for everything drawn on the map
let mode = 'home', flight = null, matches = new Set(), ends = [], detailPos = null, onlyMatches = false, following = false;

const SHAPES = {
  ship: 'M12 1.500 17.500 9v12.500h-11V9z',
  train: 'M8 2.500h8a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3l2 2.500H6l2-2.500a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3z',
  rocket: 'M12 1.500c3 2.500 4.500 6 4.500 10v3l3 3.500v3l-4.500-2h-6l-4.500 2v-3l3-3.500v-3c0-4 1.500-7.500 4.500-10z',
  balloon: 'M12 1.500a7 7 0 0 1 7 7c0 4-3.500 6.500-5 8.500h-4c-1.500-2-5-4.500-5-8.500a7 7 0 0 1 7-7zM9.500 18.500h5v3.500h-5z',
  bike: 'M12 1.500a8 8 0 0 1 8 8c0 5-5 9-8 13c-3-4-8-8-8-13a8 8 0 0 1 8-8z',
  quake: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z',
  space: 'M9.500 8h5v3H16V6h6v12h-6v-5h-1.500v3h-5v-3H8v5H2V6h6v5h1.500z',
};
function planeImage(fill, line, shape) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.scale(64 / 24, 64 / 24);
  const p = new Path2D(shape ?? 'M12 1.500c-.8 0-1.400 1.200-1.400 2.800v4.500L1.800 14.200v1.900l8.800-2.500v5l-2.700 2v1.400L12 20.900l4.100 1.100v-1.400l-2.700-2v-5l8.800 2.500v-1.900l-8.800-5.400V4.300c0-1.600-.6-2.800-1.400-2.800z');
  g.lineJoin = 'round'; g.lineWidth = 2.4; g.strokeStyle = line; g.stroke(p); g.fillStyle = fill; g.fill(p);
  return g.getImageData(0, 0, 64, 64);
}
function setupLayers() {
  const ink = dark.matches ? '#f5f2e8' : '#141414', back = dark.matches ? '#141414' : '#fff';
  map.setProjection({ type: 'globe' });
  map.addImage('plane', planeImage(dark.matches ? '#b5b2a6' : '#55534b', back), { pixelRatio: 2 });
  map.addImage('plane-on', planeImage('#ffd000', '#141414'), { pixelRatio: 2 });
  for (const [k, shape] of Object.entries(SHAPES)) { map.addImage(k, planeImage(dark.matches ? '#b5b2a6' : '#55534b', back, shape), { pixelRatio: 2 }); map.addImage(`${k}-on`, planeImage('#ffd000', '#141414', shape), { pixelRatio: 2 }); }
  for (const id of ['night', 'ahead', 'flown', 'ends', 'planes', 'things']) map.addSource(id, { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'night', type: 'fill', source: 'night', paint: { 'fill-color': '#000', 'fill-opacity': dark.matches ? .35 : .13, 'fill-antialias': false } });
  map.addLayer({ id: 'ahead', type: 'line', source: 'ahead', layout: { 'line-cap': 'round' }, paint: { 'line-color': ink, 'line-width': 2, 'line-dasharray': [.1, 3] } });
  map.addLayer({ id: 'flown-edge', type: 'line', source: 'flown', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#141414', 'line-width': 7 } });
  map.addLayer({ id: 'flown', type: 'line', source: 'flown', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffd000', 'line-width': 4 } });
  map.addLayer({ id: 'ends', type: 'circle', source: 'ends', paint: { 'circle-radius': 6, 'circle-color': '#ffd000', 'circle-stroke-color': '#141414', 'circle-stroke-width': 3 } });
  map.addLayer({ id: 'ends-name', type: 'symbol', source: 'ends', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 15, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: { 'text-color': ink, 'text-halo-color': back, 'text-halo-width': 2 } });
  map.addLayer({ id: 'planes', type: 'symbol', source: 'planes', layout: {
    'icon-image': ['case', ['get', 'on'], 'plane-on', 'plane'], 'icon-size': ['case', ['get', 'on'], 1.25, .62], 'icon-rotate': ['get', 'track'], 'icon-rotation-alignment': 'map',
    'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['case', ['get', 'on'], 1, 0],
    'text-field': ['case', ['get', 'on'], ['get', 'name'], ''], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true,
  }, paint: { 'icon-opacity': ['get', 'show'], 'text-color': ink, 'text-halo-color': back, 'text-halo-width': 2 } });
  map.addLayer({ id: 'things', type: 'symbol', source: 'things', layout: {
    'icon-image': ['concat', ['get', 'icon'], ['case', ['get', 'on'], '-on', '']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 3, ['case', ['get', 'on'], 1, .28], 9, ['case', ['get', 'on'], 1, .6]], 'icon-rotate': ['get', 'track'], 'icon-rotation-alignment': 'map',
    'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['case', ['get', 'on'], 1, 0],
    'text-field': ['case', ['get', 'on'], ['get', 'name'], ''], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-optional': true,
  }, paint: { 'text-color': ink, 'text-halo-color': back, 'text-halo-width': 2 } });
  mapReady = true;
  setThings(things);
  extra?.drawRain().catch(() => {});
  for (const id in lines) setLine(id, lines[id]);
  setEnds(ends);
  drawNight();
  drawMap();
}
try {
  map = new maplibregl.Map({ container: 'map', style: styleUrl(), center: [8, 48], zoom: innerWidth < 760 ? 3.6 : 4.6, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.on('style.load', setupLayers);
  dark.addEventListener('change', () => { mapReady = false; map.setStyle(styleUrl()); });
  map.on('moveend', explore);
  map.on('dragstart', () => { following = false; });
  map.on('click', e => {
    const box = [[e.point.x - 12, e.point.y - 12], [e.point.x + 12, e.point.y + 12]];
    const hits = mapReady ? map.queryRenderedFeatures(box, { layers: ['things', 'planes'] }) : [];
    const hit = hits.find(f => f.properties.on) ?? hits[0], plane = hit && planes.get(hit.properties.hex);
    const thing = hits.find(f => f.layer.id === 'things'), query = thing && things.find(t => t.id === thing.properties.id)?.query;
    if (query) go(query); else if (plane) go({ flight: plane.callsign ?? plane.reg });
  });
  for (const layer of ['planes', 'things']) { map.on('mousemove', layer, () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', layer, () => map.getCanvas().style.cursor = ''); }
} catch (err) { console.error(err); $('map').textContent = 'The map can’t be shown in this browser.'; }

// The half of the world where the sun is down.
function drawNight() {
  if (!mapReady) return;
  const now = new Date(), day = (now - Date.UTC(now.getUTCFullYear(), 0, 0)) / 86400_000, b = 2 * Math.PI * (day - 81) / 364;
  const tilt = 23.44 * Math.sin(b) * RAD || 1e-4, minutes = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const noon = 180 - ((now.getUTCHours() * 60 + now.getUTCMinutes() + minutes) / 4);
  const edge = [];
  for (let lon = -180; lon <= 180; lon += 2) edge.push([lon, Math.atan(-Math.cos((lon - noon) * RAD) / Math.tan(tilt)) / RAD]);
  const pole = tilt > 0 ? -89.9 : 89.9;
  map.getSource('night').setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...edge, [180, pole], [-180, pole], edge[0]]] } });
}
setInterval(drawNight, 60_000);

const estimate = (p, now) => {
  const km = p.onGround || !(p.speedKt > 50) ? 0 : p.speedKt * 1.852 * Math.max(0, now - p.time) / 3600_000;
  return km && p.track != null ? move(p, p.track, km) : p;
};
function drawMap() {
  if (!mapReady) return;
  const now = Date.now(), features = [];
  for (const [hex, p] of OTHER.includes(mode) || mode === 'trip' ? [] : planes) {
    if (!p.kept && now - p.time > 6 * 60_000) { planes.delete(hex); continue; }
    if (flight?.last?.hex === hex || (onlyMatches && !matches.has(hex))) continue;
    const at = estimate(p, now), on = matches.has(hex);
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [at.lon, at.lat] }, properties: { hex, on, name: nameOf(p), track: p.track ?? 0, show: mode === 'home' || mode === 'near' || on ? 1 : .35 } });
  }
  if (detailPos) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [detailPos.lon, detailPos.lat] }, properties: { hex: flight.last.hex, on: true, name: nameOf(flight), track: detailPos.track, show: detailPos.guess ? .6 : 1 } });
  map.getSource('planes').setData({ type: 'FeatureCollection', features });
}
const OTHER = ['ship', 'train', 'space'];
let things = [], extra = null; // ships, trains and space stations on the map
function setThings(list) {
  things = list;
  if (mapReady) map.getSource('things').setData({ type: 'FeatureCollection', features: list.map(t => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [t.lon, t.lat] }, properties: { id: t.id, icon: t.icon, name: t.label, track: t.track, on: t.on } })) });
}
const lines = {}; // kept so they can be drawn again once the map or a new theme is ready
const setLine = (id, points) => (lines[id] = points, mapReady) && map.getSource(id).setData(Array.isArray(points[0]) ? { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: points.map(coords) } } : points.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords(points) } } : EMPTY);
function setEnds(list) {
  ends = list;
  if (mapReady) map.getSource('ends').setData({ type: 'FeatureCollection', features: list.map(a => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [a.lon, a.lat] }, properties: { name: a.city } })) });
}
function fit(points) {
  if (!map || points.length < 2) return;
  const c = coords(points), box = c.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(c[0], c[0]));
  map.fitBounds(box, { padding: 56, maxZoom: 8, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200 });
}

// ---- Data
async function getJson(url, tries = 3) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(35_000) });
      if (!res.ok) throw new Error(res.status);
      return await res.json();
    } catch (err) { if (i + 1 >= tries) throw err; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
}
async function loadArea(p, tries) {
  const area = await getJson(`api/area?lat=${Math.round(p.lat)}&lon=${Math.round(((p.lon + 540) % 360) - 180)}`, tries);
  for (const plane of area.planes) if (!(planes.get(plane.hex)?.time > plane.time)) planes.set(plane.hex, plane);
  return area.planes;
}
let exploring = 0;
async function explore() {
  if (mode !== 'home' || !map || map.getZoom() < 3.4 || document.hidden) return;
  const id = ++exploring, c = map.getCenter();
  await new Promise(r => setTimeout(r, 500));
  if (id !== exploring) return;
  // One lookup covers about 900 km across, so a wide view needs a few.
  const b = map.getBounds(), lat = (b.getNorth() - b.getSouth()) / 4, lon = (b.getEast() - b.getWest()) / 4, middle = { lat: c.lat, lon: c.lng };
  const spots = [middle];
  if (lat * 4 > 7 || lon * 4 > 11) for (const [y, x] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) spots.push({ lat: Math.max(-85, Math.min(85, c.lat + y * Math.min(lat, 6))), lon: c.lng + x * Math.min(lon, 9) });
  for (const spot of spots) {
    await loadArea(spot, 1).then(drawMap, () => {});
    if (id !== exploring || mode !== 'home') return;
  }
}

const placeCache = new Map(); // weather and time zone per airport
function place(a) {
  if (!placeCache.has(a.icao)) placeCache.set(a.icao, getJson(`https://api.open-meteo.com/v1/forecast?latitude=${a.lat}&longitude=${a.lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`, 2)
    .then(d => a.now = { zone: d.timezone, temp: d.current.temperature_2m, text: WEATHER.find(([c]) => d.current.weather_code <= c)?.[1] ?? '', wind: d.current.wind_speed_10m }).catch(() => placeCache.delete(a.icao)));
  return placeCache.get(a.icao);
}
const planeCache = new Map();
function planeInfo(hex) {
  if (!planeCache.has(hex)) planeCache.set(hex, getJson(`https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(hex)}`, 1).then(d => d.response.aircraft).catch(() => null));
  return planeCache.get(hex);
}

// ---- Views
let run = 0, timer = 0;
const show = (...nodes) => $('view').replaceChildren(...nodes.flat(Infinity).filter(Boolean));
let scenic = null; // the full-screen window view, over the flight's page
function reset(next) {
  scenic?.close(); scenic = null;
  run++; clearTimeout(timer);
  for (const [hex, p] of planes) if (p.kept || onlyMatches) planes.delete(hex);
  mode = next; flight = null; detailPos = null; matches = new Set(); onlyMatches = false; following = false;
  setLine('flown', []); setLine('ahead', []); setEnds([]); setThings([]); delete $('view').dataset.at; extra?.clear();
  drawMap();
  return run;
}
const stored = () => { try { return JSON.parse(localStorage.getItem('recent')) ?? []; } catch { return []; } };
function remember(label, query) {
  try { localStorage.setItem('recent', JSON.stringify([{ label, query }, ...stored().filter(r => r.label !== label)].slice(0, 5))); } catch { /* private mode */ }
}
const chips = list => el('div', { className: 'chips' }, list.map(({ label, query }) => el('button', { type: 'button', textContent: label, onclick: () => go(query) })));

let started = false;
function home() {
  reset('home');
  tab('route');
  if (started) map?.easeTo({ center: [8, 48], zoom: innerWidth < 760 ? 3.6 : 4.6 });
  const recent = stored();
  const saved = savedFlights(), mine = el('ul', { className: 'list' });
  const id = run;
  if (saved.length) (async function load() {
    const rows = await Promise.all(saved.map(q => getJson(`api/flight?q=${encodeURIComponent(q)}`, 1).then(f => savedRow(q, f), () => savedRow(q, null))));
    if (id !== run) return;
    mine.replaceChildren(...rows);
    timer = setTimeout(load, 60_000);
  })();
  show(saved.length && [el('div', { className: 'flight' }, el('h2', { textContent: 'My flights' }), el('button', { className: 'link', type: 'button', textContent: 'Share', onclick: e => shareLink('Follow these flights', `${location.origin}${location.pathname}?flights=${saved.join(',')}`, e.target) })), mine, el('div', { className: 'gap' })], el('h2', { textContent: 'Search, or tap any plane' }), el('p', { className: 'soft', textContent: 'Move the map to see what’s flying there now.' }),
    el('div', { className: 'chips' }, el('button', { type: 'button', className: 'main', textContent: 'What’s flying over me?', onclick: () => go({ near: 'me' }) })),
    el('h3', { textContent: 'In the air worldwide' }), chips(Object.entries(SKY).map(([k, s]) => ({ label: s.label, query: { show: k } }))),
    el('h3', { textContent: 'Your own trips' }), chips([{ label: 'Which side to sit?', query: { seat: '' } }, { label: 'My flight log', query: { log: '' } }]),
    el('h3', { textContent: 'Not a plane' }), chips([{ label: 'Ships', query: { ship: '' } }, { label: 'Belgian trains', query: { train: '' } }, { label: 'What can I see tonight?', query: { space: 'tonight' } }, { label: 'Space stations', query: { space: 'iss' } }, { label: 'Rocket launches', query: { space: 'launches' } }, { label: 'Northern lights', query: { space: 'aurora' } }, { label: 'Earthquakes', query: { show: 'quakes' } }, { label: 'Weather balloons', query: { balloon: '' } }, { label: 'Shared bikes', query: { bikes: '' } }]),
    keptThings().length && [el('h3', { textContent: 'My ships and trains' }), chips(keptThings())],
    recent.length && [el('h3', { textContent: 'Recent' }), chips(recent)],
    el('h3', { textContent: 'Try' }),
    chips([{ label: 'MS726', query: { flight: 'MS726' } }, { label: 'London to New York', query: { from: 'LHR,LGW', to: 'JFK,EWR' } }, { label: 'Brussels to anywhere', query: { from: 'BRU' } }, { label: 'Anywhere to Dubai', query: { to: 'DXB' } }].filter(t => !recent.some(x => x.label === t.label))));
  explore(); drawMap();
}

function rowFor(p, dest) {
  const at = estimate(p, Date.now()), a = byIcao.get(p.leg[0]), b = byIcao.get(p.leg[1]);
  const left = distance(at, b), total = distance(a, b), done = Math.min(100, Math.max(0, 100 - left / total * 100));
  const bar = el('div', { className: 'bar' }, el('i')); bar.firstChild.style.width = `${done}%`;
  return el('li', {}, el('button', { className: 'row', type: 'button', onclick: () => go({ flight: p.callsign }) },
    el('b', { textContent: nameOf(p) }), el('b', { textContent: p.speedKt > 100 ? `${duration(left * 1.04 / (p.speedKt * 1.852) * 60 + Math.min(10, left / 15))} left` : `${num(left)} km left` }),
    el('span', { textContent: [p.airline, p.type].filter(Boolean).join(', ') }), el('span', { textContent: p.kept ? `last seen ${ago((Date.now() - p.time) / 1000)} ago` : dest ? `${a.city} to ${b.city}` : `${num(left)} km to go` }), bar));
}

const SKY = {
  a380: { label: 'Airbus A380s', title: n => `${n} Airbus A380s in the air`, note: 'The largest passenger plane.' },
  747: { label: 'Boeing 747s', title: n => `${n} Boeing 747s in the air`, note: 'The jumbo jet. Most of those still flying carry cargo.' },
  a340: { label: 'Airbus A340s', title: n => `${n} Airbus ${n === 1 ? 'A340' : 'A340s'} in the air`, note: 'A long plane with four engines. Few airlines still fly it.' },
  cargo: { label: 'Giant cargo planes', title: n => n ? `${n} giant cargo ${n === 1 ? 'plane' : 'planes'} in the air` : 'No giant cargo plane is in the air', note: 'The Antonov An-124, the Airbus Beluga and the Boeing Dreamlifter. Only a few dozen exist.' },
  military: { label: 'Military planes', title: n => `${n} military planes in the air`, note: 'Only those that share their position.' },
  emergency: { label: 'Emergency codes', title: n => n ? `${n} ${n === 1 ? 'plane is' : 'planes are'} sending an emergency code` : 'No plane is sending an emergency code', note: 'Code 7700. It can be sent for a medical problem or a technical fault, and sometimes by mistake.' },
};
function plainRow(p, right, below) {
  const [a, b] = (p.leg ?? []).map(c => byIcao.get(c));
  return el('li', {}, el('button', { className: 'row', type: 'button', onclick: () => go({ flight: p.callsign ?? p.reg }) },
    el('b', { textContent: nameOf(p) }), el('b', { textContent: right }), el('span', { textContent: a && b ? `${a.city} to ${b.city}` : [p.airline, p.type].filter(Boolean).join(', ') || 'Route unknown' }), el('span', { textContent: below })));
}
async function shareLink(title, url, button) {
  try { if (navigator.share) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); button.textContent = 'Link copied'; } } catch { /* closed */ }
}

// Several flights in one link, for example to follow a whole family.
function groupView(list) {
  const id = reset('sky');
  onlyMatches = true; tab('flight'); $('number').value = ''; document.title = 'Follow these flights';
  show(el('h2', { textContent: 'Looking for these flights…' }));
  const add = el('button', { className: 'link', type: 'button', onclick: () => { for (const q of [...list].reverse()) if (!savedFlights().includes(q)) toggleSaved(q); label(); } });
  const label = () => { const all = list.every(q => savedFlights().includes(q)); add.textContent = all ? 'In my flights' : 'Add all to my flights'; add.disabled = all; };
  label();
  let first = true;
  (async function load() {
    const found = await Promise.all(list.map(q => getJson(`api/flight?q=${encodeURIComponent(q)}`, 1).catch(() => null)));
    if (id !== run) return;
    const seen = [], ports = [];
    for (const f of found) {
      if (!f?.last) continue;
      planes.set(f.last.hex, { ...f.last, callsign: f.callsign, number: f.number, airline: f.airline, leg: f.leg, kept: true });
      seen.push(f.last); for (const c of f.leg ?? []) if (byIcao.has(c)) ports.push(byIcao.get(c));
    }
    matches = new Set(seen.map(p => p.hex));
    setEnds([...new Set(ports)]);
    const up = found.filter(f => f?.last && !f.last.onGround && !probablyLanded(f.last, byIcao.get(f.leg?.[1]))).length;
    show(el('div', { className: 'flight' }, el('div', {}, el('h2', { textContent: `${list.length} ${list.length === 1 ? 'flight' : 'flights'}` }), el('p', { className: 'soft', textContent: `${up} in the air. Tap one for its details and alerts.` })), el('button', { className: 'link', type: 'button', textContent: 'Share', onclick: e => shareLink('Follow these flights', location.href, e.target) })),
      el('div', { className: 'actions' }, add), el('ul', { className: 'list' }, found.map((f, i) => savedRow(list[i], f))));
    if (first && seen.length) { first = false; fit([...seen, ...ports]); }
    drawMap();
    timer = setTimeout(load, 60_000);
  })();
}

async function skyView(kind) {
  const id = reset('sky'), about = SKY[kind];
  onlyMatches = true;
  show(el('h2', { textContent: `Looking for ${about.label}…` }));
  document.title = about.label;
  let first = true;
  (async function load() {
    try {
      const { planes: list } = await getJson(`api/sky?kind=${kind}`, 2);
      if (id !== run) return;
      matches = new Set(list.map(p => p.hex));
      for (const p of list) planes.set(p.hex, { ...p, kept: true });
      const rows = list.map(p => ({ p, left: p.leg ? distance(p, byIcao.get(p.leg[1])) : Infinity })).sort((x, y) => x.left - y.left);
      show(el('h2', { textContent: about.title(list.length) }), el('p', { className: 'soft', textContent: `${about.note} Planes out of receiver range aren’t counted.` }),
        el('ul', { className: 'list' }, rows.map(({ p, left }) => plainRow(p, left < Infinity ? `${num(left)} km left` : `${num((p.altFt ?? 0) * .3048)} m`, p.airline ?? p.type ?? ''))));
      if (first && map) map.easeTo({ center: [30, 25], zoom: innerWidth < 760 ? 1 : 1.8 });
      first = false; drawMap();
    } catch { if (id === run && first) show(el('h2', { textContent: 'Live positions are busy' }), el('p', { className: 'soft', textContent: 'Trying again in a minute.' })); }
    if (id === run) timer = setTimeout(load, 120_000);
  })();
}

const locate = () => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), no, { timeout: 15_000, maximumAge: 300_000 }));
async function nearView() {
  const id = reset('near');
  document.title = 'Flying over me';
  show(el('h2', { textContent: 'Finding where you are…' }), el('p', { className: 'soft', textContent: 'Allow location access if your browser asks.' }));
  let me;
  try {
    me = await locate();
  } catch { return id === run && show(el('h2', { textContent: 'Your location isn’t available' }), el('p', { className: 'soft', textContent: 'Allow location for this site in your browser’s settings, then try again.' }), chips([{ label: 'Try again', query: { near: 'me' } }])); }
  if (id !== run) return;
  map?.easeTo({ center: [me.lon, me.lat], zoom: 8.5 });
  setEnds([{ ...me, city: 'You' }]);
  (async function load() {
    let failed = false;
    try { await loadArea(me, 2); } catch { failed = true; }
    if (id !== run) return;
    const now = Date.now(), close = [...planes.values()].map(p => { const at = estimate(p, now); return { p, km: distance(me, at), from: bearing(me, at), up: Math.atan2((p.altFt ?? 0) * .0003048, distance(me, at)) / RAD }; }).filter(x => x.km < 100).sort((x, y) => x.km - y.km).slice(0, 25);
    show(el('h2', { textContent: failed && !close.length ? 'Live positions are busy' : close.length ? `${nameOf(close[0].p)} is closest` : 'Nothing within 100 km right now' }),
      el('p', { className: 'soft', textContent: 'Planes within 100 km, nearest first, and where to look. Straight ahead is 0° and straight up is 90°. The flight services only get your location rounded to about 100 km.' }),
      el('ul', { className: 'list' }, close.map(({ p, km, from: d, up }) => plainRow(p, `${num(km)} km ${compass(d)}`, up > 60 ? 'almost overhead' : up < 8 ? 'near the horizon' : `look ${Math.round(up)}° up`))));
    drawMap();
    timer = setTimeout(load, 30_000);
  })();
}

const savedFlights = () => { try { return JSON.parse(localStorage.getItem('saved')) ?? []; } catch { return []; } };
function toggleSaved(q) {
  const list = savedFlights(), next = list.includes(q) ? list.filter(x => x !== q) : [q, ...list].slice(0, 8);
  try { localStorage.setItem('saved', JSON.stringify(next)); } catch { /* private mode */ }
}
const flownSince = p => (p.speedKt ?? 0) * 1.852 * (Date.now() - p.time) / 3600_000;
const probablyLanded = (p, to) => Boolean(to && Date.now() - p.time > 180_000 && p.speedKt > 50 && distance(p, to) - flownSince(p) < 8);
function savedRow(q, f) {
  const p = f?.last, [a, b] = (f?.leg ?? []).map(c => byIcao.get(c));
  if (!p || !b) return el('li', {}, el('button', { className: 'row', type: 'button', onclick: () => go({ flight: q }) }, el('b', { textContent: f?.number ?? q }), el('b', { textContent: f ? p ? 'In the air' : 'Not seen' : '–' }), el('span', { textContent: f?.airline ?? '' }), el('span', { textContent: f ? '' : 'Can’t check right now' })));
  if (p.onGround) return plainRow({ ...f, callsign: q }, distance(p, b) < 12 ? 'Landed' : 'On the ground', b.city);
  // Out of range: carry on from the last known speed, like the flight's own page does.
  if (probablyLanded(p, b)) return plainRow({ ...f, callsign: q }, 'Probably landed', b.city);
  if (Date.now() - p.time > 180_000 && p.speedKt > 50) return rowFor({ ...p, ...move(p, bearing(p, b), flownSince(p)), time: Date.now(), callsign: f.callsign, number: f.number, airline: f.airline, leg: f.leg }, true);
  return rowFor({ ...p, callsign: f.callsign, number: f.number, airline: f.airline, leg: f.leg, kept: Date.now() - p.time > 120_000 }, true);
}

const keptThings = () => { try { return JSON.parse(localStorage.getItem('things')) ?? []; } catch { return []; } };
function toggleThing(label, query) {
  const same = t => JSON.stringify(t.query) === JSON.stringify(query), list = keptThings();
  try { localStorage.setItem('things', JSON.stringify(list.some(same) ? list.filter(t => !same(t)) : [{ label, query }, ...list].slice(0, 12))); } catch { /* private mode */ }
}

// ---- Landing alerts
const alerts = () => { try { return JSON.parse(localStorage.getItem('alerts')) ?? {}; } catch { return {}; } };
const setAlertStored = (q, on, wait) => { const a = alerts(); if (on) a[q] = Date.now() + (wait ? 48 * 3600_000 : 0); else delete a[q]; for (const k in a) if (Date.now() - a[k] > 48 * 3600_000) delete a[k]; try { localStorage.setItem('alerts', JSON.stringify(a)); } catch { /* private mode */ } };
const hasAlert = q => Date.now() - (alerts()[q] ?? 0) < 30 * 3600_000;
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isApple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// An alert ends once its flight has landed, so ask whether it's still there.
async function checkAlert(q) {
  const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (!subscription) return { set: false };
  const res = await fetch('api/alert', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, check: true, endpoint: subscription.endpoint }) });
  if (!res.ok) throw new Error(res.status);
  return res.json();
}
// Returns this device's push address, or a text that says why there is none.
async function signUp() {
  if (!canPush) return isApple ? 'On iPhone and iPad, alerts only work from the Home Screen. In Safari, tap Share, then Add to Home Screen. Open Flights from there and tap this button again.' : 'This browser can’t show alerts. Try Chrome, Edge, Firefox or Safari.';
  if (await Notification.requestPermission() !== 'granted') return 'Notifications are blocked for this site. Allow them in your device’s settings, then try again.';
  const worker = await navigator.serviceWorker.ready, { key } = await getJson('api/alert', 2);
  const raw = Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  return await worker.pushManager.getSubscription() ?? await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
}
async function askAlert(q, zone, early, next) {
  const subscription = await signUp();
  if (typeof subscription === 'string') return subscription;
  const res = await fetch('api/alert', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, zone, early, next, subscription }) });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) return `${answer.error ?? 'The alert couldn’t be set'}.`;
  setAlertStored(q, true, answer.wait);
  if (answer.wait) return `Alert set. You should get a test message now, another when it takes off${early ? ', one about 45 minutes before landing' : ''} and one when it lands. It’s watched for 48 hours, so set it no earlier than two days ahead.`;
  return `Alert set. You should get a test message now, ${early ? 'another about 45 minutes before landing, and one' : 'and another'} when it lands. You can close this page.`;
}
const brussels = s => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' }).format(s * 1000);
const trainAlerts = {
  key: t => t.repeat ? `daily ${t.code} ${t.station} ${brussels(t.time)}` : `train ${t.code} ${t.station} ${t.time}`,
  daily: () => { try { return JSON.parse(localStorage.getItem('daily')) ?? []; } catch { return []; } },
  // The alert set for this departure, if any.
  find: t => trainAlerts.daily().find(d => trainAlerts.key(d) === trainAlerts.key({ ...t, repeat: true })) ?? (hasAlert(trainAlerts.key(t)) ? t : null),
  store(train, on) {
    if (!train.repeat) return setAlertStored(trainAlerts.key(train), on);
    const others = trainAlerts.daily().filter(d => trainAlerts.key(d) !== trainAlerts.key(train));
    try { localStorage.setItem('daily', JSON.stringify(on ? [...others, train] : others)); } catch { /* private mode */ }
  },
  async set(train) {
    const subscription = await signUp();
    if (typeof subscription === 'string') return subscription;
    const res = await fetch('api/alert', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ train, subscription }) }), answer = await res.json().catch(() => ({}));
    if (!res.ok) return `${answer.error ?? 'The alert couldn’t be set'}.`;
    trainAlerts.store(train, true);
    return `Alert set${train.repeat ? ' for every Monday to Friday' : ''}. You should get a test message now, one 15 minutes before it leaves, and one if it’s late, canceled or changes platform. You can close this page.`;
  },
  async cancel(train) {
    const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (subscription && !(await fetch('api/alert', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ train, endpoint: subscription.endpoint }) })).ok) throw new Error('not canceled');
    trainAlerts.store(train, false);
    return 'Alert canceled.';
  },
};
async function cancelAlert(q) {
  const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (subscription) {
    const res = await fetch('api/alert', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, endpoint: subscription.endpoint }) });
    if (!res.ok) throw new Error(res.status);
  }
  setAlertStored(q, false);
  return 'Alert canceled.';
}

// With only one end given, look where that airport's known routes run, busiest first.
function busiestSpots(hub, places, leaving) {
  const cells = new Map();
  for (const [code, count] of places) {
    const other = byIcao.get(code);
    if (!other) continue;
    const path = direct(hub, other, Math.max(2, Math.ceil(distance(hub, other) / 300)));
    for (const p of path) {
      const key = `${Math.round(p.lat / 2) * 2},${Math.round(p.lon / 2) * 2}`, c = cells.get(key) ?? { lat: Math.round(p.lat / 2) * 2, lon: Math.round(p.lon / 2) * 2, weight: 0 };
      c.weight += count; cells.set(key, c);
    }
  }
  const all = [...cells.values()], total = all.reduce((n, c) => n + c.weight, 0) || 1;
  const reach = new Map(all.map(c => [c, all.filter(d => distance(c, d) < 420)]));
  const open = new Set(all), spots = [];
  const take = spot => { spots.push(spot); for (const c of open) if (distance(spot, c) < 420) open.delete(c); };
  take({ lat: hub.lat, lon: hub.lon });
  const missing = () => [...open].reduce((n, c) => n + c.weight, 0) / total;
  while (spots.length < 24 && missing() > .04) {
    let best = null, most = 0;
    for (const c of all) { const gain = reach.get(c).reduce((n, d) => n + (open.has(d) ? d.weight : 0), 0); if (gain > most) { most = gain; best = c; } }
    if (!best) break;
    take(best);
  }
  return { spots, share: Math.round((1 - missing()) * 100) };
}

const SKIES = { SKC: 'Clear', CLR: 'Clear', NSC: 'No low cloud', CAVOK: 'Clear', FEW: 'A few clouds', SCT: 'Some clouds', BKN: 'Mostly cloudy', OVC: 'Overcast' };
function airportWeather(a, w) {
  const stat = (label, value, small) => value == null ? null : el('div', {}, el('dt', { textContent: label }), el('dd', {}, value, small && el('small', { textContent: small })));
  const low = w.clouds.at(-1), miles = parseFloat(w.visibility), km = miles * 1.609;
  return [el('dl', { className: 'facts' }, stat('Weather', w.temp != null ? `${Math.round(w.temp)}°C` : null, SKIES[low?.[0]]), stat('Wind', w.windKt != null ? `${num(w.windKt * 1.852)} km/h` : null, [w.windFrom != null && w.windKt && `from ${compass(w.windFrom)}`, w.gustKt && `gusts ${num(w.gustKt * 1.852)}`].filter(Boolean).join(', ')),
    stat('Visibility', Number.isFinite(miles) ? km > 9 ? '10 km or more' : `${km < 2 ? km.toFixed(1) : num(km)} km` : null)),
    el('p', { className: 'soft below', textContent: `Measured at ${a.name} ${ago((Date.now() - w.time) / 1000)} ago.` })];
}

async function routeView(a, b) {
  const id = reset('route');
  from.set(a); to.set(b); tab('route');
  const both = a && b, title = both ? `${a.name} to ${b.name}` : a ? `From ${a.name}` : `To ${b.name}`;
  document.title = `${title}, right now`;
  setEnds([...(a?.list ?? []), ...(b?.list ?? [])]);
  const start = (a ?? b).list[0], end = (b ?? a).list[0], km = distance(start, end);
  // Each lookup covers 463 km around a point, so a lookup every 700 km covers the whole way.
  const line = both ? direct(start, end, Math.max(2, Math.ceil(km / 140))) : [start];
  let spots = both ? Array.from({ length: Math.max(2, Math.ceil(km / 700) + 1) }, (_, i, all = Math.max(2, Math.ceil(km / 700) + 1)) => line[Math.round(i * (line.length - 1) / (all - 1))]) : [start];
  let share = 100;
  if (!both) {
    show(el('h2', { textContent: 'Searching the sky…' }));
    const known = await getJson(`api/route?${a ? 'from' : 'to'}=${(a ?? b).list.map(x => x.icao)}`).catch(() => null);
    if (id !== run) return;
    if (known?.places.length) ({ spots, share } = busiestSpots(start, known.places, !!a));
    onlyMatches = true;
  }
  const cells = [...new Map(spots.map(p => [`${Math.round(p.lat)},${Math.round(p.lon)}`, p])).values()];
  if (both) { setLine('ahead', line); fit(line); } else map?.easeTo({ center: [start.lon, start.lat], zoom: 3.6 });
  remember(both ? `${a.name} to ${b.name}` : a ? `${a.name} to anywhere` : `Anywhere to ${b.name}`, query(a, b));

  const heading = el('h2'), note = el('p', { className: 'soft' }), list = el('ul', { className: 'list' }), usual = el('div'), more = el('div', { className: 'chips' });
  const filter = el('input', { id: 'filter', type: 'search', placeholder: 'City or airline' }), sort = el('select', { id: 'sort' }, [['left', 'Arriving first'], ['new', 'Just departed'], ['name', 'Airline']].map(([value, textContent]) => el('option', { value, textContent })));
  filter.setAttribute('aria-label', 'Filter by city or airline'); sort.setAttribute('aria-label', 'Sort by');
  const tools = el('div', { className: 'tools', hidden: true }, filter, sort);
  let limit = 40, last = [0, 0, true];
  if (a && !b) sort.value = 'new';
  filter.oninput = () => { limit = 40; draw(...last); }; sort.onchange = () => draw(...last);
  const weather = el('div');
  if (!both) {
    const port = a ?? b, codes = port.codes.join(',');
    const way = (label, on, q) => { const button = el('button', { type: 'button', className: on ? 'main' : '', textContent: label, onclick: () => go(q) }); button.setAttribute('aria-pressed', on); return button; };
    weather.append(el('div', { className: 'chips way' }, way('Arriving', !a, { to: codes }), way('Leaving', !!a, { from: codes })));
    getJson(`api/weather?airport=${start.icao}`, 1).then(w => id === run && !w.none && weather.append(...airportWeather(start, w)), () => {});
  }
  show(weather, heading, note, tools, list, more, usual);
  const fromSet = a && new Set(a.list.map(x => x.icao)), toSet = b && new Set(b.list.map(x => x.icao));
  const found = new Map();
  let known = [];
  function draw(done, failed, first) {
    last = [done, failed, first];
    let rows = [...found.values()].filter(p => Date.now() - p.time < (p.kept ? 60 : 6) * 60_000);
    matches = new Set(rows.map(p => p.hex));
    const left = p => distance(p, byIcao.get(p.leg[1]));
    const gone = p => distance(byIcao.get(p.leg[0]), p), order = { left: (x, y) => left(x) - left(y), new: (x, y) => gone(x) - gone(y), name: (x, y) => (x.airline ?? 'zz').localeCompare(y.airline ?? 'zz') || left(x) - left(y) };
    rows.sort(order[sort.value]);
    const searching = first && done < cells.length;
    heading.textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'flight' : 'flights'} ${both ? `from ${a.name} to ${b.name}` : a ? `from ${a.name}` : `to ${b.name}`}` : searching ? 'Searching the sky…' : `Nothing seen ${both ? `from ${a.name} to ${b.name}` : a ? `from ${a.name}` : `to ${b.name}`} right now`;
    note.textContent = searching ? `Looking along the ${both ? 'route' : 'known routes'}, ${done} of ${cells.length} areas done.`
      : failed ? `${failed} of ${cells.length} areas couldn’t be checked, so flights may be missing. Trying again in a minute.`
      : both ? 'Planes out of receiver range, such as over an ocean, may be missing.' : `Checked ${cells.length} areas, covering about ${share}% of the known routes ${a ? 'from' : 'to'} ${(a ?? b).name}. Planes out of receiver range may be missing.`;
    tools.hidden = rows.length < 9;
    const wanted = plain(tools.hidden ? '' : filter.value.trim());
    const shown = wanted ? rows.filter(p => plain(`${nameOf(p)} ${p.callsign} ${p.airline ?? ''} ${p.type ?? ''} ${byIcao.get(p.leg[0]).city} ${byIcao.get(p.leg[1]).city} ${country(byIcao.get(p.leg[0]).country)} ${country(byIcao.get(p.leg[1]).country)}`).includes(wanted)) : rows;
    if (wanted) matches = new Set(shown.map(p => p.hex));
    list.replaceChildren(...shown.slice(0, limit).map(p => rowFor(p, !both)));
    if (wanted && !shown.length) list.append(el('li', { className: 'none soft', textContent: 'No match in these flights.' }));
    more.replaceChildren(...(shown.length > limit ? [el('button', { type: 'button', textContent: `Show all ${shown.length}`, onclick: () => { limit = Infinity; draw(...last); } })] : []));
    const rest = known.filter(([c]) => !rows.some(p => p.callsign === c));
    usual.replaceChildren(...(both ? [el('div', { className: 'gap' }, chips([{ label: 'Which side to sit?', query: { seat: `${start.code}-${end.code}` } }]))] : []), ...(both && !searching && rest.length ? [el('h3', { textContent: 'Also known on this route' }), chips(rest.slice(0, 14).map(([c, n]) => ({ label: n ?? c, query: { flight: c } })))] : []));
    drawMap();
  }
  async function scan(first) {
    let done = 0, failed = 0;
    const queue = [...cells];
    if (first) draw(0, 0, true);
    const worker = async () => {
      for (let cell; (cell = queue.shift());) {
        try {
          for (const p of await loadArea(cell)) if (p.leg && byIcao.has(p.leg[0]) && byIcao.has(p.leg[1]) && (!fromSet || fromSet.has(p.leg[0])) && (!toSet || toSet.has(p.leg[1]))) found.set(p.hex, p);
        } catch { failed++; }
        if (id !== run) return;
        done++; if (first) draw(done, failed, true);
      }
    };
    await Promise.all([worker(), worker()]);
    await checkKnown();
    if (id !== run) return;
    draw(done, failed, false);
    timer = setTimeout(function again() { if (id !== run) return; if (document.hidden) timer = setTimeout(again, 5000); else scan(false); }, both ? 60_000 : 180_000);
  }
  // On routes with few flights, also ask for each one by name: it may have just left receiver range.
  async function checkKnown() {
    await knownReady;
    if (!known.length || known.length > 8) return;
    for (const [c] of known) {
      if (id !== run) return;
      if ([...found.values()].some(p => p.callsign === c && Date.now() - p.time < 90_000)) continue;
      const f = await getJson(`api/flight?q=${c}`, 1).catch(() => null), p = f?.last;
      if (!p || p.onGround || Date.now() - p.time > 60 * 60_000 || !f.leg || !fromSet.has(f.leg[0]) || !toSet.has(f.leg[1])) continue;
      const plane = { ...p, callsign: f.callsign, number: f.number, airline: f.airline, leg: f.leg, kept: true };
      found.set(p.hex, plane); planes.set(p.hex, plane);
    }
  }
  const knownReady = !both ? Promise.resolve() : getJson(`api/route?from=${[...fromSet]}&to=${[...toSet]}`).then(r => { known = r.flights; }, () => {});
  await scan(true);
}

function altitudeChart(path) {
  const pts = path.filter(p => p[2] != null && p[3]);
  if (pts.length < 6) return null;
  const w = 360, h = 110, base = 88, t0 = pts[0][3], span = pts.at(-1)[3] - t0 || 1, top = Math.max(...pts.map(p => p[2]), 1000) * 1.12;
  const line = pts.map(p => `${((p[3] - t0) / span * w).toFixed(1)},${(base - p[2] / top * (base - 16)).toFixed(1)}`);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return [el('h3', { textContent: 'Altitude so far' }), svg(`<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Altitude since takeoff, up to ${num(Math.max(...pts.map(p => p[2])))} feet"><path d="M0,${base}L${line.join('L')}L${w},${base}Z"/><polyline points="${line.join(' ')}"/><text x="0" y="106">${clock(t0, zone)}</text><text x="${w}" y="106" text-anchor="end">${clock(pts.at(-1)[3], zone)}</text><text x="0" y="12">Highest ${num(Math.max(...pts.map(p => p[2])))} ft</text></svg>`)];
}

async function flightView(q, scenicFirst) {
  const id = reset('flight');
  $('number').value = q; tab('flight');
  show(el('h2', { textContent: `Looking for ${q}…` }));
  let alertNote = '', alertBusy = false, early = false, info = null, offset = 0, fitted = false, trouble = false, chart = null, chartAt = 0;

  // The window view has its own address, so it can be shared and the back button closes it.
  let pushed = false;
  const openWindow = () => { scenic = windowView({ distance, bearing, move, duration,
    onClose() { if (pushed) return history.back(); history.replaceState(null, '', `?flight=${q}`); scenic?.close(); scenic = null; draw(); },
    async onShare() { try { if (navigator.share) await navigator.share({ title: `Follow ${q}`, url: location.href }); else { await navigator.clipboard.writeText(location.href); return 'Link copied'; } } catch { /* closed */ } } }); scenic.update({ state: 'Looking…', unsure: true, lead: q, title: 'One moment', cards: [] }); };
  if (scenicFirst) openWindow();
  let waiting = false;
  const sync = () => hasAlert(q) && canPush && checkAlert(q).then(a => { waiting = Boolean(a.wait); if (!a.set) setAlertStored(q, false); draw(); }, () => {});
  sync();
  // The alert button, its pickup option and the answer below it.
  function alertBox(label, zone, pickupToo, next) {
    const alerting = hasAlert(q) && (!next || waiting);
    const bell = el('button', { className: alerting ? 'bell' : 'bell main', type: 'button', id: 'bell', disabled: alertBusy, textContent: alertBusy ? 'One moment…' : alerting ? 'Cancel alert' : label, onclick: async () => {
      alertBusy = true; alertNote = '';
      const work = alerting ? cancelAlert(q) : askAlert(q, zone, early && pickupToo, next); // started inside the tap, as iPhones require
      draw();
      try { alertNote = await work; await sync(); } catch (err) { console.error(err); alertNote = 'That didn’t work. Check your connection and try again.'; }
      alertBusy = false; draw();
    } });
    const pickup = !alerting && !alertBusy && pickupToo && el('button', { className: 'check', type: 'button', id: 'pickup', textContent: 'Also 45 minutes before landing, to pick someone up', onclick: () => { early = !early; draw(); } });
    if (pickup) pickup.setAttribute('aria-pressed', early);
    return [bell, pickup, alertNote && el('p', { className: 'soft', textContent: alertNote })];
  }

  function draw() {
    if (id !== run) return;
    const f = flight, fix = f?.last, a = byIcao.get(f?.leg?.[0]), b = byIcao.get(f?.leg?.[1]);
    if (!f) scenic?.update({ state: 'No connection', unsure: true, lead: q, title: 'Trying again', cards: [] });
    if (!f) return show(el('h2', { textContent: 'Can’t reach the flight data' }), el('p', { className: 'soft', textContent: 'Trying again in a moment.' }));
    const name = nameOf(f), sub = [f.airline, f.callsign !== name && f.callsign && `callsign ${f.callsign}`].filter(Boolean).join(', ');
    if (!fix) {
      scenic?.update({ state: f.error ? 'Live positions are busy' : 'Not on the radar', unsure: true, lead: name, title: f.error ? 'Trying again' : 'Not seen now', cards: [] });
      const [x, y] = [f.usual?.[0], f.usual?.at(-1)].map(c => byIcao.get(c));
      if (y && !y.asked) { y.asked = true; place(y).then(draw); }
      const isSaved = savedFlights().includes(q), had = document.activeElement?.id;
      show(el('h2', { textContent: `${name} isn’t on the radar` }), el('p', { className: 'soft', textContent: f.error ? 'Live positions are busy. Trying again in a moment.' : `It may not have taken off, or it’s out of receiver range.${x && y ? ` It usually flies from ${x.city} to ${y.city}.` : ''}` }),
        !f.error && [el('div', { className: 'actions gap' }, el('button', { className: 'link', type: 'button', id: 'save', textContent: isSaved ? 'Remove from my flights' : 'Add to my flights', onclick: () => { toggleSaved(q); draw(); } })),
          alertBox('Alert me when it takes off and lands', f.usual?.length === 2 ? y?.now?.zone : null, true)],
        x && y && el('div', { className: 'gap' }, chips([{ label: `See ${x.city} to ${y.city} now`, query: { from: x.code, to: y.code } }, { label: 'Which side to sit?', query: { seat: `${x.code}-${y.code}` } }])),
        !f.usual && el('p', { className: 'soft gap', textContent: 'Some airlines use a different callsign than the number on your ticket. If this is one of them, search by route instead.' }));
      if (['save', 'bell', 'pickup'].includes(had)) $(had)?.focus();
      return;
    }
    const now = Date.now() + offset, age = Math.max(0, now - fix.time) / 1000, stale = age > 180, kmh = (fix.speedKt ?? 0) * 1.852;
    const landed = fix.onGround && b && distance(fix, b) < 12;
    let pos = fix, track = fix.track ?? (b ? bearing(fix, b) : 0);
    if (!fix.onGround && kmh > 100) {
      if (stale && b) { pos = move(fix, bearing(fix, b), Math.min(kmh * age / 3600, distance(fix, b))); track = distance(pos, b) > 1 ? bearing(pos, b) : track; }
      else if (age < 900) pos = move(fix, track, kmh * age / 3600);
    }
    detailPos = { ...pos, track, guess: stale && !fix.onGround };
    const total = a && b ? distance(a, b) : 0, left = landed ? 0 : b ? distance(pos, b) : null, arrived = !landed && !fix.onGround && stale && left != null && left < 8;
    const minutes = left != null && kmh > 100 && !fix.onGround && !arrived ? left * 1.04 / Math.max(kmh, left > 400 ? 650 : 250) * 60 + Math.min(10, left / 15) : null;
    const state = landed ? `Landed in ${b.city}` : arrived ? 'Probably landed' : fix.onGround ? 'On the ground' : stale ? 'Out of range, position estimated' : fix.climbFpm > 400 ? 'Climbing' : fix.climbFpm < -400 ? 'Descending' : 'Cruising';
    document.title = `${name}: ${state}`;

    const pathPoints = f.path.map(([lat, lon]) => ({ lat, lon }));
    setLine('flown', [...pathPoints, pos]); setLine('ahead', b && left > 5 ? direct(pos, b) : []); setEnds([a, b].filter(Boolean));
    if (!fitted) { fitted = true; fit(a && b ? [a, ...pathPoints.filter((_, i) => i % 8 === 0), pos, b] : pathPoints.length > 3 ? pathPoints : [move(pos, 0, 300), move(pos, 90, 300), move(pos, 180, 300), move(pos, 270, 300)]); }
    drawMap();

    const airport = x => el('div', {}, el('button', { className: 'code', type: 'button', id: `port-${x === a ? 0 : 1}`, title: `See ${x.city} airport`, textContent: x.code, onclick: () => go({ to: x.code }) }), el('div', { textContent: x.city }), x.now && el('div', { className: 'soft', textContent: `${clock(now, x.now.zone)} now` }), x.now && el('div', { className: 'soft', textContent: `${Math.round(x.now.temp)}°C, ${x.now.text}` }));
    const bar = el('div', { className: 'bar' }, el('i')); if (total) bar.firstChild.style.width = `${Math.min(100, Math.max(0, 100 - left / total * 100))}%`;
    const took = f.fullPath && f.path.find(p => p[2] > 0), flown = f.fullPath && f.path[0]?.[2] < 5000 ? took?.[3] : null;
    const stat = (label, value, small) => value == null ? null : el('div', {}, el('dt', { textContent: label }), el('dd', {}, value, small && el('small', { textContent: small })));
    if (f.path.length !== chartAt) { chart = altitudeChart(f.path); chartAt = f.path.length; }
    scenic?.update({ state: landed ? 'Landed' : stale && !fix.onGround && !arrived ? 'Estimated' : state, unsure: stale || Boolean(trouble), a, b, pos, track, left: left ?? 0, type: fix.type, climb: fix.climbFpm, flying: !fix.onGround && !arrived, high: (fix.altFt ?? 0) > 24_000,
      minutes: b && !landed ? minutes : null, lead: minutes != null && b ? `${b.city} in` : name, title: landed ? `Landed in ${b.city}` : state,
      done: total ? (landed || arrived ? 1 : 1 - left / total) : 0, leftAt: flown && a?.now ? clock(flown, a.now.zone) : '', arrives: minutes != null && b?.now ? clock(now + minutes * 60_000, b.now.zone) : '',
      speed: fix.speedKt != null ? `${num(kmh)} km/h` : null, altitude: fix.altFt != null ? `${num(fix.altFt * .3048)} m` : null, outside: fix.outsideC != null ? `${fix.outsideC}°C`.replace('-', '−') : null, wind: fix.windKt != null ? `${num(fix.windKt * 1.852)} km/h` : null,
      cards: [[name, info ? `${info.manufacturer} ${info.type}` : fix.type ?? f.airline], b?.now ? [`${Math.round(b.now.temp)}°C, ${b.now.text}`.replace('-', '−'), `${b.city}, ${clock(now, b.now.zone)}`] : []] });
    const emergency = { 7500: 'Hijacking code', 7600: 'Radio failure code', 7700: 'Emergency code' }[fix.squawk];
    const share = el('button', { className: 'link', type: 'button', id: 'share', textContent: 'Share', onclick: async () => {
      try { if (navigator.share) await navigator.share({ title: `Follow ${name}`, url: location.href }); else { await navigator.clipboard.writeText(location.href); $('share').textContent = 'Link copied'; } } catch { /* closed */ }
    } });
    const isSaved = savedFlights().includes(q);
    const save = el('button', { className: 'link', type: 'button', id: 'save', textContent: isSaved ? 'Remove from my flights' : 'Add to my flights', onclick: () => { toggleSaved(q); draw(); } });
    const trip = a?.now && b && { from: a.code, to: b.code, date: dayIn(flown ?? f.path[0]?.[3] ?? fix.time, a.now.zone), number: name }, logged = trip && own.inLog(trip);
    const logIt = trip && el('button', { className: 'link', type: 'button', id: 'log', textContent: logged ? 'Remove from my log' : 'Add to my log', onclick: () => { own.toggle(trip); draw(); } });
    const follow = el('button', { className: 'link', type: 'button', id: 'follow', textContent: following ? 'Stop following' : 'Follow on map', onclick: () => { following = !following; if (following) map?.easeTo({ center: [detailPos.lon, detailPos.lat], zoom: Math.max(map.getZoom(), 7) }); draw(); } });
    const box = landed || arrived ? alertBox('Alert me for its next flight', b?.now?.zone, true, true)
      : fix.onGround ? alertBox('Alert me when it takes off and lands', b?.now?.zone, true) : alertBox('Alert me when it lands', b?.now?.zone, minutes > 50);
    if (following && map && !map.isMoving()) map.easeTo({ center: [pos.lon, pos.lat], duration: 1000 });
    const active = document.activeElement?.id, focused = active === 'share';
    if (focused) share.textContent = document.activeElement.textContent;
    const photo = info?.url_photo_thumbnail && !info.noPhoto && Object.assign(info.image ??= el('img', { className: 'photo', alt: `${fix.reg ?? 'The plane'}`, src: info.url_photo_thumbnail, onerror: () => { info.noPhoto = true; draw(); } }));

    show(el('div', { className: 'flight' }, el('div', {}, el('h2', { textContent: name }), el('p', { className: 'soft', textContent: sub })), share), el('div', { className: 'actions' }, save, map && follow, logIt), el('button', { className: 'bell window-open', type: 'button', id: 'window', textContent: 'Window view', onclick: () => { history.pushState(null, '', `?flight=${q}&view=window`); pushed = true; openWindow(); draw(); } }), box,
      emergency && el('p', { className: 'alert', textContent: `${emergency} (${fix.squawk}) is being sent by this plane.` }),
      a && b ? el('div', { className: 'ends' }, airport(a), svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path transform="rotate(90 12 12)" d="M12 1.500c-.8 0-1.400 1.200-1.400 2.800v4.500L1.800 14.200v1.900l8.800-2.500v5l-2.700 2v1.400L12 20.900l4.100 1.100v-1.400l-2.700-2v-5l8.800 2.500v-1.900l-8.800-5.400V4.300c0-1.600-.6-2.800-1.400-2.800z"/></svg>'), airport(b)) : el('p', { className: 'gap', textContent: 'Its route isn’t known, so there’s no arrival estimate.' }),
      total && bar, total && el('div', { className: 'between' }, el('span', { textContent: flown ? `Took off ${clock(flown, a.now?.zone)}` : `${num(Math.max(0, total - left))} km done` }), el('span', { textContent: `${num(left)} km to go` })),
      landed ? el('div', { className: 'arrive' }, el('b', { textContent: 'Landed' }), el('span', { className: 'soft', textContent: `Seen on the ground at ${clock(fix.time, b.now?.zone)}` }))
        : minutes != null && b.now ? el('div', { className: 'arrive' }, el('b', { textContent: clock(now + minutes * 60_000, b.now.zone) }), el('span', { className: 'soft', textContent: `Rough arrival, ${b.city} time. ${duration(minutes)} left.` })) : null,
      el('h3', { textContent: state }),
      el('dl', {}, stat('Altitude', fix.altFt != null ? `${num(fix.altFt * .3048)} m` : null, `${num(fix.altFt ?? 0)} ft`), stat('Speed', fix.speedKt != null ? `${num(kmh)} km/h` : null, fix.mach ? `Mach ${fix.mach.toFixed(2)}` : `${num(fix.speedKt ?? 0)} knots`), stat('Heading', compass(track), `${Math.round(track)}°`),
        stat('Climb', fix.climbFpm != null ? `${num(fix.climbFpm * .00508 * 10) / 10} m/s` : null, `${num(fix.climbFpm ?? 0)} ft/min`), stat('Outside', fix.outsideC != null ? `${fix.outsideC}°C` : null), stat('Wind', fix.windKt != null ? `${num(fix.windKt * 1.852)} km/h` : null, fix.windFrom != null && `from ${compass(fix.windFrom)}`)),
      !fix.onGround && !arrived && own.outside(pos, track, fix.altFt),
      chart,
      el('h3', { textContent: 'The plane' }), photo,
      el('p', { textContent: [info ? `${info.manufacturer} ${info.type}` : fix.type, fix.reg].filter(Boolean).join(', ') || 'Type unknown' }), info?.registered_owner && el('p', { className: 'soft', textContent: `Registered to ${info.registered_owner}` }), photo && el('p', { className: 'soft', textContent: 'Photo from airport-data.com' }),
      el('p', { className: 'soft gap', textContent: `Last signal ${ago(age)} ago.${trouble ? ' Can’t reach the tracker, trying again.' : f.error ? ` ${f.error}, trying again.` : ''}` }));
    if (['share', 'save', 'follow', 'log', 'bell', 'pickup', 'window', 'port-0', 'port-1'].includes(active)) $(active)?.focus();
  }

  async function refresh() {
    if (id !== run) return;
    if (!document.hidden) {
      try {
        const next = await getJson(`api/flight?q=${encodeURIComponent(q)}`, 2);
        if (id !== run) return;
        if (!flight) remember(nameOf(next), { flight: q });
        flight = next; offset = next.now - Date.now(); trouble = false;
        for (const c of next.leg ?? []) if (byIcao.has(c)) place(byIcao.get(c)).then(draw);
        if (next.last?.hex && !info) planeInfo(next.last.hex).then(i => { info = i; draw(); });
      } catch { trouble = true; }
      draw();
    }
    timer = setTimeout(refresh, document.hidden ? 3000 : 20_000);
  }
  const tick = setInterval(() => { if (id !== run) clearInterval(tick); else if (flight?.last && !document.hidden) draw(); }, 2000);
  await refresh();
}

// ---- Navigation: every search has its own link
const query = (a, b) => ({ ...(a && { from: a.codes.join(',') }), ...(b && { to: b.codes.join(',') }) });
function open() {
  const p = new URLSearchParams(location.search);
  const pick = k => { const list = (p.get(k) ?? '').toUpperCase().split(',').map(c => byCode.get(c) ?? byIcao.get(c)).filter(Boolean); return list.length ? choice(list) : null; };
  const f = (p.get('flight') ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10), a = pick('from'), b = pick('to');
  const group = [...new Set((p.get('flights') ?? '').toUpperCase().split(',').map(q => q.replace(/[^A-Z0-9-]/g, '').slice(0, 10)).filter(q => q.length > 1))].slice(0, 8);
  if (f) flightView(f, p.get('view') === 'window'); else if (group.length) groupView(group); else if (own.open(p)) return; else if (extra.open(p)) return; else if (p.has('near')) nearView(); else if (Object.hasOwn(SKY, p.get('show'))) skyView(p.get('show')); else if (a || b) routeView(a, b); else { document.title = 'Flight tracker'; home(); }
}
function go(q) {
  const search = new URLSearchParams(q).toString().replaceAll('%2C', ',');
  history.pushState(null, '', search ? `?${search}` : location.pathname);
  open();
  if (innerWidth <= 760) scrollTo({ top: 0 }); else document.querySelector('main').scrollTo({ top: 0 });
}
function tab(which) {
  for (const k of ['route', 'flight', ...OTHER]) { $(`form-${k}`).hidden = k !== which; $(`tab-${k}`).setAttribute('aria-selected', k === which); }
}
$('tab-route').onclick = () => tab('route');
$('tab-flight').onclick = () => { tab('flight'); $('number').focus(); };
for (const k of OTHER) $(`tab-${k}`).onclick = () => go({ [k]: k === 'space' ? 'iss' : '' });
$('home').onclick = e => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); from.set(null); to.set(null); go({}); } };
$('swap').onclick = () => { const a = from.get(), b = to.get(); from.set(b); to.set(a); };
$('form-route').onsubmit = e => { e.preventDefault(); const a = from.get(), b = to.get(); if (a || b) go(query(a, b)); else $('from').focus(); };
$('form-flight').onsubmit = e => { e.preventDefault(); const q = $('number').value.toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (q.length > 1) { $('number').blur(); go({ flight: q }); } };
addEventListener('popstate', () => { if (scenic && new URLSearchParams(location.search).get('view') !== 'window') { scenic.close(); scenic = null; if (mode === 'flight' && location.search === `?flight=${encodeURIComponent($('number').value)}`) return; } open(); });
document.addEventListener('visibilitychange', () => !document.hidden && explore());
setInterval(() => { if (!document.hidden && mode !== 'flight') drawMap(); }, 2000);
setInterval(explore, 90_000);
extra = others({ $, el, show, reset, tab, go, getJson, chips, distance, bearing, move, direct, num, ago, duration, clock, compass, plain, setLine, setEnds, fit, setThings, locate, map, remember, country, keptThings, toggleThing, trainAlerts, current: () => run, later: (fn, ms) => { timer = setTimeout(fn, ms); }, mapReady: () => mapReady });
const own = trips({ el, show, reset, go, chips, distance, bearing, direct, num, duration, clock, setLine, setEnds, fit, country, picker, choice, byCode, airports, place, shareLink, map, current: () => run });
open();
started = true;
