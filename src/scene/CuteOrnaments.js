import * as THREE from 'three';

// Cute cartoon ornament layer: Santa hats, candy canes, gift boxes, bells,
// snowmen, bears, stockings, stars, baubles and gingerbread figures hung in
// a spiral around the tree. Original geometry built from Three.js primitives,
// merged per ornament into a single vertex-coloured mesh (one draw call each)
// for mobile performance. Decoration styling (cute hanging ornaments, gentle
// sway/breathing, staggered entrance, device quality tiers) was studied from
// Timo8848/gesture-Christmas_tree-3d_with_photo (MIT License), with thanks;
// no code or assets were copied and gesture logic is untouched.

const TAU = Math.PI * 2;
const COUNT = 36;
// Scatter/bloom pool: extra ornaments that only appear when the tree
// disperses, filling the whole frame with floating gifts like a snow-globe
// burst (geometry only, no textures). Tiered by quality/mobile below.
const POOL = 96;
// Small round bulb lights densely covering the tree (gold/red/teal/white),
// instanced in one draw call per layer; counts tiered by quality/mobile.
const BULB_POOL = 360;
const BULB_COUNTS = { low: 120, medium: 220, high: BULB_POOL };
// Small gift pile ringing the tree base.
const BASE_GIFTS = 18;

const PALETTE = {
  red: 0xe23b3b, deepRed: 0xb81f2d, white: 0xfff6ea, cream: 0xffe9c9,
  gold: 0xf2b544, pink: 0xf78fb3, mint: 0x63c7a5, sky: 0x6fb7e8,
  brown: 0xa9744f, darkBrown: 0x6b4429, orange: 0xf28c3c, black: 0x2b2320,
  green: 0x2e9e62, purple: 0xa678d8,
};

// --- merged vertex-coloured geometry builder -------------------------------
class Parts {
  constructor() { this.items = []; }
  add(geom, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
    this.items.push({ geom, color: new THREE.Color(color), matrix: m });
    return this;
  }
  build() {
    let total = 0;
    const prepared = this.items.map(({ geom, color, matrix }) => {
      const g = geom.index ? geom.toNonIndexed() : geom;
      g.applyMatrix4(matrix);
      total += g.attributes.position.count;
      return { g, color };
    });
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    let o = 0;
    for (const { g, color } of prepared) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      const n = g.attributes.position.count;
      const striped = g.userData.striped;
      for (let i = 0; i < n; i++) {
        let c = color;
        if (striped && g.attributes.uv) {
          const band = Math.floor(g.attributes.uv.getX(i) * 9) % 2;
          c = band ? new THREE.Color(PALETTE.white) : color;
        }
        const shade = 0.90 + 0.14 * Math.max(0, g.attributes.normal.getY(i));
        col[(o + i) * 3] = c.r * shade; col[(o + i) * 3 + 1] = c.g * shade; col[(o + i) * 3 + 2] = c.b * shade;
      }
      o += n;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  }
}

const sph = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 14) => new THREE.CylinderGeometry(rt, rb, h, s);
const cone = (r, h, s = 16) => new THREE.ConeGeometry(r, h, s);
const torus = (r, t, s = 18) => new THREE.TorusGeometry(r, t, 8, s);
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);

function bow(p, color, x, y, z, s = 1) {
  // Flattened loops + ribbon tails + knot: reads as a real tied bow.
  p.add(torus(0.12, 0.05), color, x - 0.13 * s, y + 0.03 * s, z, 0.35, 0.55, 0.75, s, s * 0.72, s);
  p.add(torus(0.12, 0.05), color, x + 0.13 * s, y + 0.03 * s, z, 0.35, -0.55, -0.75, s, s * 0.72, s);
  p.add(box(0.09, 0.24, 0.03), color, x - 0.10 * s, y - 0.16 * s, z + 0.02, 0, 0, 0.35, s);
  p.add(box(0.09, 0.24, 0.03), color, x + 0.10 * s, y - 0.16 * s, z + 0.02, 0, 0, -0.35, s);
  p.add(sph(0.065), PALETTE.gold, x, y, z + 0.04, 0, 0, 0, s);
}

function santaHat(p, main = PALETTE.red) {
  p.add(cone(0.34, 0.78), main, 0.05, 0.18, 0, 0, 0, -0.28);
  p.add(torus(0.33, 0.11), PALETTE.white, 0, -0.18, 0, Math.PI / 2);
  p.add(sph(0.13), PALETTE.white, 0.30, 0.52, 0);
  p.add(sph(0.05), PALETTE.gold, -0.12, 0.08, 0.30);
  p.add(sph(0.045), PALETTE.white, 0.10, 0.28, 0.26);
}

function candyCane(p) {
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector3(0, -0.52 + i * 0.085, 0));
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    pts.push(new THREE.Vector3(0.20 - Math.cos(a) * 0.20, 0.33 + Math.sin(a) * 0.20, 0));
  }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 42, 0.095, 10, false);
  tube.userData.striped = true;
  p.add(tube, PALETTE.red, -0.10, 0, 0, 0, 0, 0.12);
  bow(p, PALETTE.green, -0.12, 0.28, 0.10, 0.8);
}

// Rounded-rectangle extrusion: soft bevelled edges instead of a sharp box.
function roundedBox(w, h, d, r = 0.07) {
  const shape = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r); shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, d - r * 2), bevelEnabled: true,
    bevelSize: r * 0.8, bevelThickness: r * 0.8, bevelSegments: 2, curveSegments: 5,
  });
  geom.center();
  return geom;
}

function gift(p, main, ribbon) {
  // Body + overhanging lid with a darker shadow seam between them.
  p.add(roundedBox(0.58, 0.46, 0.58), main, 0, -0.10, 0);
  p.add(box(0.60, 0.045, 0.60), PALETTE.darkBrown, 0, 0.145, 0);
  p.add(roundedBox(0.66, 0.16, 0.66, 0.06), main, 0, 0.24, 0);
  // Raised ribbon cross wrapping body and lid, gold pinstripe edges.
  p.add(box(0.15, 0.48, 0.60), ribbon, 0, -0.10, 0);
  p.add(box(0.60, 0.48, 0.15), ribbon, 0, -0.10, 0);
  p.add(box(0.16, 0.18, 0.68), ribbon, 0, 0.24, 0);
  p.add(box(0.68, 0.18, 0.16), ribbon, 0, 0.24, 0);
  for (const off of [-0.085, 0.085]) {
    p.add(box(0.022, 0.48, 0.605), PALETTE.gold, off, -0.10, 0);
    p.add(box(0.605, 0.48, 0.022), PALETTE.gold, 0, -0.10, off);
  }
  // Polka dots on the front face + a hanging gift tag.
  for (const [dx, dy] of [[-0.19, 0.02], [0.19, 0.02], [-0.19, -0.24], [0.19, -0.24]]) {
    p.add(sph(0.035), PALETTE.white, dx, dy, 0.29, 0, 0, 0, 1, 1, 0.45);
  }
  p.add(box(0.16, 0.11, 0.025), PALETTE.cream, 0.30, 0.10, 0.30, 0, 0.25, -0.35);
  p.add(sph(0.028), PALETTE.gold, 0.25, 0.16, 0.32);
  bow(p, ribbon, 0, 0.40, 0, 1.1);
}

function bell(p) {
  p.add(sph(0.34), PALETTE.gold, 0, -0.05, 0, 0, 0, 0, 1, 1.12, 1);
  p.add(cyl(0.16, 0.40, 0.24), PALETTE.gold, 0, -0.38, 0);
  p.add(torus(0.39, 0.035, 24), PALETTE.cream, 0, -0.49, 0, Math.PI / 2);
  p.add(torus(0.345, 0.022, 24), PALETTE.deepRed, 0, -0.16, 0, Math.PI / 2);
  p.add(sph(0.10), PALETTE.deepRed, 0, -0.54, 0);
  p.add(torus(0.13, 0.045), PALETTE.gold, 0, 0.40, 0);
  bow(p, PALETTE.red, 0, 0.30, 0.22, 0.9);
  p.add(sph(0.05), PALETTE.white, -0.16, 0.12, 0.30);
}

function snowman(p) {
  p.add(sph(0.34), PALETTE.white, 0, -0.30, 0);
  p.add(sph(0.25), PALETTE.white, 0, 0.22, 0);
  p.add(cone(0.07, 0.30), PALETTE.orange, 0, 0.20, 0.34, Math.PI / 2);
  p.add(sph(0.035), PALETTE.black, -0.09, 0.32, 0.23);
  p.add(sph(0.035), PALETTE.black, 0.09, 0.32, 0.23);
  p.add(sph(0.04), PALETTE.pink, -0.17, 0.18, 0.20);
  p.add(sph(0.04), PALETTE.pink, 0.17, 0.18, 0.20);
  p.add(torus(0.24, 0.075), PALETTE.red, 0, -0.02, 0, Math.PI / 2);
  p.add(box(0.14, 0.34, 0.05), PALETTE.red, 0.20, -0.24, 0.26, 0, 0, 0.15);
  const hat = new Parts(); santaHat(hat);
  p.items.push(...hat.items.map((it) => ({
    ...it,
    matrix: new THREE.Matrix4().compose(
      new THREE.Vector3(0.02, 0.52, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.18)),
      new THREE.Vector3(0.62, 0.62, 0.62),
    ).multiply(it.matrix),
  })));
}

function bear(p) {
  p.add(sph(0.32), PALETTE.brown, 0, 0, 0);
  p.add(sph(0.13), PALETTE.brown, -0.26, 0.26, 0);
  p.add(sph(0.13), PALETTE.brown, 0.26, 0.26, 0);
  p.add(sph(0.07), PALETTE.cream, -0.26, 0.26, 0.09);
  p.add(sph(0.07), PALETTE.cream, 0.26, 0.26, 0.09);
  p.add(sph(0.16), PALETTE.cream, 0, -0.12, 0.24, 0, 0, 0, 1.15, 0.8, 0.7);
  p.add(sph(0.055), PALETTE.darkBrown, 0, -0.05, 0.38);
  p.add(sph(0.04), PALETTE.black, -0.12, 0.10, 0.29);
  p.add(sph(0.04), PALETTE.black, 0.12, 0.10, 0.29);
  p.add(sph(0.045), PALETTE.pink, -0.22, -0.04, 0.24);
  p.add(sph(0.045), PALETTE.pink, 0.22, -0.04, 0.24);
  bow(p, PALETTE.red, 0.24, 0.34, 0.16, 0.75);
}

function stocking(p, main) {
  p.add(capsule(0.20, 0.42), main, 0, 0.05, 0);
  p.add(capsule(0.19, 0.30), main, 0.20, -0.36, 0, 0, 0, Math.PI / 2.25);
  p.add(cyl(0.24, 0.24, 0.20), PALETTE.white, 0, 0.44, 0);
  p.add(sph(0.09), PALETTE.gold, -0.05, 0.60, 0);
  p.add(sph(0.11), PALETTE.pink, 0.14, 0.58, 0.05);
  p.add(sph(0.05), PALETTE.white, 0, 0.12, 0.20);
  p.add(sph(0.05), PALETTE.gold, 0.05, -0.14, 0.20);
}

function star(p) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.24 : 0.52;
    const a = (i / 10) * TAU - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
  geom.center();
  p.add(geom, PALETTE.gold);
  p.add(sph(0.07), PALETTE.red, 0, 0, 0.14);
  p.add(sph(0.045), PALETTE.white, -0.14, 0.16, 0.13);
}

function bauble(p, main) {
  p.add(sph(0.36, 20, 14), main, 0, -0.08, 0);
  p.add(cyl(0.13, 0.16, 0.16), PALETTE.gold, 0, 0.32, 0);
  p.add(torus(0.10, 0.03), PALETTE.gold, 0, 0.47, 0);
  p.add(torus(0.36, 0.035, 28), PALETTE.white, 0, -0.08, 0, Math.PI / 2);
  p.add(torus(0.33, 0.025, 28), PALETTE.gold, 0, 0.10, 0, Math.PI / 2);
  p.add(torus(0.33, 0.025, 28), PALETTE.gold, 0, -0.26, 0, Math.PI / 2);
  p.add(sph(0.055), PALETTE.white, -0.17, 0.10, 0.31);
  p.add(sph(0.04), PALETTE.gold, 0.18, -0.24, 0.30);
}

function gingerbread(p) {
  p.add(sph(0.27), PALETTE.brown, 0, 0.34, 0);
  p.add(capsule(0.24, 0.30), PALETTE.brown, 0, -0.18, 0);
  p.add(capsule(0.09, 0.28), PALETTE.brown, -0.36, -0.05, 0, 0, 0, 0.9);
  p.add(capsule(0.09, 0.28), PALETTE.brown, 0.36, -0.05, 0, 0, 0, -0.9);
  p.add(sph(0.04), PALETTE.black, -0.10, 0.42, 0.25);
  p.add(sph(0.04), PALETTE.black, 0.10, 0.42, 0.25);
  p.add(sph(0.045), PALETTE.pink, -0.18, 0.30, 0.22);
  p.add(sph(0.045), PALETTE.pink, 0.18, 0.30, 0.22);
  p.add(sph(0.05), PALETTE.red, 0, -0.08, 0.25);
  p.add(sph(0.05), PALETTE.mint, 0, -0.28, 0.24);
  bow(p, PALETTE.red, 0, 0.08, 0.24, 0.8);
}


function lollipop(p, main, accent) {
  // Swirl disc on a stick: concentric rings read as spun sugar.
  p.add(cyl(0.035, 0.035, 0.62, 8), PALETTE.white, 0, -0.42, 0);
  p.add(sph(0.34, 20, 14), main, 0, 0.16, 0, 0, 0, 0, 1, 1, 0.42);
  for (const [r, c] of [[0.25, accent], [0.16, main], [0.08, accent]]) {
    p.add(torus(r, 0.045, 26), c, 0, 0.16, 0.13);
    p.add(torus(r, 0.045, 26), c, 0, 0.16, -0.13);
  }
  p.add(sph(0.055), PALETTE.white, -0.14, 0.34, 0.15);
  bow(p, PALETTE.mint, 0, -0.16, 0.08, 0.7);
}

function wrappedCandy(p, main, accent) {
  // Glossy candy ball with twisted wrapper ends.
  p.add(sph(0.30, 20, 14), main, 0, 0, 0, 0, 0, 0, 1.12, 0.92, 0.92);
  p.add(torus(0.29, 0.04, 26), accent, 0, 0, 0, 0, Math.PI / 2.6, 0);
  p.add(torus(0.29, 0.04, 26), PALETTE.white, 0, 0, 0, 0, -Math.PI / 2.6, 0);
  for (const side of [-1, 1]) {
    p.add(cone(0.20, 0.38, 10), accent, side * 0.48, 0.02, 0, 0, 0, side * -Math.PI / 2.15, 1, 1, 0.45);
    p.add(torus(0.09, 0.035, 14), PALETTE.gold, side * 0.34, 0, 0, 0, Math.PI / 2, 0);
  }
  p.add(sph(0.05), PALETTE.white, -0.13, 0.15, 0.26);
}

function peppermint(p, main) {
  // Flat pinwheel mint: white disc, coloured wedges, gold rim.
  p.add(cyl(0.34, 0.34, 0.13, 26), PALETTE.white, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    p.add(box(0.13, 0.30, 0.05), main,
      Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.075, 0, 0, a + 0.5);
    p.add(box(0.13, 0.30, 0.05), main,
      Math.cos(a) * 0.17, Math.sin(a) * 0.17, -0.075, 0, 0, a + 0.5);
  }
  p.add(torus(0.34, 0.035, 30), PALETTE.gold);
  p.add(sph(0.07), main, 0, 0, 0.09);
}

const BUILDERS = [
  (p) => santaHat(p),
  candyCane,
  (p) => gift(p, PALETTE.red, PALETTE.gold),
  bell,
  snowman,
  (p) => bauble(p, PALETTE.pink),
  bear,
  (p) => stocking(p, PALETTE.red),
  star,
  (p) => gift(p, PALETTE.mint, PALETTE.white),
  gingerbread,
  (p) => bauble(p, PALETTE.sky),
  (p) => santaHat(p, PALETTE.pink),
  candyCane,
  (p) => gift(p, PALETTE.purple, PALETTE.pink),
  bell,
  (p) => bauble(p, PALETTE.red),
  (p) => stocking(p, PALETTE.green),
  (p) => lollipop(p, PALETTE.red, PALETTE.white),
  (p) => wrappedCandy(p, PALETTE.pink, PALETTE.white),
  (p) => lollipop(p, PALETTE.mint, PALETTE.white),
  (p) => wrappedCandy(p, PALETTE.sky, PALETTE.cream),
  (p) => peppermint(p, PALETTE.red),
  (p) => bauble(p, PALETTE.gold),
  (p) => bauble(p, PALETTE.cream),
  (p) => bauble(p, PALETTE.mint),
  (p) => wrappedCandy(p, PALETTE.purple, PALETTE.pink),
  (p) => peppermint(p, PALETTE.mint),
];

// Decoration mix (builder indices, cycled): large pieces (hats/gifts/snowman/
// bear/gingerbread) are only 7 of 35 — about half the previous share — while
// candies (canes, lollipops, wrapped sweets, peppermints) are 17 of 35 and
// the rest are baubles/bells/stocking/star. The same cycle drives the
// scatter pool, so the bloom keeps the same proportions.
const PATTERN = [
  1, 22, 18, 16, 19, 11, 13, 7, 5, 20,
  4, 21, 24, 1, 3, 25, 22, 2, 23, 18,
  26, 16, 0, 13, 11, 27, 6, 19, 5, 20,
  10, 21, 18, 9, 12,
];
const LARGE_BUILDERS = new Set([0, 2, 4, 6, 9, 10, 12, 14]);


// Dense small round lights over the whole cone plus a denser double-helix
// garland strand, like the reference trees. Two instanced draws: cores
// plus the previous-version additive halo layer; twinkle, back-side
// shrink, intro reveal and bloom flight all run in the vertex shader.
// No textures.
const BULB_VS = /* glsl */ `
uniform float u_time;
uniform float u_intro;
uniform float u_scatter;
uniform float u_camAngle;
uniform vec3 u_spread;
uniform float u_halo;
in vec3 aPos;
in vec3 aScatter;
in vec3 aColor;
in vec4 aMisc; // size, phase, angle, delay
out vec3 v_color;
out float v_alpha;
out float v_shade;
void main() {
  float size = aMisc.x;
  float phase = aMisc.y;
  float raw = clamp((u_scatter - aMisc.w) / max(0.001, 1.0 - aMisc.w), 0.0, 1.0);
  float fly = raw * raw * (3.0 - 2.0 * raw);
  float facing = 0.10 + 0.90 * smoothstep(-0.85, 0.25, cos(aMisc.z - u_camAngle));
  facing = mix(facing, 1.0, fly);
  float reveal = smoothstep(0.35 + fract(phase * 0.37) * 0.35, 0.85, u_intro);
  float twinkle = 0.80 + 0.34 * (0.5 + 0.5 * sin(u_time * (1.6 + fract(phase) * 1.8) + phase * 17.0));
  float s = size * facing * reveal * twinkle * 0.85 * u_halo;
  vec3 scatterPos = vec3(aScatter.x * u_spread.x,
    5.1 + (aScatter.y - 5.1) * u_spread.y, aScatter.z * u_spread.z);
  vec3 center = mix(aPos, scatterPos, fly);
  center.y += sin(u_time * 0.7 + phase * 9.0) * 0.03 * (1.0 + fly * 6.0);
  vec3 p = center + position * s;
  v_color = aColor;
  v_alpha = reveal * facing;
  v_shade = (0.72 + 0.38 * max(0.0, normal.y) + 0.25 * twinkle) * (1.0 + fly * 0.38);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;
const BULB_FS = /* glsl */ `
uniform float u_haloAlpha;
in vec3 v_color;
in float v_alpha;
in float v_shade;
out vec4 fragColor;
void main() {
  if (v_alpha <= 0.003) discard;
  fragColor = vec4(v_color * v_shade, v_alpha * u_haloAlpha);
}
`;

class BulbLights {
  constructor(rand) {
    const pos = new Float32Array(BULB_POOL * 3);
    const scat = new Float32Array(BULB_POOL * 3);
    const col = new Float32Array(BULB_POOL * 3);
    const misc = new Float32Array(BULB_POOL * 4);
    const colors = [
      [0xffc95e, 0.40], [0xff5a4e, 0.20], [0x3fd6c4, 0.20], [0xfff3dd, 0.20],
    ];
    const pick = () => {
      let r = rand();
      for (const [hex, w] of colors) { if ((r -= w) <= 0) return new THREE.Color(hex); }
      return new THREE.Color(0xffc95e);
    };
    const rows = [];
    for (let i = 0; i < BULB_POOL; i++) {
      let x, y, z, angle;
      if (i % 12 < 5) {
        // Garland strand: bulbs threaded along the double helix ribbon.
        const t = Math.pow(rand(), 0.92);
        const shift = (i % 2) * Math.PI;
        const r = 3.72 * Math.pow(Math.max(0, 1 - t), 0.90) + 0.14 + rand() * 0.16;
        angle = TAU * 4.85 * t + 0.35 + shift + (rand() - 0.5) * 0.14;
        y = 0.88 + 8.62 * t + (rand() - 0.5) * 0.16;
        x = Math.cos(angle) * r; z = Math.sin(angle) * r;
      } else {
        // Cone surface fill, slightly proud of the needles.
        y = 1.05 + Math.pow(rand(), 0.88) * 7.95;
        const r = 3.72 * (9.5 - y) / 8.62 + 0.10 + rand() * 0.20;
        angle = i * 2.399963 + rand() * 0.5;
        x = Math.cos(angle) * r; z = Math.sin(angle) * r;
      }
      // Stratified low-discrepancy bloom targets (golden angle + decorrelated
      // radius/height fractions) so bulbs fill a much larger ellipsoid
      // evenly instead of clumping in the middle of the frame.
      const sa = i * 2.399963 + rand() * 0.35;
      const sr = 5.1 + Math.sqrt(((i * 0.618034) % 1) * 0.85 + rand() * 0.15) * 13.8;
      const c = pick();
      rows.push({
        x, y, z, angle, c,
        sx: Math.cos(sa) * sr,
        sy: -3.2 + (((i * 0.754878) % 1) * 0.88 + rand() * 0.12) * 18.4,
        sz: Math.sin(sa) * sr,
        size: rand() < 0.13 ? 0.064 + rand() * 0.034 : 0.028 + rand() * 0.028,
        phase: rand() * 10, delay: rand() * 0.38,
      });
    }
    // Deterministic shuffle so lower tiers keep the same mix and coverage.
    for (let i = rows.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [rows[i], rows[j]] = [rows[j], rows[i]];
    }
    rows.forEach((row, i) => {
      pos.set([row.x, row.y, row.z], i * 3);
      scat.set([row.sx, row.sy, row.sz], i * 3);
      col.set([row.c.r, row.c.g, row.c.b], i * 3);
      misc.set([row.size, row.phase, row.angle, row.delay], i * 4);
    });
    const base = new THREE.SphereGeometry(1, 10, 8);
    const geom = new THREE.InstancedBufferGeometry();
    geom.index = base.index;
    geom.setAttribute('position', base.attributes.position);
    geom.setAttribute('normal', base.attributes.normal);
    geom.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 3));
    geom.setAttribute('aScatter', new THREE.InstancedBufferAttribute(scat, 3));
    geom.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
    geom.setAttribute('aMisc', new THREE.InstancedBufferAttribute(misc, 4));
    geom.instanceCount = BULB_POOL;
    this.geometry = geom;
    this.uniforms = {
      u_time: { value: 0 }, u_intro: { value: 0 },
      u_scatter: { value: 0 }, u_camAngle: { value: 0 },
      u_spread: { value: new THREE.Vector3(1, 1, 1) },
    };
    this.coreMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...this.uniforms, u_halo: { value: 1 }, u_haloAlpha: { value: 1 } },
      vertexShader: BULB_VS, fragmentShader: BULB_FS,
      transparent: true, depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.haloMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...this.uniforms, u_halo: { value: 2.3 }, u_haloAlpha: { value: 0.13 } },
      vertexShader: BULB_VS, fragmentShader: BULB_FS,
      transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.core = new THREE.Mesh(geom, this.coreMat);
    this.core.frustumCulled = false;
    this.core.renderOrder = 4;
    this.halo = new THREE.Mesh(geom, this.haloMat);
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 3;
    this.group = new THREE.Group();
    this.group.add(this.halo, this.core);
  }

  update(elapsed, camAngle, introProgress, scatterFactor, quality, mobile) {
    const u = this.coreMat.uniforms;
    u.u_time.value = elapsed;
    u.u_intro.value = introProgress;
    u.u_scatter.value = scatterFactor;
    u.u_camAngle.value = camAngle;
    // Portrait phones: pull the cloud in sideways, stretch it taller, so
    // the wider bloom still reads inside a narrow frame.
    if (mobile) u.u_spread.value.set(0.62, 1.05, 0.72);
    else u.u_spread.value.set(1, 1, 1);
    this.geometry.instanceCount = quality === 'low'
      ? BULB_COUNTS.low
      : (mobile || quality === 'medium' ? BULB_COUNTS.medium : BULB_COUNTS.high);
  }

  dispose() {
    this.geometry.dispose();
    this.coreMat.dispose();
    this.haloMat.dispose();
  }
}

export class CuteOrnaments {
  constructor() {
    this.group = new THREE.Group();
    this.items = [];
    this._camDir = new THREE.Vector3();
    this._geomCache = new Map();
    // Deterministic scatter targets so every bloom looks composed.
    let seed = 20261222;
    this._rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.34, metalness: 0.14,
      emissive: 0x1a120a, emissiveIntensity: 0.55,
    });
    this._material = material;

    // Soft studio light so the cartoon colours read on the dark tree.
    this.group.add(new THREE.AmbientLight(0xfff2e0, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-4, 8, 7);
    this.group.add(key);
    const rim = new THREE.DirectionalLight(0xffd9a0, 0.7);
    rim.position.set(6, 3, -5);
    this.group.add(rim);

    // One hero Santa hat tilted beside the tree-top star (kept modest so
    // it accents the star instead of competing with it).
    this._addOrnament(0, 0.55, 9.42, 0.15, 0.60, 0, true);

    for (let i = 0; i < COUNT - 1; i++) {
      const t = (i + 0.5) / (COUNT - 1);
      const y = 1.55 + t * 7.0 + Math.sin(i * 2.7) * 0.16;
      // Tree cone radius (BASE_R 3.72, BOTTOM 0.88, HEIGHT 9.5) + a little air.
      const radius = 3.72 * (9.5 - y) / 8.62 + 0.38;
      const angle = i * 2.399963 + 0.7;
      const scale = 0.40 + ((i * 37) % 10) * 0.016 + (1 - t) * 0.10;
      this._addOrnament(PATTERN[i % PATTERN.length],
        Math.cos(angle) * radius, y, Math.sin(angle) * radius, scale, angle, false);
    }
    // Scatter-only extras: born on the tree cone, fly out on bloom.
    for (let i = COUNT; i < POOL; i++) {
      const t = this._rand();
      const y = 1.2 + t * 7.6;
      const radius = 3.72 * (9.5 - y) / 8.62 + 0.38;
      const angle = this._rand() * TAU;
      const scale = 0.34 + this._rand() * 0.30;
      this._addOrnament(PATTERN[(i - 1) % PATTERN.length],
        Math.cos(angle) * radius, y, Math.sin(angle) * radius, scale, angle, false);
    }
    // Small gift pile ringing the base, two loose rows like the reference.
    const giftBuilders = [2, 9, 14];
    for (let i = 0; i < BASE_GIFTS; i++) {
      const inner = i >= 12;
      const angle = (i / (inner ? 6 : 12)) * TAU + (inner ? 0.45 : 0.12) + this._rand() * 0.22;
      const radius = inner ? 2.55 + this._rand() * 0.4 : 3.35 + this._rand() * 0.85;
      const scale = inner ? 0.29 + this._rand() * 0.11 : 0.36 + this._rand() * 0.18;
      this._addOrnament(giftBuilders[i % giftBuilders.length],
        Math.cos(angle) * radius, 0.30 + scale * 0.32, Math.sin(angle) * radius,
        scale, angle, false, true);
    }
    this.bulbs = new BulbLights(this._rand);
    this.group.add(this.bulbs.group);
    this.group.visible = false;
  }

  _addOrnament(builderIndex, x, y, z, scale, angle, hero, base = false) {
    const key = builderIndex % BUILDERS.length;
    if (!this._geomCache.has(key)) {
      const parts = new Parts();
      BUILDERS[key](parts);
      this._geomCache.set(key, parts.build());
    }
    const mesh = new THREE.Mesh(this._geomCache.get(key), this._material);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.001);
    this.group.add(mesh);
    // Bloom target: a much larger ellipsoid than before, filled with a
    // stratified low-discrepancy sequence (golden angle, decorrelated
    // radius/height fractions) so pieces spread evenly over the whole
    // frame instead of clumping in the middle. Large pieces are pushed
    // to the outer shell and grow less, so foreground gifts don't pile
    // up in the centre.
    const idx = this.items.length;
    const large = hero || base || LARGE_BUILDERS.has(key);
    const sa = idx * 2.399963 + this._rand() * 0.35;
    const radialFrac = ((idx * 0.618034) % 1) * 0.85 + this._rand() * 0.15;
    const sr = (large ? 10.3 : 5.7) + Math.sqrt(radialFrac) * (large ? 8.6 : 13.0);
    const sy = -2.9 + (((idx * 0.754878) % 1) * 0.88 + this._rand() * 0.12) * 17.8;
    this.items.push({
      mesh, x, y, z, angle, hero, base,
      // Large pieces sit ~30% smaller than the candy/bauble mix (hero and
      // base gifts arrive pre-shrunk); scatter growth is reined in too so
      // the bloom doesn't undo the shrink.
      scale: hero || base ? scale : scale * (LARGE_BUILDERS.has(key) ? 0.60 : 0.96),
      sx: Math.cos(sa) * sr, sy, sz: Math.sin(sa) * sr,
      scatterScale: large ? 0.75 + this._rand() * 0.50 : 0.9 + this._rand() * 0.8,
      delay: this._rand() * 0.38,
      spinX: (this._rand() - 0.5) * 1.5,
      spinY: (this._rand() - 0.5) * 1.9,
      spinZ: (this._rand() - 0.5) * 1.2,
      phase: this.items.length * 1.618,
      tilt: hero ? -0.32 : Math.sin(this.items.length * 3.1) * 0.14,
    });
  }

  update(elapsed, camera, introProgress, scatterFactor, quality = 'medium', mobile = false) {
    const reveal = THREE.MathUtils.smoothstep(introProgress, 0.5, 0.95);
    this.group.visible = reveal > 0.01;
    if (!this.group.visible) return;

    const treeCount = quality === 'low' ? 18 : (mobile || quality === 'medium' ? 26 : COUNT);
    const scatterCount = quality === 'low' ? 40 : (mobile || quality === 'medium' ? 64 : POOL);
    const visibleCount = scatterFactor > 0.01 ? scatterCount : treeCount;
    const baseCount = quality === 'low' ? 8 : (mobile || quality === 'medium' ? 12 : BASE_GIFTS);
    // Ornaments render in the overlay scene, so shrink the ones on the far
    // side of the tree instead of letting them show through the particles.
    camera.getWorldDirection(this._camDir);
    const camAngle = Math.atan2(-this._camDir.z, -this._camDir.x);

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      // Stride order keeps a balanced mix of types at lower tiers; scatter
      // extras (i >= COUNT) join in index order as the bloom opens.
      const rank = i < COUNT ? (i * 13) % COUNT : i;
      it.mesh.visible = it.hero || (it.base
        ? (i - POOL) < baseCount
        : rank < visibleCount);
      if (!it.mesh.visible) continue;

      const stagger = THREE.MathUtils.smoothstep(introProgress, 0.5 + (i % 18) * 0.016, 0.78 + (i % 18) * 0.016);
      const pop = stagger * (1 + Math.sin(Math.min(1, stagger) * Math.PI) * 0.16);
      let facing = 1;
      if (!it.hero) {
        let d = Math.cos(it.angle - camAngle);
        facing = it.base
          ? 0.45 + 0.55 * THREE.MathUtils.smoothstep(d, -0.85, 0.25)
          : 0.12 + 0.88 * THREE.MathUtils.smoothstep(d, -0.85, 0.25);
      }
      // Bloom flight: per-piece delay, elastic overshoot out, smooth return.
      const raw = THREE.MathUtils.clamp((scatterFactor - it.delay) / (1 - it.delay), 0, 1);
      const eased = raw * raw * (3 - 2 * raw) + Math.sin(raw * Math.PI) * 0.07 * raw;
      const fly = Math.min(1.12, eased);
      const breathe = 1 + Math.sin(elapsed * 1.1 + it.phase) * 0.035;
      const facingMix = facing + (1 - facing) * fly;
      // Extras pop in only as the bloom opens; tree pieces grow a little.
      const born = (i < COUNT || it.base) ? 1 : THREE.MathUtils.smoothstep(scatterFactor, it.delay, it.delay + 0.34);
      const sizeMix = 1 + (it.scatterScale - 1) * fly;
      const s = Math.max(0.001, it.scale * pop * breathe * facingMix * sizeMix * born * reveal);
      it.mesh.scale.setScalar(s);
      const drift = fly * 0.28;
      // Portrait phones: narrower sideways, taller vertically (matches the
      // bulb-light spread) so the wider cloud fits a narrow frame.
      const spreadX = mobile ? 0.62 : 1;
      const spreadZ = mobile ? 0.72 : 1;
      const targetY = 5.1 + (it.sy - 5.1) * (mobile ? 1.05 : 1);
      it.mesh.position.set(
        it.x + (it.sx * spreadX - it.x) * fly + Math.sin(elapsed * 0.45 + it.phase) * drift,
        it.y + (targetY - it.y) * fly
          + Math.sin(elapsed * 0.8 + it.phase) * 0.07
          + Math.cos(elapsed * 0.38 + it.phase * 1.7) * drift,
        it.z + (it.sz * spreadZ - it.z) * fly + Math.cos(elapsed * 0.4 + it.phase * 2.1) * drift,
      );
      it.mesh.rotation.set(
        Math.sin(elapsed * 0.7 + it.phase * 1.3) * 0.08 + elapsed * it.spinX * fly,
        -it.angle + Math.PI / 2 + Math.sin(elapsed * 0.5 + it.phase) * 0.18 + elapsed * it.spinY * fly,
        it.tilt + Math.sin(elapsed * 0.9 + it.phase) * 0.10 + elapsed * it.spinZ * fly,
      );
    }
    this.bulbs.update(elapsed, camAngle, introProgress, scatterFactor, quality, mobile);
  }

  dispose() {
    for (const geom of this._geomCache.values()) geom.dispose();
    this._material.dispose();
    this.bulbs.dispose();
  }
}
