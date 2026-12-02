/*
 * AudioManager — Web Audio API sound engine for MEGA ARCADE.
 *
 * Every effect is synthesised on the fly (no assets). The architecture is ready for
 * real files: call  ArcadeAudio.registerFile('explosion', 'assets/sfx/explosion.mp3')
 * and that name will be decoded lazily and played from the file instead of the synth.
 *
 * Usage from a game:   ArcadeAudio.play('shoot');
 *   ArcadeAudio.music('menu'|'tanks'|'action'|'chill'|'horror'|'tactics'|null)  background music (synth sequencer)
 *   ArcadeAudio.heartbeat(bpm)   0 = stop; call every frame with a new bpm to speed it up
 * play() also fires the matching haptic (ArcadeHaptic.forSound) so every game gets vibration for free.
 */
(function () {
  'use strict';

  var MUTE_KEY = 'arcade.muted';

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

  function AudioManager() {
    this.ctx = null;
    this.master = null;
    this.muted = lsGet(MUTE_KEY) === '1';
    this.volume = 0.5;
    this.files = {};      // name -> url (optional real assets)
    this.buffers = {};    // name -> decoded AudioBuffer
    this.loading = {};
    this.lastPlayed = {};
    this.listeners = [];
    this._noiseBuf = null;
    this.musicBus = null;
    this.cur = null;          // current music track object
    this.wantTrack = null;    // track requested before the context was unlocked
    this.hb = { bpm: 0, timer: 0 };
    this._bindUnlock();
  }

  /* ---------- lifecycle ---------- */
  AudioManager.prototype._bindUnlock = function () {
    var self = this;
    var handler = function () { self.unlock(); };
    ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (t) {
      document.addEventListener(t, handler, { capture: true, passive: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (!self.ctx) return;
      try {
        if (document.hidden) self.ctx.suspend(); else if (!self.muted) self.ctx.resume();
      } catch (e) { /* ignore */ }
    });
  };

  AudioManager.prototype.unlock = function () {
    if (!this.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(this.ctx.destination);
        this._buildMusicBus();
      } catch (e) { this.ctx = null; return; }
    }
    if (this.ctx.state === 'suspended' && !document.hidden) {
      try { this.ctx.resume(); } catch (e) { /* ignore */ }
    }
    if (this.wantTrack && !this.cur) { var w = this.wantTrack; this.music(w); }
  };

  /* ---------- mute ---------- */
  AudioManager.prototype.isMuted = function () { return this.muted; };
  AudioManager.prototype.setMuted = function (m) {
    this.muted = !!m;
    lsSet(MUTE_KEY, this.muted ? '1' : '0');
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    for (var i = 0; i < this.listeners.length; i++) {
      try { this.listeners[i](this.muted); } catch (e) { /* ignore */ }
    }
  };
  AudioManager.prototype.toggle = function () { this.setMuted(!this.muted); return this.muted; };
  AudioManager.prototype.onChange = function (fn) { this.listeners.push(fn); };

  /* ---------- real files (future) ---------- */
  AudioManager.prototype.registerFile = function (name, url) {
    this.files[name] = url;
    delete this.buffers[name];
  };

  AudioManager.prototype._loadFile = function (name) {
    var self = this;
    if (this.loading[name] || !this.ctx) return;
    this.loading[name] = true;
    fetch(this.files[name])
      .then(function (r) { return r.arrayBuffer(); })
      .then(function (ab) {
        return new Promise(function (res, rej) { self.ctx.decodeAudioData(ab, res, rej); });
      })
      .then(function (buf) { self.buffers[name] = buf; })
      .catch(function () { delete self.files[name]; }); // fall back to the synth
  };

  AudioManager.prototype._playBuffer = function (buf, vol) {
    var src = this.ctx.createBufferSource();
    var g = this.ctx.createGain();
    g.gain.value = vol == null ? 1 : vol;
    src.buffer = buf;
    src.connect(g); g.connect(this.master);
    src.start();
  };

  /* ---------- synth primitives ---------- */
  AudioManager.prototype._tone = function (o) {
    var c = this.ctx, t0 = c.currentTime + (o.delay || 0);
    var osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(o.to, 1), t0 + o.dur);
    var v = (o.vol == null ? 0.3 : o.vol);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + Math.min(0.012, o.dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + o.dur + 0.03);
  };

  AudioManager.prototype._noise = function (o) {
    var c = this.ctx, t0 = c.currentTime + (o.delay || 0);
    if (!this._noiseBuf) {
      var len = c.sampleRate, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noiseBuf = b;
    }
    var src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this._noiseBuf;
    src.loop = true;
    f.type = o.filter || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 1200, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(o.to, 20), t0 + o.dur);
    var v = (o.vol == null ? 0.3 : o.vol);
    g.gain.setValueAtTime(v, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + o.dur + 0.03);
  };

  /* ---------- recipes ---------- */
  var T = function (self, freq, dur, type, vol, to, delay) {
    self._tone({ freq: freq, dur: dur, type: type, vol: vol, to: to, delay: delay });
  };

  var RECIPES = {
    click:     function (s) { T(s, 620, 0.06, 'triangle', 0.22, 420); },
    tick:      function (s) { T(s, 900, 0.03, 'square', 0.08); },
    shoot:     function (s) { T(s, 880, 0.12, 'square', 0.14, 140); s._noise({ dur: 0.07, freq: 3000, to: 800, vol: 0.12, filter: 'highpass' }); },
    explosion: function (s) { s._noise({ dur: 0.5, freq: 1800, to: 60, vol: 0.5 }); T(s, 130, 0.4, 'sawtooth', 0.28, 35); },
    hit:       function (s) { T(s, 200, 0.14, 'sawtooth', 0.28, 70); s._noise({ dur: 0.1, freq: 900, to: 200, vol: 0.25 }); },
    jump:      function (s) { T(s, 330, 0.16, 'square', 0.16, 760); },
    coin:      function (s) { T(s, 988, 0.07, 'square', 0.14); T(s, 1319, 0.16, 'square', 0.14, null, 0.07); },
    eat:       function (s) { T(s, 520, 0.08, 'sine', 0.28, 880); },
    poison:    function (s) { T(s, 300, 0.3, 'sawtooth', 0.2, 80); },
    flip:      function (s) { T(s, 480, 0.07, 'triangle', 0.2, 720); },
    match:     function (s) { T(s, 659, 0.1, 'triangle', 0.25); T(s, 880, 0.16, 'triangle', 0.25, null, 0.09); },
    error:     function (s) { T(s, 180, 0.18, 'square', 0.14, 120); },
    drop:      function (s) { T(s, 160, 0.12, 'sine', 0.4, 70); s._noise({ dur: 0.06, freq: 700, vol: 0.15 }); },
    perfect:   function (s) { T(s, 784, 0.1, 'triangle', 0.25); T(s, 1047, 0.1, 'triangle', 0.25, null, 0.08); T(s, 1568, 0.22, 'triangle', 0.25, null, 0.16); },
    swoosh:    function (s) { s._noise({ dur: 0.18, freq: 400, to: 3500, vol: 0.18, filter: 'bandpass' }); },
    merge:     function (s) { T(s, 440, 0.09, 'sine', 0.3, 660); },
    flap:      function (s) { T(s, 420, 0.09, 'triangle', 0.2, 620); },
    powerup:   function (s) { [523, 659, 784, 1047].forEach(function (f, i) { T(s, f, 0.12, 'square', 0.14, null, i * 0.07); }); },
    win:       function (s) { [523, 659, 784, 1047, 1319].forEach(function (f, i) { T(s, f, 0.18, 'triangle', 0.25, null, i * 0.1); }); },
    lose:      function (s) { [392, 330, 262, 196].forEach(function (f, i) { T(s, f, 0.26, 'sawtooth', 0.18, null, i * 0.15); }); },
    achievement: function (s) { T(s, 784, 0.12, 'triangle', 0.25); T(s, 988, 0.12, 'triangle', 0.25, null, 0.1); T(s, 1319, 0.3, 'triangle', 0.25, null, 0.2); }
  };

  AudioManager.prototype.play = function (name, vol) {
    try { if (window.ArcadeHaptic) window.ArcadeHaptic.forSound(name); } catch (e) { /* ignore */ }
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state === 'suspended') return;
    var now = performance.now();
    if (this.lastPlayed[name] && now - this.lastPlayed[name] < 35) return; // anti-spam
    this.lastPlayed[name] = now;
    try {
      if (this.files[name]) {
        if (this.buffers[name]) { this._playBuffer(this.buffers[name], vol); return; }
        this._loadFile(name);
      }
      var r = RECIPES[name];
      if (r) r(this);
    } catch (e) { /* audio must never break a game */ }
  };


  /* =====================================================================
   *  BACKGROUND MUSIC — a tiny step sequencer (look-ahead scheduling)
   * ===================================================================== */
  function mf(n) { return 440 * Math.pow(2, (n - 69) / 12); }

  AudioManager.prototype._buildMusicBus = function () {
    var c = this.ctx;
    var bus = c.createGain(); bus.gain.value = 0.55;
    var dly = c.createDelay(1.0); dly.delayTime.value = 0.32;
    var fb = c.createGain(); fb.gain.value = 0.34;
    var wet = c.createGain(); wet.gain.value = 0.28;
    var tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 3200;
    dly.connect(tone); tone.connect(fb); fb.connect(dly); tone.connect(wet);
    wet.connect(bus); bus.connect(this.master);
    this.musicBus = { out: bus, send: dly, delay: dly };
  };

  // one note on the music bus at absolute time o.t
  AudioManager.prototype._mnote = function (dest, o) {
    var c = this.ctx, t0 = o.t, dur = o.dur;
    var osc = c.createOscillator(), g = c.createGain(), last = g;
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(o.to, 1), t0 + dur);
    if (o.detune) osc.detune.value = o.detune;
    var v = o.vol == null ? 0.1 : o.vol, a = o.attack == null ? 0.01 : o.attack;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(v, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    if (o.lp) {
      var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp;
      g.connect(f); last = f;
    }
    last.connect(dest.out);
    if (o.echo) { var s = c.createGain(); s.gain.value = o.echo; last.connect(s); s.connect(dest.send); }
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  };

  AudioManager.prototype._mnoise = function (dest, o) {
    var c = this.ctx;
    if (!this._noiseBuf) {
      var len = c.sampleRate, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noiseBuf = b;
    }
    var src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this._noiseBuf; src.loop = true;
    f.type = o.filter || 'highpass';
    f.frequency.setValueAtTime(o.freq || 6000, o.t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(o.to, 20), o.t + o.dur);
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.linearRampToValueAtTime(o.vol == null ? 0.05 : o.vol, o.t + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
    src.connect(f); f.connect(g); g.connect(dest.out);
    src.start(o.t); src.stop(o.t + o.dur + 0.05);
  };

  // percussion helpers
  function kick(m, d, t, v) { m._mnote(d, { t: t, freq: 150, to: 42, dur: 0.18, type: 'sine', vol: v == null ? 0.42 : v, attack: 0.002 }); }
  function snare(m, d, t, v) { m._mnoise(d, { t: t, dur: 0.14, freq: 1800, filter: 'bandpass', vol: v == null ? 0.16 : v }); m._mnote(d, { t: t, freq: 220, to: 120, dur: 0.08, type: 'triangle', vol: 0.12, attack: 0.002 }); }
  function hat(m, d, t, v) { m._mnoise(d, { t: t, dur: 0.045, freq: 7500, filter: 'highpass', vol: v == null ? 0.05 : v }); }

  /*
   * Track = { bpm, bars: number of bars in the loop, step(m, dest, t, s, bar, spb) }
   *   s   = 16th-note index inside the bar (0..15)
   *   bar = bar index inside the loop
   *   spb = seconds per 16th note
   */
  var TRACKS = {
    // calm, cool synthwave: Am - F - C - G, airy pad + echoing arpeggio
    menu: {
      bpm: 92, bars: 4, gain: 0.8,
      step: function (m, d, t, s, bar, q) {
        var ch = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]][bar];
        var root = [45, 41, 36, 43][bar];
        if (s === 0) ch.forEach(function (n, i) { m._mnote(d, { t: t, freq: mf(n + 12), dur: q * 15, type: 'triangle', vol: 0.05, attack: 0.5, lp: 1800, detune: i * 4 - 4, echo: 0.2 }); });
        if (s === 0 || s === 6 || s === 10) m._mnote(d, { t: t, freq: mf(root), dur: q * 5, type: 'sine', vol: 0.22, attack: 0.02 });
        if (s % 2 === 0) {
          var seq = [0, 1, 2, 1, 2, 1, 0, 1][(s / 2) | 0];
          m._mnote(d, { t: t, freq: mf(ch[seq] + 24), dur: q * 3, type: 'sine', vol: 0.07, attack: 0.008, echo: 0.55 });
        }
        if (s === 0 || s === 8) kick(m, d, t, 0.3);
        if (s === 4 || s === 12) hat(m, d, t, 0.025);
      }
    },
    // driving, upbeat: Em - C - G - D, four-on-floor, saw bass, square lead
    tanks: {
      bpm: 132, bars: 4, gain: 0.8,
      step: function (m, d, t, s, bar, q) {
        var roots = [40, 36, 43, 38][bar];
        var ch = [[64, 67, 71], [60, 64, 67], [67, 71, 74], [62, 66, 69]][bar];
        if (s % 2 === 0) m._mnote(d, { t: t, freq: mf(roots + (s % 8 === 6 ? 12 : 0)), dur: q * 1.8, type: 'sawtooth', vol: 0.11, lp: 700, attack: 0.004 });
        if (s % 4 === 0) kick(m, d, t, 0.4);
        if (s === 4 || s === 12) snare(m, d, t, 0.15);
        if (s % 2 === 1) hat(m, d, t, 0.045);
        var lead = [0, -1, 1, -1, 2, -1, 1, -1, 0, -1, 2, 1, 0, -1, 1, 2][s];
        if (lead >= 0) m._mnote(d, { t: t, freq: mf(ch[lead] + 12), dur: q * 1.5, type: 'square', vol: 0.05, lp: 3000, attack: 0.004, echo: 0.3 });
        if (s === 0) ch.forEach(function (n) { m._mnote(d, { t: t, freq: mf(n), dur: q * 3.5, type: 'triangle', vol: 0.045, attack: 0.01 }); });
      }
    },
    // generic arcade action: Cm - Ab - Bb - G
    action: {
      bpm: 118, bars: 4, gain: 0.75,
      step: function (m, d, t, s, bar, q) {
        var roots = [36, 32, 34, 31][bar];
        var ch = [[60, 63, 67], [56, 60, 63], [58, 62, 65], [55, 59, 62]][bar];
        if (s % 2 === 0) m._mnote(d, { t: t, freq: mf(roots), dur: q * 1.8, type: 'triangle', vol: 0.2, attack: 0.004 });
        if (s === 0 || s === 6 || s === 8 || s === 14) kick(m, d, t, 0.34);
        if (s === 4 || s === 12) snare(m, d, t, 0.12);
        if (s % 2 === 0) hat(m, d, t, 0.03);
        var a = [0, 2, 1, 2][s % 4];
        if (s % 2 === 0) m._mnote(d, { t: t, freq: mf(ch[a] + 12), dur: q * 1.6, type: 'square', vol: 0.04, lp: 2600, echo: 0.35 });
        if (s === 0) ch.forEach(function (n) { m._mnote(d, { t: t, freq: mf(n), dur: q * 7, type: 'triangle', vol: 0.035, attack: 0.1 }); });
      }
    },
    // relaxing lo-fi: Cmaj7 - Am7 - Fmaj7 - G6, soft pad and pluck
    chill: {
      bpm: 68, bars: 4, gain: 0.85,
      step: function (m, d, t, s, bar, q) {
        var ch = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 64]][bar];
        var root = [36, 33, 29, 31][bar];
        if (s === 0) ch.forEach(function (n, i) { m._mnote(d, { t: t, freq: mf(n), dur: q * 15.5, type: 'sine', vol: 0.06, attack: 0.9, detune: i * 3 - 4, echo: 0.25 }); });
        if (s === 0 || s === 10) m._mnote(d, { t: t, freq: mf(root + 12), dur: q * 4, type: 'sine', vol: 0.2, attack: 0.02 });
        if (s === 0 || s === 8) kick(m, d, t, 0.2);
        if (s === 4 || s === 12) hat(m, d, t, 0.02);
        var pent = [72, 74, 76, 79, 81, 84];
        if ((s === 2 || s === 5 || s === 7 || s === 11 || s === 14) && Math.random() < 0.62) {
          m._mnote(d, { t: t, freq: mf(pent[(Math.random() * pent.length) | 0]), dur: q * 5, type: 'sine', vol: 0.065, attack: 0.006, echo: 0.6 });
        }
      }
    },
    // oppressive: dissonant drone, rare high pings, noise swells
    horror: {
      bpm: 52, bars: 4, gain: 0.9,
      step: function (m, d, t, s, bar, q) {
        var base = [33, 33, 32, 34][bar];
        if (s === 0) {
          m._mnote(d, { t: t, freq: mf(base), dur: q * 16.5, type: 'sawtooth', vol: 0.12, attack: 1.4, lp: 260 });
          m._mnote(d, { t: t, freq: mf(base + 6) * 1.012, dur: q * 16.5, type: 'sawtooth', vol: 0.07, attack: 2.2, lp: 320 });
          m._mnote(d, { t: t, freq: mf(base - 12), dur: q * 16, type: 'sine', vol: 0.24, attack: 0.8 });
        }
        if (s === 8 && bar % 2 === 1) m._mnoise(d, { t: t, dur: q * 8, freq: 300, to: 1400, filter: 'bandpass', vol: 0.06, attack: q * 4 });
        if ((s === 3 || s === 10) && Math.random() < 0.4) {
          var pn = [93, 94, 90, 97][(Math.random() * 4) | 0];
          m._mnote(d, { t: t, freq: mf(pn), dur: q * 5, type: 'sine', vol: 0.035, attack: 0.02, echo: 0.9 });
        }
        if (s === 0 && bar === 2) m._mnote(d, { t: t + q * 2, freq: 70, to: 38, dur: 0.9, type: 'sine', vol: 0.32, attack: 0.01 });
      }
    },
    // tactics: thoughtful minor arps  Dm - Bb - F - C
    tactics: {
      bpm: 86, bars: 4, gain: 0.85,
      step: function (m, d, t, s, bar, q) {
        var ch = [[62, 65, 69], [58, 62, 65], [60, 65, 69], [60, 64, 67]][bar];
        var root = [38, 34, 41, 36][bar];
        if (s === 0) ch.forEach(function (n, i) { m._mnote(d, { t: t, freq: mf(n), dur: q * 15, type: 'triangle', vol: 0.045, attack: 0.6, lp: 1600, detune: i * 3 - 3, echo: 0.2 }); });
        if (s === 0 || s === 7 || s === 10) m._mnote(d, { t: t, freq: mf(root), dur: q * 4, type: 'triangle', vol: 0.2, lp: 500 });
        if (s % 2 === 0) m._mnote(d, { t: t, freq: mf(ch[[0, 1, 2, 1, 2, 1, 0, 2][(s / 2) | 0]] + 12), dur: q * 3, type: 'square', vol: 0.03, lp: 2200, echo: 0.5 });
        if (s === 0 || s === 8) kick(m, d, t, 0.26);
        if (s === 12) snare(m, d, t, 0.08);
        if (s % 4 === 2) hat(m, d, t, 0.025);
      }
    }
  };

  AudioManager.prototype.music = function (name) {
    this.wantTrack = name || null;
    if (!name) { this._stopTrack(this.cur, 0.5); this.cur = null; return; }
    if (!this.ctx) { this.unlock(); if (!this.ctx) return; }
    if (this.cur && this.cur.name === name) return;
    var def = TRACKS[name];
    if (!def) return;
    this._stopTrack(this.cur, 0.7);
    var c = this.ctx, g = c.createGain();
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.linearRampToValueAtTime(def.gain || 0.8, c.currentTime + 1.2);
    g.connect(this.musicBus.out);
    var tr = { name: name, def: def, out: g, send: this.musicBus.send, step: 0, bar: 0, next: c.currentTime + 0.08, timer: 0 };
    var self = this;
    tr.timer = setInterval(function () { self._tick(tr); }, 45);
    this.cur = tr;
  };

  AudioManager.prototype._tick = function (tr) {
    var c = this.ctx;
    if (!c || tr.dead) return;
    var q = 60 / tr.def.bpm / 4;
    if (tr.next < c.currentTime - 0.5) tr.next = c.currentTime + 0.05; // tab was in the background
    var guard = 0;
    while (tr.next < c.currentTime + 0.22 && guard++ < 16) {
      try { tr.def.step(this, tr, tr.next, tr.step, tr.bar, q); } catch (e) { /* never break */ }
      tr.next += q;
      tr.step++;
      if (tr.step >= 16) { tr.step = 0; tr.bar = (tr.bar + 1) % tr.def.bars; }
    }
  };

  AudioManager.prototype._stopTrack = function (tr, fade) {
    if (!tr) return;
    tr.dead = true;
    clearInterval(tr.timer);
    var c = this.ctx;
    try {
      tr.out.gain.cancelScheduledValues(c.currentTime);
      tr.out.gain.setValueAtTime(Math.max(tr.out.gain.value, 0.0001), c.currentTime);
      tr.out.gain.linearRampToValueAtTime(0.0001, c.currentTime + fade);
      setTimeout(function () { try { tr.out.disconnect(); } catch (e) { /* ignore */ } }, fade * 1000 + 3500);
    } catch (e) { /* ignore */ }
  };

  AudioManager.prototype.musicName = function () { return this.cur ? this.cur.name : null; };

  /* =====================================================================
   *  HEARTBEAT (Basement Escape) — pass the bpm each frame, 0 to stop
   * ===================================================================== */
  AudioManager.prototype.heartbeat = function (bpm) {
    var h = this.hb, self = this;
    h.bpm = bpm > 0 ? Math.max(40, Math.min(190, bpm)) : 0;
    if (!h.bpm) { if (h.timer) { clearTimeout(h.timer); h.timer = 0; } return; }
    if (h.timer) return;
    var beat = function () {
      h.timer = 0;
      if (!h.bpm) return;
      self._beat(h.bpm);
      h.timer = setTimeout(beat, 60000 / h.bpm);
    };
    beat();
  };

  AudioManager.prototype._beat = function (bpm) {
    if (this.muted || !this.ctx || this.ctx.state === 'suspended') return;
    try {
      var t = this.ctx.currentTime, k = Math.min(1, Math.max(0, (bpm - 55) / 120));
      var v = 0.38 + 0.4 * k;
      this._tone({ freq: 78, to: 38, dur: 0.16, type: 'sine', vol: v });
      this._tone({ freq: 64, to: 34, dur: 0.18, type: 'sine', vol: v * 0.78, delay: 0.15 - k * 0.04 });
      if (window.ArcadeHaptic && k > 0.45) window.ArcadeHaptic.impact('soft');
      void t;
    } catch (e) { /* ignore */ }
  };

  AudioManager.prototype.has = function (name) { return !!RECIPES[name] || !!this.files[name]; };

  window.AudioManager = AudioManager;
  window.ArcadeAudio = new AudioManager();
})();
