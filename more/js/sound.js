// Small synthesized sounds and a music box, so there are no audio files to load.
// Shared by Karioka and the games page (more/js/sound.js is the same file).
let ctx = null, muted = localStorage.getItem('k-muted') === '1';

const audio = () => {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
};
// browsers only allow sound after the player has touched the page
for (const type of ['pointerdown', 'click', 'keydown']) addEventListener(type, () => { try { audio(); startMusic(); } catch { /* no audio */ } });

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

// ---------- background carols (all long out of copyright), played like a music box ----------

// [MIDI note, beats]; 0 is a rest
const CAROLS = [
  { beat: .34, notes: [ // Jingle Bells
    [76,1],[76,1],[76,2],[76,1],[76,1],[76,2],[76,1],[79,1],[72,1.5],[74,.5],[76,4],
    [77,1],[77,1],[77,1.5],[77,.5],[77,1],[76,1],[76,1],[76,.5],[76,.5],[76,1],[74,1],[74,1],[76,1],[74,2],[79,2],
    [76,1],[76,1],[76,2],[76,1],[76,1],[76,2],[76,1],[79,1],[72,1.5],[74,.5],[76,4],
    [77,1],[77,1],[77,1.5],[77,.5],[77,1],[76,1],[76,1],[76,.5],[76,.5],[79,1],[79,1],[77,1],[74,1],[72,4]] },
  { beat: .4, notes: [ // We Wish You a Merry Christmas
    [67,1],[72,1],[72,.5],[74,.5],[72,.5],[71,.5],[69,1],[69,1],[69,1],[74,1],[74,.5],[76,.5],[74,.5],[72,.5],[71,1],[67,1],
    [67,1],[76,1],[76,.5],[77,.5],[76,.5],[74,.5],[72,1],[69,1],[67,.5],[67,.5],[69,1],[74,1],[71,1],[72,3]] },
  { beat: .55, notes: [ // Silent Night
    [67,1.5],[69,.5],[67,1],[64,3],[67,1.5],[69,.5],[67,1],[64,3],[74,2],[74,1],[71,3],[72,2],[72,1],[67,3],
    [69,2],[69,1],[72,1.5],[71,.5],[69,1],[67,1.5],[69,.5],[67,1],[64,3],
    [69,2],[69,1],[72,1.5],[71,.5],[69,1],[67,1.5],[69,.5],[67,1],[64,3],
    [74,2],[74,1],[77,1.5],[74,.5],[71,1],[72,3],[76,3],[72,1],[67,1],[64,1],[67,1.5],[65,.5],[62,1],[60,3]] },
];

let musicOn = localStorage.getItem('k-music') !== '0';
let bus = null, timer = 0, carol = 0, index = 0, next = 0;

function box(midi, at, length) {
  const freq = 440 * 2 ** ((midi - 69) / 12);
  for (const [mult, level] of [[1, .05], [2, .012], [4.2, .004]]) {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = freq * mult;
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + .01);
    gain.gain.exponentialRampToValueAtTime(.0001, at + Math.max(.5, length * 1.6));
    osc.connect(gain).connect(bus);
    osc.start(at);
    osc.stop(at + Math.max(.6, length * 1.7));
  }
}

// queue the next couple of seconds; background tabs only wake us about once a second
function schedule() {
  if (ctx.state !== 'running') return;
  next = Math.max(next, ctx.currentTime + .1);
  // quieter under a video call, so voices come first
  bus.gain.value = document.querySelector('#video:not([hidden])') ? .35 : 1;
  while (next < ctx.currentTime + 2) {
    const { beat, notes } = CAROLS[carol];
    const [midi, beats] = notes[index];
    if (midi) box(midi, next, beats * beat);
    next += beats * beat;
    if (++index === notes.length) { index = 0; carol = (carol + 1) % CAROLS.length; next += 2.5; }
  }
}

function startMusic() {
  if (!musicOn || timer) return;
  bus = ctx.createGain();
  bus.connect(ctx.destination);
  next = 0;
  timer = setInterval(schedule, 250);
}

function stopMusic() {
  clearInterval(timer);
  timer = 0;
  bus?.disconnect(); // silences notes already queued
  index = 0;
}

// ---------- the two buttons in the header ----------

const sfxButton = document.querySelector('#mute'), musicButton = document.querySelector('#music');
function paint() {
  if (sfxButton) { sfxButton.textContent = muted ? '🔇' : '🔔'; sfxButton.title = muted ? 'Sounds off' : 'Sounds on'; }
  if (musicButton) { musicButton.style.opacity = musicOn ? 1 : .4; musicButton.title = musicOn ? 'Music on' : 'Music off'; }
}
sfxButton?.addEventListener('click', () => {
  muted = !muted;
  localStorage.setItem('k-muted', muted ? '1' : '0');
  paint();
  if (!muted) play('turn');
});
musicButton?.addEventListener('click', () => {
  musicOn = !musicOn;
  localStorage.setItem('k-music', musicOn ? '1' : '0');
  if (musicOn) { audio(); startMusic(); } else stopMusic();
  paint();
});
paint();
