// Enquiry form used by both versions. GitHub Pages has no server, so the form
// opens WhatsApp or the visitor's email app with the message already written.

// FILL THESE IN before launch. Digits only for WhatsApp, with country code: '9715XXXXXXXX'.
export const CONTACT = { whatsapp: '', email: '', phone: '' };

export function setupForm(form, onSend) {
  const error = form.querySelector('.error'), line = document.querySelector('#contact-line');
  if (line && (CONTACT.phone || CONTACT.email)) {
    const add = (href, label) => { const a = document.createElement('a'); a.href = href; a.textContent = label; line.append(document.createElement('br'), a); };
    if (CONTACT.phone) add('tel:' + CONTACT.phone.replace(/[^+\d]/g, ''), CONTACT.phone);
    if (CONTACT.email) add('mailto:' + CONTACT.email, CONTACT.email);
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form)), bad = !d.name.trim() ? 'name' : d.phone.replace(/\D/g, '').length < 7 ? 'phone' : '';
    form.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
    error.hidden = !bad;
    if (bad) {
      error.textContent = bad === 'name' ? 'Add your name so we know who to ask for.' : 'Add a phone number we can call you back on.';
      form.elements[bad].setAttribute('aria-invalid', 'true'); form.elements[bad].focus(); return;
    }
    const text = [`Hello SHARP HD, I would like a quote.`, ``, `Product: ${d.product}`, `Service: ${d.service}`, `Emirate: ${d.emirate}`, `Name: ${d.name.trim()}`, `Phone: ${d.phone.trim()}`, d.note.trim() && `Details: ${d.note.trim()}`].filter(v => v !== '' && v !== false).join('\n');
    onSend?.();
    if (e.submitter?.value === 'email') location.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent('Quote request: ' + d.product)}&body=${encodeURIComponent(text)}`;
    else window.open(`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  });
}
