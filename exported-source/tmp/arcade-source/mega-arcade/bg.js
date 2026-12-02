/*
 * HubBackground — animated hub backdrop: drifting gradient aurora + 3-layer parallax particles.
 * Layers react to page scroll and to pointer movement. Stops itself while a game is open or the tab is hidden.
 */
(function () {
  'use strict';
  var cv = document.getElementById('bg-fx');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }

  var W = 0, H = 0, dpr = 1, parts = [], raf = 0, last = 0, t = 0, running = false;
  var px = 0, py = 0, tx = 0, ty = 0, scroll = 0;
  var COLORS = ['#fbbf24', '#f472b6', '#818cf8', '#5eead4'];
  var BLOBS = [
    { x: 0.15, y: 0.18, r: 0.55, c: '129,140,248', a: 0.22, sp: 0.00011, ph: 0 },
    { x: 0.85, y: 0.35, r: 0.5, c: '244,114,182', a: 0.16, sp: 0.00009, ph: 2 },
    { x: 0.4, y: 0.85, r: 0.6, c: '94,234,212', a: 0.12, sp: 0.00013, ph: 4 }
  ];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = reduce ? 18 : Math.round(Math.min(70, Math.max(32, W * H / 14000)));
    parts = [];
    for (var i = 0; i < n; i++) {
      var layer = i % 3; // 0 far, 1 mid, 2 near
      parts.push({
        x: Math.random() * W, y: Math.random() * H, layer: layer,
        r: 0.8 + layer * 0.9 + Math.random() * 0.8,
        vy: -(6 + layer * 9 + Math.random() * 8), vx: (Math.random() - 0.5) * 6,
        c: COLORS[(Math.random() * COLORS.length) | 0], tw: Math.random() * 6.28
      });
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t = now;
    px += (tx - px) * 0.06; py += (ty - py) * 0.06;
    ctx.clearRect(0, 0, W, H);
    // aurora blobs
    for (var b = 0; b < BLOBS.length; b++) {
      var o = BLOBS[b];
      var cx = (o.x + Math.sin(t * o.sp + o.ph) * 0.16) * W + px * 14 * (b + 1) * 0.5;
      var cy = (o.y + Math.cos(t * o.sp * 1.3 + o.ph) * 0.12) * H - scroll * 0.04 * (b + 1);
      var rr = o.r * Math.max(W, H) * 0.8;
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rr);
      g.addColorStop(0, 'rgba(' + o.c + ',' + o.a + ')');
      g.addColorStop(1, 'rgba(' + o.c + ',0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    // particles
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], k = 0.4 + p.layer * 0.6;
      if (!reduce) { p.x += p.vx * dt; p.y += p.vy * dt; }
      if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
      if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10;
      var sx = p.x + px * 18 * k, sy = ((p.y - scroll * 0.12 * k) % (H + 20) + H + 20) % (H + 20) - 10 + py * 12 * k;
      var al = (0.25 + 0.2 * p.layer) * (0.7 + 0.3 * Math.sin(t * 0.002 + p.tw));
      ctx.globalAlpha = al;
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(sx, sy, p.r, 0, 6.2832); ctx.fill();
      if (p.layer === 2) { ctx.globalAlpha = al * 0.25; ctx.beginPath(); ctx.arc(sx, sy, p.r * 3.2, 0, 6.2832); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }

  function start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', function (e) { tx = (e.clientX / W - 0.5) * 2; ty = (e.clientY / H - 0.5) * 2; }, { passive: true });
  window.addEventListener('scroll', function () { scroll = window.scrollY || 0; }, { passive: true });
  if (window.DeviceOrientationEvent && !reduce) {
    window.addEventListener('deviceorientation', function (e) {
      if (e.gamma == null) return;
      tx = Math.max(-1, Math.min(1, e.gamma / 30)); ty = Math.max(-1, Math.min(1, (e.beta - 40) / 40));
    }, { passive: true });
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (!document.body.classList.contains('in-game')) start(); });

  resize(); start();
  window.HubBackground = { start: start, stop: stop };
})();
