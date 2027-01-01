# SHARP HD Elevators & Escalators: two website designs

| Address | Design |
|---|---|
| `/` | Page where the client compares both designs, sees the prices and chooses one |
| `/v1/` | Static: a simple page with photos |
| `/v2/` | Premium: a 3D ride you control by scrolling, drawn live. The lift doors open and you ride down, one product per floor |
| `/v2/?film` | The older form of Premium, made of recorded pictures. Works only on the computer that has `v2/film/` (92 MB, not in this repo) |

Plain HTML, CSS and JavaScript. There is no build step and nothing loads from other servers, so GitHub Pages can host the folder as it is.

## Run it on your computer

```
python3 tools/serve.py
```

Open http://localhost:8123/. Opening the file directly will not work, because browsers block 3D files loaded that way.

## Before launch

1. Have the client confirm the WhatsApp number, phone and email in `shared/enquiry.js`. They come from their request for quotation.
2. Leave the `noindex` lines in the pages: they keep the preview on GitHub Pages out of Google. The online version drops them by itself once it is launched (see "Search engines" below).
3. Have the client confirm the logo. `shared/logo.svg` (light second line, for the dark pages) and `shared/logo-original.svg` (original colours) come from their brochure of August 2025. The link preview picture and the tab icon do not show it yet.
4. Have the client check every sentence about their services, the common questions in `v2/services/` and the text in `v2/privacy/`.
5. Premium shows no samples any more (January 2027). Ask the client for photos of their finished projects: the portal has a tab for them. The Static design still has samples (`grep -c 'class="sample"' v1/index.html`); it is only in the preview on GitHub Pages, hidden from Google.
6. Ask the client where the company is based and which areas it serves. Until that is confirmed, the website gives only the office address.
7. Put the website and the portal online in the client's Cloudflare account (see "Online" below).

## Services, Our work, Clients and Brands

- **Premium:** the pages are `v2/services/`, `v2/work/` and `v2/brands/` (looks in `v2/css/pages.css`). What they show comes from `v2/data/content.json`, which the portal writes. "Our work" shows the clients the company has worked for (`clients`: logo, name, what was done). Large photos of finished projects (`projects`) are optional: the first one fills the top of the page in place of `images/work/opening.webp`, which is made from the website's own escalator scene.
- **Names in the portal:** the tab "Our work" is `clients` in the data, and "Project photos" is `projects`.
- **Services:** an entry is a service (short text at the top of the page) or a lift type (photo and text). With a full text, features or specifications it also gets a page of its own at `services/<name>/`. The address is made from the name once and then stays, also when the name changes. All these pages use one template, `v2/services/page/index.html`, filled by `v2/js/services.js`: online in the worker, so that search engines read the text, and in the browser on this computer and on GitHub Pages (where `404.html` leads to the template).
- The texts of the services, lift types, clients, team and CEO come from the client's former website, sharphdelevator.com (December 2026), cleaned and shortened. Its company facts that differ from the request for quotation (head office, countries, phone, email) were left out.
- **Do not edit `v2/data/content.json` by hand once the portal has saved something.** The portal keeps the full list in `.portal/content.json` and writes over the other file at the next save.
- **Static:** written in `v1/index.html`, with photos of 1080 x 720 in `v1/images/work/` and logos in `shared/brands/`. The portal does not change this design.
- Show only projects, names and logos the client has permission to use.

## Enquiries

Where the portal answers, the form in Premium has the buttons "Send enquiry" and "Send on WhatsApp". Both keep the enquiry in the portal. Where it does not answer, as on GitHub Pages, the form opens WhatsApp or the visitor's email app as before. Enquiries hold names and phone numbers: before launch, agree with the client how long they are kept and say so on the website. 

**Email alerts:** in the portal, Enquiries > Email alerts. The website signs in to one of the company's own mailboxes and sends from there, so no other service is involved and there is nothing to pay. It needs the mailbox, its password and the mail server (`mail.sharphdelevators.com` for the client's domain; Gmail works with an app password). A separate mailbox, used only for the website, is the safest choice, because the password is stored: for now in `.portal/mail.json`, readable only by this computer's user. It is never sent back to the browser, and never sent over a connection that is not secure (port 465, or 587 with STARTTLS). The settings are saved only after a test email has worked. Online it is encrypted.

## The portal

The client reads enquiries, and adds and changes services, projects, clients and brands, at `/v2/admin/`. Visitors of the online version find it at `/admin/`. On this computer it is at http://localhost:8123/v2/admin/ while `tools/serve.py` runs, with a sign-in and a list of its own. GitHub Pages has no server, so there the page only says that the portal does not run at this address.

- The first visit asks for an email and a password. To start again with a new sign-in, delete `.portal/login.json`. There is no password reset yet.
- On this computer there is no database. `tools/portal.py` keeps everything in files: `.portal/` (full list, last 50 versions, enquiries, sign-in; never in git), `v2/data/content.json` (what visitors see) and `v2/uploads/` (photos and logos).
- Photos are made smaller in the browser before they are sent. Brand logos lose a plain background and are saved as PNG. Client logos keep their colours and are put on a card of one size.

**Online (Cloudflare).** `cloudflare/` holds the same portal with a real database, for an account that belongs to the client. `worker.js` answers the same addresses as `Portal.answer` in `tools/portal.py`, so the pages and the portal are the same files. Everything fits the free plan and needs no bank card: services, projects, clients, brands, enquiries and sign-ins are in D1, photos and logos in Workers KV.

- Setting it up once, inside `cloudflare/`: `npm install`, `export XDG_CONFIG_HOME=$PWD/.wrangler/login` (keeps the client's account apart from any other Cloudflare account on this computer; needed in every new terminal), `npx wrangler login` (sign in to the **client's** account), `npx wrangler d1 create sharp-hd-portal`, `npx wrangler kv namespace create PHOTOS`, put both numbers in `wrangler.jsonc`, `npx wrangler d1 execute sharp-hd-portal --remote --file schema.sql`, `npm run deploy`, then `openssl rand -hex 32 | npx wrangler secret put PORTAL_KEY`. Do not change that secret later: all sign-ins and the saved mailbox password depend on it.
- After changes to the website: `npm run deploy`. What the client has put in stays as it is. After the client's first save, changes to `v2/data/content.json` no longer reach the online version.
- Browsers keep `/models/`, `/images/`, `/shared/fonts/`, `/shared/vendor/` and `/shared/brands/` for a week (`_headers` in `build.mjs`). Give a changed picture or model a new file name, or returning visitors see the old one for some days. Pages are kept for ten seconds and scripts and styles for two minutes, so the next page is there when the lift doors have closed.
- Sign-ins are made with a private link: `npm run invite -- https://the-address`. It works once, for seven days. Used with an email that already has a sign-in, it sets a new password. Nobody can create a sign-in without such a link.
- Passwords are scrambled in the browser before they are sent (PBKDF2, 600,000 rounds) and again on the server. The mailbox password for the email alerts is encrypted. Email goes out on port 465 only.
- Online the website sits at the top address (`/`, `/services/`, `/work/`, `/brands/`, `/about/`, `/contact/`, `/admin/`). Old links that start with `/v2/` lead to the new ones.
- To try it on this computer: put `PORTAL_KEY=` and 64 letters and numbers in `cloudflare/.dev.vars`, run the schema with `--local`, then `npm run dev`.

## Search engines and visitor numbers

`cloudflare/build.mjs` adds what search engines need while it builds the online version: the full address of each page, the picture and text for link previews (`shared/preview.jpg`), business data, the common questions as data, `sitemap.xml` and `robots.txt`. Three settings are in `cloudflare/site.json`:

| Setting | Meaning |
|---|---|
| `address` | The address visitors use, without a slash at the end |
| `launched` | `false` keeps the whole website out of Google. With `true` the build stops as long as projects or brands marked "Sample" are shown |
| `analytics` | The client's Google Analytics number, `G-` and letters. Empty means that nothing is counted and nothing loads from Google |

Launch: connect the client's domain to the Worker, set `address` to it and `launched` to `true`, `npm run deploy`, then send `/sitemap.xml` in Google Search Console and Bing Webmaster Tools. **Before the domain moves to Cloudflare, copy its email records, and point MX at `mail.` instead of the main name.** Otherwise the company's email stops.

With a number set, `v2/js/visits.js` counts page views, sent enquiries, and taps on phone, WhatsApp and email. It never sends what people type, uses no advertising features, and stays off for browsers that ask not to be tracked. Visitors can switch it off on the privacy page.

## Where things are

| File | What it does |
|---|---|
| `index.html` | The page with both designs, prices and what each includes |
| `v2/index.html` | All text for Premium |
| `v2/work/index.html`, `v2/brands/index.html` | The pages "Our work" and "Brands" of Premium |
| `v2/services/index.html`, `v2/privacy/index.html` | Services with common questions, and the privacy page |
| `v2/services/page/index.html`, `v2/js/services.js` | The page of one lift type or service, and what is written into it |
| `v2/contact/index.html` | Contact: phone, WhatsApp, email, office and the enquiry form. Links with `?about=Home lifts` choose the lift type in the form |
| `404.html` | Only for the preview on GitHub Pages |
| `v2/about/index.html` | About us, with the bronze light of the home page (`.gold` in `v2/css/pages.css`). Text, brands, office, dealers and photo come from the client's brochure of August 2025; phone and email stay those of the newer request for quotation |
| `v2/js/visits.js` | Google Analytics, only in the online version and only with a number in `site.json` |
| `shared/preview.jpg` | The picture WhatsApp and others show with a link |
| `v2/js/doors.js` | The lift: doors and floor display for going up and between pages, and the menu of the pages on phones. The next page is fetched as soon as the pointer is on its link. Going down, the page scrolls (`main.js` decides) |
| `v2/js/pages.js` | Puts the services, projects, clients and brands on their pages, and runs the form on Contact |
| `v2/admin/` | The client's portal |
| `cloudflare/` | The online version: website, portal and database on Cloudflare |
| `v2/js/main.js` | Links scrolling to the scenes, titles, floor buttons, labels |
| `v2/js/live.js` | Loads the scenes and draws the one or two on screen |
| `v2/js/stage.js` | Colours, lamps, glow, the floor that slides past, grain |
| `v2/js/rooms.js` | Draws every room: metal, glass, polished floors, moving parts |
| `v2/js/lift.js` | Draws the lift that comes apart in "How we work" |
| `v2/models/` | Shapes, movements, patterns and the light on every wall. About 3 MB for the whole ride |
| `v2/js/film.js`, `v2/js/unpack.js` | Player for the older film. Not loaded unless the address ends in `?film` |
| `v2/images/` | Steel and bronze of the doors, photos of the lift types (`services/`), logos of clients and brands |
| `v1/index.html`, `v1/style.css` | Static |
| `v1/images/` | Free photos (CC0), listed in `CREDITS.txt`. Swap them for the client's own project photos |
| `shared/` | Fonts and the enquiry form used by both |
| `shared/vendor/three.js` | three.js, the 3D library (MIT licence) |
| `tools/film.py` | The 3D scenes, lamps and camera moves, for Blender |
| `tools/live.sh` | Writes scenes from Blender into `v2/models` (uses `live.py`, `live_clean.py`, `live_pack.py`) |
| `tools/live_parts.sh` | The same for the lift that comes apart |
| `tools/serve.py`, `tools/portal.py` | Show the sites on this computer, and answer the portal |
| `tools/kaggle.py`, `render.sh`, `finish.sh`, `sharpen.swift`, `ground.py`, `shapes.sh`, `shapes.py`, `grade.py` | Only for the older film |

## Change a scene

Edit its function in `tools/film.py`, then write it again. One scene takes 2 to 6 minutes on an M1 laptop:

```
tools/live.sh hospital
```

This works out the light in the room once and saves it as pictures, so the page only has to draw metal, glass and reflections. `ARGS=--nobake tools/live.sh hospital` keeps the light and writes only shapes and movements.

## Licences

Archivo and Doto are SIL Open Font License. Copies are next to the files.

Pictures in `v2/images/services/`: passenger, panoramic, home, hospital, goods and escalator are made from the website's own scenes. Hydraulic and dumbwaiter come from the client's former website. Walkway is CC0, https://wordpress.org/photos/photo/81565e9251/.
