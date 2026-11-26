// Procedural sound, no audio files: a two-oscillator engine whose pitch and
// growl follow the throttle, a wind rush that follows airspeed, and small
// synthesized cues — a chime for a ring, a soft thump for a crate away, a
// rumble for touchdown. Created lazily on the first user gesture, as the
// browser requires; silent in screenshot scenes.

export function createAudio() {
  let ctx = null;
  let engineGain = null;
  let engineOsc = null;
  let engineSub = null;
  let windGain = null;
  let started = false;

  function start() {
    if (started) return;
    started = true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineSub = ctx.createOscillator();
      engineSub.type = 'square';
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineSub.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineSub.start();

      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      noise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      noise.start();
    } catch {
      ctx = null;
    }
  }

  function blip(freqA, freqB, seconds, gain = 0.12) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqA, t);
    osc.frequency.setValueAtTime(freqB, t + 0.09);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds);
  }

  return {
    start,
    /** Per-frame: engine note from throttle, wind from airspeed. */
    update(throttle, speed, crashed) {
      if (!ctx || !engineGain) return;
      const rpm = 38 + throttle * 62;
      engineOsc.frequency.value = rpm;
      engineSub.frequency.value = rpm * 0.5;
      engineGain.gain.value = crashed ? 0 : 0.028 + throttle * 0.05;
      windGain.gain.value = crashed ? 0 : Math.min(0.09, speed / 1400);
    },
    ring() { blip(880, 1318, 0.35, 0.10); },
    drop() { blip(220, 140, 0.22, 0.10); },
    thud() { blip(90, 55, 0.3, 0.16); },
    fanfare() { blip(659, 659, 0.2, 0.09); setTimeout(() => blip(880, 1174, 0.5, 0.1), 140); },
  };
}
