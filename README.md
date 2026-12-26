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

1. Put the real WhatsApp number, phone and email in `shared/enquiry.js`. Until then, the form opens WhatsApp or email without a recipient.
2. Remove the `noindex` line from `v2/index.html` or `v1/index.html`. It keeps the preview out of Google.
3. Swap the text name for the client's logo.
4. Have the client check every sentence about their services.

## Where things are

| File | What it does |
|---|---|
| `index.html` | The page with both designs, prices and what each includes |
| `v2/index.html` | All text for Premium |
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
| `tools/serve.py` | Shows the sites on this computer |
| `tools/kaggle.py`, `render.sh`, `finish.sh`, `sharpen.swift`, `ground.py`, `shapes.sh`, `shapes.py`, `grade.py` | Only for the older film |

## Change a scene

Edit its function in `tools/film.py`, then write it again. One scene takes 2 to 6 minutes on an M1 laptop:

```
tools/live.sh hospital
```

This works out the light in the room once and saves it as pictures, so the page only has to draw metal, glass and reflections. `ARGS=--nobake tools/live.sh hospital` keeps the light and writes only shapes and movements.

## Licences

Archivo and Doto are SIL Open Font License. Copies are next to the files.
