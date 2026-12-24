// Small synthesized sounds, so there are no audio files to load.
let ctx = null, muted = localStorage.getItem('k-muted') === '1';

const audio = () => {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
};
// browsers only allow sound after the player has touched the page
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { try { audio(); } catch { /* no audio */ } });

function tone(freq, at = 0, length = .5, level = .12) {
  const c = audio(), osc = c.createOscillator(), gain = c.createGain(), t = c.currentTime + at;
  osc.type = 'triangle';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(level, t);
  gain.gain.exponentialRampToValueAtTime(.001, t + length);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + length);
}

// a paper swish: filtered noise sweeping from one pitch to another
function swish(from, to, at = 0, length = .18, level = .25) {
  const c = audio(), t = c.currentTime + at;
  const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / data.length);
  const src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.value = level;
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t);
}

const SOUNDS = {
  draw: () => swish(900, 3200),
  discard: () => { swish(2600, 600); tone(150, .1, .12, .1); },
  select: () => tone(880, 0, .08, .06),
  turn: () => { tone(784, .25); tone(1047, .4, .7); },
  layoff: () => { tone(659, 0, .25); tone(988, .08, .4); },
  down: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .11, .5)),
  round: () => [784, 784, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * .16, .45)),
  deal: () => { for (let i = 0; i < 6; i++) swish(1200, 2800, i * .09, .09, .2); },
};

export function play(name) {
  if (muted) return;
  try { SOUNDS[name](); } catch { /* sound is a nicety */ }
}

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('k-muted', muted ? '1' : '0');
  if (!muted) play('turn');
}
