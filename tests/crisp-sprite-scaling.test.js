import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Run the engine's real resample()/dominantDownscale() against a tiny in-memory canvas.
const engine = fs.readFileSync(new URL('../src/engine.js', import.meta.url), 'utf8');
const grab = name => { const start = engine.indexOf(name); assert.ok(start >= 0, name); let depth = 0, i = engine.indexOf('{', start);
  for (; i < engine.length; i++) { if (engine[i] === '{') depth++; else if (engine[i] === '}' && --depth === 0) break; } return engine.slice(start, i + 1); };

class FakeCanvas {
  constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); this.smoothedDraws = 0; }
  getContext() {
    const c = this;
    return {
      imageSmoothingEnabled: true, imageSmoothingQuality: 'low',
      drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh) {
        if (this.imageSmoothingEnabled && (sw !== dw || sh !== dh)) c.smoothedDraws++;
        for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
          const px = Math.min(src.width - 1, sx + Math.floor(x * sw / dw)), py = Math.min(src.height - 1, sy + Math.floor(y * sh / dh));
          const s = (py * src.width + px) * 4, d = ((dy + y) * c.width + dx + x) * 4;
          for (let k = 0; k < 4; k++) c.data[d + k] = src.data[s + k];
        }
      },
      getImageData(x, y, w, h) { return { data: new Uint8ClampedArray(c.data) }; },
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
      putImageData(img) { c.data.set(img.data); }
    };
  }
}
const context = { Math, Map, Uint8ClampedArray, mkCanvas: (w, h) => new FakeCanvas(w, h), sharpen: () => {}, out: null };
vm.runInNewContext(`const PIXEL_ART_MAX = 256;\n${grab('function dominantDownscale')}\n${grab('function resample')}\nout = { resample, dominantDownscale };`, context);
const { resample } = context.out;

// A pixel-art sprite: transparent background, dark outline, two body colours.
function sprite(w, h) {
  const c = new FakeCanvas(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, inside = x > w * 0.2 && x < w * 0.8 && y > h * 0.1 && y < h * 0.95;
    if (!inside) continue;
    const edge = x < w * 0.25 || x > w * 0.75 || y < h * 0.15 || y > h * 0.9;
    const rgb = edge ? [20, 16, 24] : (x + y) % 6 < 3 ? [200, 60, 50] : [240, 220, 120];
    c.data.set([...rgb, 255], i);
  }
  return c;
}
const colours = c => { const s = new Set(); for (let i = 0; i < c.data.length; i += 4) s.add(c.data[i + 3] ? c.data.slice(i, i + 3).join(',') : 'clear'); return s; };
const alphas = c => { const s = new Set(); for (let i = 3; i < c.data.length; i += 4) s.add(c.data[i]); return s; };

test('enlarging a sprite copies pixels exactly instead of smoothing them', () => {
  const src = sprite(16, 24), out = resample(src, 0, 0, 16, 24, 32, 48);
  assert.equal(out.smoothedDraws, 0, 'no smoothed draw');
  for (const c of colours(out)) assert.ok(colours(src).has(c), 'no blended colour ' + c);
  assert.deepEqual([...alphas(out)].sort(), [0, 255]);
});

test('shrinking pixel art keeps only original colours and hard alpha', () => {
  for (const [sw, sh, w, h] of [[48, 48, 30, 30], [32, 32, 24, 24], [64, 64, 16, 16], [40, 40, 16, 16]]) {
    const src = sprite(sw, sh), out = resample(src, 0, 0, sw, sh, w, h);
    assert.equal(out.smoothedDraws, 0, `${sw}->${w} not smoothed`);
    for (const c of colours(out)) assert.ok(colours(src).has(c), `${sw}->${w} keeps original colour ${c}`);
    assert.deepEqual([...alphas(out)].sort((a, b) => a - b), [0, 255], 'alpha stays hard');
    assert.ok(colours(out).has('20,16,24'), 'the dark outline survives');
  }
});

test('only large painted art is interpolated, and classic mode never is', () => {
  const big = sprite(300, 300);
  assert.ok(resample(big, 0, 0, 300, 300, 100, 100).smoothedDraws > 0, 'large painted art is smoothed');
  assert.equal(resample(big, 0, 0, 300, 300, 100, 100, false).smoothedDraws, 0, 'classic mode stays nearest-neighbour');
  assert.equal(resample(sprite(48, 48), 0, 0, 48, 48, 30, 30, false).smoothedDraws, 0);
});

test('sprite builder and HD atlas paths use the crisp resampler', () => {
  assert.match(engine, /function scaled\(img, w, h\) \{\s*\/\/[^\n]*\n\s*return resample\(img, 0, 0, img\.width, img\.height, w, h,/);
  assert.match(engine, /c = resample\(packImage, 0, 0, packImage\.width, packImage\.height, w, h\); hdReady = true;/);
  assert.match(engine, /c = resample\(atlas, sx, sy, sw, sh, w, h\); hdReady = true;/);
});
