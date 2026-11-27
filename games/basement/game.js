(function () {
  'use strict';

  var ID = 'basement';
  var KEY = 'arcade.basement.best';
  var TAU = Math.PI * 2;

  var host = null, wrap = null, canvas = null, ctx = null;
  var elLevel, elBest, hint, banner, joyBase, joyKnob, overlay, ovScore, ovBest;
  var raf = 0, last = 0, paused = false, ro = null;
  var W = 0, H = 0, dpr = 1, T = 56;
  var best = 0;
  var g = null;
  var keys = {};
  var joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
  var cleanups = [];
  var JOY_R = 48;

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

  /* ---------- maze ---------- */
  function genMaze(level) {
    var cw = Math.min(4 + level, 12), ch = Math.min(5 + level, 14);
    var TW = cw * 2 + 1, TH = ch * 2 + 1;
    var map = new Uint8Array(TW * TH);
    map.fill(1);
    var seen = new Uint8Array(cw * ch);
    var stack = [[0, 0]];
    seen[0] = 1;
    map[1 * TW + 1] = 0;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (stack.length) {
      var cur = stack[stack.length - 1];
      var opts = [];
      for (var i = 0; i < 4; i++) {
        var nx = cur[0] + dirs[i][0], ny = cur[1] + dirs[i][1];
        if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && !seen[ny * cw + nx]) opts.push(dirs[i]);
      }
      if (!opts.length) { stack.pop(); continue; }
      var d = opts[Math.floor(Math.random() * opts.length)];
      var cx = cur[0] + d[0], cy = cur[1] + d[1];
      seen[cy * cw + cx] = 1;
      map[(cur[1] * 2 + 1 + d[1]) * TW + (cur[0] * 2 + 1 + d[0])] = 0;
      map[(cy * 2 + 1) * TW + (cx * 2 + 1)] = 0;
      stack.push([cx, cy]);
    }
    // add loops so the shadows cannot trap you in dead ends only
    var loops = Math.floor(cw * ch / 6);
    for (var k = 0; k < loops * 4 && loops > 0; k++) {
      var x = 1 + Math.floor(Math.random() * (TW - 2));
      var y = 1 + Math.floor(Math.random() * (TH - 2));
      if (((x & 1) + (y & 1)) !== 1 || map[y * TW + x] !== 1) continue;
      var open = ((x & 1) === 0)
        ? (map[y * TW + x - 1] === 0 && map[y * TW + x + 1] === 0)
        : (map[(y - 1) * TW + x] === 0 && map[(y + 1) * TW + x] === 0);
      if (open) { map[y * TW + x] = 0; loops--; }
    }
    return { map: map, TW: TW, TH: TH };
  }

  function bfsDist(map, TW, TH, sx, sy) {
    var dist = new Int16Array(TW * TH);
    dist.fill(-1);
    var q = [sy * TW + sx];
    dist[q[0]] = 0;
    for (var h = 0; h < q.length; h++) {
      var p = q[h], px = p % TW, py = (p - px) / TW;
      var nb = [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]];
      for (var i = 0; i < 4; i++) {
        var nx = nb[i][0], ny = nb[i][1];
        if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue;
        var ni = ny * TW + nx;
        if (map[ni] === 1 || dist[ni] !== -1) continue;
        dist[ni] = dist[p] + 1;
        q.push(ni);
      }
    }
    return dist;
  }

  // First step of the shortest path from (sx,sy) towards (gx,gy), or null.
  function pathStep(sx, sy, gx, gy) {
    var map = g.map, TW = g.TW, TH = g.TH;
    var from = new Int16Array(TW * TH);
    from.fill(-2);
    var s = sy * TW + sx, goal = gy * TW + gx;
    from[s] = -1;
    var q = [s];
    for (var h = 0; h < q.length; h++) {
      var p = q[h];
      if (p === goal) break;
      var px = p % TW, py = (p - px) / TW;
      var nb = [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]];
      for (var i = 0; i < 4; i++) {
        var nx = nb[i][0], ny = nb[i][1];
        if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue;
        var ni = ny * TW + nx;
        if (map[ni] === 1 || from[ni] !== -2) continue;
        from[ni] = p;
        q.push(ni);
      }
    }
    if (from[goal] === -2 || goal === s) return null;
    var cur = goal;
    while (from[cur] !== s) cur = from[cur];
    return { x: cur % TW, y: (cur - (cur % TW)) / TW };
  }

  /* ---------- level ---------- */
  function startLevel(level) {
    var m = genMaze(level);
    g.level = level;
    g.map = m.map; g.TW = m.TW; g.TH = m.TH;
    g.p.x = 1.5 * T; g.p.y = 1.5 * T;
    g.exit = { x: m.TW - 2, y: m.TH - 2 };
    g.grace = 1.4;
    g.bannerT = 1.6;
    g.enemies = [];

    var dist = bfsDist(g.map, g.TW, g.TH, 1, 1);
    var cand = [], i;
    for (i = 0; i < dist.length; i++) {
      if (dist[i] >= 9 && i !== g.exit.y * g.TW + g.exit.x) cand.push(i);
    }
    if (!cand.length) {
      for (i = 0; i < dist.length; i++) if (dist[i] >= 4) cand.push(i);
    }
    var count = Math.min(1 + Math.floor((level - 1) / 2), 6);
    for (i = 0; i < count && cand.length; i++) {
      var idx = cand.splice(Math.floor(Math.random() * cand.length), 1)[0];
      var tx = idx % g.TW, ty = (idx - tx) / g.TW;
      var e = { x: (tx + 0.5) * T, y: (ty + 0.5) * T, tx: tx, ty: ty, nx: tx, ny: ty, px: -1, py: -1, chase: false, face: 0, ph: rnd(0, TAU) };
      g.enemies.push(e);
      chooseNext(e);
    }

    if (level > best) { best = level; saveBest(best); }
    banner.textContent = 'Уровень ' + level;
    banner.hidden = false;
    updateHud();
  }

  function reset() {
    g = {
      level: 1, map: null, TW: 0, TH: 0, exit: null, enemies: [], over: false,
      p: { x: 0, y: 0, r: T * 0.28 }, cam: { x: 0, y: 0 },
      grace: 0, bannerT: 0, t: 0, hintT: 5
    };
    startLevel(1);
    camSnap();
    overlay.hidden = true;
    hint.hidden = false;
  }

  function die() {
    g.over = true;
    joy.id = null; joy.x = 0; joy.y = 0;
    joyBase.classList.remove('active');
    ovScore.textContent = 'Ты дошёл до уровня ' + g.level;
    ovBest.textContent = 'Рекорд: уровень ' + best;
    overlay.hidden = false;
  }

  /* ---------- enemies ---------- */
  function openNeighbors(tx, ty) {
    var res = [], nb = [[tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]];
    for (var i = 0; i < 4; i++) {
      var x = nb[i][0], y = nb[i][1];
      if (x >= 0 && y >= 0 && x < g.TW && y < g.TH && g.map[y * g.TW + x] === 0) res.push(nb[i]);
    }
    return res;
  }

  function chooseNext(e) {
    var p = g.p;
    var ptx = Math.floor(p.x / T), pty = Math.floor(p.y / T);
    var d = Math.hypot(p.x - e.x, p.y - e.y);
    e.chase = d < (e.chase ? T * 9 : T * 7);
    var next = null;
    if (e.chase && (ptx !== e.tx || pty !== e.ty)) next = pathStep(e.tx, e.ty, ptx, pty);
    if (!next) {
      var nb = openNeighbors(e.tx, e.ty), opts = [];
      for (var i = 0; i < nb.length; i++) {
        if (nb[i][0] !== e.px || nb[i][1] !== e.py) opts.push(nb[i]);
      }
      if (!opts.length) opts = nb;
      if (!opts.length) { e.nx = e.tx; e.ny = e.ty; return; }
      var pick = opts[Math.floor(Math.random() * opts.length)];
      next = { x: pick[0], y: pick[1] };
    }
    e.px = e.tx; e.py = e.ty;
    e.nx = next.x; e.ny = next.y;
  }

  function updateEnemies(dt) {
    var p = g.p, lv = g.level;
    for (var i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      e.ph += dt * 3;
      if (g.grace > 0) continue;
      var spd = e.chase ? Math.min(T * 2.5, T * (1.5 + lv * 0.08)) : T * 0.95;
      var ptx = Math.floor(p.x / T), pty = Math.floor(p.y / T);
      var tx, ty;
      if (e.chase && e.tx === ptx && e.ty === pty) {
        tx = p.x; ty = p.y;
      } else {
        tx = (e.nx + 0.5) * T; ty = (e.ny + 0.5) * T;
      }
      var dx = tx - e.x, dy = ty - e.y, dist = Math.hypot(dx, dy);
      var move = spd * dt;
      if (dist > 0.001) e.face = Math.atan2(dy, dx);
      if (dist <= move) {
        e.x = tx; e.y = ty;
        if (!(e.chase && e.tx === ptx && e.ty === pty)) {
          e.tx = e.nx; e.ty = e.ny;
        }
        chooseNext(e);
      } else {
        e.x += dx / dist * move;
        e.y += dy / dist * move;
      }
      e.tx = Math.floor(e.x / T); e.ty = Math.floor(e.y / T);
      if (!g.over && Math.hypot(p.x - e.x, p.y - e.y) < T * 0.46) die();
    }
  }

  /* ---------- player ---------- */
  function solid(px, py) {
    var tx = Math.floor(px / T), ty = Math.floor(py / T);
    if (tx < 0 || ty < 0 || tx >= g.TW || ty >= g.TH) return true;
    return g.map[ty * g.TW + tx] === 1;
  }
  function blocked(x, y) {
    var r = g.p.r;
    return solid(x - r, y - r) || solid(x + r, y - r) || solid(x - r, y + r) || solid(x + r, y + r);
  }

  function updatePlayer(dt) {
    var p = g.p;
    var ix = joy.x, iy = joy.y;
    if (keys.ArrowLeft || keys.KeyA) ix -= 1;
    if (keys.ArrowRight || keys.KeyD) ix += 1;
    if (keys.ArrowUp || keys.KeyW) iy -= 1;
    if (keys.ArrowDown || keys.KeyS) iy += 1;
    var len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; len = 1; }
    if (len < 0.1) return;
    hint.hidden = true;
    var sp = T * 3.1;
    var nx = p.x + ix * sp * dt;
    if (!blocked(nx, p.y)) p.x = nx;
    var ny = p.y + iy * sp * dt;
    if (!blocked(p.x, ny)) p.y = ny;
  }

  /* ---------- camera ---------- */
  function camTarget() {
    var p = g.p, wx = g.TW * T, wy = g.TH * T;
    var cx = p.x - W / 2, cy = p.y - H / 2;
    cx = wx <= W ? (wx - W) / 2 : clamp(cx, 0, wx - W);
    cy = wy <= H ? (wy - H) / 2 : clamp(cy, 0, wy - H);
    return { x: cx, y: cy };
  }
  function camSnap() {
    var c = camTarget();
    g.cam.x = c.x; g.cam.y = c.y;
  }

  /* ---------- update ---------- */
  function update(dt) {
    g.t += dt;
    if (g.bannerT > 0) { g.bannerT -= dt; if (g.bannerT <= 0) banner.hidden = true; }
    if (g.grace > 0) g.grace -= dt;
    if (g.hintT > 0) { g.hintT -= dt; if (g.hintT <= 0) hint.hidden = true; }

    if (!g.over) {
      updatePlayer(dt);
      updateEnemies(dt);
      var ex = (g.exit.x + 0.5) * T, ey = (g.exit.y + 0.5) * T;
      if (!g.over && Math.hypot(g.p.x - ex, g.p.y - ey) < T * 0.5) {
        startLevel(g.level + 1);
        camSnap();
      }
    }
    var c = camTarget();
    var k = Math.min(1, dt * 9);
    g.cam.x += (c.x - g.cam.x) * k;
    g.cam.y += (c.y - g.cam.y) * k;
  }

  /* ---------- draw ---------- */
  function draw() {
    var i;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#040406';
    ctx.fillRect(0, 0, W, H);

    var camX = Math.round(g.cam.x), camY = Math.round(g.cam.y);
    ctx.save();
    ctx.translate(-camX, -camY);

    var tx0 = Math.max(0, Math.floor(camX / T)), ty0 = Math.max(0, Math.floor(camY / T));
    var tx1 = Math.min(g.TW - 1, Math.floor((camX + W) / T)), ty1 = Math.min(g.TH - 1, Math.floor((camY + H) / T));
    for (var ty = ty0; ty <= ty1; ty++) {
      for (var tx = tx0; tx <= tx1; tx++) {
        var x = tx * T, y = ty * T;
        if (g.map[ty * g.TW + tx] === 1) {
          ctx.fillStyle = '#1b2030';
          ctx.fillRect(x, y, T, T);
          ctx.fillStyle = '#2a3144';
          ctx.fillRect(x + 3, y + 3, T - 6, T - 6);
          ctx.fillStyle = '#323a50';
          ctx.fillRect(x + 3, y + 3, T - 6, 5);
        } else {
          ctx.fillStyle = ((tx + ty) & 1) ? '#15181f' : '#171b23';
          ctx.fillRect(x, y, T, T);
        }
      }
    }

    // exit door
    var exx = g.exit.x * T, exy = g.exit.y * T;
    ctx.fillStyle = '#14532d';
    ctx.fillRect(exx + T * 0.15, exy + T * 0.1, T * 0.7, T * 0.8);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(exx + T * 0.22, exy + T * 0.17, T * 0.56, T * 0.66);
    ctx.fillStyle = '#052e16';
    ctx.font = '900 ' + Math.round(T * 0.3) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', exx + T / 2, exy + T / 2);

    // shadows (bodies)
    for (i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      var wob = 1 + Math.sin(e.ph) * 0.08;
      var grd = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, T * 0.5 * wob);
      grd.addColorStop(0, 'rgba(0,0,0,0.95)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(e.x, e.y, T * 0.5 * wob, 0, TAU); ctx.fill();
    }

    // player
    var p = g.p;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.arc(p.x + 2, p.y + 4, p.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.55, 0, TAU); ctx.fill();
    ctx.restore();

    // darkness with flashlight hole
    var px = p.x - camX, py = p.y - camY;
    var flick = 1 + Math.sin(g.t * 17) * 0.015 + Math.sin(g.t * 5.3) * 0.02;
    var R = T * 3.6 * flick;
    var dk = ctx.createRadialGradient(px, py, R * 0.12, px, py, R);
    dk.addColorStop(0, 'rgba(0,0,0,0)');
    dk.addColorStop(0.55, 'rgba(0,0,0,0.38)');
    dk.addColorStop(1, 'rgba(0,0,0,0.975)');
    ctx.fillStyle = dk;
    ctx.fillRect(0, 0, W, H);

    // glowing eyes, visible through the dark
    for (i = 0; i < g.enemies.length; i++) {
      var en = g.enemies[i];
      var d = Math.hypot(p.x - en.x, p.y - en.y);
      var a = clamp(1 - d / (T * 9), 0, 1);
      if (g.grace > 0) a = Math.max(a, 0.5);
      if (a <= 0.02) continue;
      var sx = en.x - camX, sy = en.y - camY;
      var ox = Math.cos(en.face) * T * 0.08, oy = Math.sin(en.face) * T * 0.08;
      var sp = T * 0.13;
      var perpx = -Math.sin(en.face) * sp, perpy = Math.cos(en.face) * sp;
      ctx.globalAlpha = a * (en.chase ? 1 : 0.7);
      ctx.fillStyle = en.chase ? '#ef4444' : '#f59e0b';
      ctx.beginPath(); ctx.arc(sx + ox + perpx, sy + oy + perpy, T * 0.055, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + ox - perpx, sy + oy - perpy, T * 0.055, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // faint exit marker so the player is never fully lost
    var ex = (g.exit.x + 0.5) * T - camX, ey = (g.exit.y + 0.5) * T - camY;
    var pulse = 0.25 + Math.sin(g.t * 3) * 0.08;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#4ade80';
    ctx.beginPath(); ctx.arc(ex, ey, T * 0.16, 0, TAU); ctx.fill();
    // direction arrow around the player
    var ang = Math.atan2(ey - py, ex - px);
    ctx.translate(px + Math.cos(ang) * T * 0.95, py + Math.sin(ang) * T * 0.95);
    ctx.rotate(ang);
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.moveTo(T * 0.16, 0); ctx.lineTo(-T * 0.1, -T * 0.11); ctx.lineTo(-T * 0.1, T * 0.11);
    ctx.closePath(); ctx.fill();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;

    // vignette
    var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  /* ---------- HUD ---------- */
  function updateHud() {
    elLevel.textContent = 'Уровень ' + g.level;
    elBest.textContent = 'Рекорд ' + best;
  }

  /* ---------- joystick ---------- */
  function wrapPoint(e) {
    var r = wrap.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function joyDown(e) {
    if (joy.id !== null || !g || g.over) return;
    if (e.target && e.target.tagName === 'BUTTON') return;
    joy.id = e.pointerId;
    try { wrap.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    var p = wrapPoint(e);
    joy.ox = p.x; joy.oy = p.y;
    joyBase.style.left = (p.x - 64) + 'px';
    joyBase.style.top = (p.y - 64) + 'px';
    joyBase.classList.add('active');
    joyMove(e);
    e.preventDefault();
  }
  function joyMove(e) {
    if (e.pointerId !== joy.id) return;
    var p = wrapPoint(e);
    var dx = p.x - joy.ox, dy = p.y - joy.oy;
    var d = Math.hypot(dx, dy);
    if (d > JOY_R) { dx = dx / d * JOY_R; dy = dy / d * JOY_R; }
    joy.x = dx / JOY_R; joy.y = dy / JOY_R;
    joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  }
  function joyUp(e) {
    if (e.pointerId !== joy.id) return;
    joy.id = null; joy.x = 0; joy.y = 0;
    joyKnob.style.transform = 'translate(0,0)';
    joyBase.classList.remove('active');
  }
  function resetControls() {
    joy.id = null; joy.x = 0; joy.y = 0; keys = {};
    if (joyKnob) joyKnob.style.transform = 'translate(0,0)';
    if (joyBase) joyBase.classList.remove('active');
  }

  /* ---------- sizing ---------- */
  function measure() {
    W = wrap.clientWidth || window.innerWidth;
    H = wrap.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    // T is fixed per session (maze geometry depends on it); only set before the first level.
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

    wrap = el('div', 'bs-wrap');
    canvas = el('canvas', 'bs-canvas');
    ctx = canvas.getContext('2d');
    wrap.appendChild(canvas);

    var hud = el('div', 'bs-hud');
    elLevel = el('div', 'bs-level');
    elBest = el('div', 'bs-best');
    hud.appendChild(elLevel); hud.appendChild(elBest);
    wrap.appendChild(hud);

    banner = el('div', 'bs-banner');
    banner.hidden = true;
    wrap.appendChild(banner);

    hint = el('div', 'bs-hint', 'Води пальцем — найди выход. Не дай теням себя поймать.');
    wrap.appendChild(hint);

    joyBase = el('div', 'bs-joybase');
    joyKnob = el('div', 'bs-joyknob');
    joyBase.appendChild(joyKnob);
    wrap.appendChild(joyBase);

    overlay = el('div', 'bs-over');
    overlay.hidden = true;
    overlay.appendChild(el('div', 'bs-over-title', 'Тебя поймали'));
    ovScore = el('div', 'bs-over-score');
    ovBest = el('div', 'bs-over-best');
    var again = el('button', 'bs-again', 'Заново');
    again.type = 'button';
    overlay.appendChild(ovScore); overlay.appendChild(ovBest); overlay.appendChild(again);
    wrap.appendChild(overlay);
    host.appendChild(wrap);

    on(wrap, 'pointerdown', joyDown);
    on(wrap, 'pointermove', joyMove);
    on(wrap, 'pointerup', joyUp);
    on(wrap, 'pointercancel', joyUp);
    on(again, 'click', restart);
    on(window, 'keydown', function (e) {
      keys[e.code] = true;
      if (e.code.indexOf('Arrow') === 0) e.preventDefault();
    });
    on(window, 'keyup', function (e) { keys[e.code] = false; });
    on(window, 'blur', function () { keys = {}; });

    measure();
    T = clamp(Math.min(W, H) / 7, 44, 72);

    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { measure(); });
      ro.observe(wrap);
    } else {
      on(window, 'resize', measure);
    }

    reset();
    paused = false;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function pause() {
    if (!host) return;
    paused = true;
    resetControls();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function resume() {
    if (!host) return;
    paused = false;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function restart() {
    if (!host) return;
    resetControls();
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
    keys = {};
    joy.id = null; joy.x = 0; joy.y = 0;
  }

  window.Games = window.Games || {};
  window.Games[ID] = { init: init, pause: pause, resume: resume, restart: restart, destroy: destroy };
})();