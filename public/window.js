// The window view: one flight, full screen, above the lights of the Earth at night.
// The Earth is real (NASA's night map, at the plane's position, looking toward its destination). The night itself is for looks, also by day.
const RAD = Math.PI / 180, R = 6371;
const HEIGHT = 340, BACK = 640, FOV = 45, DOWN = 27.5; // camera: km up, km behind the plane, degrees
const tileUrl = (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/${z}/${y}/${x}.png`;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.flat().filter(k => k != null && k !== false)); return n; };
const icon = (path, fill) => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"${fill ? ' class="solid"' : ''}><path d="${path}"/></svg>`; return t.content.firstChild; };
const PLANE = 'M22.500 12c0-.8-1.200-1.400-2.800-1.400h-4.500L9.800 1.800H7.900l2.500 8.800h-5l-2-2.700H2L3.100 12 2 16.100h1.400l2-2.700h5l-2.500 8.800h1.900l5.400-8.800h4.500c1.600 0 2.800-.6 2.800-1.400z';

const SKY = `
precision highp float;
uniform vec2 size, focus; uniform float tanHalf, up, down; uniform mat3 toWorld; uniform float camBack;
uniform sampler2D near, far; uniform vec4 nearBox, farBox; // left, top, width and height in web mercator, 0 to 1, with the plane at 0.5
const float PI = 3.14159265, R = 6371.;
float hash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
vec3 lights(vec3 n){
  float lat = asin(clamp(n.z, -1., 1.)), lon = atan(n.y, n.x);
  vec2 m = vec2(.5 + lon / (2. * PI), .5 - log(tan(PI / 4. + clamp(lat, -1.48, 1.48) / 2.)) / (2. * PI));
  vec2 a = (m - nearBox.xy) / nearBox.zw, b = (m - farBox.xy) / farBox.zw;
  vec2 ea = min(a, 1. - a), eb = min(b, 1. - b);
  vec3 wide = texture2D(far, vec2(b.x, 1. - b.y)).rgb * smoothstep(0., .06, min(eb.x, eb.y));
  return mix(wide, texture2D(near, vec2(a.x, 1. - a.y)).rgb, smoothstep(0., .12, min(ea.x, ea.y)));
}
void main(){
  vec2 px = (gl_FragCoord.xy - size * focus) / (size.y * .5);
  vec3 d = normalize(vec3(px.x * tanHalf, 1., px.y * tanHalf));
  float c = cos(down), s = sin(down);
  d = vec3(d.x, d.y * c + d.z * s, d.z * c - d.y * s); // x right, y ahead, z up
  float r = R + up, b = r * d.z, q = up * (2. * R + up), disc = b * b - q;
  float edge = asin(clamp(d.z, -1., 1.)) + acos(R / r); // angle above the horizon
  vec3 col;
  if (b < 0. && disc > 0.) {
    float t = q / (-b + sqrt(disc));
    vec3 p = vec3(d.xy * t, r + d.z * t) / R;
    float ca = cos(camBack), sa = sin(camBack);
    p = vec3(p.x, p.y * ca - p.z * sa, p.z * ca + p.y * sa);
    vec3 raw = lights(normalize(toWorld * p));
    float l = max(raw.r, max(raw.g, raw.b)), haze = smoothstep(500., 2150., t);
    vec3 land = vec3(.022, .024, .060) + raw * vec3(.62, .55, .95) * .45 * smoothstep(.5, .1, l);
    float lum = dot(raw, vec3(.3, .5, .2)), calm = smoothstep(1100., 450., t); // big cities close by would burn out
    vec3 glow = mix(vec3(1., .47, .13), mix(vec3(1., .84, .58), vec3(1., .70, .36), calm), smoothstep(.35, 1., lum)) * smoothstep(.17, .85, l) * mix(1.050, .60 + .22 * lum, calm);
    col = land + glow;
    col = mix(col, vec3(.27, .15, .25), haze * .62);
    col += vec3(.95, .55, .50) * exp(edge * 62.) * .55;
  } else {
    float e = max(edge, 0.) / RADIAN;
    col = mix(vec3(.150, .235, .56), vec3(.035, .050, .155), smoothstep(2., 15., e));
    col = mix(col, vec3(.019, .024, .078), smoothstep(12., 30., e));
    col = mix(col, vec3(.52, .47, .80), exp(-e * .62) * .85);
    col = mix(col, vec3(1., .80, .78), exp(-e * 1.700));
    col += vec3(1., .92, .88) * exp(-e * 6.) * .5;
    vec2 g = vec2(atan(d.x, d.y), d.z) * 95., cell = floor(g); float h = hash(cell);
    vec2 o = fract(g) - .5 - (vec2(hash(cell + 7.), hash(cell + 13.)) - .5) * .7;
    col += vec3(.8, .86, 1.) * step(.955, h) * smoothstep(.055, 0., length(o)) * smoothstep(6., 16., e) * (h - .94) * 14.;
  }
  col += (hash(gl_FragCoord.xy) - .5) / 200.; // hides banding
  gl_FragColor = vec4(col, 1.);
}`.replaceAll('RADIAN', '0.0174532925');

// ---- The plane, built from simple shapes. Nose toward -z, right wing toward +x.
function buildPlane(T, engines) {
  const plane = new T.Group(), big = engines > 2;
  const body = new T.MeshStandardMaterial({ color: 0xd9dcec, metalness: .35, roughness: .38 }), wing = new T.MeshStandardMaterial({ color: 0xaeb4cb, metalness: .4, roughness: .42, side: T.DoubleSide }), tail = new T.MeshStandardMaterial({ color: 0xf08a3c, emissive: 0x6b3010, metalness: .1, roughness: .45, side: T.DoubleSide }), black = new T.MeshStandardMaterial({ color: 0x161a2c, metalness: .5, roughness: .3 });
  const add = (geometry, material, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geometry, material); m.position.set(x, y, z); plane.add(m); return m; };
  // fuselage: [distance from the nose, radius, height of the middle]
  const rings = [[0, .02, -.12], [.12, .16, -.11], [.35, .29, -.08], [.75, .41, -.04], [1.300, .49, 0], [2, .5, 0], [7.200, .5, 0], [8.300, .44, .05], [9.300, .32, .15], [10.200, .18, .27], [10.800, .07, .34]];
  const N = 40, points = [], index = [];
  rings.forEach(([z, r, y], i) => { for (let j = 0; j <= N; j++) { const a = j / N * Math.PI * 2; points.push(Math.sin(a) * r, y + Math.cos(a) * r * 1.050, z - 5.400); if (i && j) { const k = i * (N + 1) + j; index.push(k, k - 1, k - N - 1, k - 1, k - N - 2, k - N - 1); } } });
  const hull = new T.BufferGeometry(); hull.setAttribute('position', new T.Float32BufferAttribute(points, 3)); hull.setIndex(index); hull.computeVertexNormals();
  body.side = T.DoubleSide; add(hull, body);
  // a flat panel with a rounded thickness: root and tip as [x, y, front z, back z, thickness]
  const panel = (list, material, upright) => {
    const p = [], ix = [], profile = [[0, 0], [.08, .7], [.3, 1], [.65, .62], [1, 0], [.65, -.3], [.3, -.5], [.08, -.4]], n = profile.length;
    list.forEach(([x, y, f, b, t], i) => { for (const [u, v] of profile) p.push(upright ? x + v * t : x, upright ? y : y + v * t, f + (b - f) * u); if (i) for (let j = 0; j < n; j++) { const a = (i - 1) * n + j, c = (i - 1) * n + (j + 1) % n; ix.push(a, c, a + n, c, c + n, a + n); } });
    const last = (list.length - 1) * n; for (let j = 1; j < n - 1; j++) ix.push(last, last + j, last + j + 1);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); add(g, material);
  };
  for (const s of [-1, 1]) {
    panel([[s * .3, -.22, -1.700, 1.500, .17], [s * 1.900, -.06, -.62, 1.420, .11], [s * 5.300, .32, 1.620, 2.420, .04], [s * 5.620, .46, 1.930, 2.560, .03], [s * 5.760, .86, 2.330, 2.740, .02]], wing);
    panel([[s * .1, .24, 3.850, 5, .06], [s * 2.050, .42, 4.850, 5.380, .02]], wing);
    for (const [x, z] of big ? [[1.750, -.95], [3.300, .1]] : [[1.800, -.95]]) {
      const pod = add(new T.CylinderGeometry(.27, .19, 1.150, 28, 1, true), body, s * x, -.36 + x * .06, z); pod.rotation.x = -Math.PI / 2;
      const lip = add(new T.TorusGeometry(.262, .026, 10, 32), black, s * x, -.36 + x * .06, z - .575); lip.renderOrder = 1;
      add(new T.CircleGeometry(.25, 28), black, s * x, -.36 + x * .06, z - .5).rotation.y = Math.PI;
      const cone = add(new T.ConeGeometry(.15, .55, 24), black, s * x, -.36 + x * .06, z + .72); cone.rotation.x = Math.PI / 2;
      add(new T.BoxGeometry(.05, .22, .95), wing, s * x, -.13 + x * .06, z + .35);
    }
    // cabin windows and the cockpit
    const lit = new T.MeshBasicMaterial({ color: 0xffd9a0 }), rows = big ? [.12, .3] : [.13], w = new T.InstancedMesh(new T.SphereGeometry(.024, 6, 6), lit, 46 * rows.length), m = new T.Matrix4();
    rows.forEach((y, k) => { for (let i = 0; i < 46; i++) w.setMatrixAt(k * 46 + i, m.makeTranslation(s * Math.sqrt(.25 - (y / 1.050) ** 2) * 1.004, y, -3.900 + i * .150)); });
    plane.add(w);
  }
  panel([[0, .3, 3.150, 4.850, .07], [0, .62, 3.720, 4.950, .055], [0, 2.150, 5, 5.720, .025]], tail, true);
  add(new T.SphereGeometry(.3, 20, 12, 0, Math.PI * 2, 0, .75), black, 0, .09, -4.560).rotation.x = -.62;
  // lights
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.14, '#fffc'); g.addColorStop(.35, '#fff3'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const dot = new T.CanvasTexture(c), lamp = (color, size, ...p) => { const s = new T.Sprite(new T.SpriteMaterial({ map: dot, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true })); s.scale.setScalar(size); s.position.set(...p); plane.add(s); return s; };
  lamp(0xff2b38, 1.050, -5.800, .8, 2.450); lamp(0x2bff7a, 1.050, 5.800, .8, 2.450); lamp(0xffffff, .5, 0, .34, 5.500);
  const beacon = lamp(0xff4030, 1.300, 0, .62, -.6), strobes = [lamp(0xffffff, 1.700, -5.800, .8, 2.550), lamp(0xffffff, 1.700, 5.800, .8, 2.550)];
  // vapor trails
  const trail = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { time: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 v; uniform float time; void main(){ float a = abs(v.x - .5) * 2., far = 1. - v.y, n = .82 + .18 * sin(far * 60. - time * 7. + sin(far * 23.) * 2.); gl_FragColor = vec4(mix(vec3(1., .86, .84), vec3(.72, .76, 1.), far), pow(max(0., 1. - a), 1.500) * n * .62 * smoothstep(0., .015, far) * pow(1. - far, .8)); }' });
  const trails = new T.Group(); plane.add(trails);
  for (const x of big ? [-3.300, -1.750, 1.750, 3.300] : [-1.800, 1.800]) { const g = new T.PlaneGeometry(1, 26, 1, 24); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (.26 + (13 - p.getY(i)) / 26 * .75)); const t = new T.Mesh(g, trail); t.rotation.x = -Math.PI / 2; t.position.set(x, -.3, 13.300); trails.add(t); }
  return { plane, beacon, strobes, trail, trails };
}

const mercator = (lat, lon) => [(lon + 180) / 360, .5 - Math.log(Math.tan(Math.PI / 4 + Math.max(-84, Math.min(84, lat)) * RAD / 2)) / (2 * Math.PI)];
// Draws a square of map tiles around a place onto one texture, filling in as they arrive.
function patch(T, z, count, lat, lon, planeLon, changed) {
  const n = 2 ** z, [mx, my] = mercator(lat, lon), left = Math.round(mx * n - count / 2), top = Math.max(0, Math.min(n - count, Math.round(my * n - count / 2)));
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = count * 256;
  const x = canvas.getContext('2d'), texture = new T.CanvasTexture(canvas); x.fillStyle = '#05060f'; x.fillRect(0, 0, canvas.width, canvas.height);
  texture.generateMipmaps = true; texture.minFilter = T.LinearMipmapLinearFilter; texture.anisotropy = 8;
  let waiting = 0, dead = false; const refresh = () => { if (!waiting) waiting = setTimeout(() => { waiting = 0; if (!dead) { texture.needsUpdate = true; changed(); } }, 200); };
  for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { if (!dead) { x.drawImage(img, i * 256, j * 256); refresh(); } }; img.src = tileUrl(z, ((left + i) % n + n) % n, top + j);
  }
  // measured from the plane, so the far side of the world is where the map wraps
  let shift = left / n - (planeLon + 180) / 360; shift -= Math.round(shift + count / n / 2);
  return { texture, box: [.5 + shift, top / n, count / n, count / n], dispose() { dead = true; clearTimeout(waiting); texture.dispose(); } };
}

export function windowView({ distance, bearing, move, duration, onClose, onShare }) {
  const text = (className, tag = 'div') => el(tag, { className });
  const canvas = el('canvas', { ariaHidden: 'true' }), dot = text('w-dot', 'i'), state = text('', 'span'), lead = text('w-lead'), time = text('w-time'), goal = text('w-goal'), pin = el('div', { className: 'w-pin', hidden: true }, el('i'), goal);
  const route = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), curve = document.createElementNS('http://www.w3.org/2000/svg', 'path'); route.append(curve); route.setAttribute('aria-hidden', 'true');
  const back = el('button', { type: 'button', className: 'w-round', ariaLabel: 'Close window view', onclick: onClose }, icon('M15 5l-7 7 7 7')), share = el('button', { type: 'button', className: 'w-round', ariaLabel: 'Share', onclick: async () => { note.textContent = await onShare() ?? ''; setTimeout(() => { note.textContent = ''; }, 3000); } }, icon('M12 15V4m0 0L8 8m4-4 4 4M6 12v7h12v-7'));
  const note = text('w-note'); note.setAttribute('role', 'status');
  const from = text('w-code'), to = text('w-code'), left = text(''), right = text(''), fill = text('w-fill', 'i'), mark = icon(PLANE, true), bar = el('div', { className: 'w-bar' }, fill, mark);
  const facts = el('dl', { className: 'w-facts' }), small = text('w-pair'), trip = el('div', { className: 'w-trip' }, el('div', { className: 'w-ends' }, from, to), bar, el('div', { className: 'w-ends soft' }, left, right));
  const credit = el('p', { className: 'w-credit' }, 'City lights from ', el('a', { href: 'https://earthdata.nasa.gov/gibs', textContent: 'NASA EOSDIS GIBS' }), '. It always shows the Earth at night, also by day.');
  const root = el('div', { className: 'window', tabIndex: -1 }, el('div', { className: 'w-stage' }, canvas, route, pin),
    el('div', { className: 'w-page' }, el('div', { className: 'w-top' }, back, el('div', { className: 'w-pill' }, dot, state), share), note, lead, time, el('div', { className: 'w-space' }), el('div', { className: 'w-card' }, trip, facts), small, credit));
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Window view');
  const still = matchMedia('(prefers-reduced-motion: reduce)'), before = document.activeElement?.id;
  let turnBy = 9, T, renderer, sky, scene, eye, model, uniforms, near, far, seen = null, last = null, frame = 0, closed = false, dirty = true, engines = 0, width = 0, height = 0, focus = [.5, .5];
  const markDirty = () => { dirty = true; };
  const behind = [...document.body.children].filter(n => !['SCRIPT'].includes(n.tagName)); behind.forEach(n => { n.inert = true; });
  document.body.append(root); document.documentElement.classList.add('has-window'); root.focus({ preventScroll: true });
  const onKey = e => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', onKey); addEventListener('resize', layout);

  function layout() {
    width = root.clientWidth; height = root.clientHeight; focus = width > 900 ? [.62, .52] : [.5, .5]; turnBy = width > 900 ? 17 : Math.max(9, Math.min(17, width / height * 19)); dirty = true;
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(width, height, false);
    const s = renderer.getDrawingBufferSize(new T.Vector2()); uniforms.size.value.copy(s); uniforms.focus.value.set(focus[0], focus[1]);
    eye.aspect = width / height; eye.setViewOffset(width, height, (.5 - focus[0]) * width, (focus[1] - .5) * height, width, height); eye.updateProjectionMatrix();
    if (last) aim();
  }
  // Where a place on the ground is on the screen, using the same camera as the shader.
  function project(ahead, side, up = 0) { // km along the ground from the plane, km up
    const angle = Math.hypot(ahead, side) / R, turn = Math.atan2(side, ahead), r = R + up;
    let p = [r * Math.sin(angle) * Math.sin(turn), r * Math.sin(angle) * Math.cos(turn), r * Math.cos(angle)];
    const a = BACK / R; p = [p[0], p[1] * Math.cos(a) + p[2] * Math.sin(a), p[2] * Math.cos(a) - p[1] * Math.sin(a) - R - HEIGHT];
    const d = DOWN * RAD, y = p[1] * Math.cos(d) - p[2] * Math.sin(d), z = p[2] * Math.cos(d) + p[1] * Math.sin(d), k = height / 2 / Math.tan(FOV / 2 * RAD);
    return [width * focus[0] + p[0] / y * k, height * (1 - focus[1]) - z / y * k];
  }
  // The dashed line to the destination. Far away it ends at the horizon, in the right direction.
  function guide() {
    const show = last.b && last.left > 25; pin.hidden = !show; route.style.display = show ? '' : 'none';
    if (!show || !model) return;
    const km = Math.max(260, Math.min(last.left, 980)), turn = turnBy * RAD, end = project(km * Math.cos(turn), km * Math.sin(turn));
    model.plane.updateWorldMatrix(true, false); const v = model.plane.localToWorld(new T.Vector3(0, 0, -5.900)).project(eye), start = [(v.x + 1) / 2 * width, (1 - v.y) / 2 * height];
    const dx = end[0] - start[0], dy = end[1] - start[1];
    curve.setAttribute('d', `M${start} Q${start[0] + dx * .28},${start[1] + dy * .78} ${end}`); pin.style.transform = `translate(${end[0]}px,${end[1]}px)`; pin.classList.toggle('flip', end[0] > width - 90);
  }
  function aim() { // point the camera and fetch the lights around the plane
    if (!renderer || !last) return;
    const { pos } = last, heading = (last.b && last.left > 25 ? bearing(pos, last.b) : last.track) - turnBy;
    const la = pos.lat * RAD, h = heading * RAD, U = [Math.cos(la), 0, Math.sin(la)], north = [-Math.sin(la), 0, Math.cos(la)], east = [0, 1, 0];
    const F = north.map((n, i) => n * Math.cos(h) + east[i] * Math.sin(h)), S = east.map((e, i) => e * Math.cos(h) - north[i] * Math.sin(h));
    uniforms.toWorld.value.set(S[0], F[0], U[0], S[1], F[1], U[1], S[2], F[2], U[2]);
    if (!seen || distance(seen, pos) > 60) {
      seen = { ...pos }; near?.dispose(); far?.dispose();
      const a = move(pos, heading, 90), b = move(pos, heading, 700);
      near = patch(T, 7, 5, a.lat, a.lon, pos.lon, markDirty); far = patch(T, 5, 6, b.lat, b.lon, pos.lon, markDirty);
      uniforms.near.value = near.texture; uniforms.far.value = far.texture;
    }
    // the middle of the map moves with the plane
    const slide = (seen.lon - pos.lon) / 360, set = (u, p) => u.value.set(p.box[0] + slide - Math.round(slide), p.box[1], p.box[2], p.box[3]);
    set(uniforms.nearBox, near); set(uniforms.farBox, far);
    const count = /^(A38|A34|B74|IL96|IL76|A124|C17|BLCF)/.test(last.type ?? '') ? 4 : 2;
    if (count !== engines) { engines = count; if (model) scene.remove(model.plane); model = buildPlane(T, count); model.plane.rotation.order = 'YXZ'; scene.add(model.plane); }
    model.trails.visible = last.flying && last.high; pose(0); guide(); dirty = true;
  }
  function pose(t) {
    const p = model.plane, climb = Math.max(-1, Math.min(1, (last.climb ?? 0) / 2500));
    p.rotation.set(climb * .12 + Math.sin(t * .5) * .006, -26 * RAD, Math.sin(t * .37) * .022 - .03); p.position.y = Math.sin(t * .6) * .07; p.scale.setScalar(Math.max(.5, Math.min(.7, width / height * 1.080)));
    const s = t % 1.400; model.strobes.forEach(l => { l.visible = s < .05 || (s > .16 && s < .21); }); model.beacon.visible = (t + .6) % 1.200 < .12; model.trail.uniforms.time.value = t;
  }
  function loop(ms) {
    if (closed) return;
    frame = requestAnimationFrame(loop);
    if (document.hidden || !last || !model || (still.matches && !dirty)) return;
    if (still.matches) pose(.5); else pose(ms / 1000);
    dirty = false; renderer.clear(); renderer.render(sky.scene, sky.camera); renderer.clearDepth(); renderer.render(scene, eye);
  }
  async function start() {
    try {
      T = await import('https://unpkg.com/three@0.170.0/build/three.module.min.js');
      if (closed) return;
      T.ColorManagement.enabled = false;
      renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' }); renderer.autoClear = false; renderer.outputColorSpace = T.LinearSRGBColorSpace;
    } catch (err) { console.error(err); renderer = null; root.classList.add('flat'); return; } // the numbers still work without the picture
    const v = () => new T.Vector4(0, 0, 1, 1);
    uniforms = { size: { value: new T.Vector2() }, focus: { value: new T.Vector2(.5, .5) }, tanHalf: { value: Math.tan(FOV / 2 * RAD) }, up: { value: HEIGHT }, down: { value: DOWN * RAD }, camBack: { value: BACK / R }, toWorld: { value: new T.Matrix3() }, near: { value: null }, far: { value: null }, nearBox: { value: v() }, farBox: { value: v() } };
    sky = { scene: new T.Scene(), camera: new T.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SKY })); quad.frustumCulled = false; sky.scene.add(quad);
    scene = new T.Scene(); eye = new T.PerspectiveCamera(30, 1, .1, 200); eye.position.set(0, 16, 25); eye.lookAt(0, -1.100, 0);
    scene.add(new T.HemisphereLight(0x8fa0ff, 0x3a2030, 1.150)); const light = (color, power, ...p) => { const l = new T.DirectionalLight(color, power); l.position.set(...p); scene.add(l); };
    light(0xffb9a8, 2.600, 6, 3.500, -14); light(0x9db0ff, 1.100, -8, 12, 8); light(0xffffff, .35, 6, 10, 14);
    layout(); aim(); frame = requestAnimationFrame(loop);
  }
  start(); layout();

  const fact = (label, value) => value == null ? null : el('div', {}, el('dt', { textContent: label }), el('dd', { textContent: value }));
  const card = (title, sub) => title ? el('div', { className: 'w-card' }, el('b', { textContent: title }), sub && el('span', { textContent: sub })) : null;
  return {
    root,
    update(s) {
      if (closed) return;
      state.textContent = s.state; dot.className = `w-dot${s.unsure ? ' unsure' : ''}`;
      lead.textContent = s.lead;
      if (s.minutes != null) { const m = Math.max(0, Math.round(s.minutes)), h = Math.floor(m / 60); time.replaceChildren(...(h ? [String(h), el('small', { textContent: 'h' }), ' '] : []), String(m % 60), el('small', { textContent: 'm' })); time.setAttribute('aria-label', duration(m)); time.classList.remove('words'); } else { time.textContent = s.title; time.removeAttribute('aria-label'); time.classList.add('words'); }
      root.classList.toggle('flat', !s.pos || renderer === null); trip.hidden = !(s.a && s.b); root.querySelector('.w-card').hidden = !s.pos;
      if (s.a && s.b) { from.textContent = s.a.code; to.textContent = s.b.code; goal.textContent = s.b.code; left.textContent = [s.a.city, s.leftAt].filter(Boolean).join(' '); right.textContent = [s.b.city, s.arrives].filter(Boolean).join(' '); bar.style.setProperty('--done', Math.max(0, Math.min(1, s.done))); }
      facts.replaceChildren(...[fact('Speed', s.speed), fact('Altitude', s.altitude), s.outside ? fact('Outside', s.outside) : fact('Wind', s.wind)].filter(Boolean));
      small.replaceChildren(...s.cards.map(c => card(...c)).filter(Boolean));
      if (s.pos) { last = s; aim(); }
    },
    close() {
      if (closed) return;
      closed = true; cancelAnimationFrame(frame); removeEventListener('keydown', onKey); removeEventListener('resize', layout);
      near?.dispose(); far?.dispose(); renderer?.dispose(); renderer?.forceContextLoss();
      root.remove(); behind.forEach(n => { n.inert = false; }); document.documentElement.classList.remove('has-window'); document.getElementById(before)?.focus();
    },
  };
}
