// Counts visits with Google Analytics. cloudflare/build.mjs adds this file to the pages, but only when there is an Analytics number in cloudflare/site.json.
// Nothing personal is sent. Visitors can switch it off on the privacy page, and it stays off where the browser asks not to be tracked.
const id = document.querySelector('meta[name="visits"]')?.content, KEY = 'no-visits', box = document.querySelector('[data-visits]');
const off = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } }, asked = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
if (id && !off() && !asked) {
  window.dataLayer = window.dataLayer || []; window.gtag = function () { dataLayer.push(arguments); }; gtag('js', new Date()); gtag('config', id, { allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id); document.head.append(s);
  document.addEventListener('enquiry', e => gtag('event', 'generate_lead', { way: e.detail.way, product: e.detail.product })); // enquiries sent, without who sent them
  document.addEventListener('click', e => { const a = e.target.closest?.('a[href^="tel:"], a[href^="mailto:"]'); if (a) gtag('event', 'contact', { way: a.protocol === 'tel:' ? 'phone' : 'email' }); });
}
if (id && box) {
  const b = box.querySelector('button'), draw = () => { b.textContent = off() ? 'Count my visits again' : 'Do not count my visits'; }; box.hidden = false; if (asked) b.replaceWith('Your browser asks websites not to track you, so your visits are not counted.'); else draw();
  b.addEventListener('click', () => { try { off() ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, '1'); } catch {} location.reload(); });
}
