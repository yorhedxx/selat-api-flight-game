// The strait itself: one coherent volcanic seaway built from an analytic
// heightfield — a cratered volcano island (Gunung Api), a green hill island
// (Pulau Karang), and a flat runway island (Pulau Landasan) — coloured by
// height and slope in the manner of a blended terrain material (sand, then
// vegetation, then rock, then ash), with seeded scatter, a lit runway, a
// cargo drop zone and a sun-glint sea. The same height function the meshes
// are built from is exported, so flight physics collides with what you see.

import * as THREE from 'three';
import { clamp, fbm, lerp, makeRng, smoothstep } from './random.js';

export const WORLD_SIZE = 7600;

export const PLACES = {
  volcano: { name: 'GUNUNG API', x: -1150, z: -1250, radius: 1280, peak: 560 },
  karang: { name: 'PULAU KARANG', x: 1350, z: -750, radius: 820, peak: 178 },
  landasan: { name: 'PULAU LANDASAN', x: 1250, z: 1350, radius: 660, height: 26 },
  strait: { name: 'SELAT API', x: 0, z: 200 },
  bay: { name: 'TELUK SENJA', x: -300, z: 1500 },
};

export const RUNWAY = {
  name: 'BANDARA SELAT API 09',
  cx: 1250,
  cz: 1350,
  length: 1080,
  width: 46,
  y: 26,
  headingDeg: 90, // the strip runs east-west; land toward the east
};

export const DROP_ZONE = { name: 'ZONA DROP TANJUNG', x: 1030, z: -330, radius: 46 };

const VOLCANO = PLACES.volcano;
const KARANG = PLACES.karang;
const LANDASAN = PLACES.landasan;

/** Height of the land at a point, in metres; the sea surface is y = 0. */
export function terrainHeight(x, z) {
  // Undulating seabed, always below the waterline.
  let h = -16 + fbm(x, z, 900, 3) * 8;

  // Gunung Api: a broad cone with a crater bowl bitten out of the top and
  // fBm gullies running down its flanks.
  const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (dv < VOLCANO.radius * 1.2) {
    const t = clamp(1 - dv / VOLCANO.radius, 0, 1);
    const cone = VOLCANO.peak * Math.pow(t, 1.55);
    const craterDip = 235 * Math.exp(-((dv / 150) * (dv / 150)));
    const gullies = fbm(x, z, 260, 4) * (6 + 46 * t);
    h = Math.max(h, cone - craterDip + gullies * Math.min(1, t * 3 + 0.15));
  }

  // Pulau Karang: lower, greener, rolling hills.
  const dk = Math.hypot(x - KARANG.x, z - KARANG.z);
  if (dk < KARANG.radius * 1.2) {
    const t = clamp(1 - dk / KARANG.radius, 0, 1);
    const hills = KARANG.peak * Math.pow(t, 1.8) * (0.74 + 0.26 * fbm(x, z, 420, 3));
    h = Math.max(h, hills + fbm(x, z, 190, 3) * 13 * t - 4);
  }

  // Pulau Landasan: a low plateau, flattened for the strip.
  const dl = Math.hypot(x - LANDASAN.x, z - LANDASAN.z);
  if (dl < LANDASAN.radius * 1.25) {
    const mask = smoothstep(1.05, 0.6, dl / LANDASAN.radius);
    h = lerp(h, LANDASAN.height + fbm(x, z, 300, 2) * 1.6, mask);
  }

  // The runway bench: dead flat inside the strip's apron.
  const boxDx = Math.max(Math.abs(x - RUNWAY.cx) - (RUNWAY.length / 2 + 90), 0);
  const boxDz = Math.max(Math.abs(z - RUNWAY.cz) - (RUNWAY.width / 2 + 70), 0);
  const bench = smoothstep(120, 0, Math.hypot(boxDx, boxDz));
  h = lerp(h, RUNWAY.y, bench);

  // The airport bench: the whole airfield — taxiway, apron, terminal pad on
  // the north side of the strip — sits on the same dead-flat shelf, so the
  // buildings and parked jets stand on ground that is truly level with the
  // runway they serve.
  const airDx = Math.max(Math.abs(x - RUNWAY.cx) - (RUNWAY.length / 2 + 120), 0);
  const airDz = Math.max(Math.abs(z - (RUNWAY.cz - 120)) - 265, 0);
  const airBench = smoothstep(150, 0, Math.hypot(airDx, airDz));
  h = lerp(h, RUNWAY.y, airBench);

  return h;
}

/** Slope of the land at a point, 0 flat to 1 vertical, from the gradient. */
export function terrainSlope(x, z) {
  const e = 6;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return clamp(Math.hypot(dx, dz) / (2 * e), 0, 1);
}

const COL = {
  deepSand: new THREE.Color(0x175d6e),
  shallow: new THREE.Color(0x2fb3ad),
  reefDark: new THREE.Color(0x1a7a74),
  sand: new THREE.Color(0xe9cf92),
  grassA: new THREE.Color(0x3f8a37),
  grassB: new THREE.Color(0x8fb84e),
  dryGrass: new THREE.Color(0xc9b96a),
  rock: new THREE.Color(0x7d7468),
  rockDark: new THREE.Color(0x6a5e54),
  ash: new THREE.Color(0x8a7a6a),
  crater: new THREE.Color(0x66544a),
  ember: new THREE.Color(0xa8481e),
  plateau: new THREE.Color(0x6da354),
};

/** Vertex colour for a point, blended by height, slope and island. */
function terrainColor(x, z, h, slope, out) {
  const variation = fbm(x, z, 150, 3) * 0.5 + 0.5;
  const detail = fbm(x, z, 42, 3) * 0.5 + 0.5;
  if (h < 1.2) {
    // Underwater: a deep channel, mottled turquoise reef flats, then the
    // bright sand rim — the shallows are what make the coast read tropical.
    out.copy(COL.deepSand).lerp(COL.shallow, smoothstep(-16, -3, h));
    const reef = fbm(x, z, 85, 3) * 0.5 + 0.5;
    out.lerp(COL.reefDark, reef * 0.42 * smoothstep(-0.5, -4, h) * smoothstep(-16, -8, h));
    out.lerp(COL.sand, smoothstep(-1.4, 1.2, h));
  } else if (h < 5) {
    out.copy(COL.sand).lerp(COL.grassA, smoothstep(3.2, 5, h) * 0.35);
  } else {
    out.copy(COL.grassA).lerp(COL.grassB, variation);
    // Dry-grass patches in the lowlands, so big slopes are not one flat green.
    out.lerp(COL.dryGrass, Math.max(0, detail - 0.62) * 1.1 * smoothstep(60, 18, h));
    const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
    if (dv < VOLCANO.radius) {
      const ashBand = smoothstep(235, 330, h);
      out.lerp(COL.ash, ashBand);
      // Rock strata: contour bands up the cone, broken by noise, so the
      // volcano's flanks carry visible geology instead of a smooth wash.
      const band = 0.5 + 0.5 * Math.sin(h * 0.14 + variation * 4.0);
      out.lerp(COL.rockDark, band * 0.30 * smoothstep(110, 230, h));
      if (dv < 265) out.lerp(COL.crater, smoothstep(300, 170, dv));
      if (dv < 130) out.lerp(COL.ember, smoothstep(130, 30, dv) * 0.65);
    }
  }
  if (slope > 0.34 && h > 4) out.lerp(COL.rock, smoothstep(0.34, 0.62, slope) * 0.85);
  const dl = Math.hypot(x - LANDASAN.x, z - LANDASAN.z);
  if (dl < LANDASAN.radius * 0.8 && h > 8) out.lerp(COL.plateau, 0.5);
  const shade = 0.93 + variation * 0.10 + detail * 0.06;
  out.multiplyScalar(shade);
  return out;
}

/** A soft radial-gradient sprite texture, for light glows and the sun path. */
export function makeGlowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Build the land mesh: one heightfield plane with blended vertex colours. */
function buildLand() {
  const segments = 210;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    terrainColor(x, z, h, terrainSlope(x, z), c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, flatShading: true });
  const land = new THREE.Mesh(geo, mat);
  land.receiveShadow = true;
  land.name = 'strait-land';
  return land;
}

/**
 * A tiling wave-noise bump texture for the sea. A perfectly flat sheet
 * throws its sun specular as one huge smooth blob; bumped normals break
 * that blob into a glittering field of sparkles — the sun path.
 */
function makeWaveBumpTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const n = fbm(x, y, 26, 4) * 0.72 + fbm(x, y, 7, 2) * 0.28;
      const v = Math.max(0, Math.min(255, Math.floor(128 + n * 118)));
      const idx = (y * size + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(300, 300);
  return tex;
}

/** The sea: a bumped phong sheet whose broken sun specular is the glitter path. */
function buildSea(sunDir) {
  const mat = new THREE.MeshPhongMaterial({
    color: 0x157491,
    specular: 0xffc98a,
    shininess: 90,
    emissive: 0x082c3a,
    bumpMap: makeWaveBumpTexture(),
    bumpScale: 0.7,
    transparent: true,
    opacity: 0.95,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(22000, 22000), mat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = 0;
  sea.name = 'strait-sea';

  // A soft additive sheen stretched toward the sun, so stills get the long
  // golden path across the water that flat shading alone will not draw.
  // Kept faint and narrow: at full strength it blows out to a white slab
  // wherever it crosses the shallows, so the Phong specular does the
  // sparkling and this only lays the warm wash underneath it.
  const glowTex = makeGlowTexture('rgba(255,190,110,0.5)', 'rgba(255,150,60,0)');
  const sheen = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 7000),
    new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  sheen.rotation.x = -Math.PI / 2;
  sheen.position.y = 0.5;
  const az = Math.atan2(sunDir.x, sunDir.z);
  sheen.rotation.z = az;
  sheen.position.x = sunDir.x * 2600;
  sheen.position.z = sunDir.z * 2600;
  const group = new THREE.Group();
  group.add(sea);
  group.add(sheen);
  return { group, sheen };
}

/**
 * Scatter seeded vegetation and rocks over the islands, instanced for
 * speed: pine forest on the slopes, palms leaning over the beaches, bushes
 * filling the ground between them, rocks on the steep faces. Density is
 * what makes the islands read as lush rather than bare in a still.
 */
function buildScatter(seed) {
  const rng = makeRng(seed * 7919 + 13);
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  const clearOfStrip = (x, z) => !(z > RUNWAY.cz - 430 && z < RUNWAY.cz + 170 && Math.abs(x - RUNWAY.cx) < RUNWAY.length / 2 + 190);
  const clearOfDrop = (x, z) => Math.hypot(x - DROP_ZONE.x, z - DROP_ZONE.z) >= DROP_ZONE.radius + 26;

  function sample(target, attempts, accept) {
    const out = [];
    for (let i = 0; i < attempts && out.length < target; i += 1) {
      const x = (rng() - 0.5) * WORLD_SIZE;
      const z = (rng() - 0.5) * WORLD_SIZE;
      const h = terrainHeight(x, z);
      if (!accept(x, z, h)) continue;
      out.push({ x, z, h, s: 0.75 + rng() * 0.9, rot: rng() * Math.PI * 2 });
    }
    return out;
  }

  const trees = sample(1500, 24000, (x, z, h) =>
    h >= 4 && h <= 215 && terrainSlope(x, z) <= 0.30 && clearOfStrip(x, z) && clearOfDrop(x, z));
  const palms = sample(240, 6000, (x, z, h) =>
    h >= 2.2 && h <= 16 && terrainSlope(x, z) <= 0.18 && clearOfStrip(x, z) && clearOfDrop(x, z));
  const bushes = sample(520, 9000, (x, z, h) =>
    h >= 3 && h <= 190 && terrainSlope(x, z) <= 0.42 && clearOfStrip(x, z) && clearOfDrop(x, z));
  const rocks = sample(260, 4000, (x, z, h) => h >= 2 && terrainSlope(x, z) >= 0.22);

  function fill(geo, mat, items, place, shadow = true) {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((item, i) => {
      place(item);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.castShadow = shadow;
    group.add(mesh);
    return mesh;
  }

  // Pines: trunk + cone canopy, the forest body of the islands.
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1, flatShading: true });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x35702c, roughness: 1, flatShading: true });
  fill(new THREE.CylinderGeometry(0.5, 0.8, 5, 5), trunkMat, trees, (t) => {
    dummy.position.set(t.x, t.h + 2.2 * t.s, t.z);
    dummy.scale.setScalar(t.s);
    dummy.rotation.set(0, t.rot, 0);
  });
  fill(new THREE.ConeGeometry(3.6, 10, 6), canopyMat, trees, (t) => {
    dummy.position.set(t.x, t.h + (5 + 4.6) * t.s, t.z);
    dummy.scale.setScalar(t.s);
    dummy.rotation.set(0, t.rot, 0);
  });

  // Palms on the beaches: a leaning trunk and a flattened frond umbrella —
  // the silhouette that says "tropical coast" at contact-sheet size.
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1, flatShading: true });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x58a83e, roughness: 1, flatShading: true });
  const frondGeo = new THREE.ConeGeometry(4.6, 2.6, 7);
  frondGeo.scale(1, 0.5, 1);
  fill(new THREE.CylinderGeometry(0.22, 0.36, 7.5, 5), palmTrunkMat, palms, (p) => {
    dummy.position.set(p.x, p.h + 3.4 * p.s, p.z);
    dummy.scale.setScalar(p.s);
    dummy.rotation.set(0.10, p.rot, 0.07);
  });
  fill(frondGeo, frondMat, palms, (p) => {
    dummy.position.set(p.x + 0.7 * p.s, p.h + 7.6 * p.s, p.z + 0.5 * p.s);
    dummy.scale.setScalar(p.s * (0.9 + (p.rot % 0.35)));
    dummy.rotation.set(0, p.rot, 0);
  });

  // Bushes: low dark-green mounds filling the ground between the trees.
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2a, roughness: 1, flatShading: true });
  fill(new THREE.IcosahedronGeometry(2.3, 0), bushMat, bushes, (b) => {
    dummy.position.set(b.x, b.h + 0.8 * b.s, b.z);
    dummy.scale.set(b.s, b.s * 0.68, b.s);
    dummy.rotation.set(0, b.rot, 0);
  }, false);

  // Rocks where the ground gets steep.
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 1, flatShading: true });
  fill(new THREE.DodecahedronGeometry(2.6), rockMat, rocks, (r) => {
    dummy.position.set(r.x, r.h + 0.6, r.z);
    dummy.scale.setScalar(r.s * 1.15);
    dummy.rotation.set(r.rot * 0.4, r.rot, 0);
  });

  group.name = 'scatter';
  return group;
}

/** A painted runway designator ("09" / "27") on a transparent canvas. */
function makeDesignatorTexture(text, flip) {
  const canvas = document.createElement('canvas');
  canvas.width = 200;
  canvas.height = 280;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 200, 280);
  ctx.fillStyle = '#f5f2e6';
  ctx.font = '700 150px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(100, 140);
  ctx.rotate(flip ? -Math.PI / 2 : Math.PI / 2);
  ctx.fillText(text, 0, 8);
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The lit runway on Pulau Landasan: strip, markings, edge lights, PAPIs. */
function buildRunway(glowTex) {
  const group = new THREE.Group();
  const y = RUNWAY.y;
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY.length, RUNWAY.width),
    new THREE.MeshStandardMaterial({ color: 0x35383c, roughness: 0.94 }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(RUNWAY.cx, y + 0.18, RUNWAY.cz);
  strip.receiveShadow = true;
  group.add(strip);

  const paintMat = new THREE.MeshBasicMaterial({ color: 0xf5f2e6 });
  const flat = (w, d, mat = paintMat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y + 0.24;
    group.add(m);
    return m;
  };
  // Continuous white edge stripes down both sides of the strip.
  for (const side of [-1, 1]) {
    const edge = flat(RUNWAY.length - 8, 0.9);
    edge.position.x = RUNWAY.cx;
    edge.position.z = RUNWAY.cz + side * (RUNWAY.width / 2 - 1.4);
  }
  // Centreline dashes, threshold to threshold.
  const dashCount = Math.floor((RUNWAY.length - 190) / 61);
  for (let i = 0; i < dashCount; i += 1) {
    const dash = flat(30, 1.8);
    dash.position.x = RUNWAY.cx - (dashCount - 1) * 30.5 + i * 61;
    dash.position.z = RUNWAY.cz;
  }
  for (const endSign of [-1, 1]) {
    const endX = RUNWAY.cx + endSign * RUNWAY.length / 2;
    // Threshold piano keys: eight stripes parallel to the centreline.
    for (let b = 0; b < 8; b += 1) {
      const bar = flat(30, 1.8);
      bar.position.x = endX - endSign * 23;
      bar.position.z = RUNWAY.cz + (b - 3.5) * 5.0;
    }
    // Aiming-point bars and the touchdown-zone pairs marching inward.
    for (const side of [-1, 1]) {
      const aim = flat(45, 6.5);
      aim.position.x = endX - endSign * 300;
      aim.position.z = RUNWAY.cz + side * 10.5;
    }
    for (const dist of [150, 225, 450]) {
      for (const side of [-1, 1]) {
        const td = flat(22, 3.4);
        td.position.x = endX - endSign * dist;
        td.position.z = RUNWAY.cz + side * 8.2;
      }
    }
    // The designator itself, read by the pilot on approach.
    const num = new THREE.Mesh(
      new THREE.PlaneGeometry(21, 27),
      new THREE.MeshBasicMaterial({ map: makeDesignatorTexture(endSign < 0 ? '09' : '27', endSign > 0), transparent: true }),
    );
    num.rotation.x = -Math.PI / 2;
    num.position.set(endX - endSign * 62, y + 0.26, RUNWAY.cz);
    group.add(num);
  }

  // Edge lights: emissive globes with a shared glow sprite, bright at dusk.
  const lightGeo = new THREE.SphereGeometry(0.85, 8, 6);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const edgeCount = 30;
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, edgeCount * 2);
  const dummy = new THREE.Object3D();
  let li = 0;
  for (let i = 0; i < edgeCount; i += 1) {
    const x = RUNWAY.cx - RUNWAY.length / 2 + 18 + i * ((RUNWAY.length - 36) / (edgeCount - 1));
    for (const side of [-1, 1]) {
      dummy.position.set(x, y + 1.0, RUNWAY.cz + side * (RUNWAY.width / 2 + 3.4));
      dummy.updateMatrix();
      lights.setMatrixAt(li, dummy.matrix);
      li += 1;
    }
  }
  group.add(lights);
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffbe78, transparent: true, opacity: 0.62, depthWrite: false });
  for (let i = 0; i < edgeCount; i += 3) {
    const x = RUNWAY.cx - RUNWAY.length / 2 + 18 + i * ((RUNWAY.length - 36) / (edgeCount - 1));
    for (const side of [-1, 1]) {
      const glow = new THREE.Sprite(glowMat);
      glow.scale.setScalar(10);
      glow.position.set(x, y + 1.1, RUNWAY.cz + side * (RUNWAY.width / 2 + 3.4));
      group.add(glow);
    }
  }
  // The approach bar: five white lights marching out from the landing
  // threshold, so a pilot on final — and a still of one — reads the line
  // home long before the strip itself fills the frame.
  const appMat = new THREE.MeshBasicMaterial({ color: 0xfff3d0 });
  const appGlowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffe9bb, transparent: true, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < 5; i += 1) {
    const ax = RUNWAY.cx - RUNWAY.length / 2 - 26 - i * 26;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), appMat);
    lamp.position.set(ax, y + 1.2, RUNWAY.cz);
    group.add(lamp);
    const glow = new THREE.Sprite(appGlowMat);
    glow.scale.setScalar(8);
    glow.position.set(ax, y + 1.3, RUNWAY.cz);
    group.add(glow);
  }
  // Threshold greens and PAPI boxes at the landing (west) end.
  const papiMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const papiRed = new THREE.MeshBasicMaterial({ color: 0xff4b3a });
  for (let p = 0; p < 4; p += 1) {
    const papi = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.1), p < 2 ? papiMat : papiRed);
    papi.position.set(RUNWAY.cx - RUNWAY.length / 2 - 6, y + 0.8, RUNWAY.cz - RUNWAY.width / 2 - 8 - p * 3.2);
    group.add(papi);
  }
  group.name = 'runway';
  return group;
}

/** The cargo drop zone on the Karang coast: painted rings, crates, a sock. */
function buildDropZone() {
  const group = new THREE.Group();
  const gy = terrainHeight(DROP_ZONE.x, DROP_ZONE.z);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb347, side: THREE.DoubleSide });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0, side: THREE.DoubleSide });
  [DROP_ZONE.radius, DROP_ZONE.radius * 0.62, DROP_ZONE.radius * 0.26].forEach((r, i) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 2.2, r, 40), i === 1 ? whiteMat : ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(DROP_ZONE.x, gy + 0.3 + i * 0.05, DROP_ZONE.z);
    group.add(ring);
  });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x9a6b35, roughness: 0.9, flatShading: true });
  const crateEdge = new THREE.MeshStandardMaterial({ color: 0x6e4c22, roughness: 0.9, flatShading: true });
  const rng = makeRng(4242);
  for (let i = 0; i < 6; i += 1) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 3.4), i % 2 ? crateMat : crateEdge);
    const a = rng() * Math.PI * 2;
    const d = DROP_ZONE.radius + 14 + rng() * 22;
    const cx = DROP_ZONE.x + Math.cos(a) * d;
    const cz = DROP_ZONE.z + Math.sin(a) * d;
    crate.position.set(cx, terrainHeight(cx, cz) + 1.7, cz);
    crate.rotation.y = rng() * Math.PI;
    crate.castShadow = true;
    group.add(crate);
  }
  group.name = 'drop-zone';
  return { group, groundY: gy };
}

/** A windsock: pole and an orange cone that points downwind. */
export function buildWindsock(x, z, windDirX, windDirZ) {
  const group = new THREE.Group();
  const gy = terrainHeight(x, z);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.3, 11, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.7 }),
  );
  pole.position.set(x, gy + 5.5, z);
  group.add(pole);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(1.5, 6.5, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xff7a2e, roughness: 0.85, side: THREE.DoubleSide, flatShading: true }),
  );
  const len = Math.hypot(windDirX, windDirZ) || 1;
  sock.position.set(x + (windDirX / len) * 3.4, gy + 10.2, z + (windDirZ / len) * 3.4);
  sock.rotation.z = Math.PI / 2;
  sock.rotation.y = -Math.atan2(windDirZ / len, windDirX / len);
  group.add(sock);
  return group;
}

/** Floating place-name labels, subtle, so the terrain reads as named places. */
function buildLabels(glowTex) {
  const group = new THREE.Group();
  const spots = [
    { text: 'GUNUNG API', x: VOLCANO.x, y: 640, z: VOLCANO.z, w: 250 },
    { text: 'PULAU KARANG', x: KARANG.x, y: 258, z: KARANG.z, w: 230 },
    { text: 'BANDARA SELAT API', x: RUNWAY.cx, y: 118, z: RUNWAY.cz - 235, w: 190 },
  ];
  for (const spot of spots) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 80;
    const ctx = canvas.getContext('2d');
    ctx.font = '600 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(20,16,8,0.85)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = 'rgba(255,244,214,0.92)';
    ctx.fillText(spot.text, 256, 40);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.8, depthWrite: false }));
    sprite.scale.set(spot.w, spot.w * 0.156, 1);
    sprite.position.set(spot.x, spot.y, spot.z);
    group.add(sprite);
  }
  void glowTex;
  group.name = 'place-labels';
  return group;
}

/**
 * Build the whole strait into the scene. Returns handles the game animates:
 * the sea sheen (grade-tinted), the crater ember light, and key heights.
 */
export function buildTerrain(scene, seed, sunDir) {
  const glowTex = makeGlowTexture();
  const land = buildLand();
  scene.add(land);
  const { group: seaGroup, sheen } = buildSea(sunDir);
  scene.add(seaGroup);
  scene.add(buildScatter(seed));
  scene.add(buildRunway(glowTex));
  const drop = buildDropZone();
  scene.add(drop.group);
  scene.add(buildWindsock(DROP_ZONE.x + DROP_ZONE.radius + 30, DROP_ZONE.z + 18, 1, 0.25));
  scene.add(buildWindsock(RUNWAY.cx - RUNWAY.length / 2 - 40, RUNWAY.cz + 60, 1, 0.1));
  scene.add(buildLabels(glowTex));

  // The crater heart: an ember disc and a breathing orange light.
  const ember = new THREE.Mesh(
    new THREE.CircleGeometry(105, 24),
    new THREE.MeshBasicMaterial({ color: 0xff5a1e }),
  );
  ember.rotation.x = -Math.PI / 2;
  ember.position.set(VOLCANO.x, terrainHeight(VOLCANO.x, VOLCANO.z) + 2.5, VOLCANO.z);
  scene.add(ember);
  const emberLight = new THREE.PointLight(0xff6a26, 2.2, 700, 1.6);
  emberLight.position.set(VOLCANO.x, terrainHeight(VOLCANO.x, VOLCANO.z) + 60, VOLCANO.z);
  scene.add(emberLight);

  return {
    land,
    sheen,
    ember,
    emberLight,
    dropGroundY: drop.groundY,
    craterPos: new THREE.Vector3(VOLCANO.x, terrainHeight(VOLCANO.x, VOLCANO.z), VOLCANO.z),
  };
}
