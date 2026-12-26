# SHARP HD Elevators & Escalators: two website designs

| Address | Design |
|---|---|
| `/v1/` | 3D lift ride. Scrolling takes you down a working tower, from sunrise on the roof to the lobby at night. |
| `/v2/` | Static website with the same information and still pictures. |
| `/` | Page that links to both |

Plain HTML, CSS and JavaScript. There is no build step and nothing loads from other servers, so GitHub Pages can host the folder as it is.

## Run it on your computer

```
python3 -m http.server 8000
```

Open http://localhost:8000/v1/. Opening the file directly will not work, because browsers block 3D files loaded that way.

## Before launch

1. Put the real WhatsApp number, phone and email in `shared/enquiry.js`. Until then, the form opens WhatsApp or email without a recipient.
2. Remove the `noindex` line from `v1/index.html` or `v2/index.html`. It keeps the preview out of Google.
3. Swap the text name for the client's logo.
4. Have the client check every sentence about their services.

## Where things are

| File | What it does |
|---|---|
| `v1/index.html` | All text for the 3D version |
| `v1/js/scene.js` | Tower, sky, moving equipment and the camera position for each floor (`STOPS`) |
| `v1/js/lift.js` | Lift cars, doors and machine |
| `v1/js/main.js` | Links scrolling to the lift, floor buttons, opening doors |
| `v2/index.html`, `v2/style.css` | The static version |
| `shared/` | Fonts, three.js and the enquiry form used by both |
| `tools/build_tower.py` | Builds the rooms in Blender and bakes their lighting |
| `tools/compress.sh` | Shrinks the 3D files after a bake |

To change a room, edit its function in `tools/build_tower.py`, then:

```
blender -b --factory-startup -P tools/build_tower.py -- --part f4 --res 2048 --spp 48 --font wide.ttf
tools/compress.sh f4
```

## Licences

three.js is MIT. Archivo and Doto are SIL Open Font License. Copies are next to the files.
