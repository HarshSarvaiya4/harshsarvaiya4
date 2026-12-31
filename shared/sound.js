// All audio is generated in the browser, so there are no audio files or licences to manage.
const Sound = (() => {
  let ctx, master, water, sea, analyser, noise, timer, step = 0, next = 0, song = null;
  let muted = false;
  try { muted = localStorage.getItem('muted') === '1'; } catch {}
  const listeners = [];
  const SONGS = {
    linux:  { bpm: 104, root: 48, scale: [0,3,5,7,10], lead: '5.7.8.7.5...3.5.7.8.a.8.7...5...', bass: '0032' },
    docker: { bpm: 118, root: 53, scale: [0,2,4,7,9],  lead: '5.57.8.a.8.7.5..3.35.7.8.7.5.3..', bass: '0312' },
    cicd:   { bpm: 132, root: 50, scale: [0,2,4,7,9],  lead: '5757a.8.7575c.a.5757a.8.c.a.8.7.', bass: '0423' },
    cloud:  { bpm: 92,  root: 55, scale: [0,2,4,7,9],  lead: 'a...8.7...5.7...8...7.5...3.5...', bass: '0243' },
    k8s:    { bpm: 124, root: 45, scale: [0,3,5,7,10], lead: '5..5..7.8..8..a.c..a..8.7.5.3.5.', bass: '0021' },
  };
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5;
    analyser = ctx.createAnalyser(); analyser.fftSize = 64;
    water = ctx.createBiquadFilter(); water.type = 'lowpass'; water.frequency.value = 20000;
    master.connect(water); water.connect(analyser); analyser.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * .05, ctx.sampleRate);
    noise.getChannelData(0).forEach((_, i, d) => d[i] = Math.random() * 2 - 1);
  }
  function tone(f, dur = .08, type = 'square', vol = .08, when = 0, to = f) {
    if (!ctx) return;
    const t = when || ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur);
  }
  function hat(t, vol) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = noise; g.gain.value = vol; s.connect(g).connect(master); s.start(t);
  }
  const note = (s, d) => s.root + 12 * Math.floor(d / 5) + s.scale[d % 5];
  function schedule() {
    const s = SONGS[song]; if (!s) return;
    const len = 60 / s.bpm / 4 * 2;
    if (next < ctx.currentTime) next = ctx.currentTime + .05;
    while (next < ctx.currentTime + .2) {
      const c = s.lead[step % 32];
      if (c !== '.') tone(hz(note(s, parseInt(c, 16)) + 12), len * 1.3, 'square', .045, next);
      if (step % 2 === 0) tone(hz(note(s, +s.bass[Math.floor(step / 8) % 4]) - 12), len * 1.6, 'triangle', .16, next);
      hat(next, step % 4 === 2 ? .05 : .015);
      next += len; step++;
    }
  }
  const tell = () => listeners.forEach(f => f({ muted, song }));
  const api = {
    get muted() { return muted; }, get song() { return song; },
    onChange(f) { listeners.push(f); f({ muted, song }); },
    hover: () => tone(660, .04, 'square', .025),
    click: () => tone(330, .09, 'square', .07, 0, 660),
    key: () => tone(180 + Math.random() * 60, .025, 'square', .04),
    ok() { if (ctx) [523, 659, 784, 1047].forEach((f, i) => tone(f, .12, 'square', .06, ctx.currentTime + i * .08)); },
    error: () => tone(200, .2, 'sawtooth', .06, 0, 90),
    horn: () => { tone(110, .8, 'sawtooth', .07); tone(138, .8, 'sawtooth', .05); },
    play(name) { init(); if (!ctx) return; clearInterval(timer); song = name; step = 0; next = 0; schedule(); timer = setInterval(schedule, 50); tell(); },
    tone,
    // 0 = above water, 1 = seabed. Everything sounds more muffled the deeper you go.
    depth(d) { if (ctx) water.frequency.setTargetAtTime(d <= 0 ? 20000 : 2600 - d * 1900, ctx.currentTime, .25); },
    waves(on) {
      if (!ctx) return;
      if (!sea) {
        const b = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = b.getChannelData(0); let v = 0;
        for (let i = 0; i < d.length; i++) { v = v * .98 + (Math.random() * 2 - 1) * .02; d[i] = v * 6 * (.55 - .45 * Math.cos(i / d.length * 2 * Math.PI)); }
        const n = ctx.createBufferSource(); n.buffer = b; n.loop = true;
        sea = ctx.createGain(); sea.gain.value = 0; n.connect(sea).connect(master); n.start();
      }
      sea.gain.setTargetAtTime(on ? .12 : 0, ctx.currentTime, .4);
    },
    stop() { clearInterval(timer); song = null; tell(); },
    setMuted(m) { muted = m; if (ctx) master.gain.value = m ? 0 : .5; try { localStorage.setItem('muted', m ? '1' : '0'); } catch {} tell(); },
    levels(n) {
      if (!analyser || !song || muted) return Array(n).fill(0);
      const d = new Uint8Array(analyser.frequencyBinCount); analyser.getByteFrequencyData(d);
      return Array.from({ length: n }, (_, i) => d[Math.floor(i * d.length * .8 / n)] / 255);
    },
  };
  // Browsers only allow audio after the visitor clicks, taps or presses a key
  ['pointerdown', 'keydown'].forEach(e => addEventListener(e, init, { capture: true }));
  document.addEventListener('mouseover', e => { const b = e.target.closest('a,button'); if (b && !b.contains(e.relatedTarget)) api.hover(); });
  document.addEventListener('click', e => { if (e.target.closest('a,button')) api.click(); });
  document.querySelectorAll('[data-mute]').forEach(b => {
    b.addEventListener('click', () => api.setMuted(!muted));
    api.onChange(() => b.textContent = muted ? 'Sound: off' : 'Sound: on');
  });
  document.querySelectorAll('[data-music]').forEach(b => {
    b.addEventListener('click', () => song ? api.stop() : api.play(b.dataset.music));
    api.onChange(() => b.textContent = song ? 'Stop music' : 'Play music');
  });
  return api;
})();
