/*
 * Native Telegram result sharing for MEGA ARCADE.
 * Prepares a real message with a "Играть" URL button, then opens Telegram's native chat picker.
 */
(function () {
  'use strict';

  function cfg() { return window.ARCADE_CONFIG || {}; }
  function tg() { return (window.Telegram && window.Telegram.WebApp) || null; }
  function meta(id) {
    var list = window.ARCADE_CATALOG || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id, title: id, unit: '' };
  }

  var prepared = {};
  var lastSent = {};

  function toast(message) {
    var node = document.createElement('div');
    node.className = 'arcade-toast';
    node.textContent = message;
    document.body.appendChild(node);
    setTimeout(function () { node.classList.add('out'); }, 1800);
    setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 2300);
  }

  function canNativeShare() {
    var t = tg();
    if (!t || !t.initData || !cfg().apiUrl || typeof t.shareMessage !== 'function') return false;
    try {
      return !t.isVersionAtLeast || t.isVersionAtLeast('8.0');
    } catch (e) {
      return false;
    }
  }

  function prepare(id, score) {
    var key = id + ':' + Math.floor(score || 0);
    if (typeof prepared[key] === 'string') return Promise.resolve(prepared[key]);
    if (prepared[key]) return prepared[key];

    var t = tg();
    var endpoint = String(cfg().apiUrl || '').replace(/\/$/, '') + '/api/prepare-share';
    prepared[key] = new Promise(function (resolve) {
      // The service may be waking from Render's free-tier idle state.
      var timer = setTimeout(function () { resolve(null); }, 90000);
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          initData: t.initData,
          game: id,
          score: Math.floor(score || 0)
        })
      }).then(function (response) {
        if (!response.ok) throw new Error('share preparation failed');
        return response.json();
      }).then(function (body) {
        clearTimeout(timer);
        resolve(body && body.ok && body.id ? body.id : null);
      }).catch(function () {
        clearTimeout(timer);
        resolve(null);
      });
    }).then(function (idValue) {
      if (idValue) prepared[key] = idValue;
      else delete prepared[key];
      return idValue;
    });
    return prepared[key];
  }

  var API = {
    param: function (id, score) {
      var value = Math.max(0, Math.floor(score || 0));
      return value > 0 ? 'g_' + id + '_' + value : 'game_' + id;
    },

    link: function (id, score) {
      var config = cfg();
      var username = String(config.botUsername || '').trim().replace(/^@/, '');
      var app = String(config.appShortName || '').trim();
      if (!username) {
        return window.location.href.split('#')[0].split('?')[0] + '?startapp=' + API.param(id, score);
      }
      return 'https://t.me/' + username + (app ? '/' + app : '') + '?startapp=' + API.param(id, score);
    },

    text: function (id, score) {
      var game = meta(id);
      var who = window.ArcadeUser ? window.ArcadeUser.get().first : 'Я';
      return who + ' набрал ' + score + (game.unit ? ' ' + game.unit : '') +
        ' в ' + game.title + ' (MEGA ARCADE). Сможешь больше?';
    },

    parseStart: function () {
      var t = tg();
      var value = null;
      try {
        value = t && t.initDataUnsafe && t.initDataUnsafe.start_param;
      } catch (e) {}
      if (!value) {
        try {
          var query = new URLSearchParams(window.location.search);
          var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          value = query.get('tgWebAppStartParam') || query.get('startapp') || hash.get('tgWebAppStartParam');
        } catch (e) {}
      }
      var challenge = /^g_([a-z0-9]+)_(\d+)$/.exec(value || '');
      var invite = /^game_([a-z0-9]+)$/.exec(value || '');
      if (challenge) return { game: challenge[1], score: parseInt(challenge[2], 10), raw: value };
      if (invite) return { game: invite[1], score: 0, raw: value };
      return value ? { game: '', score: 0, raw: value, invalid: true } : null;
    },

    share: function (id, score) {
      var t = tg();
      var url = API.link(id, score);
      var message = API.text(id, score);
      if (canNativeShare()) {
        var key = id + ':' + Math.floor(score || 0);
        var readyId = prepared[key];

        // Telegram requires shareMessage() to run inside the original user gesture.
        // Never await network preparation and then call shareMessage: the activation
        // is gone by then and Telegram may silently refuse to open the chat picker.
        if (typeof readyId === 'string') {
          try {
            t.shareMessage(readyId, function (sent) {
              if (sent && window.Achievements) window.Achievements.add('share.count', 1);
            });
            return;
          } catch (e) {
            delete prepared[key];
          }
        }

        // Keep preparing in the background for the next tap, but make this tap work
        // immediately through Telegram's share URL / native browser share fallback.
        if (!readyId) prepare(id, score);
        API.shareLegacy(id, score, url, message, t);
        return;
      }
      API.shareLegacy(id, score, url, message, t);
    },

    shareLegacy: function (id, score, url, message, t) {
      if (window.Achievements) window.Achievements.add('share.count', 1);
      var shareUrl = 'https://t.me/share/url?url=' + encodeURIComponent(url) +
        '&text=' + encodeURIComponent(message);
      if (t && t.openTelegramLink && cfg().botUsername) {
        try { t.openTelegramLink(shareUrl); return; } catch (e) {}
      }
      if (navigator.share) {
        navigator.share({ title: 'MEGA ARCADE', text: message, url: url }).catch(function () {});
        return;
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(message + ' ' + url).then(
          function () { toast('Ссылка скопирована'); },
          function () { toast('Не удалось скопировать ссылку'); }
        );
      } else {
        toast('Ссылка: ' + url);
      }
    },

    button: function (id, score) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'share-btn';
      var icon = window.Icons ? window.Icons.html('share', 20) : '';
      button.innerHTML = icon + '<span>Поделиться</span>';
      button.addEventListener('pointerdown', function (event) { event.stopPropagation(); });
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        if (window.ArcadeHaptic) window.ArcadeHaptic.select();
        if (window.ArcadeAudio) window.ArcadeAudio.play('click');
        API.share(id, score);
      });
      return button;
    },

    result: function (id, score, isNewRecord) {
      var config = cfg();
      var t = tg();
      if (!isNewRecord || !score || !config.apiUrl || !t || !t.initData) return;
      var now = Date.now();
      if (lastSent[id] && now - lastSent[id] < 15000) return;
      lastSent[id] = now;
      fetch(String(config.apiUrl).replace(/\/$/, '') + '/api/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          initData: t.initData,
          game: id,
          score: Math.floor(score),
          record: true
        }),
        keepalive: true
      }).catch(function () {});
    },

    mount: function (container, id, score, isRecord) {
      try {
        var old = container.querySelector('.share-btn');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        container.appendChild(API.button(id, score));
        if (canNativeShare()) prepare(id, score);
        if (window.ArcadeBoard) window.ArcadeBoard.submit(id, score);
        API.result(id, score, isRecord);
      } catch (e) {
        if (window.console) console.error('MEGA ARCADE share mount failed:', e);
      }
    },

    toast: toast
  };

  window.ArcadeShare = API;
})();