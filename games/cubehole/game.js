(function () {
  'use strict';

  var ID = 'cubehole';
  var KEY = 'arcade.cubehole.best';
  var TAU = Math.PI * 2;
  var HUD = 60;

  var host = null, wrap = null, canvas = null, ctx = null;
  var elScore, elLevel, elTime, elBar, hint, overlay, ovScore, ovBest;
  var raf = 0, last = 0, paused = false, ro = null;
  var W = 0, H = 0, dpr = 1, S = 28;
  var best = 0;
  var g = null;
  var cleanups = [];
  var ptr = { id: null, x: 0, y: 0 };

  /* ---------- utils ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function readBest() {
    try { var v = parseInt(localStorage.getItem(KEY), 10); return isNaN(v) ? 0 : v; } catch (e) { return 0; }
  }
  function saveBest(v) {
    try { localStorage.setItem(KEY, String(v)); } catch (e) { /* ignore */ }
  }
  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    cleanups.push(function () { target.removeEventListener(type, fn, opts); });
  }
  function rectDist(px, py, r) {
    var dx = Math.max(r.x - px, 0, px - (r.x + r.w));
    var dy = Math.max(r.y - py, 0, py - (r.y + r.h));
    return Math.sqrt(dx * dx + dy * dy);
  }
  function rectsOverlap(a, b, m) {
    return a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
  }

  /* ---------- level ---------- */
  function reset() {
    g = {
      score: 0, level: 1, time: 25, over: false, flash: 0, shots: 0,
      cube: { x: W / 2, y: H * 0.74, vx: 0, vy: 0, rot: 0, state: 0, t: 0, sx: 0, sy: 0 },
      hole: null, walls: []
    };
    genLevel();
    overlay.hidden = true;
    hint.hidden = false;
    updateHud();
  }

  function genLevel() {
    var c = g.cube, i, tries;
    var R = S * 0.85;
    var minD = Math.min(W, H) * 0.42;
    var hx = W / 2, hy = H / 2;
    tries = 0;
    do {
      hx = rnd(S * 1.6, W - S * 1.6);
      hy = rnd(HUD + S * 1.6, H - S * 1.6);
      tries++;
    } while (Math.hypot(hx - c.x, hy - c.y) < minD && tries < 80);
    g.hole = { x: hx, y: hy, r: R };

    g.walls = [];
    var count = Math.min(Math.floor((g.level - 1) / 1.5), 7);
    for (i = 0; i < count; i++) {
      for (tries = 0; tries < 50; tries++) {
        var w = rnd(S * 1.8, S * 3.8), h = rnd(S * 0.55, S * 0.95);
        if (Math.random() < 0.5) { var tmp = w; w = h; h = tmp; }
        var r = {
          x: rnd(S * 0.8, W - S * 0.8 - w),
          y: rnd(HUD + S * 0.8, H - S * 0.8 - h),
          w: w, h: h
        };
        if (rectDist(c.x, c.y, r) < S * 2.2) continue;
        if (rectDist(hx, hy, r) < R + S * 1.3) continue;
        var bad = false;
        for (var k = 0; k < g.walls.length; k++) {
          if (rectsOverlap(r, g.walls[k], S * 0.9)) { bad = true; break; }
        }
        if (bad) continue;
        g.walls.push(r);
        break;
      }
    }
  }

  function completeLevel() {
    var c = g.cube;
    g.score++;
    g.level++;
    g.time = Math.min(g.time + 6, 30);
    g.flash = 0.9;
    if (g.score > best) { best = g.score; saveBest(best); }
    c.state = 2; c.t = 0; c.vx = 0; c.vy = 0;
    genLevel();
    updateHud();
  }

  function die() {
    g.over = true;
    if (g.score > best) { best = g.score; saveBest(best); }
    ovScore.textContent = 'Уровней: ' + g.score;
    ovBest.textContent = 'Рекорд: ' + best;
    overlay.hidden = false;
  }

  /* ---------- physics ---------- */
  function physics(dt) {
    var c = g.cube;
    var r = S * 0.45;
    var sp = Math.sqrt(c.vx * c.vx + c.vy * c.vy);
    var n = clamp(Math.ceil(sp * dt / (S * 0.25)), 1, 12);
    var h = dt / n;
    var E = 0.72;

    for (var s = 0; s < n; s++) {
      c.x += c.vx * h;
      c.y += c.vy * h;

      // arena
      if (c.x < r) { c.x = r; c.vx = Math.abs(c.vx) * E; }
      else if (c.x > W - r) { c.x = W - r; c.vx = -Math.abs(c.vx) * E; }
      if (c.y < HUD + r) { c.y = HUD + r; c.vy = Math.abs(c.vy) * E; }
      else if (c.y > H - r) { c.y = H - r; c.vy = -Math.abs(c.vy) * E; }

      // walls
      for (var i = 0; i < g.walls.length; i++) {
        var w = g.walls[i];
        var qx = clamp(c.x, w.x, w.x + w.w), qy = clamp(c.y, w.y, w.y + w.h);
        var dx = c.x - qx, dy = c.y - qy;
        var d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        var nx, ny, pen;
        if (d2 > 1e-6) {
          var d = Math.sqrt(d2);
          nx = dx / d; ny = dy / d; pen = r - d;
        } else {
          var dl = c.x - w.x, dr = w.x + w.w - c.x, dtp = c.y - w.y, db = w.y + w.h - c.y;
          var m = Math.min(dl, dr, dtp, db);
          if (m === dl) { nx = -1; ny = 0; }
          else if (m === dr) { nx = 1; ny = 0; }
          else if (m === dtp) { nx = 0; ny = -1; }
          else { nx = 0; ny = 1; }
          pen = r + m;
        }
        c.x += nx * pen; c.y += ny * pen;
        var vn = c.vx * nx + c.vy * ny;
        if (vn < 0) { c.vx -= (1 + E) * vn * nx; c.vy -= (1 + E) * vn * ny; }
      }

      // hole
      if (c.state === 0 && !g.over) {
        var hx = g.hole.x - c.x, hy = g.hole.y - c.y;
        var hd = Math.sqrt(hx * hx + hy * hy);
        var reach = g.hole.r * 1.6;
        if (hd < reach && hd > 0.001) {
          var pull = (1 - hd / reach) * S * 26 * h;
          c.vx += hx / hd * pull; c.vy += hy / hd * pull;
        }
        var spd = Math.sqrt(c.vx * c.vx + c.vy * c.vy);
        if (hd < g.hole.r * 0.55 && spd < S * 13) {
          c.state = 1; c.t = 0; c.sx = c.x; c.sy = c.y; c.vx = 0; c.vy = 0;
          return;
        }
      }
    }

    var f = Math.exp(-1.9 * dt);
    c.vx *= f; c.vy *= f;
    if (c.vx * c.vx + c.vy * c.vy < (S * 0.15) * (S * 0.15)) { c.vx = 0; c.vy = 0; }
    c.rot += (c.vx + c.vy) * 0.0035 * dt * 10;
  }

  function update(dt) {
    var c = g.cube;
    if (g.flash > 0) g.flash -= dt;

    if (!g.over && c.state !== 1) {
      g.time -= dt;
      if (g.time <= 0) { g.time = 0; die(); }
    }
    if (c.state === 1) {
      c.t += dt / 0.4;
      var k = Math.min(c.t, 1);
      c.x = c.sx + (g.hole.x - c.sx) * k;
      c.y = c.sy + (g.hole.y - c.sy) * k;
      if (c.t >= 1) completeLevel();
    } else {
      if (c.state === 2) {
        c.t += dt / 0.35;
        if (c.t >= 1) { c.state = 0; c.t = 0; }
      }
      physics(dt);
    }
    updateTime();
  }

  /* ---------- draw ---------- */
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw() {
    var i;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1516';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(94, 234, 212, 0.07)';
    var gs = S * 1.5;
    for (var x = gs / 2; x < W; x += gs) {
      for (var y = HUD + gs / 2; y < H; y += gs) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    // arena frame
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, HUD, W - 2, H - HUD - 1);

    // hole
    var ho = g.hole, c = g.cube;
    var near = Math.hypot(c.x - ho.x, c.y - ho.y) < ho.r * 1.6;
    var grd = ctx.createRadialGradient(ho.x, ho.y, ho.r * 0.1, ho.x, ho.y, ho.r);
    grd.addColorStop(0, '#000000');
    grd.addColorStop(1, '#06201f');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(ho.x, ho.y, ho.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = near ? 'rgba(94, 234, 212, 0.95)' : 'rgba(94, 234, 212, 0.5)';
    ctx.lineWidth = near ? 4 : 3;
    ctx.stroke();

    // walls
    for (i = 0; i < g.walls.length; i++) {
      var w = g.walls[i];
      ctx.fillStyle = '#1e293b';
      rr(w.x, w.y + 6, w.w, w.h, 6); ctx.fill();
      ctx.fillStyle = '#475569';
      rr(w.x, w.y, w.w, w.h, 6); ctx.fill();
    }

    // cube
    var scale = 1;
    if (c.state === 1) scale = Math.max(0.02, 1 - c.t);
    else if (c.state === 2) scale = Math.min(1, c.t);
    var hh = S * 0.45 * scale;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(c.x + 3, c.y + hh * 1.25, hh * 1.05, hh * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = '#0f766e';
    rr(-hh, -hh + 6 * scale, hh * 2, hh * 2, hh * 0.3); ctx.fill();
    ctx.fillStyle = '#5eead4';
    rr(-hh, -hh, hh * 2, hh * 2, hh * 0.3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    rr(-hh * 0.65, -hh * 0.65, hh * 0.7, hh * 0.35, hh * 0.15); ctx.fill();
    ctx.restore();

    // +time popup
    if (g.flash > 0) {
      ctx.globalAlpha = clamp(g.flash / 0.5, 0, 1);
      ctx.fillStyle = '#5eead4';
      ctx.font = '900 ' + Math.round(S * 1.1) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+6 с', W / 2, HUD + S * 1.6 + (0.9 - g.flash) * 20);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------- HUD ---------- */
  var lastTimeInt = -1;
  function updateHud() {
    if (!g) return;
    elScore.textContent = '🧊 ' + g.score;
    elLevel.textContent = 'Рекорд ' + Math.max(best, g.score);
    lastTimeInt = -1;
    updateTime();
  }
  function updateTime() {
    var t = Math.ceil(g.time);
    elBar.style.transform = 'scaleX(' + clamp(g.time / 30, 0, 1).toFixed(3) + ')';
    if (t !== lastTimeInt) {
      lastTimeInt = t;
      elTime.textContent = t + ' c';
      elBar.classList.toggle('low', g.time < 8);
    }
  }

  /* ---------- input ---------- */
  function point(e) {
    var r = wrap.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function down(e) {
    if (!g || g.over || ptr.id !== null) return;
    ptr.id = e.pointerId;
    var p = point(e);
    ptr.x = p.x; ptr.y = p.y;
    try { wrap.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  }
  function up(e) {
    if (e.pointerId !== ptr.id) return;
    ptr.id = null;
    if (!g || g.over || paused || e.type === 'pointercancel') return;
    var c = g.cube;
    if (c.state === 1) return;
    var p = point(e);
    var dx = p.x - ptr.x, dy = p.y - ptr.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    var ux, uy, speed;
    if (len < 16) {
      dx = p.x - c.x; dy = p.y - c.y;
      len = Math.sqrt(dx * dx + dy * dy);
      if (len < 4) return;
      ux = dx / len; uy = dy / len;
      speed = clamp(len * 3.4, S * 7, S * 26);
    } else {
      ux = dx / len; uy = dy / len;
      speed = clamp(len * 5.5, S * 8, S * 30);
    }
    c.vx = ux * speed; c.vy = uy * speed;
    g.shots++;
    hint.hidden = true;
  }
  function onKey(e) {
    if (!g || g.over) return;
    var c = g.cube, s = S * 14, m = {
      ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
      ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0]
    }[e.code];
    if (!m || c.state === 1) return;
    c.vx = m[0] * s; c.vy = m[1] * s;
    hint.hidden = true;
    e.preventDefault();
  }

  /* ---------- sizing ---------- */
  function measure() {
    W = wrap.clientWidth || window.innerWidth;
    H = wrap.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var oldS = S;
    S = clamp(Math.min(W, H) / 14, 22, 40);
    if (g && Math.abs(oldS - S) > 0.5) {
      // geometry scale changed: regenerate the field around the cube
      var c = g.cube;
      c.x = clamp(c.x, S, W - S); c.y = clamp(c.y, HUD + S, H - S);
      genLevel();
    }
  }

  /* ---------- loop ---------- */
  function frame(t) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(Math.max((t - last) / 1000, 0), 0.05);
    last = t;
    if (!paused) update(dt);
    draw();
  }

  /* ---------- public API ---------- */
  function init(container) {
    destroy();
    host = container;
    host.innerHTML = '';
    best = readBest();

    wrap = el('div', 'ch-wrap');
    canvas = el('canvas', 'ch-canvas');
    ctx = canvas.getContext('2d');
    wrap.appendChild(canvas);

    var hud = el('div', 'ch-hud');
    elScore = el('div', 'ch-score');
    elTime = el('div', 'ch-time');
    elLevel = el('div', 'ch-best');
    hud.appendChild(elScore); hud.appendChild(elTime); hud.appendChild(elLevel);
    wrap.appendChild(hud);
    var barWrap = el('div', 'ch-barwrap');
    elBar = el('div', 'ch-bar');
    barWrap.appendChild(elBar);
    wrap.appendChild(barWrap);

    hint = el('div', 'ch-hint', 'Свайпни или тапни — куб покатится');
    wrap.appendChild(hint);

    overlay = el('div', 'ch-over');
    overlay.hidden = true;
    overlay.appendChild(el('div', 'ch-over-title', 'Время вышло'));
    ovScore = el('div', 'ch-over-score');
    ovBest = el('div', 'ch-over-best');
    var again = el('button', 'ch-again', 'Заново');
    again.type = 'button';
    overlay.appendChild(ovScore); overlay.appendChild(ovBest); overlay.appendChild(again);
    wrap.appendChild(overlay);
    host.appendChild(wrap);

    on(wrap, 'pointerdown', down);
    on(wrap, 'pointerup', up);
    on(wrap, 'pointercancel', up);
    on(again, 'pointerdown', function (e) { e.stopPropagation(); });
    on(again, 'click', restart);
    on(window, 'keydown', onKey);

    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { measure(); });
      ro.observe(wrap);
    } else {
      on(window, 'resize', measure);
    }

    measure();
    reset();
    paused = false;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function pause() {
    if (!host) return;
    paused = true;
    ptr.id = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function resume() {
    if (!host) return;
    paused = false;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function restart() {
    if (!host) return;
    ptr.id = null;
    reset();
    resume();
  }

  function destroy() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (ro) { ro.disconnect(); ro = null; }
    for (var i = 0; i < cleanups.length; i++) cleanups[i]();
    cleanups = [];
    if (host) host.innerHTML = '';
    host = wrap = canvas = ctx = null;
    g = null;
    ptr.id = null;
  }

  window.Games = window.Games || {};
  window.Games[ID] = { init: init, pause: pause, resume: resume, restart: restart, destroy: destroy };
})();