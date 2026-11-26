// Screenshot scenes behind ?shot=1..4&seed=N, in the starter's pattern: each
// scene starts the real mission from its real spawn and flies it forward
// with a simple autopilot at a fixed step, so the frame is a moment the game
// itself produces and the same seed always gives the same frame. The game
// sets window.__shotReady when the staged frame is on screen.

import { headingDeg } from './physics.js';
import { clamp } from './random.js';

function wrapDeg(deg) {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** Bearing from one point to another, in compass degrees. */
export function bearingDeg(from, to) {
  const deg = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/**
 * A pursuit autopilot: bank toward the target's bearing, hold a target
 * altitude (or a glide line to a target point), and keep a target speed.
 * Returns a physics input for this step.
 */
export function autopilotInput(state, target, opts = {}) {
  const bearing = bearingDeg(state.position, target);
  const err = wrapDeg(bearing - headingDeg(state));
  const desiredBank = clamp(err * 0.016, -0.8, 0.8);
  const roll = clamp((desiredBank - state.roll) * 2.4, -1, 1);

  let desiredPitch;
  if (opts.glideTo) {
    const dist = Math.hypot(target.x - state.position.x, target.z - state.position.z);
    const glideY = target.y + dist * (opts.glideSlope ?? 0.062);
    desiredPitch = clamp((glideY - state.position.y) * (opts.glideGain ?? 0.006), -0.16, 0.22);
  } else {
    desiredPitch = clamp((target.y - state.position.y) * 0.004, -0.30, 0.30);
  }
  const pitch = clamp((desiredPitch - state.pitch) * 2.2, -1, 1);
  const targetSpeed = opts.speed ?? 52;
  const throttleDelta = clamp((targetSpeed - state.speed) * 0.05, -1, 1) * 2.2;
  return { pitch, roll, throttleDelta };
}

/**
 * The four staged scenes. Each names its mission and how the game flies it:
 * a list of waypoints the autopilot pursues in order, when to act (drop the
 * crate), and when the frame is taken.
 */
export const SHOT_SCENES = {
  1: {
    file: '1-airport-takeoff.jpg',
    mission: 0,
    mode: 'takeoff', // the sortie-1 departure itself: roll, rotate, climb away
    camera: 'cover', // behind and to the south: jet centre, airport beyond it
  },
  2: {
    file: '2-ring-run.jpg',
    mission: 0,
    mode: 'course', // take off, then fly the ring course; frame near ring three
    frameWhen: { ringIndex: 2, within: 260 },
    camera: 'chase3q', // three-quarter rear: the plane reads built, not flat
  },
  3: {
    file: '3-cargo-drop.jpg',
    mission: 1,
    mode: 'drop', // fly at the drop zone, release, frame with the crate falling
    camera: 'side', // a falling crate is invisible from dead astern; track from the flank
  },
  4: {
    file: '4-short-final.jpg',
    mission: 2,
    mode: 'glide', // ride the 3° glide line to the threshold; frame low on short final
    frameWhen: { distance: 200 },
    camera: 'chase3q',
  },
};
