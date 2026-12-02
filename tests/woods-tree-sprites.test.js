import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';

// Decode the 8-bit RGBA, non-interlaced woods sheet so the crops can be checked against its real pixels.
function decodePng(buffer) {
  const width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20);
  assert.equal(buffer[24], 8, 'bit depth'); assert.equal(buffer[25], 6, 'RGBA'); assert.equal(buffer[28], 0, 'not interlaced');
  const chunks = [];
  for (let at = 8; at < buffer.length;) {
    const length = buffer.readUInt32BE(at), type = buffer.toString('ascii', at + 4, at + 8);
    if (type === 'IDAT') chunks.push(buffer.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(chunks)), stride = width * 4, out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? out[y * stride + i - 4] : 0, b = y ? out[(y - 1) * stride + i] : 0, c = i >= 4 && y ? out[(y - 1) * stride + i - 4] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predict = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      out[y * stride + i] = (row[i] + predict) & 255;
    }
  }
  return { width, height, at: (x, y) => out.subarray((y * width + x) * 4, (y * width + x) * 4 + 4) };
}

const source = fs.readFileSync(new URL('../src/scenes_world.js', import.meta.url), 'utf8');
const crops = Function('return ' + source.match(/const WOODS_CROPS = (\{[\s\S]*?\});/)[1])();
const heights = Function('return ' + source.match(/const WOODS_HEIGHT = (\{[^}]*\})/)[1])();
const sheet = decodePng(fs.readFileSync(new URL('../assets/woods_pixels.png', import.meta.url)));

test('woods crops are trees with a transparent margin, one sprite each and no opaque water', () => {
  for (const [name, [x, y, w, h]] of Object.entries(crops)) {
    assert.ok(x >= 0 && y >= 0 && x + w <= sheet.width && y + h <= sheet.height, name + ' fits on the sheet');
    let opaque = 0, water = 0;
    const seen = new Set(), solid = (px, py) => sheet.at(px, py)[3] > 0;
    for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) {
      const [r, g, b, a] = sheet.at(px, py);
      if (!a) continue;
      opaque++;
      if (Math.abs(r - 36) <= 12 && Math.abs(g - 159) <= 14 && Math.abs(b - 222) <= 14) water++;
      const onEdge = px === x || py === y || px === x + w - 1 || py === y + h - 1;
      assert.ok(!onEdge, `${name} crop cuts through a sprite at ${px},${py}`);
    }
    assert.equal(water, 0, name + ' has no water-blue pixels');
    // exactly one connected sprite inside the crop (8-way)
    let groups = 0;
    for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) {
      if (!solid(px, py) || seen.has(px + ',' + py)) continue;
      const stack = [[px, py]]; seen.add(px + ',' + py); let size = 0;
      while (stack.length) {
        const [cx, cy] = stack.pop(); size++;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy, key = nx + ',' + ny;
          if (nx >= x && ny >= y && nx < x + w && ny < y + h && !seen.has(key) && solid(nx, ny)) { seen.add(key); stack.push([nx, ny]); }
        }
      }
      if (size > 20) groups++;
    }
    assert.equal(groups, 1, name + ' holds exactly one sprite');
    assert.ok(opaque > 300, name + ' is a full tree, not a scrap');
    assert.ok(heights[name] >= 24 && heights[name] <= 40, name + ' has a sensible drawn height');
  }
});

test('every tree tile variant resolves to a cropped tree sprite', () => {
  const variants = source.match(/const variants = ([^;]*);/)[1];
  for (const name of variants.match(/'([a-z]+)'/g).map(s => s.slice(1, -1))) assert.ok(crops[name], 'variant ' + name + ' has a crop');
  for (const old of ['rooted', 'leafy', 'round']) assert.ok(!(old in crops), old + ' (a ground or water piece) is not used as a tree');
});
