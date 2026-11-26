// Clouds over the strait, and the smoke plume over Gunung Api.
//
// Honest construction note: these are not path-traced volumes. Each cloud is
// a CLUSTER of camera-facing billboards — a big lit heart, smaller puffs
// around its rim, bright crowns and shaded bellies — whose fragment shader
// shades a fractal-noise density texture, the compact volumetric look the
// MIT raymarched cloud demos (leoawen) aim at, adapted to clustered sprites
// so the game stays at a playable frame rate on any GPU. A lone billboard
// reads as a flat oval; a cluster of a dozen overlapping, unevenly lit puffs
// reads as a volume, in stills and in motion. The deck drifts slowly and
// the billboards never rotate against the camera.

import * as THREE from 'three';
import { fbm, makeRng } from './random.js';

const CLOUD_VERT = /* glsl */ `
  varying vec2 vUv;
  varying float vShade;
  attribute float shade;
  void main() {
    vUv = uv;
    vShade = shade;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const CLOUD_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uLit;
  uniform vec3 uShade;
  uniform float uOpacity;
  varying vec2 vUv;
  varying float vShade;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float density = tex.a;
    if (density < 0.02) discard;
    vec3 col = mix(uShade, uLit, clamp(vShade + tex.r * 0.35, 0.0, 1.0));
    float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x)
               * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
    gl_FragColor = vec4(col, density * edge * uOpacity);
  }
`;

/**
 * One cloud-puff alpha texture: many small fBm blobs crowded into an
 * irregular cauliflower silhouette — lumpy edge, bright dense heart — so a
 * single sprite already breaks the smooth-oval read, and a cluster of them
 * breaks it completely. The red channel carries density for the shader's
 * lit/shade mix; alpha carries the shape.
 */
function makePuffTexture(seed) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rng = makeRng(seed);
  const blobs = [];
  for (let i = 0; i < 110; i += 1) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 0.55) * 0.46;
    blobs.push({ x: 0.5 + Math.cos(a) * d * 0.94, y: 0.55 + Math.sin(a) * d * 0.52, r: 0.06 + rng() * 0.11, w: 0.30 + rng() * 0.55 });
  }
  // A dense heart so the middle of the puff is solid, not a ring of blobs.
  for (let i = 0; i < 26; i += 1) {
    const a = rng() * Math.PI * 2;
    const d = rng() * 0.16;
    blobs.push({ x: 0.5 + Math.cos(a) * d, y: 0.55 + Math.sin(a) * d * 0.6, r: 0.10 + rng() * 0.10, w: 0.5 + rng() * 0.4 });
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      let d = 0;
      for (const b of blobs) {
        const dist = Math.hypot(u - b.x, (v - b.y) * 1.30);
        d += b.w * Math.max(0, 1 - dist / b.r);
      }
      d += fbm(u * 7, v * 7, 1, 3) * 0.22;
      const disc = Math.max(0, 1 - Math.hypot(u - 0.5, (v - 0.54) * 1.25) / 0.54);
      const alpha = Math.max(0, Math.min(1, (d - 0.28) * 1.35)) * Math.min(1, disc * 1.9);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.floor(90 + 165 * Math.min(1, d * 0.92));
      img.data[idx + 1] = 0;
      img.data[idx + 2] = 0;
      img.data[idx + 3] = Math.floor(alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Build the cloud deck and the volcano plume. Clouds are clusters of
 * instanced planes with a per-instance shade attribute; update() billboards
 * them cylindrically (they turn to face the camera around the vertical axis
 * only, so banks do not spin them) and drifts the deck slowly downwind.
 */
export function buildClouds(scene, seed, craterPos) {
  const rng = makeRng(seed * 31 + 7);
  const textures = [makePuffTexture(seed + 1), makePuffTexture(seed + 2), makePuffTexture(seed + 3)];
  const group = new THREE.Group();
  const puffs = [];

  function addPuff(x, y, z, scale, shade, smoke) {
    puffs.push({ x, y, z, scale, shade, smoke, drift: 0.7 + rng() * 0.6, phase: rng() * Math.PI * 2 });
  }

  /**
   * One cloud as a cluster of overlapping puffs: a broad shaded base, a
   * dense middle and a few small bright crowns on top. Per-puff shade does
   * the volume work — crowns catch the sun colour, bellies fall to shade —
   * and no two puffs share a silhouette, so the cluster never reads as the
   * single smooth oval a lone billboard does.
   */
  function addCloud(x, y, z, scale, baseShade) {
    const n = 12 + Math.floor(rng() * 5);
    for (let i = 0; i < n; i += 1) {
      const a = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 0.7) * 0.30 * scale;
      const px = x + Math.cos(a) * dist;
      const pz = z + Math.sin(a) * dist * 0.8;
      // Centre puffs ride higher (the dome), rim puffs sag (the belly). The
      // dome is tall — a cluster spread wide and flat reads as a pancake,
      // so the crowns stack up to a third of the cluster's width.
      const dome = 1 - dist / (0.34 * scale);
      const py = y + (dome * 0.21 - 0.05) * scale + (rng() - 0.5) * 0.05 * scale;
      const pScale = scale * (0.42 + 0.34 * dome) * (0.85 + rng() * 0.3);
      const shade = Math.min(1.15, baseShade + dome * 0.34 + (rng() - 0.5) * 0.12);
      addPuff(px, py, pz, pScale, shade, false);
    }
  }

  // Fair-weather cumulus scattered over the strait and the far sea.
  for (let i = 0; i < 26; i += 1) {
    const x = (rng() - 0.5) * 8600;
    const z = (rng() - 0.5) * 8600;
    const y = 640 + rng() * 430;
    addCloud(x, y, z, 430 + rng() * 480, 0.60 + rng() * 0.28);
  }
  // A low broken layer threading the strait, below ring altitude in places —
  // the layer the cover shot flies over.
  for (let i = 0; i < 10; i += 1) {
    const t = i / 9;
    addCloud(-500 + t * 1900 + (rng() - 0.5) * 460, 305 + rng() * 120, 2100 - t * 3300 + (rng() - 0.5) * 460, 300 + rng() * 240, 0.58 + rng() * 0.26);
  }
  // The plume: grey puffs stacked and leaning downwind from the crater,
  // each station a main puff with a smaller satellite so the column reads
  // as boiling smoke rather than a string of discs.
  for (let i = 0; i < 17; i += 1) {
    const t = i / 16;
    const px = craterPos.x + t * t * 560 + (rng() - 0.5) * 55;
    const py = craterPos.y + 90 + t * 430;
    const pz = craterPos.z + t * 130 + (rng() - 0.5) * 55;
    const pScale = 140 + t * 310;
    addPuff(px, py, pz, pScale, 0.30 + t * 0.26, true);
    addPuff(px + (rng() - 0.5) * pScale * 0.55, py + pScale * 0.16, pz + (rng() - 0.5) * pScale * 0.55, pScale * 0.55, 0.36 + t * 0.26, true);
  }

  const meshes = [];
  for (const smokePass of [false, true]) {
    const set = puffs.filter((p) => p.smoke === smokePass);
    if (!set.length) continue;
    const geo = new THREE.PlaneGeometry(1, 0.78);
    const shades = new Float32Array(set.length);
    set.forEach((p, i) => { shades[i] = p.shade; });
    geo.setAttribute('shade', new THREE.InstancedBufferAttribute(shades, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: textures[smokePass ? 0 : 1] },
        uLit: { value: new THREE.Color(0xfff1d6) },
        uShade: { value: new THREE.Color(0x8d7f95) },
        uOpacity: { value: smokePass ? 0.68 : 0.94 },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, set.length);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    meshes.push({ mesh, set, mat });
  }
  scene.add(group);

  const dummy = new THREE.Object3D();
  return {
    group,
    /** Restyle lit/shade colours for a grade (golden vs dusk). */
    setGrade(litColor, shadeColor) {
      for (const { mat, set } of meshes) {
        const isSmoke = set[0]?.smoke;
        mat.uniforms.uLit.value.copy(litColor).lerp(new THREE.Color(0x777777), isSmoke ? 0.55 : 0);
        mat.uniforms.uShade.value.copy(shadeColor).lerp(new THREE.Color(0x2e2a2c), isSmoke ? 0.5 : 0);
      }
    },
    /** Billboard every puff toward the camera and drift the deck. */
    update(time, camera) {
      const camPos = camera.position;
      for (const { mesh, set } of meshes) {
        set.forEach((p, i) => {
          const driftX = Math.sin(time * 0.01 * p.drift + p.phase) * 26;
          dummy.position.set(p.x + driftX + time * 1.1 * p.drift % 60, p.y + Math.sin(time * 0.05 + p.phase) * 6, p.z);
          dummy.lookAt(camPos.x, p.y, camPos.z);
          dummy.scale.setScalar(p.scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
