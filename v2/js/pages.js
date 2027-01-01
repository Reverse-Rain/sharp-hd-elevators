import { CONTACT, setupForm } from '../../shared/enquiry.js';
import { wait, open, pagesByLift, setupPanel } from './doors.js';
import { workHtml, liftsHtml, pageHtml, title, find } from './services.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const make = (tag, more = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(more)) if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); e.append(...inside.filter(Boolean)); return e; };

/* ---------- the lift to every floor and page ---------- */
const shutList = setupPanel(), byLift = links => pagesByLift(links, () => $('.count').textContent, () => { shutList(); return true; }); byLift($$('a[href^="../"], .panel a, .go a'));

/* ---------- what the client has put in through the portal ---------- */
const root = new URL('../', import.meta.url), file = p => new URL(p, root).href, sample = x => x.sample && make('span', { class: 'sample' }, 'Sample');
// online the services are in the page already (cloudflare/worker.js), so there is nothing to fetch
const work = $('#services'), lifts = $('#lifts'), service = $('#service'), empty = e => e && !e.children.length;
const logos = $('.logos'), data = !$('#clients') && !logos && !empty(lifts) && !empty(service) ? {} : fetch(new URL('data/content.json', root)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
// reached by lift: the doors open at once. They wait for the first picture, but never longer than half a second
if (document.documentElement.classList.contains('arriving')) Promise.race([Promise.resolve(data).then(() => wait(0)).then(() => $('.opening .photo img, .logos img')?.decode().catch(() => {})), wait(500)]).then(() => open()); else for (const s of ['steel', 'bronze']) new Image().src = new URL(`images/${s}.webp`, root).href;
const { projects: works = [], brands = [], clients = [], services = [] } = await data;
if (empty(lifts)) { work.innerHTML = workHtml(services, '../'); lifts.innerHTML = liftsHtml(services, '../'); byLift($$('#services a[href^="../"]')); }
if (empty(service)) { // the address is services/home-lifts/, or services/page/?s=home-lifts on GitHub Pages
  const s = find(services, new URLSearchParams(location.search).get('s') || location.pathname.split('/').filter(Boolean).pop()); if (!s) location.replace(new URL('services/', root)); else { service.innerHTML = pageHtml(s, services, '../../'); document.title = title(s); byLift($$('#service a[href^="../../"]')); }
}
const photo = (p, first) => make('a', { class: 'photo', href: file(p.photo) }, make('img', { src: file(p.photo), alt: `${p.lift}, ${p.name}, ${p.emirate}`, style: `object-position: ${p.focus[0]}% ${p.focus[1]}%`, loading: first ? undefined : 'lazy', fetchpriority: first ? 'high' : undefined }), !first && sample(p));
const about = p => make('div', { class: 'about' }, make('h2', {}, p.name), make('p', {}, p.lift), make('p', {}, p.emirate + (p.year ? `, ${p.year}` : p.sample ? ', year' : '')));
const opening = $('#opening');
if (opening && works.length) { // photos of finished projects: the first one fills the top of the page
  const [first, ...rest] = works; opening.classList.replace('still', 'project'); $('.photo', opening).replaceWith(photo(first, true)); opening.append(make('div', { class: 'caption' }, sample(first), about(first)));
  $('.projects').append(...rest.map(p => make('li', { class: 'project' }, photo(p), about(p)))); $('.projects').hidden = !rest.length;
}
if (logos) { logos.append(...brands.map((b, n) => make('li', { style: `--i: ${n}`, class: b.colour ? 'own' : undefined }, make('img', { src: file(b.logo), alt: b.name }), sample(b)))); if (!brands.length) logos.replaceWith(make('p', { class: 'lead' }, 'Contact us for the list of brands we supply.')); }
if (clients.length && $('#our-clients')) { $('#our-clients').hidden = false; $('#clients').append(...clients.map(c => make('li', {}, make('div', { class: 'card' }, make('img', { src: file(c.logo), alt: '', loading: 'lazy' })), make('h3', {}, c.name), c.text && make('p', {}, c.text)))); }
const projects = $$('.project');

// photos open as they come into view
const eye = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); eye.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
$$('.projects .project').forEach(p => eye.observe(p));

// below the opening the header stands on solid dark
new IntersectionObserver(([e]) => document.body.classList.toggle('below', !e.isIntersecting), { rootMargin: '-110px 0px 0px 0px' }).observe($('.opening, .makes .title') || $('main'));

const tel = 'tel:' + CONTACT.phone.replace(/[^+\d]/g, ''), form = $('#quote');
if (form) { // the Contact page
  $('#ways').append(...[[tel, 'Call us', CONTACT.phone], [`https://wa.me/${CONTACT.whatsapp}`, 'WhatsApp', CONTACT.phone], ['mailto:' + CONTACT.email, 'Email', CONTACT.email]].map(([href, label, text]) => make('a', { href }, make('small', {}, label), text)));
  setupForm(form, undefined, new URL('api/enquiry', root).href);
  // coming from a lift type or a service: it is chosen in the form already
  const about = (new URLSearchParams(location.search).get('about') || '').trim().slice(0, 80), words = about.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3 && !/^(lifts?|elevators?|with|from)$/.test(w)), pick = (box, near) => { const o = [...box.options].find(near); if (o) o.selected = true; return !!o; };
  if (about && !(words.length && pick(form.product, o => o.text.toLowerCase().includes(words[0].replace(/s$/, ''))))) { pick(form.product, o => /not sure/i.test(o.text)); if (!pick(form.service, o => words.some(w => o.text.toLowerCase().includes(w.slice(0, 7))))) { form.service.add(new Option(about)); form.service.value = about; } }
} else { const line = $('#contact-line'), last = line.firstChild; for (const [href, text] of [[tel, CONTACT.phone], ['mailto:' + CONTACT.email, CONTACT.email]]) line.insertBefore(make('a', { href }, text), last); }

// a photo opens over the whole screen. Without this script the link simply opens the picture
const viewer = $('.viewer'); if (viewer) {
  const big = $('img', viewer); let at = 0;
  function show(n) { at = (n + projects.length) % projects.length; const p = projects[at], small = $('.photo img', p); big.src = $('.photo', p).href; big.alt = small.alt; $('.about', viewer).replaceChildren(...[...$('.about', p).children].map(c => c.cloneNode(true))); }
  projects.forEach((p, n) => $('.photo', p).addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); show(n); viewer.showModal(); document.documentElement.style.overflow = 'hidden'; }));
  viewer.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.dataset.step) show(at + +b.dataset.step); else if (b || e.target === big) viewer.close(); });
  viewer.addEventListener('keydown', e => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });
  viewer.addEventListener('close', () => { document.documentElement.style.overflow = ''; $('.photo', projects[at]).focus({ preventScroll: false }); });
}
