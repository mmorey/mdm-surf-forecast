import { directionAt, heightAt, insideModel, windSpeedAt } from "./waves.js";

const FADE_SECONDS = 0.5, LABEL_FADE_PX = 8;
const MIN_SEA = 0.6;
const EDGE = "rgb(11 26 48 / 0.6)", TRIES = 4;
// Both shapes point north. `room` is the area of sea for each mark, and `pace` its speed in pixels a second.
const CREST = new Path2D("M-6 2.5Q0 -4 6 2.5"), ARROW = new Path2D("M0 -7L4 -1H1V7H-1V-1H-4Z");
const WAVES = { room: 2200, pace: () => 14 }, WIND = { room: 3000, pace: mph => 6 + mph };
const still = matchMedia("(prefers-reduced-motion: reduce)");

/** Marks that drift over the sea: curved lines the way the waves travel, or arrows the way the wind blows. `toLonLat` turns a position on the canvas into degrees. */
export function moveMarks(canvas, toLonLat) {
  const context = canvas.getContext("2d");
  let width = 0, height = 0, marks = [], waves = null, wind = null, step = null, labels = [], before = 0, running = 0, onScreen = true;

  /** The direction and speed of a mark at a place, or null on land. Only the wave model knows where the sea is. */
  function motionAt(x, y) {
    const [lon, lat] = toLonLat(x, y), at = insideModel(waves, lon, lat), water = heightAt(waves, wind ? 0 : step, ...at);
    if (!water || water.sea < MIN_SEA) return null;
    const place = wind ? insideModel(wind, lon, lat) : at, from = directionAt(wind ?? waves, step, ...place);
    return from == null ? null : { angle: (from + 180) * Math.PI / 180, pace: wind ? WIND.pace(windSpeedAt(wind, step, ...place)) : WAVES.pace() };
  }

  /** A new mark at the emptiest of a few random places at sea. */
  function fresh() {
    let best = null, most = -1;
    for (let i = 0; i < TRIES; i++) {
      const x = Math.random() * width, y = Math.random() * height;
      const room = marks.reduce((least, mark) => mark ? Math.min(least, Math.hypot(mark.x - x, mark.y - y)) : least, Infinity);
      if (room > most && motionAt(x, y)) [best, most] = [{ x, y, age: 0, life: 2.5 + Math.random() * 2 }, room];
    }
    return best;
  }

  const besideLabels = (x, y) => labels.reduce((least, box) =>
    Math.min(least, Math.hypot(Math.max(box.x - x, 0, x - box.x - box.width), Math.max(box.y - y, 0, y - box.y - box.height)) / LABEL_FADE_PX), 1);

  function draw(seconds) {
    context.clearRect(0, 0, width, height);
    marks.forEach((mark, n) => {
      const motion = mark && motionAt(mark.x, mark.y);
      if (!motion || (mark.age += seconds) > mark.life) { marks[n] = fresh(); return; }
      mark.x += Math.sin(motion.angle) * seconds * motion.pace;
      mark.y -= Math.cos(motion.angle) * seconds * motion.pace;
      context.save();
      context.globalAlpha = besideLabels(mark.x, mark.y) * (still.matches ? 0.9 : Math.max(0, Math.min(1, mark.age / FADE_SECONDS, (mark.life - mark.age) / FADE_SECONDS)));
      context.translate(mark.x, mark.y);
      context.rotate(motion.angle);
      context.lineCap = context.lineJoin = "round";
      context.strokeStyle = EDGE;
      context.lineWidth = wind ? 2 : 3.5;
      context.stroke(wind ? ARROW : CREST);
      if (wind) {
        context.fillStyle = "#fff";
        context.fill(ARROW);
      } else {
        context.strokeStyle = "#fff";
        context.lineWidth = 1.5;
        context.stroke(CREST);
      }
      context.restore();
    });
  }

  function frame(now) {
    draw(Math.min(0.05, (now - before) / 1000));
    before = now;
    running = requestAnimationFrame(frame);
  }
  function run() {
    cancelAnimationFrame(running);
    running = 0;
    if (still.matches || step == null) {
      // A place on land gives no mark, so a still picture needs a few tries to fill the sea.
      for (let i = 0; i < 12; i++) draw(0);
    } else if (onScreen) running = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; run(); }).observe(canvas);

  function fill() {
    marks = [];
    if (step == null) return;
    const across = 20, atSea = Array.from({ length: across ** 2 }, (_, i) => motionAt((i % across + 0.5) / across * width, (Math.floor(i / across) + 0.5) / across * height)).filter(Boolean).length;
    const count = Math.round(width * height * atSea / across ** 2 / (wind ? WIND : WAVES).room);
    for (let i = 0; i < count; i++) {
      const mark = fresh();
      // Different ages keep the marks from fading together.
      marks.push(mark && { ...mark, age: Math.random() * mark.life });
    }
  }

  return {
    resize(w, h) {
      const ratio = Math.min(2, devicePixelRatio);
      [width, height] = [w, h];
      [canvas.width, canvas.height] = [w * ratio, h * ratio];
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      fill();
      run();
    },
    /** `wind` is null for the waves. The marks fade near `boxes`, so that the labels stay easy to read. */
    show(newWaves, newWind, newStep, boxes) {
      labels = boxes;
      const shown = newWaves ? newStep : null;
      if (newWaves === waves && newWind === wind && shown === step) return still.matches ? run() : undefined;
      const same = newWaves === waves && newWind === wind && step != null && shown != null;
      [waves, wind, step] = [newWaves, newWind, shown];
      if (!same) fill();
      run();
    },
  };
}
