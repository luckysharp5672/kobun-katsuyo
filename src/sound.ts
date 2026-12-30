/** 短い合成音と、活用の読み上げ */
let ctx: AudioContext | null = null;
let on = true;

export const setSound = (v: boolean) => (on = v);

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0): void {
  if (!on) return;
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state === 'suspended') void ctx.resume();
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// 和風の五音（陽音階）
const SCALE = [0, 2, 5, 7, 9];
export const note = (i: number, delay = 0) => tone(392 * 2 ** ((SCALE[i % 5] + 12 * Math.floor(i / 5)) / 12), 0.22, 'triangle', 0.22, delay);

export const sfx = {
  miss: () => tone(140, 0.22, 'sawtooth', 0.14),
  clear: () => [5, 7, 9].forEach((s, i) => note(s, i * 0.09)),
};

/** 「か、き、く…」と唱える。日本語の声がない端末では何もしない */
export function chant(text: string): void {
  const synth = window.speechSynthesis;
  if (!on || !synth) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = 0.9;
  synth.speak(u);
}
