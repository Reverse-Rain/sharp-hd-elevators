// Enquiry form used by both versions. It opens WhatsApp or the visitor's email app with the message already written.
// inbox: the address of the portal. Where it answers, the second way is a direct one: the enquiry goes to the portal, and one sent on WhatsApp is kept there too.
// GitHub Pages has no server, so there the form stays as it is.

// From the client's request for quotation of 25 December 2026. Digits only for WhatsApp, with country code.
export const CONTACT = { whatsapp: '971508297658', email: 'info@sharphdelevators.com', phone: '+971 50 829 7658' };

export function setupForm(form, onSend, inbox) {
  const error = form.querySelector('.error'), line = document.querySelector('#contact-line');
  if (line && (CONTACT.phone || CONTACT.email)) {
    const add = (href, label) => { const a = document.createElement('a'); a.href = href; a.textContent = label; line.append(document.createElement('br'), a); };
    if (CONTACT.phone) add('tel:' + CONTACT.phone.replace(/[^+\d]/g, ''), CONTACT.phone);
    if (CONTACT.email) add('mailto:' + CONTACT.email, CONTACT.email);
  }
  const [first, second] = form.querySelectorAll('[type=submit]'), sent = document.createElement('p'); let direct = false;
  sent.className = 'sent'; sent.setAttribute('role', 'status'); sent.hidden = true; error.after(sent); form.addEventListener('input', () => { sent.hidden = true; });
  if (inbox) fetch(inbox).then(r => r.ok ? r.json() : {}).then(a => {
    if (!a.open) return; direct = true; first.value = 'portal'; first.textContent = 'Send enquiry'; second.value = 'whatsapp'; second.textContent = 'Send on WhatsApp';
    const trap = document.createElement('input'); trap.name = 'leave_empty'; trap.tabIndex = -1; trap.autocomplete = 'off'; trap.setAttribute('aria-hidden', 'true'); trap.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0'; form.append(trap);
  }).catch(() => {});
  const tell = (way, d) => document.dispatchEvent(new CustomEvent('enquiry', { detail: { way, product: d.product } })); // for the visitor statistics (v2/js/visits.js)
  const keep = d => fetch(inbox, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
  form.addEventListener('submit', async e => {
    e.preventDefault(); sent.hidden = true;
    const d = Object.fromEntries(new FormData(form)), bad = !d.name.trim() ? 'name' : d.phone.replace(/\D/g, '').length < 7 ? 'phone' : '';
    form.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
    error.hidden = !bad;
    if (bad) {
      error.textContent = bad === 'name' ? 'Add your name so we know who to ask for.' : 'Add a phone number we can call you back on.';
      form.elements[bad].setAttribute('aria-invalid', 'true'); form.elements[bad].focus(); return;
    }
    const text = [`Hello SHARP HD, I would like a quote.`, ``, `Product: ${d.product}`, `Service: ${d.service}`, `Emirate: ${d.emirate}`, `Name: ${d.name.trim()}`, `Phone: ${d.phone.trim()}`, d.note.trim() && `Details: ${d.note.trim()}`].filter(v => v !== '' && v !== false).join('\n');
    if (e.submitter?.value === 'portal' || (direct && !e.submitter)) {
      first.disabled = true; first.textContent = 'Sending…'; let r = null; try { r = await keep(d); } catch {} first.disabled = false; first.textContent = 'Send enquiry';
      if (!r?.ok) { const why = r && r.status < 500 && (await r.json().catch(() => null))?.error; error.textContent = why || `Your enquiry could not be sent. Please use WhatsApp or call ${CONTACT.phone}.`; error.hidden = false; return; }
      sent.textContent = `Thank you, ${d.name.trim()}. We have received your enquiry and will contact you on ${d.phone.trim()}.`; sent.hidden = false; tell('website', d); for (const k of ['name', 'phone', 'note']) form.elements[k].value = ''; return onSend?.();
    }
    if (direct) keep({ ...d, whatsapp: true }).catch(() => {});
    tell(e.submitter?.value === 'email' ? 'email' : 'whatsapp', d);
    onSend?.();
    if (e.submitter?.value === 'email') location.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent('Quote request: ' + d.product)}&body=${encodeURIComponent(text)}`;
    else window.open(`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  });
}
