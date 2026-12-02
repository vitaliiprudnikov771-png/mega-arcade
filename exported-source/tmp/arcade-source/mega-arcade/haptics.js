/*
 * ArcadeHaptic — Telegram.WebApp.HapticFeedback with a navigator.vibrate fallback.
 * Hooked into ArcadeAudio.play(), so every game that plays sounds also gets haptics for free
 * (shots, eating, hits, losing, clicks...). Games may also call it directly.
 */
(function () {
  'use strict';
  var KEY = 'arcade.haptics';
  var enabled = true;
  try { enabled = window.localStorage.getItem(KEY) !== '0'; } catch (e) { /* ignore */ }
  var last = 0;

  function hf() {
    var t = window.Telegram && window.Telegram.WebApp;
    return (t && t.HapticFeedback) || null;
  }
  function allowed() {
    if (!enabled) return false;
    var n = (window.performance || Date).now();
    if (n - last < 35) return false;
    last = n;
    return true;
  }
  function vib(p) {
    try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ }
  }

  var API = {
    isEnabled: function () { return enabled; },
    setEnabled: function (v) {
      enabled = !!v;
      try { window.localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (e) { /* ignore */ }
    },
    impact: function (style) {                       // light | medium | heavy | rigid | soft
      if (!allowed()) return;
      var h = hf();
      try { if (h) { h.impactOccurred(style || 'light'); return; } } catch (e) { /* ignore */ }
      vib(style === 'heavy' || style === 'rigid' ? 30 : style === 'medium' ? 16 : 8);
    },
    notify: function (type) {                        // success | warning | error
      if (!allowed()) return;
      var h = hf();
      try { if (h) { h.notificationOccurred(type || 'success'); return; } } catch (e) { /* ignore */ }
      vib(type === 'error' ? [40, 40, 40] : type === 'warning' ? [20, 30, 20] : [12, 40, 12]);
    },
    select: function () {
      if (!allowed()) return;
      var h = hf();
      try { if (h) { h.selectionChanged(); return; } } catch (e) { /* ignore */ }
      vib(5);
    },
    light: function () { API.impact('light'); },
    medium: function () { API.impact('medium'); },
    heavy: function () { API.impact('heavy'); },
    success: function () { API.notify('success'); },
    warning: function () { API.notify('warning'); },
    error: function () { API.notify('error'); },

    // sound name -> haptic
    forSound: function (name) {
      switch (name) {
        case 'click': case 'tick': case 'flip': case 'swoosh': API.select(); break;
        case 'shoot': case 'jump': case 'flap': case 'merge': case 'drop': API.impact('light'); break;
        case 'eat': case 'coin': case 'match': case 'powerup': API.impact('medium'); break;
        case 'hit': API.impact('heavy'); break;
        case 'explosion': API.impact('rigid'); break;
        case 'perfect': case 'win': case 'achievement': API.notify('success'); break;
        case 'poison': case 'error': API.notify('warning'); break;
        case 'lose': API.notify('error'); break;
        default: break;
      }
    }
  };

  window.ArcadeHaptic = API;
})();
