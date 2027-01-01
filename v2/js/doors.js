// The lift that carries visitors up to a higher floor, and between pages: the doors close, the display counts, the doors open.
// The page only needs the .ride block. A page that is reached by lift starts with the class "arriving": its doors stand closed until open() is called
const $ = s => document.querySelector(s), root = document.documentElement, ride = $('.ride'), count = $('.count'), ASIDE = 104;
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = ms => new Promise(r => setTimeout(r, ms));
let running = [];
const move = (s, frames, o) => running.push(ride.querySelector(s).animate(frames, { fill: 'both', ...o })), slide = (from, to, o) => [['.leaf.l', -1], ['.leaf.r', 1]].forEach(([s, d]) => move(s, { transform: [`translateX(${from * d}%)`, `translateX(${to * d}%)`] }, o));

// a floor, or the name of a page
export const show = text => { count.textContent = text; count.parentNode.classList.toggle('word', text.length > 1); };
export async function shut(text) {
  show(text); ride.classList.add('on');
  slide(ASIDE, 0, { duration: 300, easing: 'cubic-bezier(.5, 0, .2, 1)' }); move('.lintel', { transform: ['translateY(-140%)', 'none'] }, { duration: 260, delay: 30, easing: 'cubic-bezier(.3, 0, .15, 1)' }); await wait(310);
}
// the lights of the floors run over the doors, slowly, faster, slowly
export async function travel(floors) {
  const n = Math.max(2, Math.round(floors.length * .6)), T = 120 + floors.length * 38, ends = ['translateY(-75vh)', 'translateY(105vh)'];
  const pass = Array.from({ length: n }, (_, i) => [i / n, (i + 1) / n]).flatMap(([a, b]) => [{ transform: ends[0], offset: a }, { transform: ends[1], offset: b }]), o = { duration: T, easing: 'cubic-bezier(.4, 0, .5, 1)' };
  move('.passing', pass, o); move('.gap i', pass, o); move('.gap', { opacity: [0, 1, 1, 0], offset: [0, .1, .9, 1] }, { duration: T }); for (const f of floors) { show(f); await wait(T / floors.length); }
}
// opened: called when the way is free, a little before the doors have gone
export async function open(opened = () => {}) {
  ride.classList.add('on'); slide(0, ASIDE, { duration: 420, easing: 'cubic-bezier(.45, 0, .15, 1)' }); move('.lintel', { transform: ['none', 'translateY(-140%)'] }, { duration: 300, delay: 50, easing: 'cubic-bezier(.6, 0, .3, 1)' });
  if (root.classList.contains('arriving')) root.classList.replace('arriving', 'arrived'); await wait(220); opened(); await wait(220); clear();
}
export function clear() { ride.classList.remove('on'); running.forEach(a => a.cancel()); running = []; root.classList.remove('arriving'); }

// to another page: the doors close here and open there
const NAMES = [[/\/work\/$/, 'Our work'], [/\/brands\/$/, 'Brands'], [/\/services\//, 'Services'], [/\/about\/$/, 'About us'], [/\/privacy\/$/, 'Privacy'], [/\/contact\/$/, 'Contact us']]; let leaving = false;
// the next page is fetched as soon as the pointer or finger is on its link, so it is there when the doors have closed. Online a page stays fresh for ten seconds (cloudflare/build.mjs)
const warmed = new Map(), warm = href => { const key = href.split('#')[0], old = warmed.get(key); if (old && Date.now() - old.at < 8000) return old.done; const done = fetch(key).then(r => r.text()).catch(() => {}); warmed.set(key, { at: Date.now(), done }); return done; };
export function pagesByLift(links, here, free = () => true) {
  links.forEach(a => { for (const k of ['pointerenter', 'touchstart', 'focus']) a.addEventListener(k, () => { if (new URL(a.href).pathname !== location.pathname) warm(a.href); }, { passive: true }); });
  links.forEach(a => a.addEventListener('click', async e => {
    const to = new URL(a.href); if (to.pathname === location.pathname) { e.preventDefault(); return scrollTo({ top: 0, behavior: calm ? 'instant' : 'smooth' }); }
    if (calm || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); if (leaving || !free()) return; leaving = true;
    const next = Promise.race([warm(a.href), wait(1500)]); await shut(here()); show(NAMES.find(([p]) => p.test(to.pathname))?.[1] || 'G'); try { sessionStorage.setItem('doors', '1'); } catch {} await next; location.href = a.href;
  }));
  // coming back with the browser's Back button, the doors stand open again
  addEventListener('pageshow', e => { if (e.persisted) { leaving = false; clear(); } });
}
// on phones and narrow windows the pages are behind the menu button in the header
function setupMenu() {
  const list = $('.pages'), b = $('.menu'), to = on => { list.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on)); };
  b.addEventListener('click', () => to(!list.classList.contains('open'))); document.addEventListener('click', e => { if (!e.target.closest('.menu') && (!e.target.closest('.pages') || e.target.closest('a'))) to(false); }); addEventListener('keydown', e => { if (e.key === 'Escape' && list.classList.contains('open')) { to(false); b.focus(); } });
}
// on phones the panel is one bar at the bottom that opens the list of floors
export function setupPanel() {
  setupMenu();
  const panel = $('.panel'), display = $('.display'), close = () => { panel.classList.remove('open'); display.setAttribute('aria-expanded', 'false'); };
  display.addEventListener('click', () => display.setAttribute('aria-expanded', String(panel.classList.toggle('open')))); document.addEventListener('click', e => { if (!e.target.closest('.panel')) close(); }); addEventListener('keydown', e => { if (e.key === 'Escape' && panel.classList.contains('open')) { close(); display.focus(); } }); return close;
}
