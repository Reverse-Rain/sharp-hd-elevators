# SHARP HD Elevators & Escalators: two website designs

| Address | Design |
|---|---|
| `/v1/` | A 3D film you play by scrolling. The lift doors open and you ride down, one product per floor. |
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
| `v1/js/film.js` | Plays the film frames, with the floor-to-floor slide, grain and dust |
| `v1/js/main.js` | Links scrolling to the film, titles, floor buttons, labels |
| `v1/film/` | The finished frames: `wide` for computers, `tall` for phones |
| `v2/index.html`, `v2/style.css` | The static version |
| `shared/` | Fonts and the enquiry form used by both |
| `tools/film.py` | The 3D scenes, lights and camera moves, for Blender |
| `tools/kaggle.py` | Renders the film on Kaggle and brings it back |
| `tools/render.sh` | Renders on your own computer instead, gently |
| `tools/finish.sh` | Sharpens the frames, makes one more between every two so scrolling is smooth, and runs the steps below. Mac only |
| `tools/enhance.swift`, `shaft_blur.py`, `ground.py` | The steps: enlarge and add frames, repair the shaft ride, put G on the ground-floor sign |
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
