// Our aircraft, built from primitives in code — no stock model, so its
// silhouette is ours alone: "SELAT AIR", a twin-aisle-class narrowbody jet
// with a lathe-turned fuselage (drooped nose, upswept tail cone), a dark
// cockpit band, a lit passenger-window strip, swept wings with winglets,
// two underwing turbofans with spinning fan discs, a red tail carrying our
// own white flame motif, fuselage titles, retractable gear with bogies,
// and the full light set — navs, strobes, beacons, logo glow.
// Forward is -Z, up is +Y, span across X. Length 37.5 m, span 34 m.

import * as THREE from 'three';
import { makeGlowTexture } from './terrain.js';

const LENGTH = 37.5;

function materials(tailColor) {
  return {
    white: new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.34, metalness: 0.14 }),
    belly: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.5, metalness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ color: tailColor, roughness: 0.42, metalness: 0.1 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23282e, roughness: 0.45, metalness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0e1622, roughness: 0.06, metalness: 0.65 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8f979e, roughness: 0.35, metalness: 0.7 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 }),
  };
}

/** A tapered box wing panel: root chord to tip chord, slight sweep. */
function wingPanel(span, rootChord, tipChord, thickness, sweep) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -rootChord / 2);
  shape.lineTo(span, -tipChord / 2 + sweep);
  shape.lineTo(span, tipChord / 2 + sweep);
  shape.lineTo(0, rootChord / 2);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  return geo;
}

/**
 * The airliner's centreline shaping: a gentle nose droop ahead of the
 * flight deck and the classic upswept tail cone behind the wing, applied
 * to any fuselage-line geometry (lathe space already rotated to Z).
 */
function shapeCentreline(geo) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const z = pos.getZ(i);
    let y = pos.getY(i);
    if (z > 4) y += (z - 4) * 0.045;
    if (z < -13) y -= (-13 - z) * 0.02;
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

/** The fuselage profile: radius against station t (0 = nose tip). */
function fuselageGeometry() {
  const stations = [
    [0.04, 0], [0.55, 0.5], [1.05, 1.2], [1.55, 2.2], [1.88, 3.4],
    [2.02, 4.8], [2.06, 6.5], [2.06, 23], [2.0, 26.5], [1.88, 29.5],
    [1.68, 32], [1.38, 34.2], [1.0, 36], [0.55, 37.2], [0.16, 37.5],
  ];
  const points = stations.map(([r, t]) => new THREE.Vector2(r, t));
  const geo = new THREE.LatheGeometry(points, 28);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -LENGTH / 2);
  return shapeCentreline(geo);
}

/** A band of fuselage skin between two stations, over an arc of the hull. */
function skinBand(stations, phiStart, phiLength, lift = 0.03) {
  const points = stations.map(([r, t]) => new THREE.Vector2(r + lift, t));
  const geo = new THREE.LatheGeometry(points, 24, phiStart, phiLength);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -LENGTH / 2);
  return shapeCentreline(geo);
}

/**
 * The lit window strip: a canvas of warm windows and door outlines drawn
 * along the band's length, unlit material so the cabin glows at dusk the
 * way a real jet's does on the ramp at sunset.
 */
function makeWindowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 48, 1024);
  const doors = [40, 330, 700, 968];
  for (let y = 26; y < 1000; y += 27) {
    if (doors.some((d) => Math.abs(d - y) < 30)) continue;
    const lit = ((y * 7919) % 10) > 2; // a deterministic most-windows-lit pattern
    ctx.fillStyle = lit ? 'rgba(255, 205, 130, 0.95)' : 'rgba(70, 90, 110, 0.85)';
    ctx.beginPath();
    ctx.roundRect(15, y, 18, 13, 5);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(200, 215, 225, 0.55)';
  ctx.lineWidth = 2;
  for (const d of doors) ctx.strokeRect(10, d - 22, 28, 46);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Fuselage titles: our flame glyph and SELAT AIR wordmark, in code. */
function makeTitlesTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 1024, 144);
  // The flame: two nested teardrops, red over orange — Selat Api's mark.
  const flame = (cx, cy, s, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 52 * s);
    ctx.bezierCurveTo(cx + 30 * s, cy - 8 * s, cx + 24 * s, cy + 26 * s, cx, cy + 44 * s);
    ctx.bezierCurveTo(cx - 24 * s, cy + 26 * s, cx - 30 * s, cy - 8 * s, cx, cy - 52 * s);
    ctx.fill();
  };
  flame(72, 76, 1.0, '#d92323');
  flame(72, 88, 0.55, '#ff8a3a');
  ctx.fillStyle = '#123c63';
  ctx.font = '800 86px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SELAT AIR', 128, 78);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The white flame motif carried on the tail fin. */
function makeTailMotifTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  const flame = (cx, cy, s, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 95 * s);
    ctx.bezierCurveTo(cx + 55 * s, cy - 12 * s, cx + 44 * s, cy + 50 * s, cx, cy + 82 * s);
    ctx.bezierCurveTo(cx - 44 * s, cy + 50 * s, cx - 55 * s, cy - 12 * s, cx, cy - 95 * s);
    ctx.fill();
  };
  flame(128, 138, 1.0, 'rgba(255,255,255,0.96)');
  flame(128, 160, 0.55, 'rgba(255,170,90,0.95)');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A turbofan face: dark disc, blade arcs, spinner cone dot. */
function makeFanTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b0d10';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(170, 180, 190, 0.8)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14);
    ctx.quadraticCurveTo(
      64 + Math.cos(a + 0.5) * 34, 64 + Math.sin(a + 0.5) * 34,
      64 + Math.cos(a + 0.85) * 54, 64 + Math.sin(a + 0.85) * 54,
    );
    ctx.stroke();
  }
  ctx.fillStyle = '#c8ccd2';
  ctx.beginPath();
  ctx.arc(64, 64, 11, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Build the jet as a group whose origin is its centre. Options dress the
 * parked sisters at the gates: a different tail colour, no titles.
 */
export function buildAircraft(opts = {}) {
  const tailColor = opts.tailColor ?? 0xd92323;
  const M = materials(tailColor);
  const plane = new THREE.Group();
  plane.name = 'selat-air-jet';

  // Fuselage, plus a slightly darker belly shell for the two-tone read.
  const fuselage = new THREE.Mesh(fuselageGeometry(), M.white);
  plane.add(fuselage);
  const belly = new THREE.Mesh(skinBand([[2.02, 4.8], [2.06, 6.5], [2.06, 23], [2.0, 26.5]], Math.PI * 1.78, Math.PI * 0.44, 0.012), M.belly);
  plane.add(belly);

  // Cockpit band: a dark glossy shell hugging the nose's top arc.
  const cockpit = new THREE.Mesh(
    skinBand([[1.30, 1.5], [1.72, 2.4], [1.95, 3.4], [2.05, 4.4]], Math.PI - 0.85, 1.7, 0.035),
    M.glass,
  );
  plane.add(cockpit);

  // Passenger window strips, both flanks, glowing from the cabin.
  const windowTex = makeWindowTexture();
  const windowMat = new THREE.MeshBasicMaterial({ map: windowTex, transparent: true, side: THREE.DoubleSide });
  for (const phi of [1.69, 4.29]) {
    const strip = new THREE.Mesh(skinBand([[2.06, 6.2], [2.06, 27.5]], phi, 0.3, 0.02), windowMat);
    plane.add(strip);
  }

  // Fuselage titles near the nose, both sides.
  if (opts.titles !== false) {
    const titlesTex = makeTitlesTexture();
    for (const side of [-1, 1]) {
      const titles = new THREE.Mesh(
        new THREE.PlaneGeometry(9.5, 1.34),
        new THREE.MeshBasicMaterial({ map: titlesTex, transparent: true }),
      );
      titles.position.set(side * 2.04, 0.66, -11.6);
      titles.rotation.y = side * Math.PI / 2;
      plane.add(titles);
    }
  }

  // Wings: swept, low-mounted, with dihedral, winglets and ailerons.
  const ailerons = [];
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(wingPanel(16.2, 5.6, 1.5, 0.34, 4.6), M.white);
    panel.scale.x = side;
    panel.position.set(0, -0.7, 0.2);
    panel.rotation.z = side * 0.055;
    plane.add(panel);
    const wingletGeo = wingPanel(1.9, 1.25, 0.62, 0.15, 0.5);
    wingletGeo.rotateZ(side > 0 ? Math.PI / 2 - 0.18 : Math.PI / 2 + 0.18);
    const winglet = new THREE.Mesh(wingletGeo, M.red);
    winglet.position.set(side * 16.05, 0.15, 4.8);
    plane.add(winglet);
    const aileron = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.15, 1.05), M.belly);
    aileron.geometry.translate(side * 2.7, 0, 0.52);
    aileron.position.set(side * 10.3, -0.28, 3.95);
    plane.add(aileron);
    ailerons.push({ mesh: aileron, side });
  }

  // Engines: red nacelles on pylons, fan faces that spin with throttle.
  const fanTex = makeFanTexture();
  const fans = [];
  for (const side of [-1, 1]) {
    const engine = new THREE.Group();
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.04, 4.9, 20), M.red);
    nacelle.geometry.rotateX(Math.PI / 2);
    engine.add(nacelle);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.17, 10, 22), M.steel);
    lip.position.z = -2.42;
    engine.add(lip);
    const fan = new THREE.Mesh(
      new THREE.CircleGeometry(1.08, 22),
      new THREE.MeshBasicMaterial({ map: fanTex }),
    );
    fan.geometry.rotateY(Math.PI);
    fan.position.z = -2.38;
    engine.add(fan);
    fans.push(fan);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.5, 1.1, 12), M.dark);
    exhaust.geometry.rotateX(Math.PI / 2);
    exhaust.position.z = 2.8;
    engine.add(exhaust);
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.6, 2.7), M.white);
    pylon.position.set(0, 1.35, 0.55);
    pylon.rotation.x = 0.18;
    engine.add(pylon);
    engine.position.set(side * 5.8, -2.2, -3.3);
    plane.add(engine);
  }

  // Tail: tall red fin with our flame, stabilisers with an elevator.
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0.8);
  finShape.lineTo(5.4, 6.4);
  finShape.lineTo(7.3, 6.4);
  finShape.lineTo(7.9, 0.9);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.34, bevelEnabled: false });
  finGeo.translate(0, 0, -0.17);
  const fin = new THREE.Mesh(finGeo, M.red);
  fin.rotation.y = -Math.PI / 2;
  fin.position.set(0, 0.55, 10.8);
  plane.add(fin);
  const motifTex = makeTailMotifTexture();
  for (const side of [-1, 1]) {
    const motif = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 3.6),
      new THREE.MeshBasicMaterial({ map: motifTex, transparent: true }),
    );
    motif.position.set(side * 0.2, 5.15, 16.9);
    motif.rotation.y = side * Math.PI / 2;
    plane.add(motif);
  }
  let elevator;
  for (const side of [-1, 1]) {
    const stab = new THREE.Mesh(wingPanel(5.6, 2.2, 1.1, 0.2, 1.1), M.white);
    stab.scale.x = side;
    stab.position.set(0, 1.0, 16.6);
    plane.add(stab);
  }
  elevator = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.13, 0.85), M.belly);
  elevator.geometry.translate(0, 0, 0.42);
  elevator.position.set(0, 1.02, 18.15);
  plane.add(elevator);

  // Satcom hump and a blade antenna — the small skyline of a working jet.
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8), M.white);
  hump.scale.set(0.75, 0.42, 1.9);
  hump.position.set(0, 2.02, -1.5);
  plane.add(hump);

  // Gear: nose twin-wheel and two four-wheel bogies, folding into the belly.
  const gear = new THREE.Group();
  gear.name = 'gear';
  const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.36, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const noseWheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.24, 12);
  noseWheelGeo.rotateZ(Math.PI / 2);
  const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.5, 8), M.steel);
  noseStrut.position.set(0, -3.05, -12.9);
  gear.add(noseStrut);
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(noseWheelGeo, M.tyre);
    w.position.set(side * 0.3, -4.28, -12.9);
    gear.add(w);
  }
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.5, 8), M.steel);
    strut.position.set(side * 1.7, -3.0, 1.8);
    gear.add(strut);
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 1.7), M.dark);
    bogie.position.set(side * 1.7, -4.02, 1.8);
    gear.add(bogie);
    for (const dz of [-0.5, 0.5]) {
      const w = new THREE.Mesh(wheelGeo, M.tyre);
      w.position.set(side * 1.7, -4.15, 1.8 + dz);
      gear.add(w);
    }
  }
  plane.add(gear);

  // Lights: red port, green starboard, white tail strobe, red beacons.
  const glowTex = makeGlowTexture();
  function navGlow(color, scale) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true, opacity: 0.8, depthWrite: false,
    }));
    sprite.scale.setScalar(scale);
    return sprite;
  }
  const navMat = {
    left: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
    right: new THREE.MeshBasicMaterial({ color: 0x2aff5a }),
    tail: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    beacon: new THREE.MeshBasicMaterial({ color: 0xff3524 }),
  };
  const navGeo = new THREE.SphereGeometry(0.14, 6, 5);
  const navLeft = new THREE.Mesh(navGeo, navMat.left);
  navLeft.position.set(-16.35, 0.25, 4.85);
  plane.add(navLeft);
  const navRight = new THREE.Mesh(navGeo, navMat.right);
  navRight.position.set(16.35, 0.25, 4.85);
  plane.add(navRight);
  const navTail = new THREE.Mesh(navGeo, navMat.tail);
  navTail.position.set(0, 1.35, 18.65);
  plane.add(navTail);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), navMat.beacon);
  beacon.position.set(0, 2.14, 1.5);
  plane.add(beacon);
  const glowLeft = navGlow(0xff3524, 2.6);
  glowLeft.position.copy(navLeft.position);
  plane.add(glowLeft);
  const glowRight = navGlow(0x2aff5a, 2.6);
  glowRight.position.copy(navRight.position);
  plane.add(glowRight);
  const glowTail = navGlow(0xffffff, 2.0);
  glowTail.position.copy(navTail.position);
  plane.add(glowTail);
  const glowBeacon = navGlow(0xff4030, 1.8);
  glowBeacon.position.copy(beacon.position);
  plane.add(glowBeacon);
  // Logo light wash on the fin, so the tail mark reads after dark.
  const glowLogo = navGlow(0xfff2d8, 6.5);
  glowLogo.material.opacity = 0.30;
  glowLogo.position.set(0, 5.0, 16.9);
  plane.add(glowLogo);

  plane.traverse((obj) => { if (obj.isMesh) obj.castShadow = true; });
  for (const fan of fans) fan.castShadow = false;

  return {
    group: plane,
    prop: fans[0],
    gear,
    ailerons,
    elevator,
    navTail,
    /** Animate the moving parts for a frame: fans, surfaces, gear, lights. */
    animate(time, throttle, rollInput, pitchInput, gearDown) {
      for (const fan of fans) fan.rotation.z -= 0.6 + throttle * 3.4;
      for (const { mesh, side } of ailerons) mesh.rotation.x = rollInput * 0.4 * side;
      elevator.rotation.x = -pitchInput * 0.35;
      const targetY = gearDown ? 0 : 2.7;
      gear.position.y += (targetY - gear.position.y) * 0.08;
      gear.visible = gear.position.y < 2.55;
      const strobe = (time % 1.1) < 0.07;
      navMat.tail.color.setScalar(strobe ? 4 : 0.6);
      glowTail.material.opacity = strobe ? 0.95 : 0.25;
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.4);
      navMat.beacon.color.setRGB(0.6 + pulse * 1.8, 0.08, 0.05);
      glowBeacon.material.opacity = 0.25 + pulse * 0.6;
    },
  };
}
