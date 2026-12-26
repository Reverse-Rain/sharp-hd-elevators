# SHARP HD Elevators & Escalators: two website designs

| Address | Design |
|---|---|
| `/v1/` | A 3D film you play by scrolling. The lift doors open and you ride down, one product per floor. |
| `/v2/` | Static website with the same information and still pictures. |
| `/` | Page that links to both |

Plain HTML, CSS and JavaScript. There is no build step and nothing loads from other servers, so GitHub Pages can host the folder as it is.

## Run it on your computer

```
python3 tools/serve.py
```

Open http://localhost:8123/v1/. Opening the file directly will not work, because browsers block 3D files loaded that way.

## Before launch

1. Put the real WhatsApp number, phone and email in `shared/enquiry.js`. Until then, the form opens WhatsApp or email without a recipient.
2. Remove the `noindex` line from `v1/index.html` or `v2/index.html`. It keeps the preview out of Google.
3. Swap the text name for the client's logo.
4. Have the client check every sentence about their services.

## Where things are

| File | What it does |
|---|---|
| `v1/index.html` | All text for the 3D version |
| `v1/js/film.js` | Plays the film. Between two frames it draws the 3D shapes where they really are and lays the frames over them, so edges stay exact at any scroll speed |
| `v1/js/unpack.js` | Unpacks pictures and shapes beside the page, so scrolling never waits |
| `v1/js/main.js` | Links scrolling to the film, titles, floor buttons, labels |
| `v1/film/` | The finished frames: `wide` for computers, `tall` for phones, `sharp_…` the same frames larger for when the page stands still, `shapes` the 3D shapes and camera moves |
| `v2/index.html`, `v2/style.css` | The static version |
| `shared/` | Fonts and the enquiry form used by both |
| `tools/film.py` | The 3D scenes, lights and camera moves, for Blender |
| `tools/kaggle.py` | Renders the film on Kaggle and brings it back |
| `tools/render.sh` | Renders on your own computer instead, gently |
| `tools/finish.sh` | Enlarges and sharpens the frames, exports the shapes, and runs the steps below. Mac only |
| `tools/serve.py` | Shows the sites on this computer |
| `tools/sharpen.swift`, `ground.py`, `shapes.sh`, `shapes.py` | The steps: enlarge, put G on the ground-floor sign, write the 3D shapes for the page |
| `tools/grade.py` | Adds glow and colour, and writes the small web files |

## Change a shot

Edit its function in `tools/film.py`, then render on Kaggle's free graphics cards:

```
python tools/kaggle.py test      one picture per shot
python tools/kaggle.py full      the whole film
python tools/kaggle.py status
python tools/kaggle.py pull      puts the frames in .render/kaggle_film (they need tools/finish.sh before they fit the page)
```

`tools/render.sh` does the same on your own computer: slowly, one frame at a time, pausing if memory runs low. It needs the sign font `dots.ttf` (Doto, weight 900) in `.render/fonts`.

## Licences

Archivo and Doto are SIL Open Font License. Copies are next to the files.
