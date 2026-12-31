/* Procedural audio: no audio files needed. */
const Sound = (() => {
  let ac = null, master, musicGain, sfxGain, noiseBuf;
  let muted = false, musicTimer = null, step = 0, nextT = 0, mode = 'normal', playing = false;
  try { muted = localStorage.getItem('cs_muted') === '1'; } catch (e) {}

  function init() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ac.destination);
    musicGain = ac.createGain(); musicGain.gain.value = 0.42; musicGain.connect(master);
    sfxGain = ac.createGain(); sfxGain.gain.value = 0.9; sfxGain.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function resume() { if (ac && ac.state === 'suspended') ac.resume(); }

  function tone(f, t, dur, type, vol, dest, slideTo, lp) {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = o;
    if (lp) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); out = fl; }
    out.connect(g); g.connect(dest || sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, vol, ftype, f0, f1, dest) {
    if (!ac) return;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const fl = ac.createBiquadFilter(); fl.type = ftype; fl.frequency.setValueAtTime(f0, t);
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest || sfxGain);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  const now = () => ac ? ac.currentTime : 0;

  const fx = {
    shoot() { const t = now(); noise(t, 0.14, 0.55, 'bandpass', 2200, 500); tone(190, t, 0.12, 'sine', 0.6, null, 55); },
    click() { const t = now(); tone(1100, t, 0.03, 'square', 0.15); },
    reload() { const t = now(); noise(t, 0.04, 0.3, 'highpass', 3000); noise(t + 0.22, 0.05, 0.35, 'highpass', 2500); noise(t + 0.55, 0.06, 0.4, 'highpass', 1800); tone(500, t + 0.55, 0.05, 'square', 0.1); },
    jump() { const t = now(); tone(280, t, 0.14, 'triangle', 0.25, null, 620); },
    land() { const t = now(); noise(t, 0.06, 0.12, 'lowpass', 500); },
    hit() { const t = now(); tone(260, t, 0.07, 'square', 0.18, null, 120); noise(t, 0.05, 0.2, 'bandpass', 1500); },
    kill() { const t = now(); noise(t, 0.2, 0.35, 'lowpass', 2500, 200); tone(420, t, 0.2, 'triangle', 0.35, null, 90); },
    hurt() { const t = now(); tone(220, t, 0.35, 'sawtooth', 0.35, null, 60, 1200); noise(t, 0.12, 0.3, 'lowpass', 900); },
    pickup() { const t = now(); [660, 880, 1320].forEach((f, i) => tone(f, t + i * 0.06, 0.12, 'sine', 0.28)); },
    coin() { const t = now(); tone(1200, t, 0.06, 'square', 0.12); tone(1800, t + 0.05, 0.12, 'square', 0.12); },
    throw() { const t = now(); noise(t, 0.18, 0.25, 'bandpass', 600, 1800); },
    boom() { const t = now(); noise(t, 0.9, 0.9, 'lowpass', 1600, 70); tone(110, t, 0.7, 'sine', 0.9, null, 28); },
    screech() { const t = now(); tone(1700, t, 0.3, 'sawtooth', 0.12, null, 800, 3000); },
    roar() { const t = now(); tone(95, t, 0.7, 'sawtooth', 0.4, null, 55, 700); noise(t, 0.6, 0.3, 'lowpass', 700, 150); },
    warn() { const t = now(); tone(880, t, 0.08, 'square', 0.12); tone(880, t + 0.12, 0.08, 'square', 0.12); },
    clear() { const t = now(); [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.11, 0.35, 'triangle', 0.3)); },
    start() { const t = now(); [196, 247, 294, 392].forEach((f, i) => pluck(f, t + i * 0.06, 0.6, 0.4, sfxGain)); },
    over() { const t = now(); [392, 349, 311, 262].forEach((f, i) => tone(f, t + i * 0.28, 0.5, 'sawtooth', 0.22, null, f * 0.97, 900)); },
    win() { const t = now(); [392, 494, 587, 784, 988, 1175].forEach((f, i) => pluck(f, t + i * 0.13, 0.9, 0.4, sfxGain)); },
  };

  function pluck(f, t, dur, vol, dest) {
    tone(f, t, dur, 'sawtooth', vol * 0.55, dest || musicGain, f * 0.995, 2200);
    tone(f * 2.005, t, dur * 0.6, 'triangle', vol * 0.3, dest || musicGain, null, 3000);
  }
  function kick(t) { tone(150, t, 0.16, 'sine', 0.9, musicGain, 40); }
  function snare(t) { noise(t, 0.12, 0.38, 'bandpass', 1900, 1200, musicGain); tone(190, t, 0.07, 'triangle', 0.25, musicGain); }
  function hat(t) { noise(t, 0.03, 0.12, 'highpass', 7000, null, musicGain); }
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // Original little western-flavoured loops (A minor / E phrygian for the boss)
  const NORMAL = {
    bpm: 112,
    bass: [45, 45, 41, 40],
    lead: [
      [[0, 69], [4, 72], [6, 74], [8, 76], [12, 74], [14, 72]],
      [[0, 69], [4, 72], [8, 71], [10, 69], [12, 67]],
      [[0, 65], [4, 69], [6, 72], [8, 77], [12, 76], [14, 72]],
      [[0, 64], [4, 68], [6, 71], [8, 76], [10, 74], [12, 71], [14, 68]],
    ],
  };
  const BOSS = {
    bpm: 148,
    bass: [40, 41, 40, 38],
    lead: [
      [[0, 76], [2, 77], [4, 76], [6, 72], [8, 76], [10, 77], [12, 79], [14, 77]],
      [[0, 77], [2, 79], [4, 77], [6, 74], [8, 77], [10, 79], [12, 81], [14, 79]],
      [[0, 76], [2, 77], [4, 76], [6, 72], [8, 71], [10, 72], [12, 76], [14, 72]],
      [[0, 74], [2, 76], [4, 74], [6, 71], [8, 69], [12, 71], [14, 74]],
    ],
  };

  function scheduleStep() {
    const song = mode === 'boss' ? BOSS : NORMAL;
    const bar = Math.floor(step / 16) % 4, s = step % 16, t = nextT;
    const root = song.bass[bar];
    const gallop = mode === 'boss' ? s % 2 === 0 : [0, 3, 4, 8, 11, 12].includes(s);
    if (gallop) tone(mtof(root), t, 0.2, 'triangle', 0.55, musicGain, null, 600);
    for (const [ls, m] of song.lead[bar]) if (ls === s) pluck(mtof(m), t, 0.55, 0.32);
    if (s === 0 || s === 8 || (mode === 'boss' && (s === 6 || s === 14))) kick(t);
    if (s === 4 || s === 12) snare(t);
    if (s % 2 === 0) hat(t);
    nextT += 60 / song.bpm / 4; step++;
  }
  function tick() { if (!ac) return; while (nextT < ac.currentTime + 0.18) scheduleStep(); }

  return {
    init, resume, fx,
    play(m) {
      if (!ac) return;
      if (playing && mode === m) return;
      mode = m; step = 0; nextT = ac.currentTime + 0.05; playing = true;
      clearInterval(musicTimer); musicTimer = setInterval(tick, 30);
    },
    stop() { playing = false; clearInterval(musicTimer); },
    toggleMute() {
      muted = !muted; try { localStorage.setItem('cs_muted', muted ? '1' : '0'); } catch (e) {}
      if (master) master.gain.value = muted ? 0 : 0.6;
      return muted;
    },
    get muted() { return muted; },
  };
})();
