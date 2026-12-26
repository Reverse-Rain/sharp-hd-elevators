// Test page: the "How we work" part of v2, drawn live. The switch at the top shows the film version of the same moment.
import { createLift } from './lift.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, section = $('#f6'), stages = $$('.stages li'), note = $('#note'), live = $('#live'), old = $('#old');
$$('h2').forEach(t => { const words = t.textContent.trim().split(/\s+/); t.setAttribute('aria-label', words.join(' ')); t.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true"><i style="--i:${i}">${w}</i></span>`).join(' '); });
let top = 0, span = 1; const measure = () => { const r = section.getBoundingClientRect(); top = r.top + scrollY; span = Math.max(1, r.height - innerHeight); }, KEYS = [0, .16, .41, .6, .795, 1];
const moment = y => { const h = clamp((y - top) / span) * 5, s = Math.min(4, Math.floor(h)); return { s, t: lerp(KEYS[s], KEYS[s + 1], h - s) }; }; // the same pace as v2
stages.forEach((li, k) => li.addEventListener('click', () => { measure(); scrollTo({ top: top + span * (k + .55) / 5, behavior: calm ? 'auto' : 'smooth' }); }));

/* names on the parts, while the lift stands open */
const NAMES = { operator: ['Door drive', 1, [.75, -.92, 2.37]], roof: ['Cabin roof', 1, [.86, -.8, 2.42]], panel: ['Control panel', 1, [.84, -.45, 1.7]], doorL: ['Doors', -1, [-.27, 0, 1.5]], floor: ['Platform', -1, [-.86, -.8, -.05]], sling: ['Car frame', -1, [-1.14, 0, 2.7]] };
const tags = Object.entries(NAMES).map(([part, [label, side, at]]) => { const e = document.createElement('span'); e.className = 'tag' + (side < 0 ? ' left' : ''); const b = document.createElement('b'); b.textContent = label; e.append(b); $('.tags').append(e); return { part, at, e, b, side }; });
function label(lift, on) {
  $('.tags').classList.toggle('on', on); if (!on) return; const edge = innerWidth - 30, spots = tags.map(q => { const [x, y] = lift.where(q.part, q.at); return { ...q, x, y, dy: 0, w: q.b.offsetWidth }; });
  for (const side of [1, -1]) { const q = spots.filter(p => p.side === side).sort((m, n) => m.y - n.y); for (let i = 1; i < q.length; i++) { const need = 26 - (q[i].y + q[i].dy - q[i - 1].y - q[i - 1].dy); if (need > 0) { q[i - 1].dy -= need / 2; q[i].dy += need / 2; } } }
  spots.forEach(({ e, side, x, y, dy, w }) => { const len = side > 0 ? clamp(edge - x - w - 16, 8, 58) : 58; e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; e.style.setProperty('--len', len.toFixed(1) + 'px'); e.style.setProperty('--dy', dy.toFixed(1) + 'px'); e.style.setProperty('--line', Math.hypot(len, dy).toFixed(1) + 'px'); e.style.setProperty('--turn', (Math.atan2(dy, len) * side).toFixed(3) + 'rad'); });
}

/* the film version, fetched only when asked for */
let film = null, showing = 'live';
async function show(what) {
  showing = what; $('#b-live').setAttribute('aria-pressed', what === 'live'); $('#b-old').setAttribute('aria-pressed', what === 'old');
  if (what === 'old' && !film) { note.textContent = 'Loading the film'; const { createFilm } = await import('../v2/js/film.js'); film = createFilm(old, '../v2/film'); size(); await film.load('parts', { lanes: 6 }); note.textContent = ''; }
  live.classList.toggle('off', showing !== 'live'); old.classList.toggle('off', showing !== 'old');
}
$('#b-live').addEventListener('click', () => show('live')); $('#b-old').addEventListener('click', () => show('old'));

let lift = null, share = 0; const ratio = () => Math.min(devicePixelRatio || 1, 2);
const LINES = 1240; // picture lines drawn at most: with four samples a dot this looks sharp on a double density screen too
function size() { const w = root.clientWidth, h = live.clientHeight; share ||= Math.min(1, LINES / (h * ratio())); lift?.size(w, h, ratio(), share); film?.resize(w, h, ratio()); measure(); }
measure(); document.fonts?.ready.then(measure);
try {
  lift = await createLift(live); size(); lift.warm(); note.textContent = ''; section.classList.add('here'); root.classList.add('ready');
  const PULL = 9, look = { x: 0, y: 0 }, aim = { x: 0, y: 0 }; let y = scrollY, vel = 0, last = performance.now(), lastW = innerWidth, lastH = innerHeight, slow = 0, seen = 0, poor = 0; const log = [];
  addEventListener('resize', () => { if (innerWidth !== lastW || Math.abs(innerHeight - lastH) > 140) { lastW = innerWidth; lastH = innerHeight; share = 0; size(); } });
  if (matchMedia('(pointer: fine)').matches && !calm) addEventListener('pointermove', e => { aim.x = e.clientX / innerWidth * 2 - 1; aim.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
  const frame = now => {
    const raw = now - last, dt = Math.min(.05, raw / 1000); last = now;
    // the picture follows the scroll like a weight on a soft spring, as in v2
    if (calm) { y = scrollY; vel = 0; } else { const gap = y - scrollY, k = (vel + PULL * gap) * dt, e = Math.exp(-PULL * dt); vel = (vel - PULL * k) * e; y = scrollY + (gap + k) * e; if (Math.abs(scrollY - y) < .2 && Math.abs(vel) < 4) { y = scrollY; vel = 0; } }
    look.x += (aim.x - look.x) * .05; look.y += (aim.y - look.y) * .05; const { s, t } = moment(y), began = performance.now();
    if (showing === 'live') lift.draw({ t, time: now / 1000, look, sharp: .22 }); else if (film) film.draw({ a: { shot: 'parts', frame: t * 53 }, b: null, next: null, travel: 0, speed: 0, time: now / 1000, dt, look, dir: vel < 0 ? -1 : 1, calm, idle: Math.abs(vel) < 6 });
    label(lift, showing === 'live' && t > .22 && t < .43 && innerWidth > innerHeight); stages.forEach((li, k) => li.classList.toggle('on', k === s));
    log.push([raw, performance.now() - began, t]); if (log.length > 4000) log.shift();
    // a slower device draws fewer dots, but only after three slow seconds in a row
    if (raw < 200) { slow += raw; if (++seen === 60) { poor = slow / 60 > 20.5 ? poor + 1 : 0; if (poor >= 3 && share > .5) { share *= .85; poor = 0; size(); } slow = seen = 0; } }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame); window.__live = { lift, log, get share() { return share; }, set share(v) { share = v; size(); }, get y() { return y; } };
} catch (e) { console.error(e); section.classList.add('here'); root.classList.add('ready'); note.textContent = 'This browser cannot draw the live 3D version.'; }
