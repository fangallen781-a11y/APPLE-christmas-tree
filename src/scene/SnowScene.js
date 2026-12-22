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

  // 极光光带：方位角波浪决定带心高度，竖向射线条纹流动
  float ang = atan(d.z, d.x);
  float wave = sin(ang * 2.0 + u_time * 0.07) * 0.10
             + sin(ang * 5.0 - u_time * 0.11) * 0.045;
  float bandCenter = 0.52 + wave;
  float band = exp(-pow((h - bandCenter) * 4.6, 2.0));
  float band2 = exp(-pow((h - bandCenter - 0.20) * 6.5, 2.0)) * 0.55;
  float wave3 = sin(ang * 3.0 + u_time * 0.05 + 2.1) * 0.07;
  float band3 = exp(-pow((h - 0.78 - wave3) * 7.5, 2.0)) * 0.4;
  float rays = 0.55 + 0.45 * sin(ang * 46.0 + sin(ang * 7.0 + u_time * 0.16) * 3.2 + u_time * 0.22);
  float curtain = (band + band2) * rays * smoothstep(0.10, 0.34, h) + band3 * (0.4 + 0.6 * rays);
  vec3 auroraCol = mix(vec3(0.10, 0.85, 0.45), vec3(0.10, 0.55, 0.85), clamp((h - 0.35) * 1.8, 0.0, 1.0));
  auroraCol = mix(auroraCol, vec3(0.45, 0.25, 0.80), smoothstep(0.62, 0.95, h) * 0.55);
  col += auroraCol * curtain * 0.34 * u_aurora;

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
      const radius = row === 0 ? 25 + rand() * 6 : 34 + rand() * 11;
      const hgt = (row === 0 ? 4.6 : 6.4) + rand() * 3.4;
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
      const hgt = 9 + rand() * 8;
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
  }

  setQuality(quality, mobile) {
    const count = quality === 'low'
      ? (mobile ? 650 : 900)
      : quality === 'medium'
        ? (mobile ? 1300 : 1800)
        : (mobile ? 1800 : SNOW_MAX);
    this.snowCount = count;
    this.snowGeometry.setDrawRange(0, count);
    this.skyUniforms.u_aurora.value = quality === 'low' ? 0.55 : quality === 'medium' ? 0.8 : 1.0;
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
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  }
}
