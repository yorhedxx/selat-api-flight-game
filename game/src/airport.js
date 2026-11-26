// Bandara Selat Api: the airport on the strait coast, built around the
// runway on Pulau Landasan — a parallel taxiway with its yellow centreline,
// an apron with a terminal, jet bridges and parked sister jets, an ATC
// tower with a lit cab, ground vehicles doing ground work, floodlights,
// and — across the bay — the lit skyline of the coastal city under a
// mountain ridge. All procedural, all ours; the benchmark's busy sunset
// ramp, rebuilt as a place our own jet actually uses.

import * as THREE from 'three';
import { RUNWAY, makeGlowTexture } from './terrain.js';
import { buildAircraft } from './aircraft.js';

const Y = RUNWAY.y;
const CX = RUNWAY.cx;
const CZ = RUNWAY.cz;
const TAXI_Z = CZ - 108;
const APRON_Z = CZ - 235;

const MAT = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.95 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0x484b51, roughness: 0.92 }),
  white: new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.8 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x2c2f34, roughness: 0.6, metalness: 0.4 }),
  yellowLine: new THREE.MeshBasicMaterial({ color: 0xd8a920 }),
  taxiLight: new THREE.MeshBasicMaterial({ color: 0x4a7aff }),
};

/** A flat ground slab at apron height. */
function slab(w, d, x, z, mat = MAT.asphalt, lift = 0.22) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, Y + lift, z);
  m.receiveShadow = true;
  return m;
}

/** The terminal facade: panel grid with a scatter of lit windows. */
function makeFacadeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7d838c';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = '#5d646e';
  ctx.fillRect(0, 0, 1024, 34);
  ctx.fillRect(0, 222, 1024, 34);
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 64; col += 1) {
      const x = 8 + col * 16;
      const y = 46 + row * 38;
      const lit = ((row * 131 + col * 57) % 10) > 3;
      ctx.fillStyle = lit ? '#ffca7a' : '#2c3540';
      ctx.fillRect(x, y, 10, 20);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The airport name board over the terminal front. */
function makeSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 2048, 144);
  ctx.fillStyle = '#ffd9a0';
  ctx.font = '700 92px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 150, 60, 0.8)';
  ctx.shadowBlur = 22;
  ctx.fillText('B A N D A R A   S E L A T   A P I', 1024, 76);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A lit city window texture for the skyline across the bay. */
function makeCityTexture(seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#232b3a';
  ctx.fillRect(0, 0, 128, 256);
  for (let row = 0; row < 22; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      const n = ((row * 73 + col * 191 + seed * 37) % 10);
      if (n > 5) continue;
      ctx.fillStyle = n > 2 ? 'rgba(255, 190, 110, 0.95)' : 'rgba(170, 210, 255, 0.8)';
      ctx.fillRect(10 + col * 16, 10 + row * 11, 8, 6);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A simple ground vehicle: body, cab, wheels, light dots. */
function makeVehicle(bodyColor, kind) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.6, metalness: 0.2 });
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10);
  wheelGeo.rotateX(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const addWheels = (w, d, y = 0.42) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(sx * w / 2, y, sz * d / 2);
      g.add(wheel);
    }
  };
  if (kind === 'tug') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.9, 3.4), bodyMat);
    body.position.y = 0.95;
    g.add(body);
    addWheels(1.8, 2.4);
  } else if (kind === 'dolly') {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 2.8), MAT.darkMetal);
    bed.position.y = 0.85;
    g.add(bed);
    const load = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x9a6b35, roughness: 0.9 }));
    load.position.y = 1.45;
    g.add(load);
    addWheels(1.7, 2.0, 0.35);
  } else if (kind === 'fuel') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.7, 1.8), bodyMat);
    cab.position.set(0, 1.25, -2.6);
    g.add(cab);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 4.4, 12), MAT.white);
    tank.geometry.rotateX(Math.PI / 2);
    tank.position.set(0, 1.45, 0.6);
    g.add(tank);
    addWheels(1.9, 3.6);
  } else if (kind === 'car') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.5, 4.4), bodyMat);
    body.position.y = 1.15;
    g.add(body);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    bar.position.y = 2.05;
    g.add(bar);
    addWheels(1.9, 3.0);
  } else if (kind === 'stairs') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 4.6), bodyMat);
    base.position.y = 0.9;
    g.add(base);
    const flight = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 5.6), MAT.white);
    flight.position.set(0, 2.6, -0.6);
    flight.rotation.x = 0.52;
    g.add(flight);
    const platform = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 1.6), MAT.white);
    platform.position.set(0, 3.9, -3.2);
    g.add(platform);
    addWheels(1.9, 3.4);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/**
 * Build the whole airport into the scene. Returns an update(t) that keeps
 * the follow-me car patrolling the taxiway and the tower cab glowing.
 */
export function buildAirport(scene) {
  const group = new THREE.Group();
  group.name = 'bandara-selat-api';
  const glowTex = makeGlowTexture();

  // Taxiway, connectors and apron slabs.
  group.add(slab(RUNWAY.length - 30, 24, CX, TAXI_Z));
  for (const x of [CX - 380, CX, CX + 380]) group.add(slab(24, 108, x, (TAXI_Z + CZ) / 2));
  group.add(slab(1010, 185, CX + 10, APRON_Z, MAT.concrete, 0.2));
  // Yellow centrelines: taxiway full length, lead-ins to the three gates.
  const centre = new THREE.Mesh(new THREE.PlaneGeometry(RUNWAY.length - 40, 0.55), MAT.yellowLine);
  centre.rotation.x = -Math.PI / 2;
  centre.position.set(CX, Y + 0.27, TAXI_Z);
  group.add(centre);
  for (const gx of [CX - 240, CX, CX + 240]) {
    const lead = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 62), MAT.yellowLine);
    lead.rotation.x = -Math.PI / 2;
    lead.position.set(gx, Y + 0.27, TAXI_Z - 42);
    group.add(lead);
  }
  // Taxiway edge lights: blue dots marching down both edges.
  const edgeGeo = new THREE.SphereGeometry(0.42, 6, 5);
  const edgeLights = new THREE.InstancedMesh(edgeGeo, MAT.taxiLight, 40);
  {
    const dummy = new THREE.Object3D();
    let i = 0;
    for (let k = 0; k < 20; k += 1) {
      const x = CX - RUNWAY.length / 2 + 40 + k * ((RUNWAY.length - 80) / 19);
      for (const side of [-1, 1]) {
        dummy.position.set(x, Y + 0.5, TAXI_Z + side * 14.5);
        dummy.updateMatrix();
        edgeLights.setMatrixAt(i, dummy.matrix);
        i += 1;
      }
    }
  }
  group.add(edgeLights);

  // Mown grass stripes between the runway and the taxiway.
  {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#4d8140';
    ctx.fillRect(0, 0, 64, 16);
    ctx.fillStyle = '#598f47';
    ctx.fillRect(64, 0, 64, 16);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(16, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(RUNWAY.length + 60, 66),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(CX, Y + 0.14, (TAXI_Z + CZ) / 2 - 4);
    grass.receiveShadow = true;
    group.add(grass);
  }

  // Terminal: facade texture all round, a roof slab, the name board.
  const facade = makeFacadeTexture();
  const terminal = new THREE.Mesh(
    new THREE.BoxGeometry(390, 30, 46),
    new THREE.MeshStandardMaterial({ map: facade, roughness: 0.85 }),
  );
  terminal.position.set(CX + 30, Y + 15, APRON_Z - 78);
  terminal.castShadow = true;
  group.add(terminal);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(404, 2.4, 56), MAT.darkMetal);
  roof.position.set(CX + 30, Y + 31, APRON_Z - 78);
  group.add(roof);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 21),
    new THREE.MeshBasicMaterial({ map: makeSignTexture(), transparent: true }),
  );
  sign.position.set(CX + 30, Y + 24, APRON_Z - 78 + 23.4);
  group.add(sign);
  // A hangar at the east end of the apron for skyline variety.
  const hangar = new THREE.Mesh(new THREE.BoxGeometry(90, 17, 52),
    new THREE.MeshStandardMaterial({ color: 0x707880, roughness: 0.8 }));
  hangar.position.set(CX + 420, Y + 8.5, APRON_Z - 60);
  hangar.castShadow = true;
  group.add(hangar);
  const hangarRoof = new THREE.Mesh(new THREE.CylinderGeometry(27, 27, 90, 14, 1, false, 0, Math.PI), MAT.darkMetal);
  hangarRoof.geometry.rotateZ(Math.PI / 2);
  hangarRoof.rotation.x = Math.PI;
  hangarRoof.position.set(CX + 420, Y + 17, APRON_Z - 60);
  group.add(hangarRoof);

  // Jet bridges reaching from the terminal face toward the gates.
  for (const gx of [CX - 240, CX, CX + 240]) {
    const bridge = new THREE.Group();
    const column = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 7.5, 8), MAT.darkMetal);
    column.position.y = 3.75;
    bridge.add(column);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.6, 30), MAT.white);
    arm.position.set(0, 6.4, 12);
    arm.rotation.y = gx === CX ? 0 : (gx < CX ? -0.35 : 0.35);
    bridge.add(arm);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 4.6), MAT.darkMetal);
    cab.position.set(gx < CX ? -5 : gx > CX ? 5 : 0, 6.2, 26);
    bridge.add(cab);
    bridge.position.set(gx, Y, APRON_Z - 20);
    bridge.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(bridge);
  }

  // Parked sister jets at the gates, tails in three colours.
  const gateDefs = [
    { x: CX - 240, heading: -Math.PI / 2, tailColor: 0x1f7a8c },
    { x: CX, heading: Math.PI / 2, tailColor: 0xd92323 },
    { x: CX + 240, heading: -Math.PI / 2, tailColor: 0x2456a8 },
  ];
  for (const gate of gateDefs) {
    const jet = buildAircraft({ tailColor: gate.tailColor, titles: false });
    jet.group.position.set(gate.x, Y + 4.7, APRON_Z + 22);
    jet.group.rotation.y = gate.heading;
    jet.animate(1.2, 0, 0, 0, true);
    group.add(jet.group);
  }

  // ATC tower west of the terminal: shaft, lit glass cab, roof, glow.
  const tower = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.3, 54, 12),
    new THREE.MeshStandardMaterial({ color: 0xb9bcbe, roughness: 0.7 }));
  shaft.position.y = 27;
  shaft.castShadow = true;
  tower.add(shaft);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.6, 5.4, 12),
    new THREE.MeshStandardMaterial({ color: 0x2c3844, emissive: 0xffb36b, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.4 }));
  cab.position.y = 56.5;
  tower.add(cab);
  const towerRoof = new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.3, 1.1, 12), MAT.darkMetal);
  towerRoof.position.y = 59.8;
  tower.add(towerRoof);
  const cabGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffc98a, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  cabGlow.scale.setScalar(26);
  cabGlow.position.y = 56.5;
  tower.add(cabGlow);
  tower.position.set(CX - 385, Y, APRON_Z - 55);
  group.add(tower);

  // Floodlight poles washing the apron.
  const apronLights = [];
  for (const [lx, lz] of [[CX - 420, APRON_Z + 55], [CX - 60, APRON_Z - 30], [CX + 300, APRON_Z - 30], [CX + 470, APRON_Z + 55]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 21, 8), MAT.darkMetal);
    pole.position.set(lx, Y + 10.5, lz);
    group.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 1.1),
      new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
    head.position.set(lx, Y + 21.2, lz);
    group.add(head);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffd9a0, transparent: true, opacity: 0.42, depthWrite: false,
    }));
    glow.scale.setScalar(17);
    glow.position.set(lx, Y + 21.2, lz);
    group.add(glow);
    const light = new THREE.PointLight(0xffc98a, 5200, 330, 1.8);
    light.position.set(lx, Y + 20, lz);
    group.add(light);
    apronLights.push(light);
  }

  // Ground vehicles at work around the gates.
  const tug = makeVehicle(0xe8e6df, 'tug');
  tug.position.set(CX + 66, Y + 0.1, APRON_Z + 52);
  tug.rotation.y = Math.PI / 2;
  group.add(tug);
  for (let i = 0; i < 3; i += 1) {
    const dolly = makeVehicle(0x9a6b35, 'dolly');
    dolly.position.set(CX + 66, Y + 0.1, APRON_Z + 58 + i * 4.4);
    dolly.rotation.y = Math.PI / 2;
    group.add(dolly);
  }
  const fuel = makeVehicle(0xf0f0ea, 'fuel');
  fuel.position.set(CX - 268, Y + 0.1, APRON_Z + 48);
  fuel.rotation.y = -Math.PI / 2;
  group.add(fuel);
  const stairs = makeVehicle(0xe8e6df, 'stairs');
  stairs.position.set(CX + 262, Y + 0.1, APRON_Z + 8);
  stairs.rotation.y = Math.PI;
  group.add(stairs);
  // The follow-me car patrols the taxiway — the one moving part of the ramp.
  const followMe = makeVehicle(0xf2c230, 'car');
  group.add(followMe);

  // The coastal city across the bay: a shore shelf and lit towers.
  const shore = new THREE.Mesh(new THREE.BoxGeometry(5200, 7, 320),
    new THREE.MeshStandardMaterial({ color: 0x4c4a42, roughness: 1 }));
  shore.position.set(200, 0.5, 3220);
  group.add(shore);
  const cityTex = [makeCityTexture(3), makeCityTexture(11), makeCityTexture(23)];
  let rngState = 1234567;
  const rand = () => {
    rngState = (rngState * 1103515245 + 12345) % 2147483648;
    return rngState / 2147483648;
  };
  for (let i = 0; i < 52; i += 1) {
    const w = 34 + rand() * 44;
    const h = 26 + rand() * rand() * 95;
    const tex = cityTex[i % 3];
    const towerBlock = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 30 + rand() * 22),
      new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffc98a, emissiveMap: tex, emissiveIntensity: 0.85, roughness: 0.9 }),
    );
    towerBlock.position.set(-2100 + i * 86 + rand() * 30, h / 2 + 2, 3120 + rand() * 170);
    group.add(towerBlock);
  }
  // Mountain ridges behind the city and off the eastern horizon: big
  // squashed cones in a haze colour the fog will soften further.
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x77637e, roughness: 1, flatShading: true });
  const ridgeDefs = [
    [-1500, 3680, 900, 330], [-500, 3780, 1150, 430], [600, 3700, 980, 360],
    [1650, 3800, 1200, 470], [2750, 3660, 880, 310],
    [4780, 620, 1180, 315], [4880, 2050, 1080, 265], [5050, 1350, 900, 210],
  ];
  for (const [rx, rz, rr, rh] of ridgeDefs) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rr, rh, 9), ridgeMat);
    cone.scale.z = 0.68;
    cone.position.set(rx, rh / 2 - 12, rz);
    group.add(cone);
  }

  scene.add(group);

  return {
    group,
    /** One frame of airport life: the follow-me car runs its patrol. */
    update(t) {
      const span = (RUNWAY.length - 120) / 2;
      const cycle = (t * 13) % (span * 4);
      const leg = cycle < span * 2 ? cycle : span * 4 - cycle;
      followMe.position.set(CX - span + leg, Y + 0.1, TAXI_Z);
      followMe.rotation.y = cycle < span * 2 ? Math.PI / 2 : -Math.PI / 2;
    },
  };
}
