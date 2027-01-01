// What the services pages show. The browser uses this on the laptop and on GitHub Pages, and cloudflare/worker.js uses it online, so the page is the same everywhere.
// up: the way from the page to the start of the website, '../' or '../../'
const safe = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ask = (s, up) => `${up}contact/?about=${encodeURIComponent(s.name)}`;
const picture = (s, up, first) => `<img src="${safe(up + s.photo)}" alt="${safe(s.name)}" style="object-position: ${(s.focus || [50, 50]).map(n => +n || 0).join('% ')}%"${first ? ' fetchpriority="high"' : ' loading="lazy"'}>`;
export const deep = s => !!(s.intro || s.points?.length || s.specs?.length); // has a page of its own
export const find = (list, slug) => (list || []).find(s => s.slug === slug && deep(s));

// the list: what we do, in words, then the lift types with their photos
export const workHtml = (list, up) => list.filter(s => s.kind !== 'lift').map(s => `<section><h2>${safe(s.name)}</h2><p>${safe(s.text)}</p>${deep(s) ? `<a class="link" href="${safe(s.slug)}/">Read more</a>` : `<a class="link" href="${safe(ask(s, up))}">Ask about this service</a>`}</section>`).join('');
export const liftsHtml = (list, up) => list.filter(s => s.kind === 'lift').map(s => `<li><a href="${safe(deep(s) ? `${s.slug}/` : ask(s, up))}"><span class="photo">${s.photo ? picture(s, up) : ''}</span><h3>${safe(s.name)}</h3><p>${safe(s.text)}</p></a></li>`).join('');

// the page of one service
export function pageHtml(s, list, up) {
  const pairs = (title, body) => `<section class="kinds"><h2>${title}</h2>${body}</section>`, others = list.filter(o => o.kind === s.kind && o !== s && deep(o));
  return `<section class="opening still${s.photo ? '' : ' plain'}">${s.photo ? `<div class="photo">${picture(s, up, true)}</div>` : ''}<div class="title"><h1><span>${safe(s.name)}</span></h1><p class="lead">${safe(s.text)}</p><p class="actions"><a class="btn solid" href="${safe(ask(s, up))}">Request a quote</a></p></div></section>`
    + (s.intro ? `<section class="story">${s.intro.split(/\n\s*\n/).map(p => `<p>${safe(p.trim())}</p>`).join('')}</section>` : '')
    + (s.points?.length ? pairs('Features and options', `<div class="deeds">${s.points.map(([t, p]) => `<section><h3>${safe(t)}</h3>${p ? `<p>${safe(p)}</p>` : ''}</section>`).join('')}</div>`) : '')
    + (s.specs?.length ? pairs('Standard specifications', `<dl>${s.specs.map(([t, p]) => `<div><dt>${safe(t)}</dt><dd>${safe(p)}</dd></div>`).join('')}</dl>`) : '')
    + (others.length ? pairs(s.kind === 'lift' ? 'Other lift types' : 'Other services', `<ul class="names">${others.map(o => `<li><a href="../${safe(o.slug)}/">${safe(o.name)}</a></li>`).join('')}</ul>`) : '');
}
export const title = s => `${s.name} in the UAE | SHARP HD Elevators`;
// for search engines and link previews
export function headHtml(s, address) {
  const url = `${address}/services/${s.slug}/`, image = s.photo ? `${address}/${s.photo}` : `${address}/shared/preview.jpg`, crumbs = [['Home', `${address}/`], ['Services', `${address}/services/`], [s.name, url]];
  const data = { '@context': 'https://schema.org', '@graph': [{ '@type': 'Service', name: s.name, description: s.text, url, image, provider: { '@id': address + '/#company' } }, { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) }] };
  return `<link rel="canonical" href="${safe(url)}">\n<meta property="og:type" content="website">\n<meta property="og:site_name" content="SHARP HD Elevators &amp; Escalators">\n${[['title', title(s)], ['description', s.text], ['url', url], ['image', image]].map(([k, v]) => `<meta property="og:${k}" content="${safe(v)}">`).join('\n')}\n<meta name="twitter:card" content="summary_large_image">\n<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n`;
}
// puts a service into services/page/index.html. Used online only: in the browser pages.js does this
export const fill = (page, s, list, address) => page.replace(/<title>[^<]*<\/title>/, () => `<title>${safe(title(s))}</title>`).replace(/(<meta name="description" content=")[^"]*/, (_, a) => a + safe(s.text)).replace('<!--head-->', () => headHtml(s, address)).replace('<!--service-->', () => pageHtml(s, list, '../../'));
export const fillList = (page, list) => page.replace('<!--work-->', () => workHtml(list, '../')).replace('<!--lifts-->', () => liftsHtml(list, '../'));
