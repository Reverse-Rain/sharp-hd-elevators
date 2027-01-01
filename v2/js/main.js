import { setupForm } from '../../shared/enquiry.js';
import { calm, wait, shut, travel, open, clear, pagesByLift, setupPanel } from './doors.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
// scenes are drawn live in 3D. ?film shows the older version, recorded pictures, for comparison
const old = new URLSearchParams(location.search).has('film'), { createFilm, SHOTS } = await import(old ? './film.js' : './live.js');
const root = document.documentElement;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const sections = $$('.stop'), stages = $$('.stages li'), places = $$('.places li'), links = $$('#floors a'), panel = $('.panel'), now = $('#floor-now'), slabNo = $('.slab-no');
const FLOOR = ['R', '6', '5', '4', '3', '2', '1', '', 'G'], REEL = ['doors', 'parts', 'tower', 'home', 'hospital', 'goods', 'escalator', 'shaft', 'ground'];
const OPEN = 23; // the frame where the opening doors stand fully open

/* ---------- moving titles: each word rises out of its own line ---------- */
$$('h1, h2').forEach(t => { const words = t.textContent.trim().split(/\s+/); t.setAttribute('aria-label', words.join(' ')); t.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true"><i style="--i:${i}">${w}</i></span>`).join(' '); });

/* ---------- page position → film position ---------- */
let marks = [], vh = 1;
function measure() { vh = innerHeight; const y = scrollY; marks = sections.map(s => { const r = s.getBoundingClientRect(), top = r.top + y; return { top, end: top + Math.max(0, r.height - vh) }; }); }
function position(y) {
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i], n = marks[i + 1]; if (y <= m.end || !n) return { i, travel: 0, hold: clamp((y - m.top) / Math.max(1, m.end - m.top)) };
    if (y < n.top) return { i, travel: (y - m.end) / (n.top - m.end), hold: 1 };
  }
}
// Playhead (0 to 1) of a shot. It is already moving as it slides into view and still moving as it leaves.
function playhead(i, hold, into, out) {
  if (i === 1) { const k = [0, .16, .41, .6, .795, 1], h = hold * 5, s = Math.min(4, Math.floor(h)); return lerp(k[s], k[s + 1], h - s); }
  const len = marks[i].end - marks[i].top, a = vh * .55, b = vh * .45; return (into * a + hold * len + out * b) / (a + len + b);
}

/* ---------- labels on the exploded lift ---------- */
const NAMES = { operator: ['Door drive', 1, 'operator', [.75, -.92, 2.37]], roof: ['Cabin roof', 1, 'roof', [.86, -.8, 2.42]], panel: ['Control panel', 1, 'panel', [.84, -.45, 1.7]], doors: ['Doors', -1, 'doorL', [-.27, 0, 1.5]], floor: ['Platform', -1, 'floor', [-.86, -.8, -.05]], sling: ['Car frame', -1, 'sling', [-1.14, 0, 2.7]] };
let anchors = null; const tags = Object.entries(NAMES).map(([k, [label, side, part, spot]]) => { const e = document.createElement('span'); e.className = 'tag' + (side < 0 ? ' left' : ''); const b = document.createElement('b'); b.textContent = label; e.append(b); $('.tags').append(e); return { k, e, b, side, part, spot }; });
if (old) fetch('film/parts.json').then(r => r.json()).then(j => { anchors = j; }).catch(() => {});
// where every named part is on the screen: worked out from the live scene, or read from the film's notes
function partsAt(frame, r) {
  if (film.live) return film.has('parts') && Object.fromEntries(tags.map(q => [q.k, film.where(q.part, q.spot)]));
  if (!anchors) return null; const f = clamp(frame, 0, anchors.length - 1), a0 = anchors[Math.floor(f)], a1 = anchors[Math.ceil(f)]; if (!a0 || !a1) return null; return Object.fromEntries(tags.map(({ k }) => { const [x, y] = a0[k].map((v, i) => lerp(v, a1[k][i], f % 1)); return [k, [r[0] + x * r[2], r[1] + y * r[3]]]; }));
}
function label(frame, r, on) {
  const a = on && partsAt(frame, r); $('.tags').classList.toggle('on', !!a); if (!a) return;
  const edge = $('.panel ol').getBoundingClientRect().left - 14, spots = tags.map(q => ({ ...q, x: a[q.k][0], y: a[q.k][1], dy: 0, w: q.b.offsetWidth }));
  // names that would sit on top of each other move apart, and lines get shorter before a name reaches the floor buttons
  for (const side of [1, -1]) { const q = spots.filter(p => p.side === side).sort((m, n) => m.y - n.y); for (let i = 1; i < q.length; i++) { const need = 26 - (q[i].y + q[i].dy - q[i - 1].y - q[i - 1].dy); if (need > 0) { q[i - 1].dy -= need / 2; q[i].dy += need / 2; } } }
  spots.forEach(({ e, side, x, y, dy, w }) => { const len = side > 0 ? clamp(edge - x - w - 16, 8, 58) : 58; e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; e.style.setProperty('--len', len.toFixed(1) + 'px'); e.style.setProperty('--dy', dy.toFixed(1) + 'px'); e.style.setProperty('--line', Math.hypot(len, dy).toFixed(1) + 'px'); e.style.setProperty('--turn', (Math.atan2(dy, len) * side).toFixed(3) + 'rad'); });
}

/* ---------- interface ---------- */
let shown = -1;
function paint({ i, travel, hold }, dir) {
  const at = travel > .3 ? i + 1 : i; panel.dataset.dir = Math.abs(dir) > .2 ? (dir > 0 ? 'down' : 'up') : '';
  if (i === 1) { const s = Math.min(4, Math.floor(hold * 5)); stages.forEach((li, k) => li.classList.toggle('on', k === s)); }
  if (i === 7) { const s = Math.min(places.length - 1, Math.floor(hold * places.length)); places.forEach((li, k) => { li.classList.toggle('on', k === s); li.classList.toggle('past', k < s); }); }
  if (at === shown) return; shown = at;
  sections.forEach((s, k) => { s.classList.toggle('here', k === at); s.classList.toggle('past', k < at); });
  if (root.dataset.film !== 'loading') now.textContent = FLOOR[at] || '↓';
  links.forEach(a => { const on = +a.dataset.stop === (at === 7 ? 8 : at); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); if (on) $('#floor-name').textContent = at === 7 ? 'Who we work with' : $('span', a).textContent; });
}
const close = setupPanel();
// The way down: a calm start, one steady speed, a soft stop, so every scene on the way can be seen. most: the longest it may take, in seconds. Scrolling by hand takes over at once
let glide = 0; const letGo = () => { glide++; }; ['wheel', 'touchstart', 'pointerdown'].forEach(k => addEventListener(k, letGo, { passive: true })); addEventListener('keydown', e => { if (/^(Arrow|Page|Home|End|Tab| )/.test(e.key)) letGo(); });
function go(to, most = 3.4) {
  to = clamp(to, 0, document.documentElement.scrollHeight - innerHeight); if (calm) return scrollTo(0, to);
  const id = ++glide, from = scrollY, T = clamp(.8 + Math.abs(to - from) / innerHeight * .26, .7, most) * 1000, A = .22, B = .3, top = 1 / (1 - (A + B) / 2), t0 = performance.now(); // A, B: the share of the time spent speeding up and slowing down
  const way = u => u < A ? top * u * u / (2 * A) : u < 1 - B ? top * (u - A / 2) : 1 - top * (1 - u) ** 2 / (2 * B);
  const step = t => { if (id !== glide) return; const u = clamp((t - t0) / T); scrollTo({ top: from + (to - from) * way(u), behavior: 'instant' }); if (u < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
}

/* ---------- the way up is by lift: the doors close over the page, the display counts, the doors open on the higher floor ---------- */
const ORDER = ['R', '6', '5', '4', '3', '2', '1', 'G'], level = k => ORDER.indexOf(FLOOR[k] || '1'); let riding = false, land = () => {};
// where a floor is seen best. The lift stops a little before that point, and the scene glides on while the doors open
const place = (k, early) => k === 0 ? 0 : marks[k].top + (marks[k].end - marks[k].top) * (k === 1 || k === 8 ? 0 : early ? .1 : .35);
const hold = e => { if (e.type !== 'keydown' || /^(Arrow|Page|Home|End| )/.test(e.key)) e.preventDefault(); }, HOLD = ['wheel', 'touchmove', 'keydown'];
let still = 0; const pin = () => { if (Math.abs(scrollY - still) > 1.5) scrollTo({ top: still, behavior: 'instant' }); };
function stand(k) { root.style.overflow = 'hidden'; if (k) root.classList.add('riding'); measure(); still = place(k, true); scrollTo({ top: still, behavior: 'instant' }); land(); addEventListener('scroll', pin); }
const letIn = () => HOLD.forEach(t => addEventListener(t, hold, { passive: false })), letOut = () => { HOLD.forEach(t => removeEventListener(t, hold)); removeEventListener('scroll', pin); root.style.overflow = ''; root.classList.remove('riding'); };
async function arrive(k) { removeEventListener('scroll', pin); root.style.overflow = ''; root.classList.remove('riding'); if (k > 1 && k < 8) go(place(k), .9); await open(letOut); }
async function liftUp(from, k) {
  if (riding) return; riding = true; glide++; const floors = ORDER.slice(level(k), level(from) + 1).reverse(); letIn();
  try {
    // behind closed doors the page goes to the floor at once. The doors wait until its scene is ready
    await shut(floors[0]); stand(k); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    await Promise.all([travel(floors), film?.live && Promise.race([film.load(REEL[k]), wait(6000)])]); await arrive(k);
  } finally { letOut(); clear(); riding = false; }
}
// coming from Our work or Brands: the doors are closed already, and open when the scene is ready
async function comeIn() {
  const k = Math.max(0, sections.findIndex(s => s.id === location.hash.slice(1))), up = ORDER.slice(level(k)).reverse(); riding = true; letIn(); stand(k); const late = performance.now() + 7000;
  try { await travel(up); while (!root.classList.contains('ready') && performance.now() < late) await travel(up.slice(-1)); land(); await arrive(k); } finally { letOut(); clear(); riding = false; }
}
// Our work and Brands are pages of their own
pagesByLift($$('a[href^="services/"], a[href="work/"], a[href="brands/"], a[href="about/"], a[href="contact/"], a[href="privacy/"]'), () => FLOOR[position(scrollY).i] || '1', () => { if (riding) return false; close(); glide++; return riding = true; });
addEventListener('pageshow', e => { if (e.persisted) riding = false; });
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'), k = a ? sections.findIndex(s => s.id === a.hash.slice(1)) : -1; if (k < 0) return;
  e.preventDefault(); close(); if (riding) return; measure(); history.replaceState(null, '', a.hash);
  // where is the visitor now? Between two floors it is the one the display shows. A higher floor: by lift. A lower one, or the same: the page scrolls there
  const { i, travel: between } = position(scrollY), here = between > .3 ? i + 1 : i;
  if (k < here && !calm) liftUp(here, k); else go(place(k), a.closest('.panel') ? 5.5 : 3.4);
  // when the link was used by keyboard, the next Tab goes on from the top, or in the form
  if (k === 0 && !e.detail) $('.mark').focus({ preventScroll: true }); if (k === 8) $('#f0 input:checked').focus({ preventScroll: true });
});
stages.forEach((li, k) => li.addEventListener('click', () => { measure(); go(marks[1].top + (marks[1].end - marks[1].top) * (k + .55) / 5); }));
let farewell = 0; setupForm($('#quote'), () => { farewell = 1; }, 'api/enquiry');
$$('[data-ask]').forEach(a => a.addEventListener('click', () => { $('#product').value = a.dataset.ask; }));

/* ---------- start ---------- */
measure(); document.fonts?.ready.then(measure);
let film = null; if (root.classList.contains('arriving')) comeIn();
try { film = createFilm($('#film'), old ? 'film' : 'models'); } catch (err) { console.warn('Showing still pictures instead of the film.', err); }

if (!film) {
  root.classList.add('still', 'ready'); const f = () => paint(position(scrollY), 0); addEventListener('scroll', f, { passive: true }); addEventListener('resize', () => { measure(); f(); }); f();
} else {
  let ratio = Math.min(devicePixelRatio || 1, 2);
  async function ride() { // the live scenes: the one on screen first, then its neighbours. The floor display counts while it waits
    root.dataset.film = 'loading'; const count = ['G', '1', '2', '3', '4', '5', '6', 'R'], here = position(scrollY).i; let n = 0; now.textContent = count[0]; const tick = setInterval(() => { if (n < 6) now.textContent = count[++n]; }, 170);
    await film.load(REEL[here]); clearInterval(tick); if (!film.has(REEL[here])) { root.classList.add('still'); }
    root.dataset.film = 'playing'; start = performance.now(); shown = -1; root.classList.add('ready');
    for (const s of [...REEL.slice(here + 1), ...REEL.slice(0, here).reverse()]) await film.load(s); root.dataset.film = 'complete'; for (const s of ['steel', 'bronze']) new Image().src = `images/${s}.webp`;
  }
  async function reel() {
    if (film.live) return ride();
    root.dataset.film = 'loading'; const count = ['G', '1', '2', '3', '4', '5', '6', 'R']; let got = 0;
    const here = position(scrollY).i, first = here === 0 || here === 8 ? [REEL[here], { to: OPEN }] : [REEL[here], {}];
    const total = (first[1].to ?? SHOTS[first[0]] - 1) + 1; await film.load(first[0], { ...first[1], lanes: 8, onFrame: () => { now.textContent = count[Math.min(7, Math.floor(++got / total * 8))]; } });
    root.dataset.film = 'playing'; start = performance.now(); shown = -1; root.classList.add('ready');
    const order = [...new Set([...REEL.slice(here), ...REEL])]; for (const s of order) await film.load(s, { lanes: 6 }); root.dataset.film = 'complete';
  }
  const size = () => { const w = root.clientWidth, h = $('#film').clientHeight; if (film.resize(w, h, ratio)) reel(); measure(); };
  const PULL = 16; let start = 0, y = scrollY, last = performance.now(), dir = 0, closeUp = 0, vel = 0, slow = 0, seen = 0, poor = 0, lastW = 0, lastH = 0; const leads = new Map(), look = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
  // on phones the address bar comes and goes: that small change of height is not a new size
  const SLACK = matchMedia('(pointer: coarse)').matches ? 140 : 0;
  size(); lastW = innerWidth; lastH = innerHeight; addEventListener('resize', () => { if (innerWidth !== lastW || Math.abs(innerHeight - lastH) > SLACK) { lastW = innerWidth; lastH = innerHeight; size(); } });
  if (matchMedia('(pointer: fine)').matches && !calm) addEventListener('pointermove', e => { aim.x = e.clientX / innerWidth * 2 - 1; aim.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  reel();

  // Slow device: draw a slightly softer picture, but keep it only if it really is faster. A browser that is held at 30 pictures a second to save power would gain nothing from it
  const SOFT = [1, .85, .72, .61, .52]; let soft = 0, trial = null, settled = false;
  const watch = ms => {
    if (settled) return;
    if (trial) { if (ms < trial.ms * .9) trial = null; else if (soft - trial.soft < 2 && soft < SOFT.length - 1) film.soften(SOFT[++soft]); else { soft = trial.soft; settled = true; film.soften(SOFT[soft]); } return; }
    poor = ms > 20.5 ? poor + 1 : 0; if (poor >= 3 && soft < SOFT.length - 1) { poor = 0; trial = { ms, soft }; film.soften(SOFT[++soft]); }
  };

  land = () => { y = scrollY; vel = 0; dir = 0; if (start) start = performance.now() + 400; }; // the opening of the first scene plays again when the doors open

  const frame = t => {
    const raw = t - last, dt = Math.min(.05, raw / 1000); last = t; 
    // the film follows the scroll like a weight on a soft spring: it speeds up and slows down, and never jumps with the wheel
    if (calm) { y = scrollY; vel = 0; } else { const gap = y - scrollY, k = (vel + PULL * gap) * dt, e = Math.exp(-PULL * dt); vel = (vel - PULL * k) * e; y = scrollY + (gap + k) * e; if (Math.abs(scrollY - y) < .2 && Math.abs(vel) < 4) { y = scrollY; vel = 0; } }
    const v = vel; dir += (clamp(v / 300, -1, 1) - dir) * .2; look.x += (aim.x - look.x) * .05; look.y += (aim.y - look.y) * .05;
    const pos = position(y), { i } = pos, travel = calm ? Math.round(pos.travel) : ease(pos.travel), s = t / 1000;
    const resting = Math.abs(v) < 6 && !(travel > 0 && travel < 1);
    // when scrolling stops, glide on to the next whole frame, where the larger picture waits. Once it moves again, this small lead melts away without ever turning the film back
    const settle = film.live ? (shot, f, n) => clamp(f, 0, n) : (shot, f, n) => {
      const q = leads.get(shot) || leads.set(shot, { f, lead: 0, to: null }).get(shot), step = Math.abs(f - q.f); q.f = f;
      if (resting) { if (q.to === null) { const x = f + q.lead, near = Math.round(x); q.to = clamp(Math.abs(x - near) < .2 ? near : dir < 0 ? Math.floor(x) : Math.ceil(x), 0, n); } const gap = q.to - f - q.lead; q.lead = Math.abs(gap) < .003 ? q.to - f : q.lead + gap * (1 - Math.exp(-3.2 * dt)); }
      else { q.to = null; q.lead -= Math.sign(q.lead) * Math.min(Math.abs(q.lead), step * .5); }
      return clamp(f + q.lead, 0, n);
    };
    const at = (k, hold, into, out) => {
      const n = SHOTS[REEL[k]] - 1, u = calm ? 0 : playhead(k, hold, into, out);
      if (k === 0) { const intro = start ? ease(clamp((t - start - 150) / 1900)) * OPEN : 0; return { shot: 'doors', frame: calm ? OPEN : intro < OPEN ? lerp(intro, n, ease(clamp(u * 1.9 - .55))) : settle('doors', lerp(OPEN, n, ease(clamp(u * 1.9 - .55))), n) }; }
      if (k === 8) { closeUp += ((farewell ? 0 : into) - closeUp) * (1 - Math.exp(-2.2 * dt)); return { shot: 'ground', frame: OPEN * (1 - ease(clamp(closeUp))) }; }
      return { shot: REEL[k], frame: calm ? (film.live ? n * .5 : Math.round(n / 2)) : settle(REEL[k], u * n, n) };
    };
    const a = at(i, pos.hold, 1, pos.travel), b = travel > 0 && i < 8 ? at(i + 1, 0, pos.travel, 0) : null;
    const up = v < 0, k = up ? i - 1 : i + 1, next = b || !REEL[k] ? null : { shot: REEL[k], frame: up ? SHOTS[REEL[k]] - 1 : k === 8 ? OPEN : 0 };
    // how fast the floors slide past, in points a second: that much a moving picture blurs
    const gap = b ? Math.max(1, marks[i + 1].top - marks[i].end) : 1, slide = b ? 6 * pos.travel * (1 - pos.travel) * Math.abs(v) / gap * (1 + film.SLAB) * $('#film').clientHeight : 0;
    const r = film.draw({ a, b, next, travel, speed: film.live ? Math.min(vh * .12, slide * .01) : travel > 0 && travel < 1 ? Math.abs(v) * .035 : 0, time: s, dt, look, dir: v < 0 ? -1 : 1, calm, idle: !b && Math.abs(v) < 6 });
    paint(pos, dir); label(a.frame, r, i === 1 && !travel && !film.tall && a.frame > 11 && a.frame < 22.5);
    if (travel > 0 && travel < 1 && FLOOR[i + 1]) { const h = $('#film').clientHeight, c = h - travel * h * (1 + film.SLAB) + h * film.SLAB / 2; slabNo.textContent = FLOOR[i + 1]; slabNo.style.transform = `translateY(${c.toFixed(1)}px) translateY(-50%)`; slabNo.hidden = false; } else slabNo.hidden = true;
    // on slower devices, soften the picture before dropping frames
    if (raw < 200) { slow += raw; if (++seen === 60) { if (film.live) watch(slow / 60); else if (slow / 60 > 20.5 && ratio > .7) { ratio *= .8; film.resize(root.clientWidth, $('#film').clientHeight, ratio); } slow = seen = 0; } }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__film = { film, stats: film.stats, get ratio() { return ratio; }, get y() { return y; } };
}
