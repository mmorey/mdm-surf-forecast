import { directionAt, heightAt, insideModel } from "./waves.js";

const AREA_PER_CREST = 900;
const SPEED = 16;
const FADE_SECONDS = 0.5;
const COLOR = [205, 235, 230], DIM = [85, 176, 177];
// Waves this high or higher get the brightest lines.
const BRIGHT_FT = 12;
const MIN_SEA = 0.6;
const still = matchMedia("(prefers-reduced-motion: reduce)");

/** Short lines that drift the way the waves travel. `toLonLat` turns a position on the canvas into degrees. */
export function moveCrests(canvas, toLonLat) {
  const context = canvas.getContext("2d");
  let width = 0, height = 0, crests = [], waves = null, step = null, before = 0, running = 0, onScreen = true;
  const fresh = age => ({ x: Math.random() * width, y: Math.random() * height, age, life: 2.5 + Math.random() * 2 });

  function draw(seconds) {
    context.clearRect(0, 0, width, height);
    if (step == null) return;
    context.lineCap = "round";
    crests.forEach((crest, n) => {
      crest.age += seconds;
      const [lon, lat] = insideModel(waves, ...toLonLat(crest.x, crest.y)), water = heightAt(waves, step, lon, lat), from = directionAt(waves, step, lon, lat);
      if (!water || water.sea < MIN_SEA || from == null || crest.age > crest.life) { crests[n] = fresh(0); return; }
      const angle = from * Math.PI / 180, dx = -Math.sin(angle), dy = Math.cos(angle);
      crest.x += dx * seconds * SPEED;
      crest.y += dy * seconds * SPEED;
      const half = 2.5 + water.ft * 0.75, bow = 1 + water.ft * 0.25, bright = Math.min(1, water.ft / BRIGHT_FT), { x, y } = crest;
      context.globalAlpha = still.matches ? 0.9 : Math.max(0, Math.min(1, crest.age / FADE_SECONDS, (crest.life - crest.age) / FADE_SECONDS));
      context.strokeStyle = `rgb(${COLOR.map((c, i) => Math.round(DIM[i] + (c - DIM[i]) * bright))})`;
      context.lineWidth = 1 + water.ft * 0.1;
      context.beginPath();
      context.moveTo(x - dy * half - dx * bow, y + dx * half - dy * bow);
      context.quadraticCurveTo(x + dx * bow, y + dy * bow, x + dy * half - dx * bow, y - dx * half - dy * bow);
      context.stroke();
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
      // A new crest can start on land, so a still picture needs a few tries to fill the water.
      for (let i = 0; i < 12; i++) draw(0);
    } else if (onScreen) running = requestAnimationFrame(frame);
  }
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; run(); }).observe(canvas);

  return {
    resize(w, h) {
      const ratio = Math.min(2, devicePixelRatio);
      [width, height] = [w, h];
      [canvas.width, canvas.height] = [w * ratio, h * ratio];
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      crests = Array.from({ length: Math.round(w * h / AREA_PER_CREST) }, () => fresh(Math.random() * 2));
      run();
    },
    show(newWaves, newStep) {
      if (newWaves === waves && newStep === step) return;
      [waves, step] = [newWaves, newStep];
      run();
    },
  };
}
