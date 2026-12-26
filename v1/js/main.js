import { createFilm, SHOTS } from './film.js';
import { setupForm } from '../../shared/enquiry.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const sections = $$('.stop'), stages = $$('.stages li'), places = $$('.places li'), links = $$('#floors a'), panel = $('.panel'), display = $('.display'), now = $('#floor-now'), slabNo = $('.slab-no');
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
const NAMES = { operator: ['Door drive', 1], roof: ['Cabin roof', 1], panel: ['Control panel', 1], doors: ['Doors', -1], floor: ['Platform', -1], sling: ['Car frame', -1] };
let anchors = null; const tags = Object.entries(NAMES).map(([k, [label, side]]) => { const e = document.createElement('span'); e.className = 'tag' + (side < 0 ? ' left' : ''); const b = document.createElement('b'); b.textContent = label; e.append(b); $('.tags').append(e); return { k, e, b, side }; });
fetch('film/parts.json').then(r => r.json()).then(j => { anchors = j; }).catch(() => {});
function label(frame, r, on) {
  $('.tags').classList.toggle('on', on && !!anchors); if (!on || !anchors) return;
  const f = clamp(frame, 0, anchors.length - 1), a0 = anchors[Math.floor(f)], a1 = anchors[Math.ceil(f)]; if (!a0 || !a1) return; const a = {}; for (const k in NAMES) a[k] = a0[k].map((v, i) => lerp(v, a1[k][i], f % 1));
  const edge = $('.panel ol').getBoundingClientRect().left - 14, spots = tags.map(q => ({ ...q, x: r[0] + a[q.k][0] * r[2], y: r[1] + a[q.k][1] * r[3], dy: 0, w: q.b.offsetWidth }));
  // names that would sit on top of each other move apart, and lines get shorter before a name reaches the floor buttons
  for (const side of [1, -1]) { const q = spots.filter(p => p.side === side).sort((m, n) => m.y - n.y); for (let i = 1; i < q.length; i++) { const need = 26 - (q[i].y + q[i].dy - q[i - 1].y - q[i - 1].dy); if (need > 0) { q[i - 1].dy -= need / 2; q[i].dy += need / 2; } } }
  spots.forEach(({ e, side, x, y, dy, w }) => { const len = side > 0 ? clamp(edge - x - w - 16, 8, 58) : 58; e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; e.style.setProperty('--len', len.toFixed(1) + 'px'); e.style.setProperty('--dy', dy.toFixed(1) + 'px'); e.style.setProperty('--line', Math.hypot(len, dy).toFixed(1) + 'px'); e.style.setProperty('--turn', (Math.atan2(dy, len) * side).toFixed(3) + 'rad'); });
}

/* ---------- interface ---------- */
let shown = -1;
function paint({ i, travel, hold }, dir) {
  const at = travel > .3 ? i + 1 : i; panel.dataset.dir = Math.abs(dir) > .2 ? (dir > 0 ? 'down' : 'up') : '';
  if (i === 1) { const s = Math.min(4, Math.floor(hold * 5)); stages.forEach((li, k) => li.classList.toggle('on', k === s)); }
  if (i === 7) { const s = Math.min(6, Math.floor(hold * 7)); places.forEach((li, k) => { li.classList.toggle('on', k === s); li.classList.toggle('past', k < s); }); }
  if (at === shown) return; shown = at;
  sections.forEach((s, k) => { s.classList.toggle('here', k === at); s.classList.toggle('past', k < at); });
  if (root.dataset.film !== 'loading') now.textContent = FLOOR[at] || '↓';
  links.forEach(a => { const on = +a.dataset.stop === (at === 7 ? 8 : at); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); if (on) $('#floor-name').textContent = at === 7 ? 'All seven Emirates' : $('span', a).textContent; });
}
const close = () => { panel.classList.remove('open'); display.setAttribute('aria-expanded', 'false'); };
display.addEventListener('click', () => display.setAttribute('aria-expanded', String(panel.classList.toggle('open'))));
const go = y => scrollTo({ top: y, behavior: calm ? 'auto' : 'smooth' });
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'); if (!a) { if (!e.target.closest('.panel')) close(); return; }
  const k = sections.findIndex(s => s.id === a.hash.slice(1)); if (k < 0) return;
  e.preventDefault(); measure(); go(k === 0 ? 0 : marks[k].top + (marks[k].end - marks[k].top) * (k === 1 || k === 8 ? 0 : .35)); history.replaceState(null, '', a.hash); close();
  if (k === 8) $('#f0 input:checked').focus({ preventScroll: true });
});
stages.forEach((li, k) => li.addEventListener('click', () => { measure(); go(marks[1].top + (marks[1].end - marks[1].top) * (k + .55) / 5); }));
let farewell = 0; setupForm($('#quote'), () => { farewell = 1; });
$$('[data-ask]').forEach(a => a.addEventListener('click', () => { $('#product').value = a.dataset.ask; }));

/* ---------- start ---------- */
measure(); document.fonts?.ready.then(measure);
let film = null;
try { film = createFilm($('#film'), 'film'); } catch (err) { console.warn('Showing still pictures instead of the film.', err); }

if (!film) {
  root.classList.add('still', 'ready'); const f = () => paint(position(scrollY), 0); addEventListener('scroll', f, { passive: true }); addEventListener('resize', () => { measure(); f(); }); f();
} else {
  let ratio = Math.min(devicePixelRatio || 1, 2);
  async function reel() {
    root.dataset.film = 'loading'; const count = ['G', '1', '2', '3', '4', '5', '6', 'R']; let got = 0;
    const here = position(scrollY).i, first = here === 0 || here === 8 ? [REEL[here], { to: OPEN }] : [REEL[here], {}];
    const total = (first[1].to ?? SHOTS[first[0]] - 1) + 1; await film.load(first[0], { ...first[1], lanes: 8, onFrame: () => { now.textContent = count[Math.min(7, Math.floor(++got / total * 8))]; } });
    root.dataset.film = 'playing'; start = performance.now(); shown = -1; root.classList.add('ready');
    const order = [...new Set([...REEL.slice(here), ...REEL])]; for (const s of order) await film.load(s, { lanes: 6 }); root.dataset.film = 'complete';
  }
  const size = () => { const w = root.clientWidth, h = $('#film').clientHeight; if (film.resize(w, h, ratio)) reel(); measure(); };
  const PULL = 9; let start = 0, y = scrollY, last = performance.now(), dir = 0, closeUp = 0, vel = 0, slow = 0, seen = 0, lastW = 0, lastH = 0; const leads = new Map(), look = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
  size(); lastW = innerWidth; lastH = innerHeight; addEventListener('resize', () => { if (innerWidth !== lastW || Math.abs(innerHeight - lastH) > 140) { lastW = innerWidth; lastH = innerHeight; size(); } });
  if (matchMedia('(pointer: fine)').matches && !calm) addEventListener('pointermove', e => { aim.x = e.clientX / innerWidth * 2 - 1; aim.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  reel();

  const frame = t => {
    const raw = t - last, dt = Math.min(.05, raw / 1000); last = t; 
    // the film follows the scroll like a weight on a soft spring: it speeds up and slows down, and never jumps with the wheel
    if (calm) { y = scrollY; vel = 0; } else { const gap = y - scrollY, k = (vel + PULL * gap) * dt, e = Math.exp(-PULL * dt); vel = (vel - PULL * k) * e; y = scrollY + (gap + k) * e; if (Math.abs(scrollY - y) < .2 && Math.abs(vel) < 4) { y = scrollY; vel = 0; } }
    const v = vel; dir += (clamp(v / 300, -1, 1) - dir) * .2; look.x += (aim.x - look.x) * .05; look.y += (aim.y - look.y) * .05;
    const pos = position(y), { i } = pos, travel = calm ? Math.round(pos.travel) : ease(pos.travel), s = t / 1000;
    const resting = Math.abs(v) < 6 && !(travel > 0 && travel < 1);
    // when scrolling stops, glide on to the next whole frame, where the larger picture waits. Once it moves again, this small lead melts away without ever turning the film back
    const settle = (shot, f, n) => {
      const q = leads.get(shot) || leads.set(shot, { f, lead: 0, to: null }).get(shot), step = Math.abs(f - q.f); q.f = f;
      if (resting) { if (q.to === null) { const x = f + q.lead, near = Math.round(x); q.to = clamp(Math.abs(x - near) < .2 ? near : dir < 0 ? Math.floor(x) : Math.ceil(x), 0, n); } const gap = q.to - f - q.lead; q.lead = Math.abs(gap) < .003 ? q.to - f : q.lead + gap * (1 - Math.exp(-3.2 * dt)); }
      else { q.to = null; q.lead -= Math.sign(q.lead) * Math.min(Math.abs(q.lead), step * .5); }
      return clamp(f + q.lead, 0, n);
    };
    const at = (k, hold, into, out) => {
      const n = SHOTS[REEL[k]] - 1, u = calm ? 0 : playhead(k, hold, into, out);
      if (k === 0) { const intro = start ? ease(clamp((t - start - 350) / 2900)) * OPEN : 0; return { shot: 'doors', frame: calm ? OPEN : intro < OPEN ? lerp(intro, n, ease(clamp(u * 1.9 - .55))) : settle('doors', lerp(OPEN, n, ease(clamp(u * 1.9 - .55))), n) }; }
      if (k === 8) { closeUp += ((farewell ? 0 : into) - closeUp) * (1 - Math.exp(-2.2 * dt)); return { shot: 'ground', frame: OPEN * (1 - ease(clamp(closeUp))) }; }
      return { shot: REEL[k], frame: calm ? Math.round(n / 2) : settle(REEL[k], u * n, n) };
    };
    const a = at(i, pos.hold, 1, pos.travel), b = travel > 0 && i < 8 ? at(i + 1, 0, pos.travel, 0) : null;
    const up = v < 0, k = up ? i - 1 : i + 1, next = b || !REEL[k] ? null : { shot: REEL[k], frame: up ? SHOTS[REEL[k]] - 1 : k === 8 ? OPEN : 0 };
    const r = film.draw({ a, b, next, travel, speed: travel > 0 && travel < 1 ? Math.abs(v) * .035 : 0, time: s, dt, look, dir: v < 0 ? -1 : 1, calm, idle: !b && Math.abs(v) < 6 });
    paint(pos, dir); label(a.frame, r, i === 1 && !travel && !film.tall && a.frame > 11 && a.frame < 22.5);
    if (travel > 0 && travel < 1 && FLOOR[i + 1]) { const h = $('#film').clientHeight, c = h - travel * h * (1 + film.SLAB) + h * film.SLAB / 2; slabNo.textContent = FLOOR[i + 1]; slabNo.style.transform = `translateY(${c.toFixed(1)}px) translateY(-50%)`; slabNo.hidden = false; } else slabNo.hidden = true;
    // on slower devices, soften the picture before dropping frames
    if (raw < 200) { slow += raw; if (++seen === 60) { if (slow / 60 > 20.5 && ratio > .7) { ratio *= .8; film.resize(root.clientWidth, $('#film').clientHeight, ratio); } slow = seen = 0; } }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__film = { stats: film.stats, get ratio() { return ratio; }, get y() { return y; } };
}
