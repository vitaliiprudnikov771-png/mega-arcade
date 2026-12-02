/*
 * ArcadeBoard — Top-10 per game.
 *   Local board lives in localStorage ("arcade.lb.<game>"); when config.apiUrl is set the bot backend
 *   (GET/POST <apiUrl>/api/leaderboard) supplies the shared board with real Telegram names and photos.
 *
 *   ArcadeBoard.submit(game, score)           -> { rank, best }   (position changes only when the score beats the player's own best)
 *   ArcadeBoard.top(game, challenge)          -> local entries (+ optional friend's challenge row)
 *   ArcadeBoard.fetch(game, cb)               -> cb(entries, source)  server first, local fallback
 *   ArcadeBoard.showStart(container, game, o) -> top overlay shown on a game's start screen when it was opened from a link
 */
(function () {
  'use strict';

  var MAX = 10;
  function cfg() { return window.ARCADE_CONFIG || {}; }
  function user() { return window.ArcadeUser ? window.ArcadeUser.get() : { id: 'guest', name: 'Гость', photo: '' }; }
  function key(g) { return 'arcade.lb.' + g; }
  function read(g) {
    try { var a = JSON.parse(localStorage.getItem(key(g))); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function write(g, a) { try { localStorage.setItem(key(g), JSON.stringify(a)); } catch (e) { /* ignore */ } }
  function meta(g) {
    var list = window.ARCADE_CATALOG || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === g) return list[i];
    return { title: g, unit: '' };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sorted(a) { return a.slice().sort(function (x, y) { return y.score - x.score || (x.t || 0) - (y.t || 0); }); }

  var API = {
    submit: function (game, score) {
      score = Math.floor(score || 0);
      if (score <= 0) return { rank: 0, best: false };
      var me = user(), a = read(game), mine = null, i;
      for (i = 0; i < a.length; i++) if (a[i].id === me.id) { mine = a[i]; break; }
      var best = false;
      if (!mine) { mine = { id: me.id, name: me.name, photo: me.photo || '', score: score, t: Date.now() }; a.push(mine); best = true; }
      else {
        mine.name = me.name; mine.photo = me.photo || '';
        if (score > mine.score) { mine.score = score; mine.t = Date.now(); best = true; }
      }
      a = sorted(a).slice(0, 50);
      write(game, a);
      var rank = 0;
      for (i = 0; i < a.length; i++) if (a[i].id === me.id) { rank = i + 1; break; }
      return { rank: rank, best: best };
    },

    top: function (game, challenge) {
      var me = user(), a = read(game).map(function (e) { return { id: e.id, name: e.name, photo: e.photo, score: e.score, me: e.id === me.id }; });
      if (challenge && challenge.score > 0) a.push({ id: 'challenge', name: 'Вызов друга', photo: '', score: challenge.score, challenge: true });
      return sorted(a).slice(0, MAX);
    },

    fetch: function (game, cb, challenge) {
      var c = cfg(), done = false;
      function local() { if (done) return; done = true; cb(API.top(game, challenge), 'local'); }
      if (!c.apiUrl || typeof fetch !== 'function') { local(); return; }
      var tg = window.Telegram && window.Telegram.WebApp, url = c.apiUrl.replace(/\/$/, '') + '/api/leaderboard';
      var timer = setTimeout(local, 3500);
      var req = (tg && tg.initData)
        ? fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: tg.initData, game: game }) })
        : fetch(url + '?game=' + encodeURIComponent(game));
      req.then(function (r) { return r.json(); }).then(function (j) {
        clearTimeout(timer);
        if (done) return;
        if (!j || !j.ok || !Array.isArray(j.top)) { local(); return; }
        done = true;
        var a = j.top.map(function (e) { return { id: e.id || e.name, name: e.name, photo: e.photo || '', score: e.score, me: !!e.me }; });
        if (challenge && challenge.score > 0) a.push({ id: 'challenge', name: 'Вызов друга', photo: '', score: challenge.score, challenge: true });
        cb(sorted(a).slice(0, MAX), 'server');
      }).catch(function () { clearTimeout(timer); local(); });
    },

    // DOM list for a set of entries
    list: function (entries, unit) {
      var box = document.createElement('div');
      box.className = 'lb-list';
      if (!entries.length) {
        var e0 = document.createElement('div'); e0.className = 'lb-empty'; e0.textContent = 'Пока пусто. Стань первым в рейтинге.';
        box.appendChild(e0); return box;
      }
      entries.forEach(function (e, i) {
        var row = document.createElement('div');
        row.className = 'lb-row' + (e.me ? ' me' : '') + (e.challenge ? ' ch' : '') + (i < 3 ? ' top' + (i + 1) : '');
        var rk = document.createElement('span'); rk.className = 'lb-rank'; rk.textContent = String(i + 1);
        row.appendChild(rk);
        if (e.challenge && window.Icons) { var ci = document.createElement('span'); ci.className = 'ua ch-ico'; ci.innerHTML = window.Icons.html('flag', 18); row.appendChild(ci); }
        else if (window.ArcadeUser) row.appendChild(window.ArcadeUser.avatar({ id: e.id, name: e.name, photo: e.photo }, 34));
        var nm = document.createElement('span'); nm.className = 'lb-name'; nm.innerHTML = esc(e.me ? e.name + ' (ты)' : e.name);
        var sc = document.createElement('span'); sc.className = 'lb-score'; sc.textContent = e.score + (unit ? ' ' + unit : '');
        row.appendChild(nm); row.appendChild(sc);
        box.appendChild(row);
      });
      return box;
    },

    // Overlay pinned to the top of a game's container. Fades out on the player's first tap in the game.
    showStart: function (container, game, o) {
      o = o || {};
      var m = meta(game), old = container.querySelector('.lb-overlay');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var ov = document.createElement('div');
      ov.className = 'lb-overlay';
      var head = document.createElement('div'); head.className = 'lb-head';
      var ttl = document.createElement('div'); ttl.className = 'lb-title';
      ttl.innerHTML = (window.Icons ? window.Icons.html('trophy', 18) : '') + '<span>Топ-10 · ' + esc(m.title) + '</span>';
      var x = document.createElement('button'); x.type = 'button'; x.className = 'lb-x'; x.setAttribute('aria-label', 'Скрыть');
      x.innerHTML = window.Icons ? window.Icons.html('close', 16) : 'x';
      head.appendChild(ttl); head.appendChild(x);
      var body = document.createElement('div'); body.className = 'lb-body';
      body.appendChild(API.list([], m.unit));
      body.firstChild.firstChild.textContent = 'Загружаем рейтинг…';
      ov.appendChild(head); ov.appendChild(body);
      container.appendChild(ov);

      var gone = false;
      function hide() {
        if (gone) return; gone = true;
        ov.classList.add('out');
        container.removeEventListener('pointerdown', onTap, true);
        setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 380);
      }
      function onTap(e) { if (!ov.contains(e.target)) setTimeout(hide, 60); }
      x.addEventListener('click', function (e) { e.stopPropagation(); hide(); });
      container.addEventListener('pointerdown', onTap, true);

      API.fetch(game, function (entries) {
        if (gone) return;
        body.innerHTML = '';
        body.appendChild(API.list(entries, m.unit));
        if (o.challenge && o.challenge.score > 0) {
          var hint = document.createElement('div'); hint.className = 'lb-hint';
          hint.textContent = 'Друг набрал ' + o.challenge.score + (m.unit ? ' ' + m.unit : '') + '. Побей!';
          body.appendChild(hint);
        }
      }, o.challenge);
      return { hide: hide };
    }
  };

  window.ArcadeBoard = API;
})();
