// audio.js — one job: synthesized WebAudio sounds only. No audio files, no network.
// Every sound is built from oscillators and filtered noise at play time.
export function makeAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
    return ctx;
  }

  function noiseBuffer(dur) {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    return buf;
  }

  // Short low thud whose weight follows the impact strength (0..1).
  function thud(strength) {
    if (!enabled || !ensure()) return;
    const t = ctx.currentTime;
    const s = Math.max(0.08, Math.min(1, strength));
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140 + 60 * (1 - s), t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.5 * s, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(og);
    og.connect(master);
    osc.start(t);
    osc.stop(t + 0.18);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.08);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.35 * s, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(master);
    src.start(t);
  }

  function blip(freq, dur, type, vol) {
    if (!enabled || !ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function click() { blip(660, 0.07, 'triangle', 0.25); }
  function place() { blip(330, 0.09, 'square', 0.18); thud(0.25); }
  function pop() { blip(220, 0.08, 'sine', 0.3); }

  // Little rising arpeggio when a goal lands.
  function goalChime() {
    if (!enabled || !ensure()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => blip(f, 0.28, 'triangle', 0.3), i * 90);
    });
  }

  return {
    ensure,
    thud,
    click,
    place,
    pop,
    goalChime,
    setEnabled(v) { enabled = v; },
    get enabled() { return enabled; },
  };
}
