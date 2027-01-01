// Puts the website together in dist/, for Cloudflare: Premium at the top address, the portal at /admin/, and everything search engines need.
// site.json holds what changes: the address, whether Google may show the site ("launched") and the Google Analytics number ("analytics", G-…).
import { execFileSync } from 'node:child_process'; import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..'), dist = join(here, 'dist'), { address, launched, analytics } = JSON.parse(readFileSync(join(here, 'site.json'), 'utf8')), stop = text => { console.error('Stopped: ' + text); process.exit(1); };
if (!/^https:\/\/[\w.-]+$/.test(address)) stop('"address" in site.json must look like https://www.example.com'); if (analytics && !/^G-[A-Z0-9]{6,14}$/.test(analytics)) stop('"analytics" in site.json must look like G-ABC123DEF4');
if (launched) { const shown = await fetch(address + '/data/content.json').then(r => r.json()).catch(() => null) || JSON.parse(readFileSync(join(root, 'v2/data/content.json'), 'utf8')); if (JSON.stringify(shown).includes('"sample":true')) stop('the website still shows entries marked "Sample". Replace or hide them in the portal before the launch.'); }

rmSync(dist, { recursive: true, force: true }); const put = (name, data) => { mkdirSync(dirname(join(dist, name)), { recursive: true }); writeFileSync(join(dist, name), data); };
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'v2', 'shared'], { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(f => !/^v2\/(uploads|film)\/|CREDITS\.txt$/.test(f)), to = f => f.replace(/^v2\//, '');
for (const f of files) { mkdirSync(dirname(join(dist, to(f))), { recursive: true }); cpSync(join(root, f), join(dist, to(f))); }

/* ---------- what search engines and link previews read ---------- */
const PAGES = { '': 'Home', 'services/': 'Services', 'work/': 'Our work', 'brands/': 'Brands', 'about/': 'About us', 'contact/': 'Contact us', 'privacy/': 'Privacy' }, { CONTACT } = await import('../shared/enquiry.js'), plain = t => t.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(), company = { '@id': address + '/#company' };
const SERVICES = ['Lift installation', 'Lift maintenance', 'Lift modernisation'];
const business = { '@type': 'LocalBusiness', ...company, name: 'SHARP HD Elevators & Escalators', legalName: 'SHARP HD Elevator L.L.C', url: address + '/', image: address + '/shared/preview.jpg', logo: address + '/shared/logo-original.svg', telephone: CONTACT.phone.replace(/[^+\d]/g, ''), email: CONTACT.email, description: 'Complete elevator and escalator solutions: design, supply, installation, modernisation and maintenance of lifts, escalators and moving walkways.',
  address: { '@type': 'PostalAddress', streetAddress: 'Level 42, Julphar Tower, Al Hisn Road', postOfficeBoxNumber: '328066', addressLocality: 'Ras Al Khaimah', addressRegion: 'Ras Al Khaimah', addressCountry: 'AE' }, makesOffer: SERVICES.map(name => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name } })) };
for (const [path, name] of Object.entries(PAGES)) {
  const file = join(dist, path, 'index.html'); let html = readFileSync(file, 'utf8'); const title = html.match(/<title>([^<]+)</)[1], about = html.match(/<meta name="description" content="([^"]+)"/)[1], url = `${address}/${path}`;
  const data = [path ? { '@type': 'BreadcrumbList', itemListElement: [['Home', address + '/'], [name, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) } : { '@type': 'WebSite', name: 'SHARP HD Elevators & Escalators', url, publisher: company }]; if (!path || path === 'services/' || path === 'about/' || path === 'contact/') data.unshift(business);
  const asked = [...html.matchAll(/<details><summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)].map(([, q, a]) => ({ '@type': 'Question', name: plain(q), acceptedAnswer: { '@type': 'Answer', text: plain(a) } })); if (asked.length) data.push({ '@type': 'FAQPage', mainEntity: asked });
  if (launched) { const before = html; html = html.replace(/(<!-- Design preview:[^\n]*-->\n)?<meta name="robots" content="noindex, nofollow">\n/, ''); if (html === before) stop(`no "noindex" line in ${path}index.html`); }
  const head = `<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="SHARP HD Elevators &amp; Escalators">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${address}/shared/preview.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="SHARP HD Elevators &amp; Escalators">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': data }).replace(/</g, '\\u003c')}</script>
${analytics ? `<meta name="visits" content="${analytics}">\n<script type="module" src="/js/visits.js"></script>\n` : ''}`;
  writeFileSync(file, html.replace('</head>', () => head + '</head>'));
}
// the page of one lift type: the worker puts its text and everything for search engines in
{ const file = join(dist, 'services/page/index.html'); let html = readFileSync(file, 'utf8'); if (launched) html = html.replace(/(<!-- Design preview:[^\n]*-->\n)?<meta name="robots" content="noindex, nofollow">\n/, ''); if (analytics) html = html.replace('<!--head-->', `<meta name="visits" content="${analytics}">\n<script type="module" src="/js/visits.js"></script>\n<!--head-->`); writeFileSync(file, html); }
put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(PAGES).filter(p => p !== 'privacy/').map(p => `  <url><loc>${address}/${p}</loc></url>`).join('\n')}\n</urlset>\n`);
put('robots.txt', `User-agent: *\nAllow: /\n${launched ? `\nSitemap: ${address}/sitemap.xml\n` : ''}`);
put('_headers', `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
${launched ? '' : '  X-Robots-Tag: noindex, nofollow\n'}${['/models/*', '/images/*', '/shared/fonts/*', '/shared/vendor/*', '/shared/brands/*'].map(p => `${p}\n  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000\n`).join('')}${['/js/*', '/css/*', '/shared/enquiry.js', '/shared/logo.svg'].map(p => `${p}\n  Cache-Control: public, max-age=120\n`).join('')}${Object.keys(PAGES).filter(p => p !== 'services/').map(p => `/${p}\n  Cache-Control: public, max-age=10\n`).join('')}/admin/*
  Content-Security-Policy: default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
`);
console.log(`${files.length} files in cloudflare/dist for ${address}\nGoogle: ${launched ? 'may show the website' : 'hidden until the launch'}. Analytics: ${analytics || 'not set up yet'}.`);
