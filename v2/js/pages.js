import { CONTACT } from '../../shared/enquiry.js';
import { wait, open, pagesByLift, setupPanel } from './doors.js';
import { preview, previewContent } from './preview.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const make = (tag, more = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(more)) if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); e.append(...inside.filter(Boolean)); return e; };

/* ---------- the lift to every floor and page ---------- */
const shutList = setupPanel(); pagesByLift($$('a[href^="../"], .panel a, .go a'), () => $('#floor-name').textContent, () => { shutList(); return true; });

/* ---------- the projects and brands the client has put in through the portal ---------- */
const root = new URL('../', location.href), file = p => new URL(p, root).href, sample = x => x.sample && make('span', { class: 'sample' }, 'Sample');
const tried = preview && await previewContent().catch(() => null), { projects: works = [], brands = [] } = tried || await fetch(new URL('data/content.json', root)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
const photo = (p, first) => make('a', { class: 'photo', href: file(p.photo) }, make('img', { src: file(p.photo), alt: `${p.lift}, ${p.name}, ${p.emirate}`, style: `object-position: ${p.focus[0]}% ${p.focus[1]}%`, loading: first ? undefined : 'lazy', fetchpriority: first ? 'high' : undefined }), !first && sample(p));
const about = p => make('div', { class: 'about' }, make('h2', {}, p.name), make('p', {}, p.lift), make('p', {}, p.emirate + (p.year ? `, ${p.year}` : p.sample ? ', year' : '')));
const opening = $('.opening'), logos = $('.logos');
if (opening) {
  const [first, ...rest] = works; if (first) { opening.prepend(photo(first, true)); opening.append(make('div', { class: 'caption' }, sample(first), about(first))); } else opening.classList.remove('project');
  $('.projects').append(...rest.map(p => make('li', { class: 'project' }, photo(p), about(p)))); if (!rest.length) $('.projects').hidden = true;
}
if (logos) { logos.append(...brands.map((b, n) => make('li', { style: `--i: ${n}`, class: b.colour ? 'own' : undefined }, make('img', { src: file(b.logo), alt: b.name }), sample(b)))); if (!brands.length) logos.replaceWith(make('p', { class: 'lead' }, 'Contact us for the list of brands we supply.')); }
if (tried) $('.foot').prepend(make('p', { class: 'tried' }, 'Test version: this page shows your own changes. Other visitors do not see them.'));
const projects = $$('.project');
// reached by lift: the doors open once the first picture is there
if (document.documentElement.classList.contains('arriving')) Promise.race([Promise.all([wait(350), $('.opening .photo img, .logos img')?.decode().catch(() => {})]), wait(3000)]).then(() => open()); else for (const s of ['steel', 'bronze']) new Image().src = new URL(`images/${s}.webp`, root).href;

// photos open as they come into view
const eye = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); eye.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
$$('.projects .project').forEach(p => eye.observe(p));

// below the opening the header stands on solid dark
new IntersectionObserver(([e]) => document.body.classList.toggle('below', !e.isIntersecting), { rootMargin: '-110px 0px 0px 0px' }).observe($('.opening, .makes .title'));

const line = $('#contact-line'), add = (href, text) => { const a = document.createElement('a'); a.href = href; a.textContent = text; line.append(a); };
if (CONTACT.phone) add('tel:' + CONTACT.phone.replace(/[^+\d]/g, ''), CONTACT.phone); if (CONTACT.email) add('mailto:' + CONTACT.email, CONTACT.email);

// a photo opens over the whole screen. Without this script the link simply opens the picture
const viewer = $('.viewer'); if (viewer) {
  const big = $('img', viewer); let at = 0;
  function show(n) { at = (n + projects.length) % projects.length; const p = projects[at], small = $('.photo img', p); big.src = $('.photo', p).href; big.alt = small.alt; $('.about', viewer).replaceChildren(...[...$('.about', p).children].map(c => c.cloneNode(true))); }
  projects.forEach((p, n) => $('.photo', p).addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); show(n); viewer.showModal(); document.documentElement.style.overflow = 'hidden'; }));
  viewer.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.step) show(at + +b.dataset.step); else if (b || e.target === big) viewer.close(); });
  viewer.addEventListener('keydown', e => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });
  viewer.addEventListener('close', () => { document.documentElement.style.overflow = ''; $('.photo', projects[at]).focus({ preventScroll: false }); });
}
