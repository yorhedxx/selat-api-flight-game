// SELAT API — main loop and mission direction.
//
// One strait, three sorties, one aeroplane. This module owns the renderer,
// the camera, the keyboard, and the mission state machine; the world, the
// flight model, the missions and the instruments each live in their own
// module. Everything runs from static files: no fetch, no workers, no
// external assets — the import map points at the vendored three.min.js only.

import * as THREE from 'three';
import { buildSky, sunDirection, GRADES } from './sky.js';
import { buildTerrain, terrainHeight, DROP_ZONE, PLACES, RUNWAY } from './terrain.js';
import { buildAirport } from './airport.js';
import { buildClouds } from './clouds.js';
import { buildAircraft } from './aircraft.js';
import { createFlightState, stepFlight, stateQuaternion, headingDeg } from './physics.js';
import {
  MISSIONS, buildRings, updateRings, checkRingPass,
  makeCrate, stepCrate, predictDropPoint, scoreLanding,
} from './missions.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { SHOT_SCENES, autopilotInput, bearingDeg } from './shots.js';
import { clamp } from './random.js';

const params = new URLSearchParams(location.search);
const SHOT = Number(params.get('shot') || 0);
const SEED = Number(params.get('seed') || 7);

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 30000);
camera.position.set(2400, 700, 3400);

const skyRig = buildSky(scene, renderer);
const world = buildTerrain(scene, SEED, sunDirection(GRADES.golden));
const airport = buildAirport(scene);
const clouds = buildClouds(scene, SEED, world.craterPos);
const aircraft = buildAircraft();
scene.add(aircraft.group);
const rings = buildRings(scene);
const hud = createHud();
const audio = createAudio();

// A small marker showing where a crate released now would land.
const dropMarker = new THREE.Mesh(
  new THREE.TorusGeometry(17, 1.5, 8, 28),
  new THREE.MeshBasicMaterial({ color: 0xffb347 }),
);
dropMarker.rotation.x = Math.PI / 2;
dropMarker.visible = false;
scene.add(dropMarker);

// ------------------------------------------------------------------- state
let mode = 'title'; // title | flying | paused | debrief | shot
let missionIndex = 0;
let flight = null;
let runtime = null;
const campaign = [null, null, null];
const keys = new Set();
let crashTimer = -1;
let titleTime = 0;

const THRESHOLD = new THREE.Vector3(RUNWAY.cx - RUNWAY.length / 2 + 40, RUNWAY.y, RUNWAY.cz);

function newRuntime(mission) {
  return {
    elapsed: 0,
    score: 0,
    nextRing: 0,
    crates: [],
    carried: mission.id === 'cargo' ? 3 : 0,
    dropped: 0,
    rested: 0,
    finished: false,
  };
}

function resetRings() {
  rings.forEach((ring) => { ring.passed = false; ring.prevDist = null; ring.mesh.visible = true; });
}

function applyGrade(grade) {
  skyRig.applyGrade(grade);
  clouds.setGrade(skyRig.grade.cloudLit, skyRig.grade.cloudShade);
  world.sheen.material.opacity = grade === 'dusk' ? 0.24 : 0.16;
}

function startMission(index, opts = {}) {
  missionIndex = index;
  const mission = MISSIONS[index];
  rings.forEach((ring) => { ring.mesh.visible = mission.id === 'rings'; });
  resetRings();
  if (runtime) runtime.crates.forEach((c) => scene.remove(c.mesh));
  flight = createFlightState(mission.spawn);
  flight.fuel = mission.fuel;
  runtime = newRuntime(mission);
  crashTimer = -1;
  applyGrade(mission.grade);
  document.getElementById('title-screen').style.display = 'none';
  document.getElementById('debrief-screen').style.display = 'none';
  document.getElementById('pause-screen').style.display = 'none';
  hud.show(true);
  hud.setMission(mission, mission.brief);
  mode = opts.shot ? 'shot' : 'flying';
  snapCamera();
  hud.banner(`SORTIE ${mission.num} · ${mission.name}`, mission.place, 3);
  audio.start();
}

// ------------------------------------------------------------- mission logic
function dropCrate() {
  if (!flight || runtime.carried <= 0 || flight.onGround) return;
  const from = flight.position.clone();
  from.y -= 7; // clear of the jet's belly and bogies
  const vel = new THREE.Vector3();
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(stateQuaternion(flight, new THREE.Quaternion()));
  vel.copy(fwd).multiplyScalar(flight.speed);
  vel.y = flight.verticalSpeed;
  const crate = makeCrate(from, vel);
  scene.add(crate.mesh);
  runtime.crates.push(crate);
  runtime.carried -= 1;
  runtime.dropped += 1;
  audio.drop();
}

function finishMission(title, lines, total, kicker = 'SORTIE SELESAI') {
  runtime.finished = true;
  campaign[missionIndex] = Math.max(campaign[missionIndex] ?? 0, total);
  mode = 'debrief';
  const mission = MISSIONS[missionIndex];
  document.getElementById('debrief-kicker').textContent = kicker;
  document.getElementById('debrief-title').textContent = `${mission.name} — ${title}`;
  document.getElementById('debrief-lines').innerHTML =
    lines.map(([label, pts]) => `<div class="dl-row"><span>${label}</span><b>${pts}</b></div>`).join('');
  const allDone = campaign.every((s) => s !== null);
  const campaignTotal = campaign.reduce((a, s) => a + (s ?? 0), 0);
  document.getElementById('debrief-total').textContent = allDone
    ? `TOTAL KAMPANYE · ${campaignTotal}`
    : `SKOR SORTIE · ${total}`;
  document.getElementById('btn-next').style.display = missionIndex < 2 ? '' : 'none';
  document.getElementById('debrief-screen').style.display = 'flex';
  audio.fanfare();
}

function stepMission(dt) {
  const mission = MISSIONS[missionIndex];
  runtime.elapsed += dt;

  if (mission.id === 'rings') {
    updateRings(rings, runtime.nextRing, runtime.elapsed);
    const ring = rings[runtime.nextRing];
    if (ring && checkRingPass(ring, flight.position, flight.prevPosition)) {
      ring.passed = true;
      runtime.nextRing += 1;
      runtime.score += 250;
      audio.ring();
      if (runtime.nextRing >= rings.length) {
        const fuelBonus = Math.round(flight.fuel * 4);
        const hullBonus = Math.round(flight.hull * 2);
        runtime.score += fuelBonus + hullBonus;
        finishMission('SELESAI', [
          ['Ring 8/8 — selat tuntas', 2000],
          [`Sisa bahan bakar ${flight.fuel.toFixed(0)}%`, fuelBonus],
          [`Lambung utuh ${flight.hull.toFixed(0)}%`, hullBonus],
          [`Waktu ${runtime.elapsed.toFixed(0)} dtk`, 0],
        ], runtime.score);
      } else {
        hud.banner(`RING ${runtime.nextRing}/8`, '+250', 1.6);
      }
    }
  }

  if (mission.id === 'cargo') {
    dropMarker.visible = runtime.carried > 0 && !flight.onGround;
    if (dropMarker.visible) {
      const p = predictDropPoint(flight);
      dropMarker.position.set(p.x, p.y + 1.2, p.z);
    }
    for (const crate of runtime.crates) {
      const wasResting = crate.resting;
      stepCrate(crate, dt);
      if (crate.resting && !wasResting) {
        runtime.rested += 1;
        runtime.score += crate.score;
        hud.banner(
          crate.score >= 210 ? 'TEPAT DI TARGET' : crate.score >= 100 ? 'DALAM LINGKARAN' : 'JAUH DARI TARGET',
          `${crate.distance.toFixed(0)} m dari pusat · +${crate.score}`,
          1.8,
        );
        audio.thud();
        if (runtime.rested >= 3) {
          const hullBonus = Math.round(flight.hull * 2);
          runtime.score += hullBonus;
          finishMission('PENGIRIMAN TUNTAS', [
            ...runtime.crates.map((c, i) => [`Peti ${i + 1} — ${c.distance.toFixed(0)} m dari pusat`, c.score]),
            [`Lambung utuh ${flight.hull.toFixed(0)}%`, hullBonus],
          ], runtime.score);
        }
      }
    }
  }

  if (mission.id === 'landing' && flight.landed && !runtime.finished) {
    const result = scoreLanding(flight);
    runtime.score = result.total;
    finishMission(result.rating, result.lines, result.total);
  }

  if (flight.crashed && !runtime.finished) {
    if (crashTimer < 0) crashTimer = 1.1;
    crashTimer -= dt;
    if (crashTimer <= 0) {
      finishMission('PESAWAT JATUH', [
        ['Sortie berakhir di medan', 0],
        [`Skor terkumpul sebelum jatuh`, runtime.score],
      ], runtime.score, 'SORTIE GAGAL');
    }
  }
}

/** One physics+mission step. Shared by the live loop and the shot stager. */
function stepFlying(dt, input) {
  flight.prevPosition.copy(flight.position);
  const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / sub;
  for (let i = 0; i < sub; i += 1) {
    stepFlight(flight, input, h, terrainHeight(flight.position.x, flight.position.z));
  }
  stepMission(dt);
  syncAircraftVisual(0);
}

function syncAircraftVisual(dt) {
  aircraft.group.position.copy(flight.position);
  aircraft.group.quaternion.copy(stateQuaternion(flight, new THREE.Quaternion()));
  const input = keyboardInput();
  aircraft.animate(performance.now() / 1000, flight.throttle, input.roll, input.pitch, flight.gearDown);
  void dt;
}

// ------------------------------------------------------------------ camera
const _camOffset = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
let camInit = false;

function snapCamera() { camInit = false; }

function updateCamera(dt, snap = false, sideOffset = 0) {
  const yawOnly = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, flight.yaw, 0));
  _camOffset.set(sideOffset, 8.5, 34).applyQuaternion(yawOnly);
  _camTarget.copy(flight.position).add(_camOffset);
  if (snap || !camInit) {
    camera.position.copy(_camTarget);
    camInit = true;
  } else {
    const k = 1 - Math.exp(-dt * 4.2);
    camera.position.lerp(_camTarget, k);
  }
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(yawOnly);
  _lookTarget.copy(flight.position).addScaledVector(fwd, 55);
  _lookTarget.y += 2.5;
  camera.lookAt(_lookTarget);
  skyRig.followSun(flight.position);
}

/**
 * Cover camera for the departure: behind the jet and off its right quarter,
 * looking past it down the runway — so the frame holds the jet large in the
 * centre, the terminal, tower and parked sisters beyond its left wing, and
 * the strait opening ahead. The benchmark's composition, in our airport.
 */
function updateCoverCamera() {
  const yawOnly = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, flight.yaw, 0));
  _camOffset.set(19, 8.5, 35).applyQuaternion(yawOnly);
  camera.position.copy(flight.position).add(_camOffset);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(yawOnly);
  const left = new THREE.Vector3(-1, 0, 0).applyQuaternion(yawOnly);
  _lookTarget.copy(flight.position).addScaledVector(fwd, 38).addScaledVector(left, 13);
  _lookTarget.y += 1.5;
  camera.lookAt(_lookTarget);
  skyRig.followSun(flight.position);
}

/**
 * Beam camera for the cargo shot. A parachuted crate lags behind and below
 * the aeroplane, so no fore-or-aft camera can frame both; from abeam the
 * pair reads as one story — plane ahead, crate under its canopy behind,
 * the coast below. Framed from the actual staged positions.
 */
function updateSideCamera() {
  const crate = runtime.crates[runtime.crates.length - 1];
  const anchor = crate ? crate.mesh.position : flight.position;
  const mid = flight.position.clone().add(anchor).multiplyScalar(0.5);
  const yawOnly = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, flight.yaw, 0));
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(yawOnly);
  camera.position.copy(mid)
    .addScaledVector(side, 150)
    .add(new THREE.Vector3(0, 26, 0));
  const look = mid.clone();
  look.y -= 10;
  camera.lookAt(look);
  skyRig.followSun(flight.position);
}

/**
 * Hero camera for the crater pass: behind and beside the plane, looking
 * past it at the volcano, so the cone fills the background of the frame.
 */
function updateHeroCamera() {
  const crater = world.craterPos;
  const toCrater = crater.clone().sub(flight.position);
  toCrater.y = 0;
  toCrater.normalize();
  const right = new THREE.Vector3().crossVectors(toCrater, new THREE.Vector3(0, 1, 0)).normalize();
  camera.position.copy(flight.position)
    .addScaledVector(toCrater, -27)
    .addScaledVector(right, 11)
    .add(new THREE.Vector3(0, 4.5, 0));
  camera.lookAt(crater.x, crater.y + 26, crater.z);
  skyRig.followSun(flight.position);
}

// ------------------------------------------------------------------- input
function keyboardInput() {
  const input = { pitch: 0, roll: 0, throttleDelta: 0 };
  if (keys.has('ArrowUp') || keys.has('KeyW')) input.pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) input.pitch -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.roll += 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) input.throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) input.throttleDelta -= 1;
  return input;
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  audio.start();
  if (e.code === 'Space' && mode === 'flying' && MISSIONS[missionIndex].id === 'cargo') dropCrate();
  if (e.code === 'KeyG' && mode === 'flying') flight.gearDown = !flight.gearDown;
  if (e.code === 'KeyR' && (mode === 'flying' || mode === 'debrief' || mode === 'paused')) startMission(missionIndex);
  if ((e.code === 'KeyP' || e.code === 'Escape')) {
    if (mode === 'flying') { mode = 'paused'; document.getElementById('pause-screen').style.display = 'flex'; }
    else if (mode === 'paused') { mode = 'flying'; document.getElementById('pause-screen').style.display = 'none'; }
  }
  if (e.code === 'Enter' && mode === 'title') startMission(0);
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ------------------------------------------------------------- title screen
function buildTitleCards() {
  const wrap = document.getElementById('mission-cards');
  MISSIONS.forEach((mission, i) => {
    const card = document.createElement('button');
    card.className = 'mission-card';
    card.innerHTML = `
      <div class="mc-num">SORTIE ${mission.num} · ${mission.grade === 'dusk' ? 'SENJA' : 'GOLDEN HOUR'}</div>
      <div class="mc-name">${mission.name}</div>
      <div class="mc-place">${mission.place}</div>
      <div class="mc-brief">${mission.brief}</div>
      <div class="mc-score" data-score>${campaign[i] === null ? 'BELUM TERBANG' : `SKOR TERBAIK · ${campaign[i]}`}</div>`;
    card.addEventListener('click', () => startMission(i));
    wrap.appendChild(card);
  });
}

function showTitle() {
  mode = 'title';
  hud.show(false);
  document.getElementById('title-screen').style.display = 'flex';
  document.getElementById('debrief-screen').style.display = 'none';
  document.getElementById('pause-screen').style.display = 'none';
  document.querySelectorAll('[data-score]').forEach((node, i) => {
    node.textContent = campaign[i] === null ? 'BELUM TERBANG' : `SKOR TERBAIK · ${campaign[i]}`;
  });
  // Park the jet on the threshold for the backdrop.
  flight = createFlightState({ x: RUNWAY.cx - RUNWAY.length / 2 + 60, y: RUNWAY.y + 4.7, z: RUNWAY.cz, headingDeg: 90, speed: 0, throttle: 0, gearDown: true });
  flight.onGround = true;
  applyGrade('golden');
  rings.forEach((ring) => { ring.mesh.visible = true; });
  syncAircraftVisual(0);
}

document.getElementById('btn-resume').addEventListener('click', () => {
  mode = 'flying';
  document.getElementById('pause-screen').style.display = 'none';
});
document.getElementById('btn-quit').addEventListener('click', showTitle);
document.getElementById('btn-menu').addEventListener('click', showTitle);
document.getElementById('btn-retry').addEventListener('click', () => startMission(missionIndex));
document.getElementById('btn-next').addEventListener('click', () => startMission(Math.min(2, missionIndex + 1)));

// ------------------------------------------------------------ HUD view data
function hudView() {
  const mission = MISSIONS[missionIndex];
  if (mission.id === 'rings') {
    const ring = rings[runtime.nextRing];
    return {
      progress: `RINGS ${runtime.nextRing}/8`,
      score: runtime.score,
      elapsed: runtime.elapsed,
      objective: ring ? ring.pos : null,
    };
  }
  if (mission.id === 'cargo') {
    return {
      progress: `PETI ${runtime.rested}/3 · BAWA ${runtime.carried}`,
      score: runtime.score,
      elapsed: runtime.elapsed,
      objective: DROP_ZONE,
    };
  }
  const dist = Math.round(flight.position.distanceTo(THRESHOLD));
  // Glidepath data for the landing panel: distance out, height deviation
  // from the 3° line (positive = above it), current sink, and — once the
  // wheels have spoken — the recorded touchdown for the verdict.
  const glideDist = Math.hypot(flight.position.x - THRESHOLD.x, flight.position.z - THRESHOLD.z);
  const glide = {
    dist: glideDist,
    dev: (flight.position.y - RUNWAY.y) - glideDist * 0.0524,
    sink: Math.max(0, -flight.verticalSpeed),
    touchdown: flight.touchdown ? { sink: flight.touchdown.sink } : null,
  };
  return {
    progress: flight.landed ? 'MENDARAT' : `FINAL · ${dist} M`,
    score: runtime.score,
    elapsed: runtime.elapsed,
    objective: THRESHOLD,
    glide,
  };
}

// ---------------------------------------------------------- screenshot mode
function stageShot(n) {
  const sceneDef = SHOT_SCENES[n];
  if (!sceneDef) return;
  startMission(sceneDef.mission, { shot: true });
  const dt = 1 / 60;
  const mission = MISSIONS[sceneDef.mission];

  // A jet's departure, flown the way the sortie itself is flown: full
  // throttle down the strip, rotate at 62, climb out on the runway heading.
  const flyTakeoff = (climbTo) => {
    let guard = 0;
    while (guard < 60 * 40) {
      guard += 1;
      const input = { pitch: 0, roll: 0, throttleDelta: 1 };
      if (flight.speed > 62) input.pitch = clamp((0.15 - flight.pitch) * 2.4, -1, 1);
      stepFlying(dt, input);
      if (!flight.onGround && flight.position.y > climbTo) break;
      if (flight.crashed) break;
    }
  };

  if (sceneDef.mode === 'takeoff') {
    flyTakeoff(RUNWAY.y + 12); // frame a breath after liftoff, airport still behind
  } else if (sceneDef.mode === 'course') {
    flyTakeoff(120);
    let guard = 0;
    while (guard < 60 * 120) {
      guard += 1;
      const target = rings[Math.min(runtime.nextRing, rings.length - 1)].pos;
      stepFlying(dt, autopilotInput(flight, target, { speed: 82 }));
      if (runtime.nextRing >= 2) {
        const d = flight.position.distanceTo(rings[2].pos);
        if (d < sceneDef.frameWhen.within) break;
      }
      // Fallback frame: two rings banked in and the strait opening ahead,
      // even if the third ring is still a few seconds away.
      if (runtime.nextRing >= 1 && guard > 60 * 55) break;
      if (flight.crashed || runtime.finished) break;
    }
    // Clean configuration for the course: gear up once the strait run begins.
    flight.gearDown = false;
    for (let i = 0; i < 30; i += 1) syncAircraftVisual(0);
  } else if (sceneDef.mode === 'drop') {
    const aim = new THREE.Vector3(DROP_ZONE.x - 120, 148, DROP_ZONE.z - 10);
    let guard = 0;
    let droppedAt = -1;
    let exitTarget = null;
    while (guard < 60 * 90) {
      guard += 1;
      stepFlying(dt, autopilotInput(flight, exitTarget ?? aim, { speed: 84 }));
      const horizontal = Math.hypot(flight.position.x - DROP_ZONE.x, flight.position.z - DROP_ZONE.z);
      if (droppedAt < 0 && horizontal < 320) {
        dropCrate();
        droppedAt = guard;
        // After release the plane flies on straight; it must not turn back
        // toward the aim point while the camera is framing the fall.
        const q = stateQuaternion(flight, new THREE.Quaternion());
        const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
        exitTarget = flight.position.clone().addScaledVector(ahead, 900);
        exitTarget.y = 300; // climb away over the island's spine (peak 178)
      }
      if (droppedAt > 0 && guard - droppedAt > 150) break;
      if (flight.crashed) break;
    }
  } else if (sceneDef.mode === 'glide') {
    let guard = 0;
    while (guard < 60 * 120) {
      guard += 1;
      stepFlying(dt, autopilotInput(flight, THRESHOLD, { speed: 62, glideTo: true, glideSlope: 0.052, glideGain: 0.014 }));
      const dist = Math.hypot(flight.position.x - THRESHOLD.x, flight.position.z - THRESHOLD.z);
      if (dist < sceneDef.frameWhen.distance) break;
      if (flight.crashed || flight.landed) break;
    }
  } else if (sceneDef.mode === 'pose') {
    // A staged low pass: mid-course, two rings banked in, crater ahead-left.
    flight.position.set(-330, 352, -415);
    flight.yaw = -THREE.MathUtils.degToRad(316);
    flight.pitch = -0.05;
    flight.roll = -0.34;
    flight.speed = 58;
    flight.throttle = 0.8;
    flight.prevPosition.copy(flight.position);
    rings.forEach((ring, i) => { ring.passed = i < 4; });
    runtime.nextRing = 4;
    runtime.score = 1000;
    runtime.elapsed = 97;
    updateRings(rings, runtime.nextRing, 2.2);
    void mission;
  }

  syncAircraftVisual(0);
  if (sceneDef.camera === 'cover') updateCoverCamera();
  else if (sceneDef.camera === 'hero') updateHeroCamera();
  else if (sceneDef.camera === 'side') updateSideCamera();
  else if (sceneDef.camera === 'chase3q') updateCamera(0, true, 9); // three-quarter rear: the jet's best angle
  else updateCamera(0, true);
  clouds.update(14.5, camera);
  hud.update(flight, hudView());
  document.getElementById('banner').style.opacity = '0'; // no splash text in stills
  renderer.render(scene, camera);
  mode = 'shot';
  window.__shotReady = true;
}

// -------------------------------------------------------------------- loop
let lastNow = performance.now();

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const dt = Math.min((now - lastNow) / 1000, 0.05);
  lastNow = now;
  const t = now / 1000;

  if (mode === 'flying') {
    stepFlying(dt, keyboardInput());
    updateCamera(dt);
    airport.update(t);
    clouds.update(t, camera);
    world.emberLight.intensity = 26 + Math.sin(t * 7.3) * 7 + Math.sin(t * 17.7) * 4;
    hud.update(flight, hudView());
    audio.update(flight.throttle, flight.speed, flight.crashed);
  } else if (mode === 'title') {
    titleTime += dt;
    const a = titleTime * 0.021;
    camera.position.set(300 + Math.cos(a) * 2500, 640 + Math.sin(titleTime * 0.05) * 60, 200 + Math.sin(a) * 2500);
    camera.lookAt(-300, 130, -300);
    skyRig.followSun(new THREE.Vector3(0, 0, 0));
    airport.update(t);
    clouds.update(t, camera);
    world.emberLight.intensity = 26 + Math.sin(t * 7.3) * 7;
  } else if (mode === 'shot') {
    // The staged frame is already rendered; keep it still for the capture.
    renderer.render(scene, camera);
    return;
  } else {
    clouds.update(t, camera);
  }
  renderer.render(scene, camera);
}

// -------------------------------------------------------------------- boot
buildTitleCards();
if (SHOT >= 1 && SHOT <= 4) {
  stageShot(SHOT);
} else {
  showTitle();
}
frame();

// A tiny handle for debugging and for the screenshot harness.
window.__selatApi = {
  renderer, scene, camera, headingDeg, bearingDeg, PLACES,
  get flight() { return flight; },
  get mode() { return mode; },
  startMission,
};
