// The page's scenes, drawn live with three.js: nothing is a recorded picture, so every screen refresh shows the scene exactly where the scroll is.
// Offers the page the same controls as the older film player (film.js), which ?film still shows.
import { createStage, SLAB, clamp } from './stage.js';
import { createRoom } from './rooms.js';
import { createLift } from './lift.js';

export const SHOTS = { doors: 44, parts: 54, tower: 20, home: 20, hospital: 20, goods: 20, escalator: 20, shaft: 36, ground: 24 }; // the length of every scene, counted as the film did
const SAME = { ground: 'doors' }, LAST = shot => SHOTS[SAME[shot] || shot] - 1; // the ground floor is the opening doors with another letter
const LINES = 1080; // picture lines drawn at most. With four samples a dot this is sharp on a double density screen too

export function createFilm(canvas, base) {
  const stage = createStage(canvas), scenes = new Map(), ready = new Map(), at = new URL(base.endsWith('/') ? base : base + '/', location.href); let share = 0, soft = 1, log = [];
  // draws a new scene once out of sight, so everything it needs is in place before it slides into view
  const warm = s => { const v = { t: 0, look: { x: 0, y: 0 }, time: 0, slot: 1, shift: 0 }; s.prepare(v); stage.into(stage.shot, 0, 0, stage.SW, stage.SH); s.paint(v); };
  const load = shot => { const k = SAME[shot] || shot; if (!ready.has(k)) ready.set(k, (k === 'parts' ? createLift(stage, at) : createRoom(stage, k, at, Math.min(screen.width, screen.height) < 600)).then(s => { warm(s); scenes.set(k, s); }).catch(e => { ready.delete(k); console.warn(`Could not load ${k}.`, e); })); return ready.get(k); };
  const empty = { prepare() {}, paint() {} }, view = q => ({ scene: scenes.get(SAME[q.shot] || q.shot) || empty, t: clamp(q.frame / LAST(q.shot)), sign: q.shot === 'ground' ? 'G' : 'R' });
  return {
    SLAB, load, live: true, get tall() { return stage.tall; }, has: shot => scenes.has(SAME[shot] || shot), stage, scenes, log, stats: () => ({ ...stage.info(), share: +share.toFixed(3), scenes: [...scenes.keys()] }),
    resize(w, h, ratio) { share = Math.min(1, LINES / (Math.min(h, stage.tall ? 9e9 : h) * ratio)) * soft; stage.size(w, h, ratio, share); return false; },
    soften(to) { soft = to; this.resize(stage.W, stage.H, stage.ratio); },
    draw({ a, b, travel, speed, time, look, calm }) {
      const began = performance.now(), sway = calm ? { x: 0, y: 0 } : { x: look.x + .16 * Math.sin(time * .31), y: look.y + .16 * Math.sin(time * .23 + 1) }, list = [a, b].filter(Boolean).map(q => ({ ...view(q), look: sway, time: calm ? 0 : time }));
      stage.draw({ scenes: list, travel: b ? travel : 0, time, look, sharp: .22, speed: calm ? 0 : speed, calm }); log.push(performance.now() - began); if (log.length > 4000) log.shift(); return stage.rect();
    },
    where: (part, p) => scenes.get('parts').where(part, p),
  };
}
