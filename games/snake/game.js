(function () {
  'use strict';

  var ID = 'snake';
  var KEY = 'arcade.snake.best';
  var HUD_H = 56;
  var SWIPE_MIN = 22;

  var host = null, wrap = null, canvas = null, ctx = null;
  var elScore, elBest, hint, overlay, ovScore, ovBest;
  var raf = 0, last = 0, paused = false, ro = null;
  var W = 0, H = 0, dpr = 1;
  var cell = 20, cols = 16, rows = 20, ox = 0, oy = 0;
  var best = 0;
  var g = null;
  var cleanups = [];
  var swipe = { id: null, x: 0, y: 0 };

  var DIRS = {
    up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 }
  };

  /* ---------- utils ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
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

  /* ---------- game ---------- */
  function reset() {
    var cx = Math.floor(cols / 2), cy = Math.floor(rows / 2);
    g = {
      body: [{ x: cx, y: cy }, { x: cx - 1, y: cy }, { x: cx - 2, y: cy }],
      dir: DIRS.right,
      queue: [],
      food: null,
      score: 0,
      started: false,
      over: false,
      acc: 0,
      pulse: 0,
      flash: 0
    };
    placeFood();
    overlay.hidden = true;
    hint.hidden = false;
    updateHud();
  }

  function interval() {
    return Math.max(0.065, 0.19 - g.score * 0.004);
  }

  function placeFood() {
    var occ = {}, i;
    for (i = 0; i < g.body.length; i++) occ[g.body[i].x + ',' + g.body[i].y] = true;
    var free = [];
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        if (!occ[x + ',' + y]) free.push({ x: x, y: y });
      }
    }
    if (!free.length) { g.food = null; return; }
    g.food = free[Math.floor(Math.random() * free.length)];
  }

  function enqueue(name) {
    if (!g || g.over) return;
    var d = DIRS[name];
    var ref = g.queue.length ? g.queue[g.queue.length - 1] : g.dir;
    if (d.x === ref.x && d.y === ref.y) return;
    if (d.x === -ref.x && d.y === -ref.y) return;
    if (g.queue.length >= 2) return;
    g.queue.push(d);
    if (!g.started) { g.started = true; hint.hidden = true; }
  }

  function step() {
    if (g.queue.length) g.dir = g.queue.shift();
    var head = g.body[0];
    var nx = head.x + g.dir.x, ny = head.y + g.dir.y;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) { die(); return; }
    var eating = g.food && nx === g.food.x && ny === g.food.y;
    var limit = eating ? g.body.length : g.body.length - 1;
    for (var i = 0; i < limit; i++) {
      if (g.body[i].x === nx && g.body[i].y === ny) { die(); return; }
    }
    g.body.unshift({ x: nx, y: ny });
    if (eating) {
      g.score++;
      g.flash = 0.25;
      updateHud();
      placeFood();
      if (!g.food) die();
    } else {
      g.body.pop();
    }
  }

  function die() {
    g.over = true;
    if (g.score > best) { best = g.score; saveBest(best); }
    ovScore.textContent = 'Счёт: ' + g.score;
    ovBest.textContent = 'Рекорд: ' + best;
    overlay.hidden = false;
    updateHud();
  }

  function update(dt) {
    g.pulse += dt * 5;
    if (g.flash > 0) g.flash -= dt;
    if (!g.started || g.over) return;
    g.acc += dt;
    var iv = interval();
    var guard = 0;
    while (g.acc >= iv && !g.over && guard < 4) {
      g.acc -= iv;
      step();
      iv = interval();
      guard++;
    }
    if (guard >= 4) g.acc = 0;
  }

  /* ---------- draw ---------- */
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a100c';
    ctx.fillRect(0, 0, W, H);

    var gw = cols * cell, gh = rows * cell;
    // board
    ctx.fillStyle = '#101a13';
    roundRect(ox - 4, oy - 4, gw + 8, gh + 8, 10);
    ctx.fill();
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = 'rgba(74, 222, 128, 0.045)';
          ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
        }
      }
    }

    // food
    if (g.food) {
      var fx = ox + g.food.x * cell + cell / 2, fy = oy + g.food.y * cell + cell / 2;
      var fr = cell * (0.32 + Math.sin(g.pulse) * 0.04);
      ctx.fillStyle = '#f87171';
      ctx.beginPath(); ctx.arc(fx, fy, fr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fecaca';
      ctx.beginPath(); ctx.arc(fx - fr * 0.3, fy - fr * 0.3, fr * 0.22, 0, Math.PI * 2); ctx.fill();
    }

    // snake
    var n = g.body.length;
    for (var i = n - 1; i >= 0; i--) {
      var s = g.body[i];
      var t = n > 1 ? i / (n - 1) : 0;
      var lum = 58 - t * 22;
      ctx.fillStyle = (i === 0 && g.flash > 0) ? '#bbf7d0' : 'hsl(142,70%,' + lum + '%)';
      var pad = i === 0 ? cell * 0.06 : cell * 0.12;
      roundRect(ox + s.x * cell + pad, oy + s.y * cell + pad, cell - pad * 2, cell - pad * 2, cell * 0.3);
      ctx.fill();
    }
    // eyes
    var h = g.body[0];
    var hx = ox + h.x * cell + cell / 2, hy = oy + h.y * cell + cell / 2;
    var px = -g.dir.y, py = g.dir.x;
    var er = cell * 0.11;
    ctx.fillStyle = '#052e16';
    for (var k = -1; k <= 1; k += 2) {
      ctx.beginPath();
      ctx.arc(hx + g.dir.x * cell * 0.15 + px * k * cell * 0.2, hy + g.dir.y * cell * 0.15 + py * k * cell * 0.2, er, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------- HUD ---------- */
  function updateHud() {
    if (!g) return;
    elScore.textContent = String(g.score);
    elBest.textContent = 'Рекорд ' + Math.max(best, g.score);
  }

  /* ---------- input ---------- */
  function swipeDown(e) {
    if (swipe.id !== null) return;
    swipe.id = e.pointerId; swipe.x = e.clientX; swipe.y = e.clientY;
    try { wrap.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  }
  function swipeMove(e) {
    if (e.pointerId !== swipe.id) return;
    var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    if (Math.abs(dx) < SWIPE_MIN && Math.abs(dy) < SWIPE_MIN) return;
    if (Math.abs(dx) > Math.abs(dy)) enqueue(dx > 0 ? 'right' : 'left');
    else enqueue(dy > 0 ? 'down' : 'up');
    swipe.x = e.clientX; swipe.y = e.clientY;
  }
  function swipeEnd(e) {
    if (e.pointerId === swipe.id) swipe.id = null;
  }
  function onKey(e) {
    var m = {
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
    };
    if (m[e.code]) { enqueue(m[e.code]); e.preventDefault(); }
  }

  /* ---------- sizing ---------- */
  function measure() {
    W = wrap.clientWidth || window.innerWidth;
    H = wrap.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    var newCell = clamp(Math.floor((W - 16) / 16), 14, 34);
    var newCols = Math.max(8, Math.floor((W - 16) / newCell));
    var newRows = Math.max(8, Math.floor((H - HUD_H - 12) / newCell));
    var changed = newCell !== cell || newCols !== cols || newRows !== rows;
    cell = newCell; cols = newCols; rows = newRows;
    ox = Math.floor((W - cols * cell) / 2);
    oy = HUD_H + Math.floor((H - HUD_H - rows * cell) / 2);

    // geometry changed → the board is different; restart safely.
    if (changed && g && !g.started) reset();
    else if (changed && g) {
      for (var i = 0; i < g.body.length; i++) {
        if (g.body[i].x >= cols || g.body[i].y >= rows) { reset(); break; }
      }
      if (g && g.food && (g.food.x >= cols || g.food.y >= rows)) placeFood();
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

    wrap = el('div', 'sn-wrap');
    canvas = el('canvas', 'sn-canvas');
    ctx = canvas.getContext('2d');
    wrap.appendChild(canvas);

    var hud = el('div', 'sn-hud');
    elScore = el('div', 'sn-score');
    elBest = el('div', 'sn-best');
    hud.appendChild(elScore); hud.appendChild(elBest);
    wrap.appendChild(hud);

    hint = el('div', 'sn-hint', 'Свайпни, чтобы начать');
    wrap.appendChild(hint);

    overlay = el('div', 'sn-over');
    overlay.hidden = true;
    overlay.appendChild(el('div', 'sn-over-title', 'Игра окончена'));
    ovScore = el('div', 'sn-over-score');
    ovBest = el('div', 'sn-over-best');
    var again = el('button', 'sn-again', 'Заново');
    again.type = 'button';
    overlay.appendChild(ovScore); overlay.appendChild(ovBest); overlay.appendChild(again);
    wrap.appendChild(overlay);
    host.appendChild(wrap);

    on(wrap, 'pointerdown', swipeDown);
    on(wrap, 'pointermove', swipeMove);
    on(wrap, 'pointerup', swipeEnd);
    on(wrap, 'pointercancel', swipeEnd);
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
    swipe.id = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function resume() {
    if (!host) return;
    paused = false;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function restart() {
    if (!host) return;
    swipe.id = null;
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
    swipe.id = null;
  }

  window.Games = window.Games || {};
  window.Games[ID] = { init: init, pause: pause, resume: resume, restart: restart, destroy: destroy };
})();