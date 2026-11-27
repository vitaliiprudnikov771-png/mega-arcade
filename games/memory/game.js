(function () {
  'use strict';

  var ID = 'memory';
  var KEY = 'arcade.memory.best';
  var EMOJI = ['🍎', '🍌', '🍇', '🍓', '🍒', '🍑', '🥝', '🍍', '🥑', '🌽', '🍕', '🍔',
               '🍩', '🍪', '🎈', '⚽', '🎲', '🚀', '🐱', '🐶', '🦊', '🐼', '🐸', '🦄'];
  var ROUNDS = [6, 8, 10, 12];

  var host = null, wrap = null, board = null;
  var elScore, elRound, elBar, elTime, banner, overlay, ovTitle, ovScore, ovBest;
  var raf = 0, last = 0, paused = false, ro = null;
  var best = 0;
  var g = null;
  var cleanups = [];
  var lastTimeInt = -1;

  /* ---------- utils ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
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

  /* ---------- game ---------- */
  function reset() {
    g = {
      score: 0, round: 0, pairs: 0, pairsLeft: 0, cards: [], first: null, second: null,
      lockT: 0, doneT: 0, time: 0, maxTime: 1, combo: 0, over: false
    };
    overlay.hidden = true;
    banner.hidden = true;
    startRound(1);
  }

  function startRound(n) {
    var pairs = ROUNDS[Math.min(n - 1, ROUNDS.length - 1)];
    var cols = pairs === 6 ? 3 : 4;
    var rows = (pairs * 2) / cols;

    g.round = n;
    g.pairs = pairs;
    g.pairsLeft = pairs;
    g.first = g.second = null;
    g.lockT = 0;
    g.doneT = 0;
    g.combo = 0;
    g.maxTime = Math.max(pairs * 3.5, pairs * 5 + 8 - (n - 1) * 2);
    g.time = g.maxTime;
    banner.hidden = true;

    var syms = shuffle(EMOJI.slice()).slice(0, pairs);
    var deck = shuffle(syms.concat(syms));

    board.innerHTML = '';
    board.style.setProperty('--cols', cols);
    board.style.setProperty('--rows', rows);
    g.cards = [];
    for (var i = 0; i < deck.length; i++) {
      var b = el('button', 'mm-card');
      b.type = 'button';
      b.dataset.i = String(i);
      var inner = el('span', 'mm-in');
      inner.appendChild(el('span', 'mm-face mm-back', '?'));
      inner.appendChild(el('span', 'mm-face mm-front', deck[i]));
      b.appendChild(inner);
      board.appendChild(b);
      g.cards.push({ sym: deck[i], open: false, matched: false, el: b });
    }
    fitFont();
    updateHud();
  }

  function addScore(n) {
    g.score += n;
    if (g.score > best) { best = g.score; saveBest(best); }
  }

  function pick(i) {
    if (!g || g.over || g.doneT > 0 || g.second || paused) return;
    var c = g.cards[i];
    if (!c || c.open || c.matched) return;
    c.open = true;
    c.el.classList.add('open');
    if (!g.first) { g.first = c; return; }
    g.second = c;
    if (g.first.sym === c.sym) {
      g.first.matched = c.matched = true;
      g.first.el.classList.add('done');
      c.el.classList.add('done');
      addScore(10 + g.combo * 5);
      g.combo++;
      g.pairsLeft--;
      g.first = g.second = null;
      if (g.pairsLeft === 0) roundComplete();
      updateHud();
    } else {
      g.combo = 0;
      g.lockT = 0.65;
    }
  }

  function roundComplete() {
    var bonus = Math.floor(g.time) * 2;
    addScore(bonus);
    banner.textContent = 'Раунд ' + g.round + ' пройден!  +' + bonus + ' за время';
    banner.hidden = false;
    g.doneT = 1.4;
  }

  function die() {
    g.over = true;
    for (var i = 0; i < g.cards.length; i++) {
      if (!g.cards[i].matched) g.cards[i].el.classList.add('open');
    }
    if (g.score > best) { best = g.score; saveBest(best); }
    ovScore.textContent = 'Счёт: ' + g.score + ' · Раунд ' + g.round;
    ovBest.textContent = 'Рекорд: ' + best;
    overlay.hidden = false;
  }

  function update(dt) {
    if (g.over) return;
    if (g.doneT > 0) {
      g.doneT -= dt;
      if (g.doneT <= 0) startRound(g.round + 1);
      return;
    }
    if (g.lockT > 0) {
      g.lockT -= dt;
      if (g.lockT <= 0) {
        g.first.open = false; g.second.open = false;
        g.first.el.classList.remove('open');
        g.second.el.classList.remove('open');
        g.first = g.second = null;
      }
    }
    g.time -= dt;
    if (g.time <= 0) { g.time = 0; updateTime(); die(); return; }
    updateTime();
  }

  /* ---------- HUD ---------- */
  function updateHud() {
    elScore.textContent = '★ ' + g.score;
    elRound.textContent = 'Раунд ' + g.round + ' · рекорд ' + Math.max(best, g.score);
    lastTimeInt = -1;
    updateTime();
  }
  function updateTime() {
    elBar.style.transform = 'scaleX(' + clamp(g.time / g.maxTime, 0, 1).toFixed(3) + ')';
    var t = Math.ceil(g.time);
    if (t !== lastTimeInt) {
      lastTimeInt = t;
      elTime.textContent = t + ' c';
      elBar.classList.toggle('low', g.time < Math.min(8, g.maxTime * 0.25));
    }
  }

  function fitFont() {
    if (!board || !g || !g.cards.length) return;
    var r = g.cards[0].el.getBoundingClientRect();
    var s = Math.min(r.width, r.height);
    if (s > 0) board.style.setProperty('--fs', Math.round(s * 0.52) + 'px');
  }

  /* ---------- loop ---------- */
  function frame(t) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(Math.max((t - last) / 1000, 0), 0.1);
    last = t;
    if (!paused) update(dt);
  }

  /* ---------- public API ---------- */
  function init(container) {
    destroy();
    host = container;
    host.innerHTML = '';
    best = readBest();

    wrap = el('div', 'mm-wrap');
    var hud = el('div', 'mm-hud');
    elScore = el('div', 'mm-score');
    elRound = el('div', 'mm-round');
    elTime = el('div', 'mm-time');
    hud.appendChild(elScore); hud.appendChild(elRound); hud.appendChild(elTime);
    wrap.appendChild(hud);

    var barWrap = el('div', 'mm-barwrap');
    elBar = el('div', 'mm-bar');
    barWrap.appendChild(elBar);
    wrap.appendChild(barWrap);

    board = el('div', 'mm-board');
    wrap.appendChild(board);

    banner = el('div', 'mm-banner');
    banner.hidden = true;
    wrap.appendChild(banner);

    overlay = el('div', 'mm-over');
    overlay.hidden = true;
    ovTitle = el('div', 'mm-over-title', 'Время вышло');
    ovScore = el('div', 'mm-over-score');
    ovBest = el('div', 'mm-over-best');
    var again = el('button', 'mm-again', 'Заново');
    again.type = 'button';
    overlay.appendChild(ovTitle); overlay.appendChild(ovScore); overlay.appendChild(ovBest); overlay.appendChild(again);
    wrap.appendChild(overlay);
    host.appendChild(wrap);

    on(board, 'pointerdown', function (e) {
      var t = e.target;
      while (t && t !== board && !(t.classList && t.classList.contains('mm-card'))) t = t.parentNode;
      if (!t || t === board) return;
      e.preventDefault();
      pick(parseInt(t.dataset.i, 10));
    });
    on(again, 'click', restart);

    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { fitFont(); });
      ro.observe(board);
    } else {
      on(window, 'resize', fitFont);
    }

    reset();
    paused = false;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function pause() {
    if (!host) return;
    paused = true;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function resume() {
    if (!host) return;
    paused = false;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  function restart() {
    if (!host) return;
    reset();
    resume();
  }

  function destroy() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (ro) { ro.disconnect(); ro = null; }
    for (var i = 0; i < cleanups.length; i++) cleanups[i]();
    cleanups = [];
    if (host) host.innerHTML = '';
    host = wrap = board = null;
    g = null;
  }

  window.Games = window.Games || {};
  window.Games[ID] = { init: init, pause: pause, resume: resume, restart: restart, destroy: destroy };
})();