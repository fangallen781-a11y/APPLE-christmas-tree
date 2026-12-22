/**
 * SnowScene — 圣诞雪景背景（原创实现）
 * 氛围参考 aurora-noel.pages.dev 的极光雪夜（仅借鉴氛围，未复制代码/素材）：
 * 极光天空穹顶（渐变 + 流动光带 + 星空 + 月亮）、雪地地面（柔光 + 暖色光晕）、
 * 远景松林剪影（实例化锥体，两排错落）、飘雪粒子。
 * 全部几何 + shader 程序化生成，不使用任何贴图纹理（无 Canvas 纹理/图片素材）。
 * 全部画在主场景最底层（renderOrder 负值、关深度写入），不抢粒子大树主体；
 * 飘雪数量与极光强度按画质/移动端分档。
 */
import * as THREE from 'three';

const SNOW_MAX = 2600;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKY_VS = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}
`;

const SKY_FS = /* glsl */ `
uniform float u_time;
uniform float u_aurora;
uniform float u_intro;
varying vec3 vDir;

float hash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.12, 1.0);

  // 夜空渐变：地平线青蓝 -> 天顶深靛蓝
  vec3 horizon = vec3(0.06, 0.12, 0.20);
  vec3 mid = vec3(0.020, 0.055, 0.11);
  vec3 zenith = vec3(0.006, 0.014, 0.045);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.32, h));
  col = mix(col, zenith, smoothstep(0.3, 0.85, h));

  // 星空：方向网格哈希，越靠天顶越亮
  vec3 cell = floor(d * 90.0);
  float star = step(0.997, hash(cell));
  float twinkle = 0.65 + 0.35 * sin(u_time * 2.0 + hash(cell + 7.0) * 40.0);
  col += vec3(0.85, 0.92, 1.0) * star * twinkle * smoothstep(0.04, 0.4, h) * 0.8;

  // 极光（按真实极光形态）：帘幕褶皱 + 竖向射线 + 底部锐亮边。
  // 真实分层：下缘最亮的绿边、强时带紫粉下缘，中段绿，向上青蓝，
  // 顶部紫红渐隐；帘幕下边是波浪褶皱，射线沿磁力线竖直条纹缓慢流动。
  float ang = atan(d.z, d.x);
  float breathe = 0.82 + 0.18 * sin(u_time * 0.13) + 0.08 * sin(u_time * 0.041 + 1.7);
  vec3 aurora = vec3(0.0);
  // 三层帘幕：主帘最大最亮，后两层更高更淡，错位流动
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float layerWeight = i == 0 ? 1.0 : (i == 1 ? 0.52 : 0.30);
    float speed = 0.055 + fi * 0.021;
    // 帘幕下边高度：大波浪 + 褶皱，整体压低让极光占更大天空
    float edge = 0.235 + fi * 0.17
      + sin(ang * 2.0 + u_time * speed + fi * 1.9) * 0.075
      + sin(ang * 5.0 - u_time * speed * 1.6 + fi) * 0.038
      + sin(ang * 11.0 + u_time * speed * 2.3) * 0.016;
    float above = h - edge;
    if (above < -0.03) continue;
    // 竖向射线：高频条纹被褶皱相位调制，缓慢横移 + 亮度闪烁
    float fold = sin(ang * 3.0 + u_time * speed * 1.3 + fi * 2.2) * 2.4
               + sin(ang * 7.0 - u_time * speed) * 1.1;
    float rays = pow(0.5 + 0.5 * sin(ang * 88.0 + fold * 3.0 + u_time * 0.10), 2.6);
    float raysFine = pow(0.5 + 0.5 * sin(ang * 190.0 - fold * 5.0 - u_time * 0.16), 4.0);
    float rayMix = 0.38 + 0.62 * rays + 0.35 * raysFine;
    // 高度包络：底部锐亮边 + 向上指数衰减的帘身
    float lowerEdge = exp(-pow(above * 26.0, 2.0)) * 1.55;
    float body = exp(-max(above, 0.0) * (3.1 - fi * 0.35)) * smoothstep(-0.025, 0.012, above);
    float curtain = (lowerEdge + body * 0.85) * rayMix;
    // 颜色分层（相对下边高度）：紫粉下缘 -> 亮绿 -> 青蓝 -> 紫 -> 红顶
    vec3 cLow = vec3(0.62, 0.30, 0.78);   // 氮的紫粉下缘
    vec3 cGreen = vec3(0.16, 0.95, 0.42); // 氧绿主帘
    vec3 cTeal = vec3(0.10, 0.72, 0.78);
    vec3 cPurple = vec3(0.42, 0.26, 0.82);
    vec3 cRed = vec3(0.78, 0.24, 0.34);   // 高空红顶
    vec3 layerCol = mix(cLow, cGreen, smoothstep(0.0, 0.045, above));
    layerCol = mix(layerCol, cTeal, smoothstep(0.10, 0.30, above));
    layerCol = mix(layerCol, cPurple, smoothstep(0.28, 0.52, above));
    layerCol = mix(layerCol, cRed, smoothstep(0.48, 0.78, above));
    aurora += layerCol * curtain * layerWeight;
  }
  col += aurora * 0.42 * breathe * u_aurora * smoothstep(0.05, 0.20, h);

  // 月亮：固定方位的圆盘 + 光晕（默认视角右上）
  vec3 moonDir = normalize(vec3(0.48, 0.58, 0.72));
  float md = dot(d, moonDir);
  float disc = smoothstep(0.99935, 0.99965, md);
  float halo = pow(max(md, 0.0), 220.0) * 0.35 + pow(max(md, 0.0), 24.0) * 0.07;
  col += vec3(0.92, 0.95, 1.0) * disc * 0.95;
  col += vec3(0.65, 0.75, 0.95) * halo;

  float cloudSea = exp(-pow((h - 0.015) * 9.0, 2.0)) * (0.55 + 0.45 * sin(ang * 9.0 + u_time * 0.03));
  col += vec3(0.10, 0.13, 0.20) * cloudSea * 0.5;
  gl_FragColor = vec4(col * u_intro, 1.0);
}
`;

const GROUND_VS = /* glsl */ `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GROUND_FS = /* glsl */ `
uniform float u_time;
uniform float u_intro;
varying vec2 vPos;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  float r = length(vPos);
  // 雪地：中心暖白柔光 -> 远处蓝灰，融入地平线
  vec3 nearCol = vec3(0.28, 0.32, 0.46);
  vec3 farCol = vec3(0.05, 0.09, 0.17);
  vec3 col = mix(nearCol, farCol, smoothstep(2.0, 42.0, r));
  // 树下暖色光晕与柔和树影
  col += vec3(0.30, 0.19, 0.06) * exp(-r * r * 0.045);
  col *= 1.0 - 0.22 * exp(-pow((r - 3.4) * 0.55, 2.0));
  // 雪面闪烁
  vec2 cell = floor(vPos * 14.0);
  float sparkle = step(0.992, hash(cell)) * (0.5 + 0.5 * sin(u_time * 3.0 + hash(cell + 3.0) * 40.0));
  col += vec3(0.8, 0.88, 1.0) * sparkle * exp(-r * 0.10) * 0.35;
  // 极光在雪面上的淡淡倒影
  col += vec3(0.02, 0.09, 0.06) * exp(-r * 0.06) * (0.6 + 0.4 * sin(u_time * 0.14 + vPos.x * 0.08));
  gl_FragColor = vec4(col * u_intro, 1.0);
}
`;

const SNOW_VS = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;
uniform float u_time;
uniform float u_pixelScale;
uniform float u_intro;
varying float vFade;
void main() {
  vec3 p = position;
  float fall = mod(p.y - u_time * aSpeed, 15.0);
  p.y = fall;
  p.x += sin(u_time * 0.7 + aPhase * 6.2831 + fall * 0.35) * 0.55;
  p.z += cos(u_time * 0.5 + aPhase * 6.2831) * 0.4;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 1.0);
  gl_PointSize = clamp(aSize * u_pixelScale * 0.028 / dist, 1.0, 7.0);
  vFade = smoothstep(0.0, 1.2, fall) * smoothstep(15.0, 12.5, fall) * u_intro;
}
`;

const SNOW_FS = /* glsl */ `
varying float vFade;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q);
  float a = smoothstep(0.5, 0.08, d) * 0.75 * vFade;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), a);
}
`;

export class SnowScene {
  constructor() {
    this.group = new THREE.Group();
    const rand = mulberry(20261222);

    // 天空穹顶
    this.skyUniforms = {
      u_time: { value: 0 },
      u_aurora: { value: 1 },
      u_intro: { value: 0 },
    };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(92, 40, 24),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_VS,
        fragmentShader: SKY_FS,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
      })
    );
    sky.renderOrder = -30;
    sky.frustumCulled = false;
    this.group.add(sky);

    // 雪地
    this.groundUniforms = {
      u_time: { value: 0 },
      u_intro: { value: 0 },
    };
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(72, 56),
      new THREE.ShaderMaterial({
        uniforms: this.groundUniforms,
        vertexShader: GROUND_VS,
        fragmentShader: GROUND_FS,
        depthWrite: false,
        depthTest: false,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.renderOrder = -20;
    ground.frustumCulled = false;
    this.group.add(ground);

    // 远景松林剪影：实例化树干 + 双层锥 + 雪顶，两排环绕
    const TREE_COUNT = 110;
    const trunkGeo = new THREE.CylinderGeometry(0.09, 0.14, 1, 5);
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);
    const trunkMat = new THREE.MeshBasicMaterial({ color: 0x1a140f, depthWrite: false, depthTest: false });
    const pineMat = new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false });
    const snowCapMat = new THREE.MeshBasicMaterial({ color: 0x9fb6c9, depthWrite: false, depthTest: false });
    this._forestMats = [trunkMat, pineMat, snowCapMat];
    this._forestGeos = [trunkGeo, coneGeo];
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);
    const lower = new THREE.InstancedMesh(coneGeo, pineMat, TREE_COUNT);
    const upper = new THREE.InstancedMesh(coneGeo, pineMat, TREE_COUNT);
    const caps = new THREE.InstancedMesh(coneGeo, snowCapMat, TREE_COUNT);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < TREE_COUNT; i++) {
      const row = i % 2;
      const ang = (i / TREE_COUNT) * Math.PI * 2 + rand() * 0.09;
      const radius = row === 0 ? 29 + rand() * 6 : 39 + rand() * 11;
      const hgt = (row === 0 ? 2.9 : 4.0) + rand() * 2.1;
      const wid = hgt * (0.30 + rand() * 0.08);
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
      const set = (mesh, y, sx, sy) => {
        pos.set(x, y, z);
        scl.set(sx, sy, sx);
        m.compose(pos, q, scl);
        mesh.setMatrixAt(i, m);
      };
      set(trunks, hgt * 0.07, 1, hgt * 0.16);
      set(lower, hgt * 0.42, wid, hgt * 0.62);
      set(upper, hgt * 0.74, wid * 0.66, hgt * 0.55);
      set(caps, hgt * 0.93, wid * 0.30, hgt * 0.22);
      // 越远越融入夜色（手动雾化）
      const fogK = row === 0 ? 0.25 + rand() * 0.2 : 0.55 + rand() * 0.25;
      col.setRGB(0.030, 0.10, 0.075).lerp(new THREE.Color(0.045, 0.10, 0.14), fogK);
      lower.setColorAt(i, col);
      upper.setColorAt(i, col.clone().multiplyScalar(1.12));
    }
    for (const mesh of [trunks, lower, upper, caps]) {
      mesh.renderOrder = -15;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
    }
    this._forest = [trunks, lower, upper, caps];


    // 远山剪影：宽锥压扁环绕，雪顶，位于松林之后
    const MOUNTAINS = 26;
    const mtnGeo = new THREE.ConeGeometry(1, 1, 5);
    const mtnMat = new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false });
    const mtnSnowMat = new THREE.MeshBasicMaterial({ color: 0xa9c2dc, depthWrite: false, depthTest: false });
    const mtns = new THREE.InstancedMesh(mtnGeo, mtnMat, MOUNTAINS);
    const mtnCaps = new THREE.InstancedMesh(mtnGeo, mtnSnowMat, MOUNTAINS);
    for (let i = 0; i < MOUNTAINS; i++) {
      const ang = (i / MOUNTAINS) * Math.PI * 2 + rand() * 0.16;
      const radius = 52 + rand() * 14;
      const hgt = 7 + rand() * 6;
      const wid = 13 + rand() * 10;
      const x = Math.cos(ang) * radius;
      const z = Math.sin(ang) * radius;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
      pos.set(x, hgt * 0.5 - 0.4, z); scl.set(wid, hgt, wid * 0.55);
      m.compose(pos, q, scl); mtns.setMatrixAt(i, m);
      pos.set(x, hgt * 0.86 - 0.4, z); scl.set(wid * 0.30, hgt * 0.30, wid * 0.17);
      m.compose(pos, q, scl); mtnCaps.setMatrixAt(i, m);
      col.setRGB(0.035, 0.075, 0.13).multiplyScalar(0.8 + rand() * 0.45);
      mtns.setColorAt(i, col);
    }
    for (const mesh of [mtns, mtnCaps]) {
      mesh.renderOrder = -18;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
    }
    this._mountains = [mtns, mtnCaps];

    // 暖色浮尘：金色微粒在树周缓升，与冷雪形成冷暖层次
    const DUST = 420;
    const dustPos = new Float32Array(DUST * 3);
    const dustSize = new Float32Array(DUST);
    const dustPhase = new Float32Array(DUST);
    const dustSpeed = new Float32Array(DUST);
    for (let i = 0; i < DUST; i++) {
      const ang = rand() * Math.PI * 2;
      const radius = 1.5 + Math.pow(rand(), 0.8) * 9;
      dustPos[i * 3] = Math.cos(ang) * radius;
      dustPos[i * 3 + 1] = rand() * 11;
      dustPos[i * 3 + 2] = Math.sin(ang) * radius;
      dustSize[i] = 0.8 + rand() * 1.5;
      dustPhase[i] = rand();
      dustSpeed[i] = -(0.10 + rand() * 0.16); // 负速 = 缓升
    }
    this.dustGeometry = new THREE.BufferGeometry();
    this.dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustGeometry.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));
    this.dustGeometry.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1));
    this.dustGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(dustSpeed, 1));
    this.dustUniforms = {
      u_time: { value: 0 },
      u_pixelScale: { value: 600 },
      u_intro: { value: 0 },
    };
    this.dustMaterial = new THREE.ShaderMaterial({
      uniforms: this.dustUniforms,
      vertexShader: SNOW_VS,
      fragmentShader: SNOW_FS.replace('vec3(0.92, 0.96, 1.0)', 'vec3(1.0, 0.78, 0.42)'),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(this.dustGeometry, this.dustMaterial);
    this.dustPoints.renderOrder = -4;
    this.dustPoints.frustumCulled = false;
    this.group.add(this.dustPoints);

    // 飘雪（三层：远小慢 / 中 / 近大快）
    const posArr = new Float32Array(SNOW_MAX * 3);
    const sizeArr = new Float32Array(SNOW_MAX);
    const phaseArr = new Float32Array(SNOW_MAX);
    const speedArr = new Float32Array(SNOW_MAX);
    for (let i = 0; i < SNOW_MAX; i++) {
      const ang = rand() * Math.PI * 2;
      const radius = 2.5 + Math.pow(rand(), 0.7) * 24;
      posArr[i * 3] = Math.cos(ang) * radius;
      posArr[i * 3 + 1] = rand() * 15;
      posArr[i * 3 + 2] = Math.sin(ang) * radius;
      const layer = i % 3;
      sizeArr[i] = layer === 0 ? 0.9 + rand() * 1.1 : layer === 1 ? 1.7 + rand() * 1.6 : 2.8 + rand() * 2.0;
      phaseArr[i] = rand();
      speedArr[i] = layer === 0 ? 0.38 + rand() * 0.3 : layer === 1 ? 0.7 + rand() * 0.5 : 1.15 + rand() * 0.7;
    }
    this.snowGeometry = new THREE.BufferGeometry();
    this.snowGeometry.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    this.snowGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
    this.snowGeometry.setAttribute('aPhase', new THREE.BufferAttribute(phaseArr, 1));
    this.snowGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(speedArr, 1));
    this.snowUniforms = {
      u_time: { value: 0 },
      u_pixelScale: { value: 600 },
      u_intro: { value: 0 },
    };
    this.snowMaterial = new THREE.ShaderMaterial({
      uniforms: this.snowUniforms,
      vertexShader: SNOW_VS,
      fragmentShader: SNOW_FS,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.snowPoints = new THREE.Points(this.snowGeometry, this.snowMaterial);
    this.snowPoints.renderOrder = -5;
    this.snowPoints.frustumCulled = false;
    this.group.add(this.snowPoints);
    this.snowCount = SNOW_MAX;

    // 圣诞老人驯鹿雪橇：几何剪影飞在极光右侧天空（无贴图）
    this.sleigh = this._buildSleigh();
    this.group.add(this.sleigh.group);
  }

  // Santa + sleigh + reindeer as a dark geometry silhouette with warm rim
  // accents, flying across the aurora on the right side of the sky.
  // Built facing -x (screen-right in the default view); legs gallop,
  // heads bob, Santa waves, gold sparkle trail streams behind.
  _buildSleigh() {
    const g = new THREE.Group();
    const dark = new THREE.MeshBasicMaterial({ color: 0x141c2e, depthWrite: false, depthTest: false });
    const red = new THREE.MeshBasicMaterial({ color: 0x8e2233, depthWrite: false, depthTest: false });
    const gold = new THREE.MeshBasicMaterial({ color: 0xd9a441, depthWrite: false, depthTest: false });
    const cream = new THREE.MeshBasicMaterial({ color: 0xe8dcc4, depthWrite: false, depthTest: false });
    const mats = [dark, red, gold, cream];
    const add = (parent, geom, mat, x, y, z, rz = 0, sx = 1, sy = sx, sz = sx) => {
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.z = rz;
      mesh.scale.set(sx, sy, sz);
      mesh.renderOrder = -12;
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };
    const sph = (r) => new THREE.SphereGeometry(r, 12, 9);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const cyl = (rt, rb, h) => new THREE.CylinderGeometry(rt, rb, h, 8);
    const cone = (r, h) => new THREE.ConeGeometry(r, h, 10);
    const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8);

    // --- sleigh body (rear, +x side) ---
    const sleigh = new THREE.Group();
    sleigh.position.set(3.4, 0, 0);
    g.add(sleigh);
    add(sleigh, box(2.6, 0.85, 1.15), red, 0, 0, 0);
    add(sleigh, box(2.75, 0.22, 1.28), gold, 0, 0.48, 0);
    add(sleigh, sph(0.62), red, -1.25, 0.28, 0, 0, 1, 0.85, 0.92); // curled front
    add(sleigh, sph(0.30), gold, -1.72, 0.72, 0);                    // front curl knob
    // runners + struts
    for (const zz of [-0.5, 0.5]) {
      add(sleigh, box(3.4, 0.10, 0.10), gold, -0.15, -0.95, zz);
      add(sleigh, box(0.85, 0.10, 0.10), gold, -1.95, -0.72, zz, 0.65);
      add(sleigh, box(0.10, 0.55, 0.10), dark, -0.95, -0.68, zz);
      add(sleigh, box(0.10, 0.55, 0.10), dark, 0.85, -0.68, zz);
    }
    // gift sack behind Santa
    add(sleigh, sph(0.78), dark, 1.05, 0.72, 0, 0, 1, 1.1, 0.95);
    add(sleigh, box(0.55, 0.55, 0.55), gold, 1.35, 1.45, 0.1, 0.4);
    add(sleigh, box(0.42, 0.42, 0.42), red, 0.72, 1.52, -0.15, -0.3);

    // --- Santa seated, waving ---
    const santa = new THREE.Group();
    santa.position.set(0.05, 0.55, 0);
    sleigh.add(santa);
    add(santa, cap(0.52, 0.55), red, 0, 0.55, 0, 0.12);              // coat body
    add(santa, sph(0.40), cream, -0.08, 1.42, 0);                    // head
    add(santa, cone(0.42, 0.95), cream, -0.30, 0.95, 0, 0, 1, 1, 0.8); // beard
    add(santa, cone(0.40, 0.85), red, 0.10, 1.95, 0, -0.35);         // hat
    add(santa, sph(0.14), cream, 0.42, 2.28, 0);                     // pom
    add(santa, cyl(0.42, 0.44, 0.20), cream, 0, 1.68, 0);            // hat brim
    add(santa, cap(0.17, 0.55), red, -0.45, 0.18, 0.28, 1.15);       // leg
    const arm = new THREE.Group();
    arm.position.set(-0.18, 1.05, 0.42);
    santa.add(arm);
    add(arm, cap(0.16, 0.62), red, -0.25, 0.42, 0, 0.55);            // waving arm
    add(arm, sph(0.17), cream, -0.58, 0.82, 0);                      // mitten

    // --- reindeer team ahead (-x), galloping ---
    const deer = [];
    const deerSpots = [
      { x: -1.6, z: 0.85, s: 1.0 }, { x: -1.6, z: -0.85, s: 1.0 },
      { x: -5.4, z: 0, s: 1.08 },
    ];
    for (const spot of deerSpots) {
      const d = new THREE.Group();
      d.position.set(spot.x, 0.15, spot.z);
      d.scale.setScalar(spot.s);
      g.add(d);
      add(d, cap(0.46, 1.15), dark, 0, 0, 0, Math.PI / 2);           // body
      add(d, cap(0.26, 0.55), dark, -0.95, 0.42, 0, 0.85);           // neck
      const head = new THREE.Group();
      head.position.set(-1.35, 0.78, 0);
      d.add(head);
      add(head, sph(0.34), dark, 0, 0, 0, 0, 1.25, 0.9, 0.8);
      add(head, sph(0.13), red, -0.46, -0.05, 0);                     // glowing nose
      for (const zz of [-0.16, 0.16]) {
        // antlers: main beam + tines
        add(head, cyl(0.035, 0.05, 0.95), cream, 0.28, 0.55, zz, -0.55);
        add(head, cyl(0.025, 0.035, 0.55), cream, 0.05, 0.62, zz, 0.5);
        add(head, cyl(0.02, 0.03, 0.45), cream, 0.48, 0.88, zz, -1.0);
      }
      add(d, sph(0.16), gold, -0.72, 0.18, 0);                       // bell
      const legs = [];
      for (const [lx, lz] of [[-0.62, 0.30], [-0.62, -0.30], [0.62, 0.30], [0.62, -0.30]]) {
        const leg = new THREE.Group();
        leg.position.set(lx, -0.38, lz);
        d.add(leg);
        add(leg, cap(0.11, 0.72), dark, 0, -0.45, 0);
        legs.push(leg);
      }
      deer.push({ group: d, head, legs, phase: deer.length * 1.7 });
    }
    // reins from sleigh front to the team
    for (const zz of [-0.55, 0.55]) {
      const rein = add(g, cyl(0.022, 0.022, 4.6), gold, -0.1, 0.78, zz, Math.PI / 2 - 0.06);
      rein.rotation.y = zz > 0 ? 0.10 : -0.10;
    }
    // sparkle trail streaming behind the sleigh (+x)
    const TRAIL = 130;
    const tPos = new Float32Array(TRAIL * 3);
    let seed = 777;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < TRAIL; i++) {
      const t = i / TRAIL;
      tPos[i * 3] = 5.6 + t * 11 + (rnd() - 0.5) * 0.8;
      tPos[i * 3 + 1] = -0.4 + Math.sin(t * 5.2) * 0.55 * t + (rnd() - 0.5) * (0.5 + t * 1.6);
      tPos[i * 3 + 2] = (rnd() - 0.5) * (0.6 + t * 2.0);
    }
    const trailGeom = new THREE.BufferGeometry();
    trailGeom.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    const trailMat = new THREE.PointsMaterial({
      color: 0xffd98a, size: 0.30, transparent: true, opacity: 0.85,
      depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const trail = new THREE.Points(trailGeom, trailMat);
    trail.renderOrder = -12;
    trail.frustumCulled = false;
    g.add(trail);
    g.scale.setScalar(1.35);
    return { group: g, sleigh, arm, deer, trail, trailMat, mats };
  }

  setQuality(quality, mobile) {
    this._mobile = Boolean(mobile);
    const count = quality === 'low'
      ? (mobile ? 650 : 900)
      : quality === 'medium'
        ? (mobile ? 1300 : 1800)
        : (mobile ? 1800 : SNOW_MAX);
    this.snowCount = count;
    this.snowGeometry.setDrawRange(0, count);
    this.skyUniforms.u_aurora.value = quality === 'low' ? 0.6 : quality === 'medium' ? 0.85 : 1.0;
    // Low tier: two reindeer, no sparkle trail.
    if (this.sleigh) {
      this.sleigh.deer[2].group.visible = quality !== 'low';
      this.sleigh.trail.visible = quality !== 'low';
    }
  }

  update(elapsed, pixelScale, introProgress) {
    const intro = Math.min(1, Math.max(0, introProgress * 1.6));
    this.skyUniforms.u_time.value = elapsed;
    this.skyUniforms.u_intro.value = intro;
    this.groundUniforms.u_time.value = elapsed;
    this.groundUniforms.u_intro.value = intro;
    this.snowUniforms.u_time.value = elapsed;
    this.snowUniforms.u_pixelScale.value = pixelScale;
    this.snowUniforms.u_intro.value = intro;
    this.dustUniforms.u_time.value = elapsed;
    this.dustUniforms.u_pixelScale.value = pixelScale;
    this.dustUniforms.u_intro.value = intro * 0.8;
    this._updateSleigh(elapsed, intro);
  }

  _updateSleigh(elapsed, intro) {
    const s = this.sleigh;
    if (!s) return;
    s.group.visible = intro > 0.02;
    if (!s.group.visible) return;
    // Cruise the right side of the aurora: slow oval patrol, gentle bob.
    // Default camera sits at -z, so screen-right is -x, sky backdrop +z.
    const t = elapsed * 0.055;
    // Portrait phones have a narrow horizontal FOV: patrol closer to centre.
    const baseX = this._mobile ? -10.5 : -19;
    const swing = this._mobile ? 3.5 : 7.0;
    const x = baseX + Math.sin(t) * swing;
    const y = 20.5 + Math.sin(elapsed * 0.35) * 1.1 + Math.cos(t * 2.0) * 1.6;
    const z = 38 + Math.cos(t) * 5;
    s.group.position.set(x, y, z);
    // Face travel direction, bank into the turn, fade in with the scene.
    const vx = Math.cos(t);
    s.group.rotation.z = Math.sin(elapsed * 0.5) * 0.045 + vx * 0.05;
    s.group.rotation.y = vx * 0.38;
    const fade = intro;
    for (const mat of s.mats) {
      mat.transparent = fade < 1;
      mat.opacity = fade;
    }
    s.sleigh.position.y = Math.sin(elapsed * 1.6) * 0.14;
    s.sleigh.rotation.z = Math.sin(elapsed * 1.6 + 0.6) * 0.05;
    s.arm.rotation.z = Math.sin(elapsed * 2.6) * 0.45 - 0.15;
    for (const d of s.deer) {
      d.group.position.y = 0.15 + Math.sin(elapsed * 2.2 + d.phase) * 0.20;
      d.head.rotation.z = Math.sin(elapsed * 2.2 + d.phase + 0.7) * 0.12;
      d.legs.forEach((leg, i) => {
        leg.rotation.z = Math.sin(elapsed * 4.4 + d.phase + (i % 2) * Math.PI + (i > 1 ? 0.9 : 0)) * 0.75;
      });
    }
    s.trailMat.opacity = (0.55 + 0.35 * Math.sin(elapsed * 3.1)) * fade;
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  }
}
