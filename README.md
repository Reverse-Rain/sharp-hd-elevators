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
2. Remove the `noindex` line from `v2/index.html`, `v2/work/index.html` and `v2/brands/index.html`, or from `v1/index.html`. It keeps the preview out of Google.
3. Swap the text name for the client's logo.
4. Have the client check every sentence about their services.
5. Replace every sample project and sample logo. `grep -c '"sample": true' v2/data/content.json; grep -c 'class="sample"' v1/index.html` counts what is left. The preview on GitHub Pages may show them, marked "Sample" and hidden from Google. The client's own address may not, until both say 0.
6. Connect the portal to the client's database (see below), or leave `v2/admin/` out.

## Our work and Brands

- **Premium:** both have a page of their own, `v2/work/` and `v2/brands/` (looks in `v2/css/pages.css`). What they show comes from `v2/data/content.json`, which the portal writes. The first project opens the page over the whole screen, so give it the best wide photo.
- **Do not edit `v2/data/content.json` by hand once the portal has saved something.** The portal keeps the full list in `.portal/content.json` and writes over the other file at the next save.
- **Static:** written in `v1/index.html`, with photos of 1080 x 720 in `v1/images/work/` and logos in `shared/brands/`. The portal does not change this design.
- Show only projects, names and logos the client has permission to use.

## Enquiries

Where the portal answers, the form in Premium has the buttons "Send enquiry" and "Send on WhatsApp". Both keep the enquiry in the portal. Where it does not answer, as on GitHub Pages, the form opens WhatsApp or the visitor's email app as before. Enquiries hold names and phone numbers: before launch, agree with the client how long they are kept and say so on the website. 

**Email alerts:** in the portal, Enquiries > Email alerts. The website signs in to one of the company's own mailboxes and sends from there, so no other service is involved and there is nothing to pay. It needs the mailbox, its password and the mail server (`mail.sharphdelevators.com` for the client's domain; Gmail works with an app password). A separate mailbox, used only for the website, is the safest choice, because the password is stored: for now in `.portal/mail.json`, readable only by this computer's user. It is never sent back to the browser, and never sent over a connection that is not secure (port 465, or 587 with STARTTLS). The settings are saved only after a test email has worked. At launch the password belongs in an encrypted secret, not as plain text in the database.

## The portal

The client reads enquiries, and adds and changes projects and brands, at `/v2/admin/`. For now it works only on this computer, at http://localhost:8123/v2/admin/ while `tools/serve.py` runs. On GitHub Pages the same address shows a **test version** for the client (`v2/js/preview.js`): a test sign-in and sample enquiries. The code is public, so the test sign-in protects nothing: keep nothing private there. What they change there stays in their own browser, and only they see it on Our work and Brands. On any other address it is off. Remove it when the version with the database is ready; the top of the file says how.

- The first visit asks for an email and a password. To start again with a new sign-in, delete `.portal/login.json`. There is no password reset yet.
- There is no database. `tools/portal.py` keeps everything in files: `.portal/` (full list, last 50 versions, enquiries, sign-in; never in git), `v2/data/content.json` (what visitors see) and `v2/uploads/` (photos and logos).
- Photos are made smaller in the browser before they are sent. Logos lose a plain background and are saved as PNG.

**Adding the database later,** in an account that belongs to the client: it has to answer the same addresses as `Portal.answer` in `tools/portal.py`: `session`, `setup`, `login`, `logout`, `content` (read and save), `photo`, `enquiry` (open to every visitor, so keep its checks and its limit), `enquiries` (read, mark, delete) and `mail` (email alerts), all under `/v2/api/`. It must also serve `v2/data/content.json` and `v2/uploads/`. The portal and the pages then stay as they are. Set up the client's sign-in before the address is public, because the first visitor may create it.

## Where things are

| File | What it does |
|---|---|
| `index.html` | The page with both designs, prices and what each includes |
| `v2/index.html` | All text for Premium |
| `v2/work/index.html`, `v2/brands/index.html` | The pages "Our work" and "Brands" of Premium |
| `v2/js/doors.js` | The lift: doors and floor display for going up and between pages. Going down, the page scrolls (`main.js` decides) |
| `v2/js/pages.js` | Puts the projects and brands on those two pages |
| `v2/admin/` | The client's portal |
| `v2/js/preview.js` | Lets the client try the portal on GitHub Pages, without a server |
| `v2/js/main.js` | Links scrolling to the scenes, titles, floor buttons, labels |
| `v2/js/live.js` | Loads the scenes and draws the one or two on screen |
| `v2/js/stage.js` | Colours, lamps, glow, the floor that slides past, grain |
| `v2/js/rooms.js` | Draws every room: metal, glass, polished floors, moving parts |
| `v2/js/lift.js` | Draws the lift that comes apart in "How we work" |
| `v2/models/` | Shapes, movements, patterns and the light on every wall. About 3 MB for the whole ride |
| `v2/js/film.js`, `v2/js/unpack.js` | Player for the older film. Not loaded unless the address ends in `?film` |
| `v2/images/` | Steel and bronze of the doors that close when going back to the top |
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
