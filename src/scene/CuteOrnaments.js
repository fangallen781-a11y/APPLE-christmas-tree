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
        col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b;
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
  p.add(torus(0.11, 0.045), color, x - 0.11 * s, y, z, 0.4, 0.5, 0.7, s);
  p.add(torus(0.11, 0.045), color, x + 0.11 * s, y, z, 0.4, -0.5, -0.7, s);
  p.add(sph(0.06), PALETTE.gold, x, y, z + 0.03, 0, 0, 0, s);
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

function gift(p, main, ribbon) {
  p.add(box(0.56, 0.48, 0.56), main, 0, -0.08, 0);
  p.add(box(0.62, 0.14, 0.62), main, 0, 0.22, 0);
  p.add(box(0.14, 0.50, 0.58), ribbon, 0, -0.08, 0);
  p.add(box(0.58, 0.50, 0.14), ribbon, 0, -0.08, 0);
  p.add(box(0.15, 0.16, 0.64), ribbon, 0, 0.22, 0);
  bow(p, ribbon, 0, 0.36, 0, 1.05);
}

function bell(p) {
  p.add(sph(0.34), PALETTE.gold, 0, -0.05, 0, 0, 0, 0, 1, 1.12, 1);
  p.add(cyl(0.16, 0.40, 0.24), PALETTE.gold, 0, -0.38, 0);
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
];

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
      vertexColors: true, roughness: 0.42, metalness: 0.08,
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

    // One hero Santa hat tilted beside the tree-top star.
    this._addOrnament(0, 0.55, 9.42, 0.15, 0.85, 0, true);

    for (let i = 0; i < COUNT - 1; i++) {
      const t = (i + 0.5) / (COUNT - 1);
      const y = 1.55 + t * 7.0 + Math.sin(i * 2.7) * 0.16;
      // Tree cone radius (BASE_R 3.72, BOTTOM 0.88, HEIGHT 9.5) + a little air.
      const radius = 3.72 * (9.5 - y) / 8.62 + 0.38;
      const angle = i * 2.399963 + 0.7;
      const scale = 0.40 + ((i * 37) % 10) * 0.016 + (1 - t) * 0.10;
      this._addOrnament((i * 7) % BUILDERS.length,
        Math.cos(angle) * radius, y, Math.sin(angle) * radius, scale, angle, false);
    }
    // Scatter-only extras: born on the tree cone, fly out on bloom.
    for (let i = COUNT; i < POOL; i++) {
      const t = this._rand();
      const y = 1.2 + t * 7.6;
      const radius = 3.72 * (9.5 - y) / 8.62 + 0.38;
      const angle = this._rand() * TAU;
      const scale = 0.34 + this._rand() * 0.30;
      this._addOrnament((i * 7) % BUILDERS.length,
        Math.cos(angle) * radius, y, Math.sin(angle) * radius, scale, angle, false);
    }
    this.group.visible = false;
  }

  _addOrnament(builderIndex, x, y, z, scale, angle, hero) {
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
    // Bloom target: full-frame ellipsoid shell around the tree, some pieces
    // near the camera read large, far ones small — gifts everywhere.
    const sa = this._rand() * TAU;
    const sr = 3.0 + Math.pow(this._rand(), 0.72) * 6.8;
    const sy = 0.35 + Math.pow(this._rand(), 0.9) * 10.4;
    this.items.push({
      mesh, x, y, z, scale, angle, hero,
      sx: Math.cos(sa) * sr, sy, sz: Math.sin(sa) * sr,
      scatterScale: 0.95 + this._rand() * 1.15,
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
    // Ornaments render in the overlay scene, so shrink the ones on the far
    // side of the tree instead of letting them show through the particles.
    camera.getWorldDirection(this._camDir);
    const camAngle = Math.atan2(-this._camDir.z, -this._camDir.x);

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      // Stride order keeps a balanced mix of types at lower tiers; scatter
      // extras (i >= COUNT) join in index order as the bloom opens.
      const rank = i < COUNT ? (i * 13) % COUNT : i;
      it.mesh.visible = it.hero || rank < visibleCount;
      if (!it.mesh.visible) continue;

      const stagger = THREE.MathUtils.smoothstep(introProgress, 0.5 + (i % 18) * 0.016, 0.78 + (i % 18) * 0.016);
      const pop = stagger * (1 + Math.sin(Math.min(1, stagger) * Math.PI) * 0.16);
      let facing = 1;
      if (!it.hero) {
        let d = Math.cos(it.angle - camAngle);
        facing = 0.12 + 0.88 * THREE.MathUtils.smoothstep(d, -0.85, 0.25);
      }
      // Bloom flight: per-piece delay, elastic overshoot out, smooth return.
      const raw = THREE.MathUtils.clamp((scatterFactor - it.delay) / (1 - it.delay), 0, 1);
      const eased = raw * raw * (3 - 2 * raw) + Math.sin(raw * Math.PI) * 0.07 * raw;
      const fly = Math.min(1.12, eased);
      const breathe = 1 + Math.sin(elapsed * 1.1 + it.phase) * 0.035;
      const facingMix = facing + (1 - facing) * fly;
      // Extras pop in only as the bloom opens; tree pieces grow a little.
      const born = i < COUNT ? 1 : THREE.MathUtils.smoothstep(scatterFactor, it.delay, it.delay + 0.34);
      const sizeMix = 1 + (it.scatterScale - 1) * fly;
      const s = Math.max(0.001, it.scale * pop * breathe * facingMix * sizeMix * born * reveal);
      it.mesh.scale.setScalar(s);
      const drift = fly * 0.28;
      it.mesh.position.set(
        it.x + (it.sx - it.x) * fly + Math.sin(elapsed * 0.45 + it.phase) * drift,
        it.y + (it.sy - it.y) * fly
          + Math.sin(elapsed * 0.8 + it.phase) * 0.07
          + Math.cos(elapsed * 0.38 + it.phase * 1.7) * drift,
        it.z + (it.sz - it.z) * fly + Math.cos(elapsed * 0.4 + it.phase * 2.1) * drift,
      );
      it.mesh.rotation.set(
        Math.sin(elapsed * 0.7 + it.phase * 1.3) * 0.08 + elapsed * it.spinX * fly,
        -it.angle + Math.PI / 2 + Math.sin(elapsed * 0.5 + it.phase) * 0.18 + elapsed * it.spinY * fly,
        it.tilt + Math.sin(elapsed * 0.9 + it.phase) * 0.10 + elapsed * it.spinZ * fly,
      );
    }
  }

  dispose() {
    for (const geom of this._geomCache.values()) geom.dispose();
    this._material.dispose();
  }
}
