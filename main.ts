// SPDX-License-Identifier: MIT
// A tiny earnest kitchen robot, dusted in flour, proudly holding a
// hilariously lopsided sourdough loaf. Drawn entirely with signed-distance
// shapes in pure Node (no dependencies, no network), written as a
// deterministic 1024x1024 PNG to /output/entry.png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const buf = new Float32Array(W * H * 3);

type RGB = [number, number, number];
const hex = (s: string): RGB => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  buf[i] += (c[0] - buf[i]) * a;
  buf[i + 1] += (c[1] - buf[i + 1]) * a;
  buf[i + 2] += (c[2] - buf[i + 2]) * a;
}

// Paint every pixel in a bounding box whose signed distance fn(x,y) is
// inside (d<0), with 1px anti-aliased edges. Alpha may vary per pixel.
function paint(
  x0: number, y0: number, x1: number, y1: number,
  sdf: (x: number, y: number) => number,
  color: RGB, alpha = 1,
): void {
  const xa = Math.max(0, Math.floor(x0)), xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0)), yb = Math.min(H - 1, Math.ceil(y1));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const d = sdf(x + 0.5, y + 0.5);
      const cov = Math.min(1, Math.max(0, 0.5 - d));
      if (cov > 0) blend(x, y, color, cov * alpha);
    }
  }
}

const rot = (x: number, y: number, deg: number): [number, number] => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [x * c + y * s, -x * s + y * c];
};

function ellipse(cx: number, cy: number, rx: number, ry: number, color: RGB, alpha = 1, deg = 0): void {
  const m = Math.max(rx, ry) + 2;
  paint(cx - m, cy - m, cx + m, cy + m, (x, y) => {
    const [u, v] = rot(x - cx, y - cy, deg);
    return (Math.hypot(u / rx, v / ry) - 1) * Math.min(rx, ry);
  }, color, alpha);
}
const circle = (cx: number, cy: number, r: number, color: RGB, alpha = 1): void =>
  ellipse(cx, cy, r, r, color, alpha);

function rrect(cx: number, cy: number, w: number, h: number, r: number, color: RGB, alpha = 1, deg = 0): void {
  const m = Math.hypot(w, h) / 2 + 2;
  paint(cx - m, cy - m, cx + m, cy + m, (x, y) => {
    const [u, v] = rot(x - cx, y - cy, deg);
    const qx = Math.abs(u) - (w / 2 - r), qy = Math.abs(v) - (h / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  }, color, alpha);
}

function segDist(x: number, y: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t));
}
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, color: RGB, alpha = 1): void {
  paint(Math.min(x1, x2) - w, Math.min(y1, y2) - w, Math.max(x1, x2) + w, Math.max(y1, y2) + w,
    (x, y) => segDist(x, y, x1, y1, x2, y2) - w / 2, color, alpha);
}
function polyline(pts: [number, number][], w: number, color: RGB, alpha = 1): void {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  paint(x0 - w, y0 - w, x1 + w, y1 + w, (x, y) => {
    let d = 1e9;
    for (let i = 0; i + 1 < pts.length; i++)
      d = Math.min(d, segDist(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    return d - w / 2;
  }, color, alpha);
}
// Quadratic bezier stroke, sampled into a polyline.
function curve(p0: [number, number], p1: [number, number], p2: [number, number], w: number, color: RGB, alpha = 1): void {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, u = 1 - t;
    pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
              u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
  polyline(pts, w, color, alpha);
}
function polygon(pts: [number, number][], color: RGB, alpha = 1): void {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [px, py] of pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  paint(x0 - 2, y0 - 2, x1 + 2, y1 + 2, (x, y) => {
    let d = 1e9, inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      d = Math.min(d, segDist(x, y, pts[j][0], pts[j][1], pts[i][0], pts[i][1]));
      if ((pts[i][1] > y) !== (pts[j][1] > y) &&
          x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0])
        inside = !inside;
    }
    return inside ? -d : d;
  }, color, alpha);
}
// Deterministic flour splat: a cluster of overlapping white blobs.
function splat(cx: number, cy: number, r: number, seed: number, color: RGB, alpha = 0.92): void {
  let s = seed >>> 0;
  const rnd = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  ellipse(cx, cy, r * 0.72, r * 0.5, color, alpha);
  for (let i = 0; i < 11; i++) {
    const a = rnd() * Math.PI * 2, d = r * (0.5 + rnd() * 0.7);
    ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.55,
      r * (0.14 + rnd() * 0.2), r * (0.09 + rnd() * 0.13), color, alpha);
  }
}
// Four-point sparkle.
function sparkle(cx: number, cy: number, r: number, color: RGB, alpha = 1): void {
  const pts: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2, rr = i % 2 === 0 ? r : r * 0.22;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  polygon(pts, color, alpha);
}

// ---- PNG encoder (filter 0 rows, zlib level 9: deterministic bytes) ----
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = 0xffffffff;
  for (const b of body) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  const tail = Buffer.alloc(4); tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([len, body, tail]);
}
function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const row = y * (1 + W * 3);
    raw[row] = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3, o = row + 1 + x * 3;
      raw[o] = Math.max(0, Math.min(255, Math.round(buf[i])));
      raw[o + 1] = Math.max(0, Math.min(255, Math.round(buf[i + 1])));
      raw[o + 2] = Math.max(0, Math.min(255, Math.round(buf[i + 2])));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolor
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- The scene: one clear comic idea, readable at a glance ----
// A tiny robot holds up a loaf nearly as big as itself; the loaf sags
// comically to one side while the robot beams with pride under it.
function draw(): void {
  const cream = hex("#fff6e3"), flour = hex("#fffaf0");
  const ink = hex("#5b3a22"), tealDark = hex("#14595c");

  // Warm kitchen wall with a soft arched window glow behind the hero.
  const top = hex("#ffe7ba"), bottom = hex("#ffc98d");
  for (let y = 0; y < H; y++) {
    const c = mix(top, bottom, y / H);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
    }
  }
  rrect(512, 475, 780, 900, 390, hex("#f4bc7e"));
  rrect(512, 475, 744, 864, 372, hex("#fff1d2"));
  circle(838, 158, 74, hex("#ffe39a"), 0.85); // morning sun in the arch
  for (let i = 0; i < 26; i++) { // faint wall polka dots
    const x = 60 + ((i * 173) % 900), y = 70 + ((i * 211) % 680);
    circle(x, y, 9, hex("#f7cd93"), 0.5);
  }

  // Wooden counter.
  polygon([[0, 842], [1024, 842], [1024, 1024], [0, 1024]], hex("#a96a3f"));
  polygon([[0, 842], [1024, 842], [1024, 880], [0, 880]], hex("#c98a52"));
  for (const x of [128, 320, 512, 704, 896]) capsule(x, 884, x, 1024, 7, hex("#8a532c"), 0.65);
  capsule(0, 842, 1024, 842, 8, hex("#8a532c"), 0.8);
  ellipse(490, 878, 265, 34, hex("#7c4a26"), 0.4); // hero shadow

  // Mixing bowl (left) and flour sack (right): two quiet kitchen cues.
  ellipse(178, 806, 96, 30, hex("#1d7a7c"));
  polygon([[86, 806], [270, 806], [238, 872], [118, 872]], hex("#239e97"));
  ellipse(178, 800, 78, 24, flour);
  ellipse(178, 788, 46, 20, flour);
  polygon([[772, 872], [788, 742], [902, 742], [918, 872]], hex("#e8cf9f"));
  polygon([[772, 872], [788, 742], [902, 742], [918, 872]], ink, 0); // (keeps painter honest)
  rrect(845, 738, 128, 44, 16, hex("#d9b978"));
  ellipse(845, 722, 56, 20, flour);
  circle(845, 812, 34, hex("#c98a52"));
  capsule(845, 792, 845, 832, 7, hex("#ffe9b8"));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
    curve([845, 800 + i * 11], [845 + s * 16, 792 + i * 11], [845 + s * 20, 780 + i * 11], 6, hex("#ffe9b8"));

  // Rolling pin resting in spilled flour, bottom-left.
  ellipse(215, 942, 140, 22, flour, 0.8);
  capsule(70, 966, 112, 956, 17, hex("#8a532c"));
  capsule(326, 914, 368, 904, 17, hex("#8a532c"));
  capsule(108, 958, 330, 912, 42, hex("#d9a05f"));
  capsule(116, 946, 322, 902, 13, hex("#f0c184"), 0.9); // cylinder sheen
  splat(300, 954, 36, 77, flour, 0.7);

  // ---- Robot body ----
  ellipse(402, 866, 64, 25, tealDark);
  ellipse(578, 866, 64, 25, tealDark);
  capsule(422, 792, 414, 850, 36, hex("#1d7a7c"));
  capsule(558, 792, 566, 850, 36, hex("#1d7a7c"));
  rrect(490, 718, 294, 254, 78, tealDark);
  rrect(490, 718, 280, 240, 72, hex("#239e97"));
  ellipse(420, 650, 95, 55, hex("#7fd8cf"), 0.55); // body sheen
  // Apron, already well dusted.
  polygon([[402, 652], [578, 652], [604, 830], [376, 830]], hex("#d8c9a8"));
  polygon([[410, 660], [570, 660], [594, 822], [386, 822]], cream);
  curve([438, 662], [490, 612], [542, 662], 15, hex("#e8b04b")); // apron neck strap
  capsule(404, 700, 576, 700, 9, hex("#e8b04b"), 0.85); // waist tie
  ellipse(396, 706, 19, 11, hex("#e8b04b"), 1, -28); // tie bow, left
  ellipse(584, 706, 19, 11, hex("#e8b04b"), 1, 28); // tie bow, right
  rrect(490, 776, 104, 62, 14, hex("#f3e3c2"));
  capsule(448, 750, 532, 750, 7, hex("#d8c9a8"));
  for (const x of [458, 482, 506]) capsule(x, 776, x + 12, 776, 6, hex("#d8c9a8"));

  // Arms raised high, elbows bent under the weight.
  for (const [sx, ex, ey, hx, hy] of [
    [368, 232, 472, 302, 342], [612, 752, 492, 692, 404],
  ] as const) {
    capsule(sx, 652, ex, ey, 54, tealDark);
    capsule(ex, ey, hx, hy, 54, tealDark);
    capsule(sx, 652, ex, ey, 40, hex("#2fb3a8"));
    capsule(ex, ey, hx, hy, 40, hex("#2fb3a8"));
    circle(sx, 652, 34, hex("#1d7a7c"));
    circle(ex, ey, 27, hex("#1d7a7c"));
  }

  // ---- Robot head ----
  circle(302, 498, 36, tealDark); circle(678, 498, 36, tealDark);
  circle(302, 498, 19, hex("#e8b04b")); circle(678, 498, 19, hex("#e8b04b"));
  rrect(490, 628, 90, 44, 16, hex("#1d7a7c")); // neck
  rrect(490, 488, 364, 290, 98, tealDark);
  rrect(490, 488, 350, 276, 92, hex("#bfe8df"));
  ellipse(405, 405, 110, 52, hex("#eafffa"), 0.65); // head sheen
  rrect(490, 498, 288, 208, 72, hex("#173f4a")); // face screen
  ellipse(420, 438, 105, 42, hex("#2b6b7a"), 0.55);

  // Eyes rolled up at the loaf in pure pride, brows high.
  curve([378, 418], [424, 396], [470, 416], 13, hex("#ffe9b8"));
  curve([510, 416], [556, 396], [602, 418], 13, hex("#ffe9b8"));
  ellipse(424, 478, 39, 50, hex("#ffffff"));
  ellipse(556, 478, 39, 50, hex("#ffffff"));
  circle(424, 452, 20, hex("#173f4a"));
  circle(556, 452, 20, hex("#173f4a"));
  circle(417, 444, 7, hex("#ffffff"));
  circle(549, 444, 7, hex("#ffffff"));
  circle(490, 508, 8, hex("#7fd8cf")); // tiny nose light
  ellipse(378, 542, 31, 18, hex("#ff9d9d"), 0.9); // cheeks
  ellipse(602, 542, 31, 18, hex("#ff9d9d"), 0.9);
  // Open delighted grin (a D-shaped mouth with tongue).
  const mouth: [number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * Math.PI;
    mouth.push([490 + Math.cos(a) * 46, 540 + Math.sin(a) * 40]);
  }
  polygon(mouth, hex("#7a2e2e"));
  ellipse(490, 572, 26, 13, hex("#ff8f8f"));
  rrect(490, 544, 62, 13, 6, hex("#ffffff")); // top teeth

  // Antenna sprung sideways by the loaf, its little lamp still glowing.
  curve([368, 368], [292, 344], [248, 372], 11, tealDark);
  circle(242, 378, 19, hex("#e85d4f"));
  circle(235, 371, 6, hex("#ffb3a3"));

  // ---- The hilariously lopsided loaf ----
  // One enormous proud dome on the left, one sad sagging lobe on the right.
  const lobes: [number, number, number, number, number][] = [
    [452, 208, 318, 160, -10], // giant dome
    [618, 282, 212, 126, 8],   // middle
    [742, 302, 182, 120, 22],  // droopy right lobe
    [782, 392, 76, 96, 14],    // hanging drip of dough
  ];
  for (const [cx, cy, rx, ry, d] of lobes) ellipse(cx, cy + 6, rx + 11, ry + 11, hex("#8a4f1d"), 1, d);
  for (const [cx, cy, rx, ry, d] of lobes) ellipse(cx, cy, rx, ry, hex("#dd9440"), 1, d);
  ellipse(430, 150, 235, 82, hex("#f6c26b"), 0.85, -10); // baked golden top
  ellipse(745, 262, 120, 58, hex("#eda94f"), 0.8, 22);
  ellipse(570, 332, 300, 66, hex("#b96a26"), 0.42, 4); // underside shade
  ellipse(782, 430, 52, 48, hex("#b96a26"), 0.4, 14);
  // Sourdough scoring slashes across the dome.
  for (const [x, y] of [[300, 150], [430, 118], [558, 128]] as const) {
    curve([x - 62, y + 26], [x, y - 18], [x + 66, y - 30], 21, hex("#a85f22"));
    curve([x - 62, y + 20], [x, y - 24], [x + 66, y - 36], 15, hex("#ffe3b3"));
  }
  // Little cracks on the sagging lobe.
  curve([700, 330], [736, 348], [724, 378], 8, hex("#a85f22"), 0.8);
  curve([790, 300], [820, 322], [806, 350], 8, hex("#a85f22"), 0.8);
  splat(360, 205, 58, 1234, flour, 0.5); // flour dusting baked onto crust
  splat(640, 215, 44, 5678, flour, 0.45);
  splat(800, 360, 38, 9012, flour, 0.42);
  // Wobble lines: the sagging lobe is still settling.
  curve([884, 420], [922, 452], [896, 492], 9, hex("#c98a52"), 0.85);
  curve([924, 400], [958, 440], [932, 486], 8, hex("#c98a52"), 0.6);

  // Mitten hands gripping the underside, fingers curled over the crust.
  for (const [hx, hy] of [[302, 342], [692, 404]] as const) {
    circle(hx, hy, 37, tealDark);
    circle(hx, hy, 31, hex("#7fd8cf"));
    for (const off of [-22, 0, 22])
      capsule(hx + off, hy - 6, hx + off * 1.25, hy - 40, 17, hex("#7fd8cf"));
    splat(hx, hy + 8, 24, hx * 7, flour, 0.8);
  }

  // Flour everywhere: face, head, shoulders, apron, counter, air.
  splat(618, 398, 42, 4242, flour, 0.8);
  splat(360, 560, 32, 3131, flour, 0.75);
  splat(352, 648, 38, 2222, flour, 0.75);
  splat(628, 640, 34, 5151, flour, 0.75);
  splat(448, 724, 46, 6060, flour, 0.65);
  splat(552, 806, 40, 7070, flour, 0.65);
  splat(712, 878, 66, 8080, flour, 0.65);
  splat(272, 886, 58, 9090, flour, 0.6);
  for (let i = 0; i < 42; i++) { // airborne flour motes, deterministic
    const x = 90 + ((i * 197 + 53) % 850), y = 90 + ((i * 149 + 31) % 700);
    circle(x, y, 3 + (i % 4), flour, 0.75);
  }

  // Steam curls and pride sparkles.
  for (const [x, y] of [[168, 205], [888, 150], [922, 285]] as const) {
    curve([x, y + 58], [x - 34, y + 18], [x, y - 22], 15, flour, 0.9);
    curve([x, y - 22], [x + 30, y - 52], [x + 4, y - 86], 13, flour, 0.75);
  }
  sparkle(128, 392, 34, hex("#f2a93b"));
  sparkle(902, 452, 28, hex("#f2a93b"));
  sparkle(862, 66, 24, hex("#f2a93b"));
  sparkle(96, 118, 22, hex("#f2a93b"));
  sparkle(700, 92, 20, hex("#ffd166"));
}

draw();
const out = process.argv[2] ?? "/output/entry.png";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, encodePNG());

