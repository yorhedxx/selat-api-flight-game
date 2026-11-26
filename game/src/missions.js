// The three sorties of SELAT API, flown over one strait:
//   1 · RING RUN     — eight glowing rings threaded down the strait.
//   2 · VALLEY DROP  — cargo crates dropped on a coastal target in a crosswind.
//   3 · SHORT FINAL  — a dusk landing on the lit runway, scored at touchdown.
// Each mission owns its objects, its progress and its scoring; the game loop
// only steps them and reads the result. Fuel and hull carry the decisions:
// burn too much throttle early and the last ring is flown on fumes.

import * as THREE from 'three';
import { DROP_ZONE, RUNWAY, terrainHeight } from './terrain.js';
import { clamp } from './random.js';

export const RING_POSITIONS = [
  { x: 350, y: 150, z: 2300 },
  { x: 40, y: 205, z: 1500 },
  { x: -260, y: 255, z: 700 },
  { x: -120, y: 305, z: -120 },
  { x: 260, y: 265, z: -820 },
  { x: 720, y: 325, z: -1420 },
  { x: 1080, y: 245, z: -720 },
  { x: 1240, y: 185, z: 60 },
];

export const MISSIONS = [
  {
    id: 'rings',
    num: 1,
    name: 'RING RUN',
    place: 'Bandara Selat Api → menyusuri selat ke Pulau Karang',
    brief: 'Lepas landas dari runway 09 Bandara Selat Api (Shift untuk throttle, tarik ↑ setelah 60), lalu terbang melalui 8 ring menyala menyusuri selat.',
    spawn: { x: RUNWAY.cx - RUNWAY.length / 2 + 90, y: RUNWAY.y + 4.7, z: RUNWAY.cz, headingDeg: 90, speed: 0, throttle: 0, gearDown: true, onGround: true },
    fuel: 100,
    grade: 'golden',
  },
  {
    id: 'cargo',
    num: 2,
    name: 'VALLEY DROP',
    place: 'Zona Drop Tanjung, pesisir Pulau Karang',
    brief: 'Jatuhkan 3 peti bantuan ke lingkaran target dari ketinggian jelajah. Angin barat menggeser jatuhan — lepaskan lebih awal.',
    spawn: { x: 250, y: 215, z: 350, headingDeg: 350, speed: 88, throttle: 0.7 },
    fuel: 100,
    grade: 'golden',
  },
  {
    id: 'landing',
    num: 3,
    name: 'SHORT FINAL',
    place: 'Bandara Selat Api · Runway 09, senja terakhir',
    brief: 'Final approach saat senja ke runway 09: gear turun, sentuh landasan pelan di zona touchdown, berhenti sebelum ujung landasan.',
    spawn: { x: -1750, y: 158, z: RUNWAY.cz, headingDeg: 90, speed: 64, throttle: 0.42, gearDown: true },
    fuel: 55,
    grade: 'dusk',
  },
];

export const WIND = { x: 5.5, z: 1.2 }; // the westerly that pushes a falling crate east

const RING_RADIUS = 58; // sized for a jet's span and turning circle

/** Build the glowing rings and keep handles for pulsing and pass checks. */
export function buildRings(scene) {
  const group = new THREE.Group();
  const rings = RING_POSITIONS.map((p, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x8a6a3a, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(RING_RADIUS, 3.4, 10, 40), mat);
    mesh.position.set(p.x, p.y, p.z);
    // Face each ring toward the next one, so the course reads as a thread.
    const next = RING_POSITIONS[Math.min(i + 1, RING_POSITIONS.length - 1)];
    mesh.lookAt(next.x, next.y, next.z);
    if (i === RING_POSITIONS.length - 1) mesh.lookAt(p.x, p.y + 40, p.z + 300);
    group.add(mesh);
    return { mesh, mat, pos: new THREE.Vector3(p.x, p.y, p.z), passed: false, prevDist: null };
  });
  group.name = 'rings';
  scene.add(group);
  return rings;
}

/** Restyle the rings for progress: done = teal, next = pulsing amber. */
export function updateRings(rings, nextIndex, time) {
  rings.forEach((ring, i) => {
    if (ring.passed) {
      ring.mat.color.setHex(0x2fd4c4);
      ring.mat.opacity = 0.5;
    } else if (i === nextIndex) {
      const pulse = 0.82 + Math.sin(time * 5) * 0.18;
      ring.mat.color.setHex(0xffb347);
      ring.mat.opacity = 1;
      ring.mesh.scale.setScalar(pulse);
    } else {
      ring.mat.color.setHex(0x8a6a3a);
      ring.mat.opacity = 0.65;
      ring.mesh.scale.setScalar(1);
    }
  });
}

/**
 * Check whether the aircraft crossed the next ring's disc this step.
 * Returns true on the crossing frame when it passes through the ring.
 */
export function checkRingPass(ring, planePos, prevPos) {
  const toPlane = new THREE.Vector3().subVectors(planePos, ring.pos);
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(ring.mesh.quaternion);
  const distNow = toPlane.dot(normal);
  const toPrev = new THREE.Vector3().subVectors(prevPos, ring.pos);
  const distPrev = toPrev.dot(normal);
  if (distPrev === 0 || Math.sign(distNow) === Math.sign(distPrev)) return false;
  const t = distPrev / (distPrev - distNow);
  const cross = new THREE.Vector3().lerpVectors(prevPos, planePos, t);
  return cross.distanceTo(ring.pos) < RING_RADIUS;
}

/**
 * A dropped crate under a small parachute: it free-falls for a third of a
 * second, the canopy snaps open, and from there it descends at a capped
 * rate while the crosswind takes it — which is why the brief says to
 * release early. The canopy is what makes a falling crate read as an
 * airdrop instead of a tumbling box.
 */
export function makeCrate(fromPos, fromVel) {
  const group = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(5.4, 5.4, 5.4),
    new THREE.MeshStandardMaterial({ color: 0xa9742f, roughness: 0.9, flatShading: true }),
  );
  box.castShadow = true;
  group.add(box);
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(5.6, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: 0xff8c3a, roughness: 0.8, flatShading: true, side: THREE.DoubleSide }),
  );
  canopy.position.y = 6.6;
  canopy.visible = false;
  group.add(canopy);
  group.position.copy(fromPos);
  return {
    mesh: group,
    box,
    canopy,
    vel: fromVel.clone(),
    resting: false,
    score: 0,
    age: 0,
    spin: new THREE.Vector3(0.6, 0.3, 0.8),
  };
}

const CHUTE_OPEN_S = 0.35;
const CHUTE_SINK = 8.5;

/** Step a falling crate; on ground contact, score it against the drop zone. */
export function stepCrate(crate, dt) {
  if (crate.resting) return crate;
  crate.age += dt;
  const chute = crate.age > CHUTE_OPEN_S;
  crate.canopy.visible = chute;
  if (chute) {
    crate.vel.y = Math.max(crate.vel.y - 9.8 * dt, -CHUTE_SINK);
    crate.vel.x += (WIND.x - crate.vel.x) * dt * 0.35;
    crate.vel.z += (WIND.z - crate.vel.z) * dt * 0.35;
  } else {
    crate.vel.y -= 9.8 * dt;
  }
  crate.mesh.position.addScaledVector(crate.vel, dt);
  const tumble = chute ? 0.22 : 1;
  crate.box.rotation.x += crate.spin.x * dt * tumble;
  crate.box.rotation.z += crate.spin.z * dt * tumble;
  const ground = terrainHeight(crate.mesh.position.x, crate.mesh.position.z);
  if (crate.mesh.position.y <= ground + 2.7) {
    crate.mesh.position.y = ground + 2.7;
    crate.resting = true;
    crate.canopy.visible = false;
    const d = Math.hypot(crate.mesh.position.x - DROP_ZONE.x, crate.mesh.position.z - DROP_ZONE.z);
    crate.score = d < 16 ? 300 : d < 32 ? 210 : d < DROP_ZONE.radius ? 130 : d < 95 ? 55 : 10;
    crate.distance = d;
  }
  return crate;
}

/** Where a crate released now would land — the HUD's drop cue. */
export function predictDropPoint(state) {
  const pos = state.position.clone();
  pos.y -= 3;
  const vel = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(state.pitch, state.yaw, -state.roll, 'YXZ'));
  vel.copy(fwd).multiplyScalar(state.speed);
  vel.y = state.verticalSpeed;
  const dt = 1 / 30;
  for (let i = 0; i < 1200; i += 1) {
    const t = i * dt;
    if (t > CHUTE_OPEN_S) {
      vel.y = Math.max(vel.y - 9.8 * dt, -CHUTE_SINK);
      vel.x += (WIND.x - vel.x) * dt * 0.35;
      vel.z += (WIND.z - vel.z) * dt * 0.35;
    } else {
      vel.y -= 9.8 * dt;
    }
    pos.addScaledVector(vel, dt);
    if (pos.y <= terrainHeight(pos.x, pos.z) + 2.7) return pos;
  }
  return pos;
}

/** Score the landing mission from its recorded touchdown. */
export function scoreLanding(state) {
  const td = state.touchdown;
  if (!td) return { total: 0, lines: [['Tidak ada touchdown tercatat', 0]], rating: 'TIDAK MENDARAT' };
  const lines = [];
  let total = 0;
  const sinkScore = td.sink < 1.6 ? 400 : td.sink < 2.4 ? 300 : td.sink < 3.2 ? 170 : 60;
  lines.push([`Sink rate ${td.sink.toFixed(1)} m/s`, sinkScore]);
  total += sinkScore;
  const centre = Math.abs(td.z - RUNWAY.cz);
  const centreScore = centre < 5 ? 300 : centre < 11 ? 210 : centre < 20 ? 110 : 40;
  lines.push([`Centerline menyimpang ${centre.toFixed(0)} m`, centreScore]);
  total += centreScore;
  const zoneStart = RUNWAY.cx - RUNWAY.length / 2;
  const into = td.x - zoneStart;
  const zoneScore = into > 30 && into < 300 ? 300 : into >= 0 && into < 460 ? 160 : 50;
  lines.push([`Touchdown ${Math.max(0, into).toFixed(0)} m dari threshold`, zoneScore]);
  total += zoneScore;
  const rating = total > 880 ? 'MULUS — seperti kapten senior' : total > 620 ? 'BAGUS — penumpang bertepuk tangan' : total > 380 ? 'KASAR — teknisi memeriksa gear' : 'SELAMAT, ITU SAJA';
  return { total, lines, rating };
}

/** Clamp a mission timer display to mm:ss. */
export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export { clamp };
