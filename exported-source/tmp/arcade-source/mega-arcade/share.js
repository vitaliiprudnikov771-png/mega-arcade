/*
 * ArcadeShare — sharing results through Telegram.
 *
 *   ArcadeShare.result(gameId, score, isNewRecord)   // call once at game over
 *   ArcadeShare.button(gameId, score)                 // returns a ready "Поделиться" <button> for the game-over screen
 *
 * How it works (see docs/CHATGPT_TZ.md):
 *   - share  -> opens the Telegram share sheet with a deep link  https://t.me/<bot>[/<app>]?startapp=g_<game>_<score>
 *   - the friend opens the link, the hub reads start_param and shows a "beat my score" challenge
 *   - new record -> POST {initData, game, score} to <apiUrl>/api/result ; the bot validates it and
 *     sends a message with a "Играть" button to the player's chat (from the bot, not from the user)
 */
(function () {
  'use strict';

  function cfg() { return window.ARCADE_CONFIG || {}; }
  function tg() { return (window.Telegram && window.Telegram.WebApp) || null; }
  function meta(id) {
    var c = window.ARCADE_CATALOG || [];
    for (var i = 0; i < c.length; i++) if (c[i].id === id) return c[i];
    return { id: id, title: id, unit: '' };
  }

  var lastSent = {};

  function toast(text) {
    var t = document.createElement('div');
    t.className = 'arcade-toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 1800);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2300);
  }


      function shareGame(gameId, score) {
        var link = API.link(gameId, score), text = API.text(gameId, score), t = tg();
        if (window.Achievements) window.Achievements.add('share.count', 1);
        if (cfg().useInlineShare && t && typeof t.switchInlineQuery === 'function') {
          // Optional legacy path. It stays disabled in config when no inline bot backend is running.
          try { t.switchInlineQuery(API.param(gameId, score), ['users', 'groups']); return; } catch (e) { /* fall through */ }
        }
        if (!link) {
          toast('Укажи botUsername в config.js (без @), чтобы создать ссылку Mini App.');
          return;
        }
        var shareUrl = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text);
        if (t && typeof t.openTelegramLink === 'function') {
          try { t.openTelegramLink(shareUrl); return; } catch (e) { /* fall through */ }
        }
        if (navigator.share) {
          navigator.share({ title: 'MEGA ARCADE', text: text, url: link }).catch(function () { /* cancelled */ });
          return;
        }
        var full = text + ' ' + link;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(full).then(function () { toast('Ссылка скопирована'); }, function () { toast(full); });
        } else {
          toast('Ссылка: ' + full);
        }
      }

  var API = {
    param: function (id, score) {
      var n = Math.max(0, Math.floor(score || 0));
      return n > 0 ? 'g_' + id + '_' + n : 'game_' + id;   // game_<id> = plain invite, g_<id>_<score> = challenge
    },

    link: function (id, score) {
      var c = cfg();
      var username = String(c.botUsername || '').trim().replace(/^@/, '');
      var app = String(c.appShortName || 'play').trim();
      if (!username || !app) return '';
      return 'https://t.me/' + username + '/' + app + '?startapp=' + API.param(id, score);
    },

    text: function (id, score) {
      var m = meta(id);
      var who = window.ArcadeUser ? window.ArcadeUser.get().first : 'Я';
      return '🏆 ' + who + ' набрал ' + score + (m.unit ? ' ' + m.unit : '') + ' в ' + m.title + ' (MEGA ARCADE). Сможешь больше?';
    },

    // Reads a challenge from the launch link: ?startapp=g_tanks_120
    parseStart: function () {
      var t = tg(), p = null;
      try { p = t && t.initDataUnsafe && t.initDataUnsafe.start_param; } catch (e) { /* ignore */ }
      if (!p) {
        try {
          var q = new URLSearchParams(window.location.search), h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          p = q.get('tgWebAppStartParam') || q.get('startapp') || h.get('tgWebAppStartParam');
        } catch (e) { /* ignore */ }
      }
      var m = /^g_([a-z0-9]+)_(\d+)$/.exec(p || ''), n = /^game_([a-z0-9]+)$/.exec(p || '');
      if (m) return { game: m[1], score: parseInt(m[2], 10), raw: p };
      if (n) return { game: n[1], score: 0, raw: p };
      return p ? { game: '', score: 0, raw: p, invalid: true } : null;
    },

    share: shareGame,

    button: function (id, score) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'share-btn';
      var ic = window.Icons ? window.Icons.html('share', 20) : '';
      b.innerHTML = ic + '<span>Поделиться</span>';
      b.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (window.ArcadeHaptic) window.ArcadeHaptic.select();
        if (window.ArcadeAudio) window.ArcadeAudio.play('click');
        API.share(id, score);
      });
      return b;
    },

    // Call once when a run ends. Posts new records to the bot backend (if configured).
    result: function (id, score, isNewRecord) {
      var c = cfg(), t = tg();
      if (!isNewRecord || !score || !c.apiUrl || !t || !t.initData) return;
      var now = Date.now();
      if (lastSent[id] && now - lastSent[id] < 15000) return;
      lastSent[id] = now;
      try {
        fetch(c.apiUrl.replace(/\/$/, '') + '/api/result', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ initData: t.initData, game: id, score: Math.floor(score), record: true }),
          keepalive: true
        }).catch(function () { /* network errors never break a game */ });
      } catch (e) { /* ignore */ }
    },

    // One call for a game-over screen: puts a fresh share button into `container` and reports the result once.
    mount: function (container, id, score, isRecord) {
      try {
        var old = container.querySelector('.share-btn');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        container.appendChild(API.button(id, score));
        if (window.ArcadeBoard) window.ArcadeBoard.submit(id, score);
        API.result(id, score, isRecord);
      } catch (e) { /* never break a game */ }
    },

    toast: toast
  };

  window.ArcadeShare = API;
})();
