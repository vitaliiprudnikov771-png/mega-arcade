(function () {
  'use strict';

  var ID = 'tanks';
  var KEY = 'arcade.tanks.best';
  var BULLET_POOL = 90;
  var PART_POOL = 80;
  var TAU = Math.PI * 2;

  var host = null, wrap = null, canvas = null, ctx = null;
  var elScore, elWave, elHearts, elBest, joyZone, joyBase, joyKnob, fireBtn, overlay, ovScore, ovBest;
  var raf = 0, last = 0, paused = false, ro = null;
  var W = 0, H = 0, dpr = 1, S = 28;
  var keys = {};
  var joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
  var firing = false;
  var best = 0;
  var g = null;
  var bullets = [];
  var parts = [];
  var cleanups = [];

  /* ---------- utils ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function angDiff(a, b) {
    var d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }
  function turnTo(a, target, step) {
    var d = angDiff(a, target);
    if (Math.abs(d) <= step) return target;
    return a + (d > 0 ? step : -step);
  }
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

  /* ---------- pools ---------- */
  function makePools() {
    bullets = [];
    for (var i = 0; i < BULLET_POOL; i++) bullets.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, own: 0, life: 0 });
    parts = [];
    for (var j = 0; j < PART_POOL; j++) parts.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, col: '#fff' });
  }
  function shoot(x, y, a, own, speed) {
    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      if (!b.on) {
        b.on = true; b.x = x; b.y = y; b.own = own;
        b.vx = Math.cos(a) * speed; b.vy = Math.sin(a) * speed;
        b.life = 2.2;
        return;
      }
    }
  }
  function burst(x, y, n, col, spd) {
    for (var i = 0; i < parts.length && n > 0; i++) {
      var p = parts[i];
      if (p.on) continue;
      var a = rnd(0, TAU), v = rnd(spd * 0.3, spd);
      p.on = true; p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v;
      p.max = p.life = rnd(0.25, 0.6); p.col = col;
      n--;
    }
  }

  /* ---------- game state ---------- */
  function reset() {
    var i;
    for (i = 0; i < bullets.length; i++) bullets[i].on = false;
    for (i = 0; i < parts.length; i++) parts[i].on = false;
    g = {
      score: 0, wave: 0, hp: 3, over: false, inv: 0, shake: 0,
      toSpawn: 0, spawnT: 0, nextWaveT: 0.4, banner: 0,
      p: { x: W / 2, y: H / 2, a: -Math.PI / 2, ta: -Math.PI / 2, cd: 0 },
      enemies: []
    };
    overlay.hidden = true;
    startWave();
    updateHud();
  }

  function startWave() {
    g.wave++;
    g.toSpawn = Math.min(3 + g.wave * 2, 22);
    g.spawnT = 0.3;
    g.banner = 1.6;
    updateHud();
  }

  function spawnEnemy() {
    var side = Math.floor(Math.random() * 4), x, y, m = S;
    if (side === 0) { x = rnd(0, W); y = -m; }
    else if (side === 1) { x = W + m; y = rnd(0, H); }
    else if (side === 2) { x = rnd(0, W); y = H + m; }
    else { x = -m; y = rnd(0, H); }
    var r = Math.random(), type = 0;
    if (g.wave >= 3 && r < 0.25) type = 2;
    else if (g.wave >= 2 && r < 0.55) type = 1;
    var def = [
      { hp: 1, spd: 2.5, score: 10, col: '#f87171', dk: '#7f1d1d' },
      { hp: 1, spd: 4.0, score: 15, col: '#fb923c', dk: '#7c2d12' },
      { hp: 3, spd: 1.6, score: 25, col: '#a78bfa', dk: '#4c1d95' }
    ][type];
    g.enemies.push({
      x: x, y: y, a: 0, ta: 0, hp: def.hp, max: def.hp, spd: def.spd, score: def.score,
      col: def.col, dk: def.dk, cd: rnd(0.8, 2.2), dir: Math.random() < 0.5 ? 1 : -1, type: type
    });
  }

  function hitPlayer() {
    if (g.inv > 0 || g.over) return;
    g.hp--;
    g.inv = 1.3;
    g.shake = 0.25;
    burst(g.p.x, g.p.y, 14, '#fbbf24', S * 8);
    updateHud();
    if (g.hp <= 0) gameOver();
  }

  function gameOver() {
    g.over = true;
    firing = false;
    if (g.score > best) { best = g.score; saveBest(best); }
    burst(g.p.x, g.p.y, 40, '#fbbf24', S * 10);
    ovScore.textContent = 'Счёт: ' + g.score + ' · Волна ' + g.wave;
    ovBest.textContent = 'Рекорд: ' + best;
    overlay.hidden = false;
    updateHud();
  }

  /* ---------- update ---------- */
  function update(dt) {
    var i, j, e, b, p = g.p;

    if (g.inv > 0) g.inv -= dt;
    if (g.shake > 0) g.shake -= dt;
    if (g.banner > 0) g.banner -= dt;

    if (!g.over) {
      // input
      var ix = joy.x, iy = joy.y;
      if (keys.ArrowLeft || keys.KeyA) ix -= 1;
      if (keys.ArrowRight || keys.KeyD) ix += 1;
      if (keys.ArrowUp || keys.KeyW) iy -= 1;
      if (keys.ArrowDown || keys.KeyS) iy += 1;
      var len = Math.sqrt(ix * ix + iy * iy);
      if (len > 1) { ix /= len; iy /= len; len = 1; }
      if (len > 0.12) {
        var spd = S * 6;
        p.x += ix * spd * dt;
        p.y += iy * spd * dt;
        p.a = turnTo(p.a, Math.atan2(iy, ix), 9 * dt);
      }
      p.x = clamp(p.x, S * 0.6, W - S * 0.6);
      p.y = clamp(p.y, S * 0.6, H - S * 0.6);

      // auto-aim turret
      var near = null, nd = 1e12;
      for (i = 0; i < g.enemies.length; i++) {
        e = g.enemies[i];
        var dx = e.x - p.x, dy = e.y - p.y, d2 = dx * dx + dy * dy;
        if (d2 < nd) { nd = d2; near = e; }
      }
      var target = near ? Math.atan2(near.y - p.y, near.x - p.x) : p.a;
      p.ta = turnTo(p.ta, target, 14 * dt);

      p.cd -= dt;
      if ((firing || keys.Space) && p.cd <= 0) {
        shoot(p.x + Math.cos(p.ta) * S * 0.9, p.y + Math.sin(p.ta) * S * 0.9, p.ta, 1, S * 18);
        p.cd = 0.26;
      }

      // spawning / waves
      if (g.toSpawn > 0) {
        g.spawnT -= dt;
        if (g.spawnT <= 0) {
          spawnEnemy();
          g.toSpawn--;
          g.spawnT = Math.max(0.35, 1.2 - g.wave * 0.06);
        }
      } else if (g.enemies.length === 0) {
        g.nextWaveT -= dt;
        if (g.nextWaveT <= 0) {
          g.score += 50;
          g.nextWaveT = 1.2;
          startWave();
        }
      }
    }

    // enemies
    for (i = 0; i < g.enemies.length; i++) {
      e = g.enemies[i];
      var ex = p.x - e.x, ey = p.y - e.y;
      var dist = Math.sqrt(ex * ex + ey * ey) || 1;
      var ang = Math.atan2(ey, ex);
      e.a = turnTo(e.a, ang, 5 * dt);
      e.ta = ang;
      var sp = S * e.spd;
      var keep = S * 5.5;
      if (dist > keep) {
        e.x += Math.cos(e.a) * sp * dt;
        e.y += Math.sin(e.a) * sp * dt;
      } else {
        e.x += Math.cos(ang + Math.PI / 2 * e.dir) * sp * 0.5 * dt;
        e.y += Math.sin(ang + Math.PI / 2 * e.dir) * sp * 0.5 * dt;
      }
      for (j = i + 1; j < g.enemies.length; j++) {
        var o = g.enemies[j], sx = e.x - o.x, sy = e.y - o.y, sd = Math.sqrt(sx * sx + sy * sy);
        if (sd > 0 && sd < S * 0.95) {
          var push = (S * 0.95 - sd) * 0.5;
          e.x += sx / sd * push; e.y += sy / sd * push;
          o.x -= sx / sd * push; o.y -= sy / sd * push;
        }
      }
      if (!g.over) {
        e.cd -= dt;
        if (e.cd <= 0 && dist < S * 15 && e.x > 0 && e.x < W && e.y > 0 && e.y < H) {
          var sa = ang + rnd(-0.14, 0.14);
          shoot(e.x + Math.cos(sa) * S * 0.9, e.y + Math.sin(sa) * S * 0.9, sa, 2, S * 9);
          e.cd = rnd(1.5, 2.8) / (1 + g.wave * 0.04);
        }
        if (dist < S * 0.9) hitPlayer();
      }
    }

    // bullets
    for (i = 0; i < bullets.length; i++) {
      b = bullets[i];
      if (!b.on) continue;
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) { b.on = false; continue; }
      if (b.own === 1) {
        for (j = g.enemies.length - 1; j >= 0; j--) {
          e = g.enemies[j];
          var hx = b.x - e.x, hy = b.y - e.y;
          if (hx * hx + hy * hy < S * S * 0.3) {
            b.on = false;
            e.hp--;
            burst(b.x, b.y, 4, '#ffffff', S * 6);
            if (e.hp <= 0) {
              g.score += e.score;
              burst(e.x, e.y, 16, e.col, S * 8);
              g.enemies.splice(j, 1);
              updateHud();
            }
            break;
          }
        }
      } else if (!g.over) {
        var qx = b.x - p.x, qy = b.y - p.y;
        if (qx * qx + qy * qy < S * S * 0.25) { b.on = false; hitPlayer(); }
      }
    }

    // particles
    for (i = 0; i < parts.length; i++) {
      var pt = parts[i];
      if (!pt.on) continue;
      pt.life -= dt;
      if (pt.life <= 0) { pt.on = false; continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    }
  }

  /* ---------- draw ---------- */
  function drawTank(x, y, a, ta, col, dk) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = dk;
    ctx.fillRect(-S * 0.6, -S * 0.52, S * 1.2, S * 0.24);
    ctx.fillRect(-S * 0.6, S * 0.28, S * 1.2, S * 0.24);
    ctx.fillStyle = col;
    ctx.fillRect(-S * 0.5, -S * 0.34, S * 1.0, S * 0.68);
    ctx.restore();
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ta);
    ctx.fillStyle = dk;
    ctx.fillRect(0, -S * 0.08, S * 0.9, S * 0.16);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(0, 0, S * 0.26, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function draw() {
    var i;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0d120f';
    ctx.fillRect(0, 0, W, H);

    var sx = 0, sy = 0;
    if (g.shake > 0) { sx = rnd(-4, 4); sy = rnd(-4, 4); }
    ctx.save();
    ctx.translate(sx, sy);

    // grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    var step = S * 2;
    for (var x = 0; x <= W; x += step) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (var y = 0; y <= H; y += step) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();

    // enemies
    for (i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      drawTank(e.x, e.y, e.a, e.ta, e.col, e.dk);
      if (e.max > 1) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(e.x - S * 0.5, e.y - S * 0.85, S, 4);
        ctx.fillStyle = e.col;
        ctx.fillRect(e.x - S * 0.5, e.y - S * 0.85, S * (e.hp / e.max), 4);
      }
    }

    // player
    if (!g.over && (g.inv <= 0 || Math.floor(g.inv * 12) % 2 === 0)) {
      drawTank(g.p.x, g.p.y, g.p.a, g.p.ta, '#fbbf24', '#78350f');
    }

    // bullets
    for (i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      if (!b.on) continue;
      ctx.fillStyle = b.own === 1 ? '#fde68a' : '#fca5a5';
      ctx.beginPath(); ctx.arc(b.x, b.y, S * 0.14, 0, TAU); ctx.fill();
    }

    // particles
    for (i = 0; i < parts.length; i++) {
      var pt = parts[i];
      if (!pt.on) continue;
      ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
      ctx.fillStyle = pt.col;
      ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // wave banner
    if (g.banner > 0 && !g.over) {
      ctx.globalAlpha = clamp(g.banner, 0, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 ' + Math.round(S * 1.4) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ВОЛНА ' + g.wave, W / 2, H * 0.28);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------- HUD ---------- */
  function updateHud() {
    if (!g) return;
    elScore.textContent = '★ ' + g.score;
    elWave.textContent = 'Волна ' + g.wave;
    var h = '';
    for (var i = 0; i < 3; i++) h += i < g.hp ? '♥' : '♡';
    elHearts.textContent = h;
    elBest.textContent = 'Рекорд ' + Math.max(best, g.score);
  }

  /* ---------- joystick ---------- */
  var JOY_R = 52;
  function wrapPoint(e) {
    var r = wrap.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function placeJoy(cx, cy) {
    joyBase.style.left = (cx - 64) + 'px';
    joyBase.style.top = (cy - 64) + 'px';
  }
  function defaultJoyPos() { placeJoy(84, H - 96); }
  function joyDown(e) {
    if (joy.id !== null) return;
    joy.id = e.pointerId;
    try { joyZone.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    var p = wrapPoint(e);
    joy.ox = p.x; joy.oy = p.y;
    placeJoy(p.x, p.y);
    joyBase.classList.add('active');
    joyMove(e);
    e.preventDefault();
  }
  function joyMove(e) {
    if (e.pointerId !== joy.id) return;
    var p = wrapPoint(e);
    var dx = p.x - joy.ox, dy = p.y - joy.oy;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d > JOY_R) { dx = dx / d * JOY_R; dy = dy / d * JOY_R; }
    joy.x = dx / JOY_R; joy.y = dy / JOY_R;
    joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  }
  function joyUp(e) {
    if (e.pointerId !== joy.id) return;
    joy.id = null; joy.x = 0; joy.y = 0;
    joyKnob.style.transform = 'translate(0,0)';
    joyBase.classList.remove('active');
    defaultJoyPos();
  }
  function resetControls() {
    joy.id = null; joy.x = 0; joy.y = 0; firing = false;
    if (joyKnob) joyKnob.style.transform = 'translate(0,0)';
    if (joyBase) { joyBase.classList.remove('active'); defaultJoyPos(); }
    if (fireBtn) fireBtn.classList.remove('down');
    keys = {};
  }

  /* ---------- sizing ---------- */
  function measure() {
    W = wrap.clientWidth || window.innerWidth;
    H = wrap.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    S = clamp(Math.min(W, H) / 13, 24, 40);
    if (g) {
      g.p.x = clamp(g.p.x, S * 0.6, W - S * 0.6);
      g.p.y = clamp(g.p.y, S * 0.6, H - S * 0.6);
    }
    if (joy.id === null && joyBase) defaultJoyPos();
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
    makePools();

    wrap = el('div', 'tk-wrap');
    canvas = el('canvas', 'tk-canvas');
    ctx = canvas.getContext('2d');
    wrap.appendChild(canvas);

    var hud = el('div', 'tk-hud');
    elScore = el('span', 'tk-score');
    elWave = el('span', 'tk-wave');
    elHearts = el('span', 'tk-hearts');
    hud.appendChild(elScore); hud.appendChild(elWave); hud.appendChild(elHearts);
    wrap.appendChild(hud);
    elBest = el('div', 'tk-best');
    wrap.appendChild(elBest);

    joyZone = el('div', 'tk-joyzone');
    joyBase = el('div', 'tk-joybase');
    joyKnob = el('div', 'tk-joyknob');
    joyBase.appendChild(joyKnob);
    wrap.appendChild(joyZone);
    wrap.appendChild(joyBase);

    fireBtn = el('button', 'tk-fire', 'ОГОНЬ');
    fireBtn.type = 'button';
    wrap.appendChild(fireBtn);

    overlay = el('div', 'tk-over');
    overlay.hidden = true;
    overlay.appendChild(el('div', 'tk-over-title', 'Танк уничтожен'));
    ovScore = el('div', 'tk-over-score');
    ovBest = el('div', 'tk-over-best');
    var again = el('button', 'tk-again', 'Заново');
    again.type = 'button';
    overlay.appendChild(ovScore); overlay.appendChild(ovBest); overlay.appendChild(again);
    wrap.appendChild(overlay);

    host.appendChild(wrap);

    on(joyZone, 'pointerdown', joyDown);
    on(joyZone, 'pointermove', joyMove);
    on(joyZone, 'pointerup', joyUp);
    on(joyZone, 'pointercancel', joyUp);
    on(joyZone, 'lostpointercapture', joyUp);

    var fireId = null;
    on(fireBtn, 'pointerdown', function (e) {
      fireId = e.pointerId;
      try { fireBtn.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      firing = true; fireBtn.classList.add('down');
      e.preventDefault();
    });
    function fireEnd(e) {
      if (fireId !== null && e.pointerId !== fireId) return;
      fireId = null; firing = false; fireBtn.classList.remove('down');
    }
    on(fireBtn, 'pointerup', fireEnd);
    on(fireBtn, 'pointercancel', fireEnd);
    on(fireBtn, 'lostpointercapture', fireEnd);

    on(again, 'click', restart);

    on(window, 'keydown', function (e) {
      keys[e.code] = true;
      if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
    });
    on(window, 'keyup', function (e) { keys[e.code] = false; });
    on(window, 'blur', function () { keys = {}; });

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
    firing = false;
    joy.id = null; joy.x = 0; joy.y = 0;
  }

  window.Games = window.Games || {};
  window.Games[ID] = { init: init, pause: pause, resume: resume, restart: restart, destroy: destroy };
})();