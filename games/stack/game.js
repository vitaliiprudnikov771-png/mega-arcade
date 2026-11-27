(function () {
  'use strict';

  var ID = 'stack';
  var KEY = 'arcade.stack.best';
  var SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
  var BH = 0.5;          // block height
  var START = 3;         // start block size
  var RANGE = 5;         // moving block travel range
  var PERFECT = 0.1;     // tolerance for a perfect drop

  var host = null, wrap = null, mount = null;
  var elScore, elBest, elMsg, hint, overlay, ovScore, ovBest;
  var renderer = null, scene = null, camera = null, geom = null, bgTarget = null;
  var raf = 0, last = 0, paused = false, ro = null, token = 0;
  var W = 0, H = 0;
  var best = 0;
  var cleanups = [];
  var blocks = [], debris = [];
  var moving = null, axis = 'x', dir = 1, speed = 4;
  var level = 0, combo = 0, over = false, camY = 0, msgT = 0, started = false;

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

  /* ---------- three.js loader ---------- */
  var threeWaiters = null;
  function loadThree(cb) {
    if (window.THREE) { cb(true); return; }
    if (threeWaiters) { threeWaiters.push(cb); return; }
    threeWaiters = [cb];
    var url;
    try { url = new URL('../../vendor/three.min.js', SCRIPT_SRC || window.location.href).href; }
    catch (e) { url = 'vendor/three.min.js'; }
    var s = document.createElement('script');
    s.src = url;
    s.onload = function () {
      var w = threeWaiters; threeWaiters = null;
      for (var i = 0; i < w.length; i++) w[i](!!window.THREE);
    };
    s.onerror = function () {
      var w = threeWaiters; threeWaiters = null;
      for (var i = 0; i < w.length; i++) w[i](false);
    };
    document.head.appendChild(s);
  }

  /* ---------- scene helpers ---------- */
  function colorFor(n) {
    return new THREE.Color().setHSL(((n * 11) % 360) / 360, 0.62, 0.6);
  }
  function makeBlock(x, y, z, w, d, n) {
    var m = new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color: colorFor(n) }));
    m.scale.set(w, BH, d);
    m.position.set(x, y, z);
    scene.add(m);
    return { mesh: m, x: x, y: y, z: z, w: w, d: d };
  }
  function disposeMesh(m) {
    scene.remove(m);
    if (m.material) m.material.dispose();
  }
  function addDebris(x, y, z, w, d, n, vx, vz) {
    var b = makeBlock(x, y, z, w, d, n);
    debris.push({ mesh: b.mesh, vy: 0, vx: vx, vz: vz, rx: (Math.random() - 0.5) * 3, rz: (Math.random() - 0.5) * 3 });
  }

  function clearScene() {
    var i;
    for (i = 0; i < blocks.length; i++) disposeMesh(blocks[i].mesh);
    for (i = 0; i < debris.length; i++) disposeMesh(debris[i].mesh);
    if (moving) disposeMesh(moving.mesh);
    blocks = []; debris = []; moving = null;
  }

  function spawnMoving() {
    level++;
    var prev = blocks[blocks.length - 1];
    axis = (level % 2 === 1) ? 'x' : 'z';
    dir = 1;
    speed = Math.min(3.8 + level * 0.12, 9);
    var x = axis === 'x' ? -RANGE : prev.x;
    var z = axis === 'z' ? -RANGE : prev.z;
    moving = makeBlock(x, level * BH, z, prev.w, prev.d, level);
  }

  function reset() {
    clearScene();
    level = 0; combo = 0; over = false; started = false; msgT = 0;
    blocks.push(makeBlock(0, 0, 0, START, START, 0));
    spawnMoving();
    camY = 0;
    bgTarget.setHSL(0.6, 0.35, 0.16);
    scene.background.copy(bgTarget);
    overlay.hidden = true;
    elMsg.hidden = true;
    hint.hidden = false;
    updateHud();
    placeCamera();
  }

  /* ---------- gameplay ---------- */
  function tap() {
    if (!moving || over || paused) return;
    if (!started) { started = true; hint.hidden = true; }

    var prev = blocks[blocks.length - 1];
    var isX = axis === 'x';
    var size = isX ? prev.w : prev.d;
    var delta = isX ? moving.x - prev.x : moving.z - prev.z;
    var ad = Math.abs(delta);

    if (ad >= size) {
      // miss: block falls, game over
      debris.push({ mesh: moving.mesh, vy: 0, vx: isX ? delta * 0.2 : 0, vz: isX ? 0 : delta * 0.2, rx: 1.2, rz: -1.2 });
      moving = null;
      gameOver();
      return;
    }

    if (ad < PERFECT) {
      if (isX) moving.x = prev.x; else moving.z = prev.z;
      combo++;
      if (combo >= 3) {
        if (isX) moving.w = Math.min(START, moving.w + 0.3);
        else moving.d = Math.min(START, moving.d + 0.3);
      }
      showMsg(combo >= 3 ? 'ИДЕАЛЬНО ×' + combo + '  +' : 'ИДЕАЛЬНО ×' + combo);
    } else {
      combo = 0;
      var sgn = delta > 0 ? 1 : -1;
      var center = (isX ? prev.x : prev.z) + delta / 2;
      var newSize = size - ad;
      var cutCenter = center + sgn * size / 2;
      if (isX) {
        addDebris(cutCenter, moving.y, moving.z, ad, moving.d, level, sgn * 0.8, 0);
        moving.x = center; moving.w = newSize;
      } else {
        addDebris(moving.x, moving.y, cutCenter, moving.w, ad, level, 0, sgn * 0.8);
        moving.z = center; moving.d = newSize;
      }
    }

    moving.mesh.scale.set(moving.w, BH, moving.d);
    moving.mesh.position.set(moving.x, moving.y, moving.z);
    blocks.push(moving);
    moving = null;

    if (level > best) { best = level; saveBest(best); }
    bgTarget.setHSL(((level * 7 + 215) % 360) / 360, 0.35, 0.16);
    updateHud();
    spawnMoving();
  }

  function gameOver() {
    over = true;
    if (level - 1 > best) { best = level - 1; saveBest(best); }
    ovScore.textContent = 'Блоков: ' + (level - 1);
    ovBest.textContent = 'Рекорд: ' + best;
    overlay.hidden = false;
    updateHud();
  }

  function showMsg(t) {
    elMsg.textContent = t;
    elMsg.hidden = false;
    msgT = 0.9;
  }

  /* ---------- update / render ---------- */
  function update(dt) {
    var i;
    if (moving && !over) {
      var p = (axis === 'x' ? moving.x : moving.z) + dir * speed * dt;
      if (p > RANGE) { p = RANGE; dir = -1; }
      else if (p < -RANGE) { p = -RANGE; dir = 1; }
      if (axis === 'x') moving.x = p; else moving.z = p;
      moving.mesh.position.set(moving.x, moving.y, moving.z);
    }

    for (i = debris.length - 1; i >= 0; i--) {
      var d = debris[i];
      d.vy -= 26 * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.z += d.rz * dt;
      if (d.mesh.position.y < camY - 30) {
        disposeMesh(d.mesh);
        debris.splice(i, 1);
      }
    }

    var top = Math.max(0, (blocks.length - 1) * BH);
    camY += (top - camY) * Math.min(1, dt * 4);
    scene.background.lerp(bgTarget, Math.min(1, dt * 2));
    placeCamera();

    if (msgT > 0) {
      msgT -= dt;
      if (msgT <= 0) elMsg.hidden = true;
    }
  }

  function placeCamera() {
    if (!camera) return;
    var aspect = W / Math.max(H, 1);
    var viewH = Math.max(9, 10 / aspect);
    var viewW = viewH * aspect;
    camera.left = -viewW / 2; camera.right = viewW / 2;
    camera.top = viewH / 2; camera.bottom = -viewH / 2;
    camera.updateProjectionMatrix();
    var ly = camY + viewH * 0.14;
    camera.position.set(4, 4 + ly, 4);
    camera.lookAt(0, ly, 0);
  }

  function updateHud() {
    elScore.textContent = String(Math.max(level - 1, 0));
    elBest.textContent = 'Рекорд ' + best;
  }

  function measure() {
    if (!wrap || !renderer) return;
    W = wrap.clientWidth || window.innerWidth;
    H = wrap.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H);
    placeCamera();
  }

  function frame(t) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(Math.max((t - last) / 1000, 0), 0.05);
    last = t;
    if (!paused) update(dt);
    renderer.render(scene, camera);
  }

  /* ---------- 3D bootstrap ---------- */
  function setup3D() {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    mount.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    bgTarget = new THREE.Color();
    scene.background = new THREE.Color();
    camera = new THREE.OrthographicCamera(-5, 5, 5, -5, -100, 100);
    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    var sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(3, 8, 2);
    scene.add(sun);
    geom = new THREE.BoxGeometry(1, 1, 1);
    measure();
    reset();
    paused = false;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  /* ---------- public API ---------- */
  function init(container) {
    destroy();
    var myToken = ++token;
    host = container;
    host.innerHTML = '';
    best = readBest();

    wrap = el('div', 'st-wrap');
    mount = el('div', 'st-mount');
    wrap.appendChild(mount);

    var hud = el('div', 'st-hud');
    elScore = el('div', 'st-score', '0');
    elBest = el('div', 'st-best');
    hud.appendChild(elScore); hud.appendChild(elBest);
    wrap.appendChild(hud);

    elMsg = el('div', 'st-msg');
    elMsg.hidden = true;
    wrap.appendChild(elMsg);

    hint = el('div', 'st-hint', 'Тап — поставить блок');
    wrap.appendChild(hint);

    overlay = el('div', 'st-over');
    overlay.hidden = true;
    overlay.appendChild(el('div', 'st-over-title', 'Башня рухнула'));
    ovScore = el('div', 'st-over-score');
    ovBest = el('div', 'st-over-best');
    var again = el('button', 'st-again', 'Заново');
    again.type = 'button';
    overlay.appendChild(ovScore); overlay.appendChild(ovBest); overlay.appendChild(again);
    wrap.appendChild(overlay);

    var loading = el('div', 'st-loading', 'Загрузка 3D…');
    wrap.appendChild(loading);
    host.appendChild(wrap);

    on(wrap, 'pointerdown', function (e) {
      if (e.target === again || over) return;
      e.preventDefault();
      tap();
    });
    on(again, 'click', restart);
    on(window, 'keydown', function (e) {
      if (e.code === 'Space') { e.preventDefault(); if (!over) tap(); }
    });

    loadThree(function (ok) {
      if (myToken !== token || !host) return; // destroyed while loading
      if (loading.parentNode) loading.parentNode.removeChild(loading);
      if (!ok) {
        wrap.appendChild(el('div', 'st-error', 'Не удалось загрузить Three.js. Проверьте соединение.'));
        return;
      }
      try {
        setup3D();
      } catch (e) {
        if (window.console) console.error(e);
        wrap.appendChild(el('div', 'st-error', 'WebGL недоступен на этом устройстве.'));
        return;
      }
      if (window.ResizeObserver) {
        ro = new ResizeObserver(function () { measure(); });
        ro.observe(wrap);
      } else {
        on(window, 'resize', measure);
      }
    });
  }

  function pause() {
    if (!host) return;
    paused = true;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function resume() {
    if (!host || !renderer) return;
    paused = false;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function restart() {
    if (!host || !renderer) return;
    reset();
    resume();
  }

  function destroy() {
    token++;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (ro) { ro.disconnect(); ro = null; }
    for (var i = 0; i < cleanups.length; i++) cleanups[i]();
    cleanups = [];
    if (scene) clearScene();
    if (geom) { geom.dispose(); geom = null; }
    if (renderer) {
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer = null;
    }
    scene = camera = bgTarget = null;
    blocks = []; debris = []; moving = null;
    if (host) host.innerHTML = '';
    host = wrap = mount = null;
  }

  window.Games = window.Games || {};
  window.Games[ID] = { init: init, pause: pause, resume: resume, restart: restart, destroy: destroy };
})();