/*
 * ArcadeUser — the current player (real Telegram name + avatar, placeholders in a plain browser).
 *   ArcadeUser.get()            -> { id, name, first, photo, tg }
 *   ArcadeUser.avatar(u, size)  -> <span class="ua"> with <img> or a coloured initial
 *   ArcadeUser.name()           -> display name
 */
(function () {
  'use strict';

  var cached = null;

  function tgUser() {
    try {
      var w = window.Telegram && window.Telegram.WebApp;
      var u = w && w.initDataUnsafe && w.initDataUnsafe.user;
      return u && u.id ? u : null;
    } catch (e) { return null; }
  }

  function guest() {
    var g = null;
    try { g = JSON.parse(localStorage.getItem('arcade.guest')); } catch (e) { g = null; }
    if (!g || !g.id) {
      g = { id: 'g' + Math.floor(Math.random() * 1e9).toString(36), name: 'Гость' };
      try { localStorage.setItem('arcade.guest', JSON.stringify(g)); } catch (e) { /* ignore */ }
    }
    return g;
  }

  function hue(id) {
    var s = String(id), h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  var API = {
    get: function () {
      var t = tgUser();
      if (t) {
        var name = ((t.first_name || '') + (t.last_name ? ' ' + t.last_name : '')).trim() || t.username || 'Игрок';
        return { id: 't' + t.id, name: name, first: t.first_name || name, photo: t.photo_url || '', tg: true };
      }
      if (!cached) { var g = guest(); cached = { id: g.id, name: g.name, first: g.name, photo: '', tg: false }; }
      return cached;
    },
    name: function () { return API.get().name; },
    hue: hue,

    // Avatar element. Falls back to a gradient circle with the first letter if the photo is missing or fails to load.
    avatar: function (u, size) {
      u = u || API.get();
      size = size || 36;
      var box = document.createElement('span');
      box.className = 'ua';
      box.style.width = box.style.height = size + 'px';
      box.style.fontSize = Math.round(size * 0.46) + 'px';
      var h = hue(u.id || u.name);
      function letter() {
        box.innerHTML = '';
        box.style.background = 'linear-gradient(135deg, hsl(' + h + ',75%,58%), hsl(' + ((h + 50) % 360) + ',70%,42%))';
        box.textContent = (String(u.name || '?').trim().charAt(0) || '?').toUpperCase();
      }
      if (u.photo) {
        var img = document.createElement('img');
        img.alt = ''; img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
        img.onerror = letter;
        img.src = u.photo;
        box.appendChild(img);
      } else letter();
      return box;
    }
  };

  window.ArcadeUser = API;
})();
