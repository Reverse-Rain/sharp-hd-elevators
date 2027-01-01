"""The client's portal on this computer: signing in, saving projects and brands, taking in photos and enquiries.
There is no database here. Everything is kept in plain files:
  .portal/          the full list, earlier versions, the enquiries and the sign-in (never shown to visitors, never in git)
  v2/data/          the list the website reads: only what is switched on
  v2/uploads/       photos and logos
At launch a database in the client's own account takes over. It only has to answer the same addresses under v2/api/ (see answer below), so the portal and the pages stay as they are."""
import contextlib, hashlib, hmac, json, os, re, secrets, smtplib, ssl, tempfile, threading, time
from email.message import EmailMessage
from email.utils import formatdate
from urllib.parse import urlparse

EMIRATES = ['Ras Al Khaimah', 'Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Fujairah']
PHOTO = re.compile(r'(uploads/[0-9a-f]{20}\.(webp|jpg|png)|images/(work|services|clients|brands)/[\w-]+\.webp|\.\./shared/brands/[\w-]+\.svg)')
KINDS = [('webp', lambda b: b[:4] == b'RIFF' and b[8:12] == b'WEBP'), ('jpg', lambda b: b[:3] == b'\xff\xd8\xff'), ('png', lambda b: b[:8] == b'\x89PNG\r\n\x1a\n')]
BIGGEST = 15 * 1024 * 1024
KEPT = ('services', 'projects', 'clients', 'brands')
HOURS = 12  # how long a sign-in lasts
PORTS = (465, 587)  # the two secure ways to hand an email to a mail server
CERTS = '/etc/ssl/cert.pem' if os.path.exists('/etc/ssl/cert.pem') else None  # Python on a Mac does not find the system's certificates by itself


class Problem(Exception):
    def __init__(self, code, text): self.code, self.text = code, text


def line(value, label, longest=80):
    value = ' '.join(value.split()) if isinstance(value, str) else ''
    if not value: raise Problem(400, f'{label} is missing.')
    if len(value) > longest: raise Problem(400, f'{label} is too long.')
    return value


def words(value, label, longest):
    """Longer text keeps its line breaks. Nothing at all is fine too."""
    value = re.sub(r'\n{3,}', '\n\n', re.sub(r' ?\n ?', '\n', re.sub(r'[^\S\n]+', ' ', re.sub(r'[\x00-\x08\x0b-\x1f\x7f]', '', value.replace('\r\n', '\n'))))).strip() if isinstance(value, str) else ''
    if len(value) > longest: raise Problem(400, f'{label} is too long.')
    return value


def pairs(value, label):
    value = value or []
    if not isinstance(value, list) or len(value) > 24 or not all(isinstance(p, list) and p for p in value): raise Problem(400, f'{label} could not be read.')
    return [[line(p[0], label), line(p[1], label, 240) if len(p) > 1 and p[1] else ''] for p in value]


def scramble(password, salt): return hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 600_000).hex()


def post(box, to, subject, text, once):
    """Sends one email by signing in to the company's own mailbox, the way a mail app does. No other service is involved."""
    host, m = box['host'], EmailMessage(); m['From'], m['To'], m['Subject'] = f"SHARP HD website <{box['from']}>", to, subject
    m['Date'], m['Message-ID'] = formatdate(localtime=True), f"<{once}@{box['from'].split('@')[1]}>"; m.set_content(text, cte='quoted-printable')
    safe, more = ssl.create_default_context(cafile=CERTS), {'local_hostname': '[127.0.0.1]', 'timeout': 12}  # without this the greeting would carry the name of this computer
    try:
        try: s = smtplib.SMTP_SSL(host, PORTS[0], context=safe, **more)
        except ssl.SSLCertVerificationError: raise
        except OSError: s = smtplib.SMTP(host, PORTS[1], **more); s.starttls(context=safe)  # fails where the connection cannot be made secure: the password never travels in the open
        try:
            s.ehlo_or_helo_if_needed(); ways = s.esmtp_features.get('auth', '').upper().split(); way = next((w for w in ('PLAIN', 'LOGIN') if w in ways), None)
            if not way: raise smtplib.SMTPNotSupportedError
            s.user, s.password = box['from'], box['password']; s.auth(way, getattr(s, 'auth_' + way.lower()))  # one try only. s.login() would try again after a refusal, and Google has hung up by then
            s.send_message(m)
        finally:
            with contextlib.suppress(OSError): s.quit()
    except ssl.SSLCertVerificationError: raise Problem(400, f'{host} could not prove that it is the right mail server. Check the name.')
    except smtplib.SMTPNotSupportedError: raise Problem(400, f'{host} does not offer a secure sign-in.')
    except UnicodeError: raise Problem(400, 'The password of this mailbox has letters that cannot be used here. Choose one with plain letters, numbers and signs.')
    except smtplib.SMTPRecipientsRefused as e:
        if all(code < 500 for code, _ in e.recipients.values()): raise Problem(502, 'The mail server is busy.')
        raise Problem(400, f'The mail server does not deliver to {to}. Check the address.')
    except smtplib.SMTPResponseException as e:
        if e.smtp_code < 500: raise Problem(502, 'The mail server is busy.')
        if not isinstance(e, smtplib.SMTPAuthenticationError): raise Problem(400, 'The mail server refused the email.')
        raise Problem(400, 'Google did not accept the sign-in. Use an app password that was created in this same Google account, not the normal password.' if host == 'smtp.gmail.com' else 'The mailbox or its password was not accepted.')
    except smtplib.SMTPServerDisconnected: raise Problem(502, f'{host} ended the connection. Try again in a few minutes.')
    except OSError: raise Problem(502, f'{host} could not be reached. Check the name of the mail server and the internet connection.')


def write(path, data):
    """All or nothing: a power cut in the middle never leaves half a file."""
    os.makedirs(os.path.dirname(path), exist_ok=True); fd, part = tempfile.mkstemp(dir=os.path.dirname(path))
    with os.fdopen(fd, 'wb') as f: f.write(data if isinstance(data, bytes) else (json.dumps(data, ensure_ascii=False, indent=1) + '\n').encode())
    os.chmod(part, 0o600 if '.portal' in path else 0o644); os.replace(part, path)


class Portal:
    def __init__(self, site, private):
        self.site, self.private, self.lock, self.sessions, self.misses, self.asked = site, private, threading.Lock(), {}, [], []

    # ---------- files ----------
    def load(self, name, default=None):
        try:
            with open(os.path.join(self.private, name), encoding='utf-8') as f: return json.load(f)
        except FileNotFoundError: return default

    def content(self):
        with open(os.path.join(self.site, 'data', 'content.json'), encoding='utf-8') as f: shown = {'rev': 1, **json.load(f)}
        return {**shown, **self.load('content.json', {})}  # the first time, and for a part that is newer than the last save: start from what the website shows

    def save(self, sent):
        with self.lock:
            old = self.content()
            if sent.get('rev') != old['rev']: raise Problem(409, 'Somebody else saved a change in the meantime. You now see the newest version. Please make your change again.')
            taken = {'page'}
            new = {'rev': old['rev'] + 1, 'services': [self.service(s, taken) for s in self.items(sent, 'services')], 'projects': [self.project(p) for p in self.items(sent, 'projects')], 'clients': [self.client(c) for c in self.items(sent, 'clients')], 'brands': [self.brand(b) for b in self.items(sent, 'brands')]}
            for k in KEPT:
                if len({x['id'] for x in new[k]}) != len(new[k]): raise Problem(400, 'The same entry was sent twice.')
            past = os.path.join(self.private, 'earlier'); write(os.path.join(past, f"{old['rev']:06d}.json"), old)
            for f in sorted(os.listdir(past))[:-50]: os.remove(os.path.join(past, f))
            write(os.path.join(self.private, 'content.json'), new)
            write(os.path.join(self.site, 'data', 'content.json'), {k: [{a: b for a, b in x.items() if a != 'hidden'} for x in new[k] if not x.get('hidden')] for k in KEPT})
            return new

    # ---------- checking what was sent ----------
    def items(self, sent, k):
        v = sent.get(k)
        if not isinstance(v, list) or len(v) > 300 or not all(isinstance(x, dict) for x in v): raise Problem(400, 'The list could not be read.')
        return v

    def picture(self, value, label):
        if not isinstance(value, str) or not PHOTO.fullmatch(value) or not os.path.isfile(os.path.join(self.site, value)): raise Problem(400, f'{label} is missing.')
        return value

    def flags(self, x, *names): return {n: True for n in names if x.get(n) is True}

    def id(self, x): return x['id'] if isinstance(x.get('id'), str) and re.fullmatch(r'[\w-]{1,40}', x['id']) else secrets.token_hex(6)

    def focus(self, f): return [round(n) for n in f] if isinstance(f, list) and len(f) == 2 and all(isinstance(n, (int, float)) and 0 <= n <= 100 for n in f) else [50, 50]

    def service(self, s, taken):
        name, slug = line(s.get('name'), 'The name'), s.get('slug')
        if not (isinstance(slug, str) and len(slug) <= 60 and re.fullmatch(r'[a-z\d]+(-[a-z\d]+)*', slug)): slug = re.sub(r'[^a-z\d]+', '-', name.lower())[:50].strip('-') or 'service'
        free = next(x for x in (slug, *(f'{slug}-{n}' for n in range(2, 999))) if x not in taken); taken.add(free)  # the address is made from the name once and then stays
        photo = {'photo': self.picture(s['photo'], 'The photo'), 'focus': self.focus(s.get('focus'))} if s.get('photo') else {}
        return {'id': self.id(s), 'slug': free, 'kind': 'lift' if s.get('kind') == 'lift' else 'work', 'name': name, 'text': line(s.get('text'), 'The short text', 300), 'intro': words(s.get('intro'), 'The full text', 4000), 'points': pairs(s.get('points'), 'The features'), 'specs': pairs(s.get('specs'), 'The specifications'), **photo, **self.flags(s, 'sample', 'hidden')}

    def client(self, c): return {'id': self.id(c), 'name': line(c.get('name'), 'The name of the client'), 'text': words(c.get('text'), 'The text', 240), 'logo': self.picture(c.get('logo'), 'The logo'), **self.flags(c, 'sample', 'hidden')}

    def project(self, p):
        year = p.get('year') or ''
        if year and not (isinstance(year, int) and not isinstance(year, bool) and 1970 <= year <= time.localtime().tm_year + 1): raise Problem(400, 'Check the year.')
        if p.get('emirate') not in EMIRATES: raise Problem(400, 'Choose the Emirate.')
        return {'id': self.id(p), 'name': line(p.get('name'), 'The building name'), 'lift': line(p.get('lift'), 'The lift type'), 'emirate': p['emirate'], 'year': year, 'photo': self.picture(p.get('photo'), 'The photo'), 'focus': self.focus(p.get('focus')), **self.flags(p, 'sample', 'hidden')}

    def brand(self, b): return {'id': self.id(b), 'name': line(b.get('name'), 'The brand name'), 'logo': self.picture(b.get('logo'), 'The logo'), **self.flags(b, 'colour', 'sample', 'hidden')}

    # ---------- enquiries from the website ----------
    def enquiries(self): return self.load('enquiries.json', [])

    def ask(self, d, who):
        """Anybody may send one, so everything is checked and nobody can send many."""
        if d.get('leave_empty'): return  # visitors cannot see this field: only a robot fills it in
        phone, note = line(d.get('phone'), 'The phone number', 40), d.get('note') if isinstance(d.get('note'), str) else ''
        if not 7 <= len(re.sub(r'\D', '', phone)) <= 16 or not re.fullmatch(r'[\d\s()+./-]+', phone): raise Problem(400, 'Check the phone number.')
        if d.get('emirate') not in EMIRATES: raise Problem(400, 'Choose the Emirate.')
        note = re.sub(r'[^\S\n]+', ' ', re.sub(r'[\x00-\x08\x0b-\x1f\x7f]', '', note)).strip()[:2000]
        new = {'name': line(d.get('name'), 'The name'), 'phone': phone, 'emirate': d['emirate'], 'product': line(d.get('product'), 'The product'), 'service': line(d.get('service'), 'The service'), 'note': note}
        with self.lock:
            now, kept = time.time(), self.enquiries(); self.asked = [(t, w) for t, w in self.asked if t > now - 600]
            twin = next((q for q in kept if q['time'] > now - 600 and all(q[k] == v for k, v in new.items())), None)
            if twin:  # the same enquiry again, for example first sent here and then on WhatsApp
                if d.get('whatsapp') is True and not twin.get('whatsapp'): twin['whatsapp'] = True; write(os.path.join(self.private, 'enquiries.json'), kept)
                return
            if sum(w == who for _, w in self.asked) >= 10: raise Problem(429, 'Too many enquiries were sent. Please call us instead.')
            self.asked.append((now, who)); write(os.path.join(self.private, 'enquiries.json'), [{'id': secrets.token_hex(8), 'time': int(now), **new, **self.flags(d, 'whatsapp')}, *kept][:5000])
        threading.Thread(target=self.tell, args=(new, d.get('whatsapp') is True), daemon=True).start()  # the visitor does not wait for the email

    # ---------- an email for every new enquiry ----------
    def tell(self, q, whatsapp):
        mail = self.load('mail.json')
        if not mail: return
        text = '\n'.join([f"Name: {q['name']}", f"Phone: {q['phone']}", f"Emirate: {q['emirate']}", f"Product: {q['product']}", f"Service: {q['service']}", *(['', q['note']] if q['note'] else []), *(['', 'The visitor also opened WhatsApp with this enquiry.'] if whatsapp else []), '', 'This enquiry is also in the website portal.'])
        problem, once = None, secrets.token_hex(16)
        for pause in (0, 4, 20):  # a short break in the connection is no reason to lose the email
            time.sleep(pause)
            try: post(mail, mail['to'], f"New enquiry: {q['product']}, {q['emirate']}", text, once); problem = None; break
            except Problem as p:
                problem = p.text
                if p.code != 502: break
        with self.lock:
            now = self.load('mail.json')
            if now and {**now, 'problem': None} == {**mail, 'problem': None} and now.get('problem') != problem: write(os.path.join(self.private, 'mail.json'), {**now, 'problem': problem})

    def mail(self):
        """Everything but the password: the browser never gets that back."""
        m = self.load('mail.json') or {}; return {**{k: m.get(k, '') for k in ('to', 'from', 'host')}, 'problem': m.get('problem')}

    def set_mail(self, d):
        path = os.path.join(self.private, 'mail.json')
        if d.get('off') is True:
            with self.lock:
                if os.path.exists(path): os.remove(path)
            return self.mail()
        box, kept = {'to': line(d.get('to'), 'The address for the alerts', 120), 'from': line(d.get('from'), 'The mailbox', 120), 'host': line(d.get('host'), 'The mail server', 120).lower()}, self.load('mail.json') or {}
        for k, label in (('to', 'the address for the alerts'), ('from', 'the mailbox')):
            if not re.fullmatch(r'[\w.+-]+@([a-z\d-]+\.)+[a-z]{2,}', box[k], re.I | re.A): raise Problem(400, f'Check {label}.')
        if not re.fullmatch(r'([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,}', box['host']): raise Problem(400, 'Check the mail server. It looks like mail.company.com')
        password = d.get('password')
        if not password and all(kept.get(k) == box[k] for k in ('from', 'host')): password = kept['password']  # a saved password is only ever used with the mailbox and server it was entered for
        if not isinstance(password, str) or not re.fullmatch(r'[^\x00-\x1f\x7f]{1,200}', password): raise Problem(400, 'Enter the password of the mailbox.')
        box['password'] = password.replace(' ', '') if box['host'] == 'smtp.gmail.com' else password  # Google shows its app passwords with spaces
        post(box, box['to'], 'Email alerts are on', 'New enquiries from the website will be sent to this address.', secrets.token_hex(16))  # saved only when this works
        with self.lock: write(path, {**box, 'problem': None})
        return self.mail()

    def sort(self, d):
        """Marks one enquiry as answered or new, or deletes it."""
        with self.lock:
            kept = self.enquiries(); one = next((q for q in kept if q['id'] == d.get('id')), None)
            if not one: raise Problem(404, 'This enquiry was deleted in the meantime.')
            if d.get('delete') is True: kept.remove(one)
            else: one['answered'] = d.get('answered') is True
            write(os.path.join(self.private, 'enquiries.json'), kept); return kept

    # ---------- signing in ----------
    def who(self, h):
        m = re.search(r'(?:^|;\s*)portal=([\w-]+)', h.headers.get('Cookie', '')); s = self.sessions.get(m.group(1)) if m else None
        if s and s['until'] > time.time(): return m.group(1), s['email']
        return None, None

    def enter(self, email):
        key = secrets.token_urlsafe(32); self.sessions = {k: s for k, s in self.sessions.items() if s['until'] > time.time()}; self.sessions[key] = {'email': email, 'until': time.time() + HOURS * 3600}
        return {'signedIn': True, 'email': email}, f'portal={key}; Path=/; Max-Age={HOURS * 3600}; HttpOnly; SameSite=Strict'

    def setup(self, d):
        with self.lock:
            if self.load('login.json'): raise Problem(403, 'A sign-in already exists.')
            email, password = line(d.get('email'), 'The email', 120).lower(), d.get('password')
            if not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email): raise Problem(400, 'Check the email address.')
            if not isinstance(password, str) or not 10 <= len(password) <= 200: raise Problem(400, 'Choose a password with at least 10 characters.')
            salt = secrets.token_hex(16); write(os.path.join(self.private, 'login.json'), {'email': email, 'salt': salt, 'password': scramble(password, salt)})
        return self.enter(email)

    def login(self, d):
        self.misses = [t for t in self.misses if t > time.time() - 300]
        if len(self.misses) >= 8: raise Problem(429, 'Too many wrong tries. Wait five minutes, then try again.')
        kept, email, password = self.load('login.json'), d.get('email'), d.get('password')
        if not kept or not isinstance(email, str) or not isinstance(password, str) or len(password) > 200: raise Problem(401, 'The email or password is not right.')
        right = hmac.compare_digest(scramble(password, kept['salt']), kept['password'])
        if not (hmac.compare_digest(email.strip().lower().encode(), kept['email'].encode()) and right): self.misses.append(time.time()); raise Problem(401, 'The email or password is not right.')
        self.misses = []; return self.enter(kept['email'])

    # ---------- the addresses ----------
    def answer(self, h, method, path):
        """h: the request. Gives back (code, data, cookie)."""
        size = int(h.headers.get('Content-Length') or 0)
        if size > (20_000 if path == 'enquiry' else BIGGEST): h.close_connection = True; raise Problem(413, 'This file is too large.')
        body = h.rfile.read(size) if size else b''; host = h.headers.get('Host', '')
        if host.split(':')[0] not in ('localhost', '127.0.0.1'): raise Problem(403, 'The portal only works on this computer for now.')
        if method != 'GET' and urlparse(h.headers.get('Origin', '')).netloc != host: raise Problem(403, 'This request came from another website.')
        key, email = self.who(h)
        def read():
            try: d = json.loads(body)
            except ValueError: d = None
            if not isinstance(d, dict): raise Problem(400, 'The request could not be read.')
            return d
        if (method, path) == ('GET', 'session'): return 200, {'signedIn': bool(email), 'email': email, 'setup': not self.load('login.json')}, None
        if (method, path) == ('POST', 'setup'): return (200, *self.setup(read()))
        if (method, path) == ('POST', 'login'): return (200, *self.login(read()))
        if (method, path) == ('GET', 'enquiry'): return 200, {'open': True}, None  # tells the website that enquiries can be sent here
        if (method, path) == ('POST', 'enquiry'): self.ask(read(), h.client_address[0]); return 200, {'sent': True}, None
        if not email: raise Problem(401, 'Please sign in again.')
        if (method, path) == ('POST', 'logout'): self.sessions.pop(key, None); return 200, {'signedIn': False}, 'portal=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict'
        if (method, path) == ('GET', 'content'): return 200, self.content(), None
        if (method, path) == ('PUT', 'content'): return 200, self.save(read()), None
        if (method, path) == ('GET', 'enquiries'): return 200, self.enquiries(), None
        if (method, path) == ('POST', 'enquiries'): return 200, self.sort(read()), None
        if (method, path) == ('GET', 'mail'): return 200, self.mail(), None
        if (method, path) == ('POST', 'mail'): return 200, self.set_mail(read()), None
        if (method, path) == ('POST', 'photo'):
            kind = next((k for k, test in KINDS if test(body)), None)
            if not kind: raise Problem(400, 'This file is not a photo the website can show.')
            name = f'uploads/{hashlib.sha256(body).hexdigest()[:20]}.{kind}'; write(os.path.join(self.site, name), body); return 200, {'path': name}, None
        raise Problem(404, 'Not found.')

    def handle(self, h, method, path):
        try: code, data, cookie = self.answer(h, method, path)
        except Problem as p: code, data, cookie = p.code, {'error': p.text}, None
        out = json.dumps(data, ensure_ascii=False).encode(); h.send_response(code); h.send_header('Content-Type', 'application/json; charset=utf-8'); h.send_header('Content-Length', str(len(out)))
        if cookie: h.send_header('Set-Cookie', cookie)
        h.end_headers(); h.wfile.write(out)
