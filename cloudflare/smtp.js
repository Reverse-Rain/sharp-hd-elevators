// Sends one email by signing in to the company's own mailbox, the way a mail app does. No other service is involved.
// Always over a secure connection (port 465): Cloudflare checks the certificate of the mail server before anything is sent.
import { connect } from 'cloudflare:sockets';

export class MailProblem extends Error { constructor(text, later = false) { super(text); this.later = later; } } // later: worth another try

const base64 = text => { let s = ''; for (const n of new TextEncoder().encode(text)) s += String.fromCharCode(n); return btoa(s); };
// names in Arabic and other letters: in pieces, because one piece may only be 75 characters long
const header = text => /^[\x20-\x7e]*$/.test(text) ? text : [...text].reduce((all, c) => { const last = all.at(-1); if (new TextEncoder().encode(last + c).length > 42) all.push(c); else all[all.length - 1] = last + c; return all; }, ['']).map(t => `=?utf-8?B?${base64(t)}?=`).join('\r\n ');

export async function send(box, to, subject, text, once) {
  const away = new MailProblem(`${box.host} could not be reached. Check the name of the mail server.`, true); let socket, timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(away), 10000); });
  const talk = async () => {
    try { socket = connect({ hostname: box.host, port: 465 }, { secureTransport: 'on', allowHalfOpen: false }); await socket.opened; } catch { throw away; }
    const reader = socket.readable.getReader(), writer = socket.writable.getWriter(), words = new TextDecoder(); let rest = '';
    // one answer can have several lines: "250-…" goes on, "250 …" is the last one
    const answer = async () => { const lines = []; for (;;) { const end = rest.indexOf('\n'); if (end < 0) { const { value, done } = await reader.read(); if (done || rest.length > 20000) throw new Error('closed'); rest += words.decode(value, { stream: true }); continue; } const line = rest.slice(0, end).trim(); rest = rest.slice(end + 1); lines.push(line); if (/^\d{3}( |$)/.test(line)) return { code: +line.slice(0, 3), lines }; } };
    const say = async line => { await writer.write(new TextEncoder().encode(line + '\r\n')); return answer(); };
    const good = (a, text) => { if (a.code >= 500) throw new MailProblem(text); if (a.code >= 400) throw new MailProblem('The mail server is busy.', true); return a; };

    try {
      good(await answer(), 'The mail server refused the connection.'); const ways = good(await say('EHLO [127.0.0.1]'), 'The mail server refused the connection.').lines.find(l => /^250[ -]AUTH /i.test(l))?.toUpperCase() || '';
      const refused = box.host === 'smtp.gmail.com' ? 'Google did not accept the sign-in. Use an app password that was created in this same Google account, not the normal password.' : 'The mailbox or its password was not accepted.';
      if (/\bPLAIN\b/.test(ways)) good(await say('AUTH PLAIN ' + base64(`\0${box.from}\0${box.password}`)), refused);
      else if (/\bLOGIN\b/.test(ways)) { good(await say('AUTH LOGIN'), refused); good(await say(base64(box.from)), refused); good(await say(base64(box.password)), refused); }
      else throw new MailProblem(`${box.host} does not offer a secure sign-in.`);
      const no = 'The mail server refused the email.'; good(await say(`MAIL FROM:<${box.from}>`), no); good(await say(`RCPT TO:<${to}>`), `The mail server does not deliver to ${to}. Check the address.`); good(await say('DATA'), no);
      const mail = [`From: SHARP HD website <${box.from}>`, `To: ${to}`, `Subject: ${header(subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${once}@${box.from.split('@')[1]}>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', base64(text.replace(/\r?\n/g, '\r\n')).replace(/.{76}/g, '$&\r\n')];
      good(await say(mail.join('\r\n') + '\r\n.'), no);
      await writer.write(new TextEncoder().encode('QUIT\r\n')).catch(() => {}); // the email is on its way: whatever comes now does not matter
    } catch (e) { throw e instanceof MailProblem ? e : new MailProblem(`${box.host} ended the connection. Try again in a few minutes.`, true); }
  };
  const talking = talk(); talking.catch(() => {});
  try { await Promise.race([talking, late]); } finally { clearTimeout(timer); try { socket?.close().catch(() => {}); } catch {} }
}
