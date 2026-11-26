// The sky over the strait: a gradient dome shader with a sun disc and a warm
// band around the sun's azimuth, a hemisphere + sun lighting rig, and the two
// grades the game flies in — golden hour for the first sorties, dusk for the
// last-light landing. One style, two times of day, so terrain and sky always
// read as the same place.

import * as THREE from 'three';

export const GRADES = {
  golden: {
    zenith: new THREE.Color(0x2f66ad),
    horizon: new THREE.Color(0xffb066),
    lowBand: new THREE.Color(0xff8a4e),
    sunColor: new THREE.Color(0xffe3ae),
    sunElevation: 0.30,
    sunAzimuth: -0.85,
    fogColor: new THREE.Color(0xeeb075),
    fogNear: 1700,
    fogFar: 9800,
    hemiSky: new THREE.Color(0xa9c9e8),
    hemiGround: new THREE.Color(0x8a7a5c),
    hemiIntensity: 1.22,
    sunIntensity: 2.7,
    fillColor: new THREE.Color(0xffd9b0),
    fillIntensity: 0.62,
    exposure: 1.14,
    cloudLit: new THREE.Color(0xfff3da),
    cloudShade: new THREE.Color(0xa890b4),
  },
  dusk: {
    zenith: new THREE.Color(0x2c4a78),
    horizon: new THREE.Color(0xf28c4c),
    lowBand: new THREE.Color(0xd8562f),
    sunColor: new THREE.Color(0xffb37a),
    sunElevation: 0.055,
    sunAzimuth: -0.95,
    fogColor: new THREE.Color(0xc07c52),
    fogNear: 1400,
    fogFar: 8600,
    hemiSky: new THREE.Color(0x8ba3c4),
    hemiGround: new THREE.Color(0x5a4c3c),
    hemiIntensity: 1.06,
    sunIntensity: 2.15,
    fillColor: new THREE.Color(0xff9a70),
    fillIntensity: 0.5,
    exposure: 1.08,
    cloudLit: new THREE.Color(0xffd2a0),
    cloudShade: new THREE.Color(0x77637c),
  },
};

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uLowBand;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, -0.08, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(max(h, 0.0), 0.52));
    float sunAmount = max(dot(dir, uSunDir), 0.0);
    col = mix(col, uLowBand, pow(sunAmount, 3.0) * (1.0 - smoothstep(0.0, 0.42, h)) * 0.75);
    // A warm haze band hugging the horizon, thickest toward the sun: this is
    // what gives the strait its layered, golden depth in stills.
    float hazeAmt = smoothstep(0.36, 0.0, h) * (0.30 + 0.62 * pow(sunAmount, 2.0));
    col = mix(col, uLowBand * 0.45 + uHorizon * 0.62, clamp(hazeAmt, 0.0, 0.85));
    col += uSunColor * pow(sunAmount, 5.0) * 0.30;
    col += uSunColor * pow(sunAmount, 24.0) * 0.65;
    col += uSunColor * smoothstep(0.9982, 0.9996, sunAmount) * 2.2;
    col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.08, dir.y));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Direction toward the sun for a grade, as a unit vector. */
export function sunDirection(grade) {
  const el = grade.sunElevation;
  const az = grade.sunAzimuth;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

/**
 * Build the sky dome, fog and lights for a scene and return a rig whose
 * applyGrade(name) restyles all of it at once (mission 3 flies at dusk).
 */
export function buildSky(scene, renderer) {
  const uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uLowBand: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(15000, 32, 18),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  dome.renderOrder = -10;
  scene.add(dome);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 1600;
  const box = 260;
  sun.shadow.camera.left = -box;
  sun.shadow.camera.right = box;
  sun.shadow.camera.top = box;
  sun.shadow.camera.bottom = -box;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);
  // A warm bounce fill from the anti-sun side: the sky and sea throw light
  // back at every shadow side, so no flank of the volcano and no rear view
  // of the plane ever falls to black. It casts no shadows of its own.
  const fill = new THREE.DirectionalLight(0xffd9b0, 0.5);
  scene.add(fill);
  scene.add(fill.target);
  scene.fog = new THREE.Fog(0xe8a860, 1500, 8200);

  const rig = {
    dome,
    sun,
    fill,
    hemi,
    grade: GRADES.golden,
    gradeName: 'golden',
    applyGrade(name) {
      const grade = GRADES[name] ?? GRADES.golden;
      rig.grade = grade;
      rig.gradeName = name;
      uniforms.uZenith.value.copy(grade.zenith);
      uniforms.uHorizon.value.copy(grade.horizon);
      uniforms.uLowBand.value.copy(grade.lowBand);
      uniforms.uSunColor.value.copy(grade.sunColor);
      const dir = sunDirection(grade);
      uniforms.uSunDir.value.copy(dir);
      rig.sunDir = dir;
      hemi.color.copy(grade.hemiSky);
      hemi.groundColor.copy(grade.hemiGround);
      hemi.intensity = grade.hemiIntensity;
      sun.color.copy(grade.sunColor);
      sun.intensity = grade.sunIntensity;
      fill.color.copy(grade.fillColor);
      fill.intensity = grade.fillIntensity;
      scene.fog.color.copy(grade.fogColor);
      scene.fog.near = grade.fogNear;
      scene.fog.far = grade.fogFar;
      renderer.toneMappingExposure = grade.exposure;
      return grade;
    },
    /** Keep the sun and its shadow box centred on the aircraft. */
    followSun(target) {
      const dir = rig.sunDir ?? sunDirection(rig.grade);
      sun.position.copy(target).addScaledVector(dir, 900);
      sun.target.position.copy(target);
      fill.position.set(target.x - dir.x * 900, target.y + 420, target.z - dir.z * 900);
      fill.target.position.copy(target);
    },
  };
  rig.applyGrade('golden');
  return rig;
}
