import * as THREE from 'three';

// Photo bubbles orbiting the tree: transparent soap-bubble shells with
// fresnel iridescence and a specular highlight, each holding a circular
// photo (reusing the user's uploaded photos) or a soft star glow when empty.
// Original implementation; author attribution for the base project is kept
// in README and fork metadata. Photo presentation ideas (gold-rimmed photos
// spiralling around the tree, device quality tiers, allocation-free update
// loop) were studied from Timo8848/gesture-Christmas_tree-3d_with_photo
// (MIT License), with thanks.
const BUBBLE_COUNT = 16;

const SHELL_VS = /* glsl */ `
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}
`;

const SHELL_FS = /* glsl */ `
uniform float u_time;
uniform float u_phase;
uniform float u_opacity;
varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vViewDir);
  float fres = pow(1.0 - abs(dot(n, v)), 2.4);
  // Iridescent thin-film tint shifting around the rim.
  float band = fres * 5.0 + u_phase + u_time * 0.12;
  vec3 irid = 0.5 + 0.5 * cos(band + vec3(0.0, 2.1, 4.2));
  vec3 col = mix(vec3(0.75, 0.85, 1.0), irid, 0.55);
  // Specular highlight upper-left.
  vec3 lightDir = normalize(vec3(-0.45, 0.75, 0.85));
  float spec = pow(max(dot(reflect(-lightDir, n), v), 0.0), 90.0);
  float spec2 = pow(max(dot(reflect(normalize(vec3(0.6, -0.5, 0.7)), n), v), 0.0), 40.0) * 0.35;
  float alpha = (0.05 + fres * 0.55 + spec * 0.9 + spec2) * u_opacity;
  col += spec * vec3(1.0) + spec2 * vec3(0.8, 0.9, 1.0);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

const PHOTO_FS = /* glsl */ `
uniform sampler2D u_map;
uniform float u_hasPhoto;
uniform float u_opacity;
uniform float u_time;
uniform float u_phase;
varying vec2 vUv;
void main() {
  vec2 c = vUv - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;
  // Gentle spherical bulge so the photo feels inside a glass ball.
  vec2 uv = 0.5 + c * (0.92 + 0.10 * r * r);
  vec4 tex = texture2D(u_map, uv);
  // The texture is sRGB-tagged, so sampling returns linear values; this
  // custom shader writes straight to the canvas with no output encode,
  // which made photos look near-black. Encode back (plus a small lift).
  tex.rgb = pow(max(tex.rgb, vec3(0.0)), vec3(0.4545)) * 1.08;
  // Default star-glow pattern when no photo is assigned.
  float tw = 0.5 + 0.5 * sin(u_time * 1.6 + u_phase * 7.0);
  vec3 star = vec3(1.0, 0.86, 0.55) * pow(max(0.0, 1.0 - r), 2.2) * (0.35 + 0.4 * tw);
  float cross = (pow(max(0.0, 1.0 - abs(c.x) * 14.0), 3.0) + pow(max(0.0, 1.0 - abs(c.y) * 14.0), 3.0))
    * max(0.0, 1.0 - r) * (0.25 + 0.35 * tw);
  star += vec3(1.0, 0.92, 0.7) * cross;
  vec3 col = mix(star, tex.rgb, u_hasPhoto);
  // Gold rim ring inside the bubble, echoing a framed photo ornament.
  float rim = smoothstep(0.86, 0.93, r) * smoothstep(1.0, 0.97, r);
  col = mix(col, vec3(0.98, 0.82, 0.5), rim * 0.85 * u_hasPhoto);
  float edge = smoothstep(1.0, 0.92, r);
  float alpha = mix(0.55, 1.0, u_hasPhoto) * edge * u_opacity;
  gl_FragColor = vec4(col, alpha);
}
`;

const PHOTO_VS = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export class PhotoBubbles {
  constructor(renderer) {
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.bubbles = [];
    this._photoSignature = '';
    this._textures = new Map();
    // Per-bubble photo assignment chosen by tapping a bubble; persisted
    // locally only (photo ids live in this device's IndexedDB).
    this._overrides = {};
    try {
      this._overrides = JSON.parse(localStorage.getItem('galaxy_tree_bubble_photos') || '{}') || {};
    } catch (_) { this._overrides = {}; }
    this._selectedIndex = -1;
    this._selectedAt = -10;
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._look = new THREE.Object3D();

    const shellGeom = new THREE.SphereGeometry(1, 40, 28);
    const photoGeom = new THREE.CircleGeometry(0.90, 48);

    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const golden = i * 2.399963229728653;
      const ring = i % 3;
      const radius = 4.55 + ring * 0.85 + ((i * 37) % 10) * 0.07;
      const y = 0.95 + ((i * 0.618034) % 1) * 7.9;
      const size = 0.35 + ((i * 53) % 10) * 0.037;

      const shellMat = new THREE.ShaderMaterial({
        vertexShader: SHELL_VS,
        fragmentShader: SHELL_FS,
        uniforms: {
          u_time: { value: 0 },
          u_phase: { value: golden },
          u_opacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const photoMat = new THREE.ShaderMaterial({
        vertexShader: PHOTO_VS,
        fragmentShader: PHOTO_FS,
        uniforms: {
          u_map: { value: null },
          u_hasPhoto: { value: 0 },
          u_opacity: { value: 0 },
          u_time: { value: 0 },
          u_phase: { value: golden },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const holder = new THREE.Group();
      const photo = new THREE.Mesh(photoGeom, photoMat);
      const shell = new THREE.Mesh(shellGeom, shellMat);
      shell.renderOrder = 81;
      photo.renderOrder = 80;
      holder.add(photo, shell);
      holder.scale.setScalar(size);
      this.group.add(holder);
      this.bubbles.push({
        holder, photo, shell, shellMat, photoMat,
        angle: golden, radius, y, size,
        phase: golden * 1.7,
        photoId: null,
      });
    }
    this.group.visible = false;
  }

  // Assign a specific photo to a specific bubble (tap-to-place). The photo
  // itself stays in this device's IndexedDB; only the id mapping is kept.
  assignPhoto(index, photoId) {
    if (photoId) this._overrides[index] = photoId;
    else delete this._overrides[index];
    try {
      localStorage.setItem('galaxy_tree_bubble_photos', JSON.stringify(this._overrides));
    } catch (_) {}
    this._photoSignature = ''; // force re-sync on next frame
  }

  // Ray-sphere pick against visible bubbles with a forgiving tap radius.
  // Positions are read live, so it works while the tree is rotating; the
  // caller locks the candidate on pointerdown so a moving bubble is still
  // the one the finger landed on. Returns { index, photoId } or null.
  pickAtNDC(camera, ndcX, ndcY) {
    if (!this.group.visible) return null;
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    const ray = this._raycaster.ray;
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      if (!b.holder.visible) continue;
      const center = b.holder.position;
      const radius = Math.max(0.42, b.holder.scale.x * 1.45);
      const toCenter = center.clone().sub(ray.origin);
      const t = toCenter.dot(ray.direction);
      if (t < 0) continue;
      const closest = ray.origin.clone().addScaledVector(ray.direction, t);
      const d = closest.distanceTo(center);
      if (d <= radius && t < bestDist) {
        bestDist = t;
        best = { index: i, photoId: b.photoId };
      }
    }
    return best;
  }

  markSelected(index, elapsed) {
    this._selectedIndex = index;
    this._selectedAt = elapsed;
  }

  // Sync bubble photos with the photo wall items (id + dataUrl).
  setPhotos(items) {
    // Cheap change check, no per-frame allocation in the hot loop.
    const signature = items.map((it) => it.id).join(',')
      + '|' + JSON.stringify(this._overrides);
    if (signature === this._photoSignature) return;
    this._photoSignature = signature;

    const wanted = new Set(items.map((it) => it.id));
    for (const [id, tex] of this._textures) {
      if (!wanted.has(id)) {
        tex.dispose();
        this._textures.delete(id);
      }
    }
    for (const item of items) {
      if (!this._textures.has(item.id) && item.dataUrl) {
        const tex = new THREE.Texture();
        tex.userData.ready = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        const img = new Image();
        if (/^https?:\/\//i.test(item.dataUrl)) img.crossOrigin = 'anonymous';
        img.onload = () => {
          const side = Math.min(img.width, img.height);
          const out = Math.min(512, Math.max(256, side));
          const sq = document.createElement('canvas');
          sq.width = out;
          sq.height = out;
          const ctx = sq.getContext('2d', { colorSpace: 'srgb' }) || sq.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
            tex.image = sq;
          } else {
            tex.image = img;
          }
          tex.needsUpdate = true;
          tex.userData.ready = true;
          for (const b of this.bubbles) {
            if (b.photoId === item.id) b.photoMat.uniforms.u_hasPhoto.value = 1;
          }
        };
        img.onerror = () => {
          this._textures.delete(item.id);
          this._photoSignature = '';
          for (const b of this.bubbles) {
            if (b.photoId === item.id) b.photoMat.uniforms.u_hasPhoto.value = 0;
          }
        };
        img.src = item.dataUrl;
        this._textures.set(item.id, tex);
      }
    }

    const byId = new Map(items.map((it) => [it.id, it]));
    this.bubbles.forEach((bubble, i) => {
      const override = this._overrides[i] ? byId.get(this._overrides[i]) : null;
      const item = override || (items.length ? items[i % items.length] : null);
      bubble.photoId = item?.id || null;
      const tex = item ? this._textures.get(item.id) : null;
      bubble.photoMat.uniforms.u_map.value = tex;
      bubble.photoMat.uniforms.u_hasPhoto.value = tex?.userData.ready ? 1 : 0;
    });
  }

  update(elapsed, camera, introProgress, scatterFactor, quality = 'medium', mobile = false) {
    const reveal = THREE.MathUtils.smoothstep(introProgress, 0.55, 0.95);
    // Bubbles drift outward into the gift cloud in scatter mode: a wider
    // ring and a taller vertical spread so they don't crowd the centre.
    // Portrait phones pull in sideways and stretch taller instead.
    const spread = 1 + scatterFactor * (mobile ? 1.25 : 2.15);
    const ySpread = 1 + scatterFactor * (mobile ? 1.30 : 1.05);
    this.group.visible = reveal > 0.01;
    if (!this.group.visible) return;
    const orbit = elapsed * 0.045;
    // Device quality tiers: fewer visible bubbles on low/mobile.
    const visibleCount = quality === 'low' ? 8 : (mobile || quality === 'medium' ? 12 : BUBBLE_COUNT);
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      b.holder.visible = i < visibleCount;
      if (!b.holder.visible) continue;
      const a = b.angle + orbit;
      const bob = Math.sin(elapsed * 0.55 + b.phase) * 0.22;
      const sway = Math.cos(elapsed * 0.4 + b.phase * 1.3) * 0.12;
      b.holder.position.set(
        Math.cos(a) * b.radius * spread + sway,
        4.9 + (b.y - 4.9) * ySpread + bob * (1 + scatterFactor),
        Math.sin(a) * b.radius * spread
      );
      // Staggered entrance: bubbles pop in one after another along the
      // spiral, then breathe gently (animation studied from Timo8848, MIT).
      const stagger = THREE.MathUtils.smoothstep(introProgress, 0.55 + i * 0.018, 0.78 + i * 0.018);
      const pop = stagger * (1 + Math.sin(Math.min(1, stagger) * Math.PI) * 0.18);
      let pulse = 1 + Math.sin(elapsed * 0.9 + b.phase) * 0.03;
      // Tap feedback: the tapped bubble swells briefly.
      if (i === this._selectedIndex) {
        const age = elapsed - this._selectedAt;
        if (age >= 0 && age < 0.9) pulse *= 1 + Math.sin((age / 0.9) * Math.PI) * 0.35;
      }
      b.holder.scale.setScalar(Math.max(0.001, b.size * pulse * pop * (1 + scatterFactor * 0.55)));
      b.photo.lookAt(camera.position);
      b.shellMat.uniforms.u_time.value = elapsed;
      b.shellMat.uniforms.u_opacity.value = reveal * stagger;
      b.photoMat.uniforms.u_time.value = elapsed;
      b.photoMat.uniforms.u_opacity.value = reveal * stagger;
    }
  }

  dispose() {
    for (const tex of this._textures.values()) tex.dispose();
    for (const b of this.bubbles) {
      b.shellMat.dispose();
      b.photoMat.dispose();
      b.shell.geometry.dispose();
      b.photo.geometry.dispose();
    }
  }
}
