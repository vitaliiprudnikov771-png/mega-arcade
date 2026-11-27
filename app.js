(function () {
  'use strict';

  window.Games = window.Games || {};

  var tg = (window.Telegram && window.Telegram.WebApp) || null;

  var TABS = [
    { id: 'retro',  label: 'Retro',  color: '#fbbf24' },
    { id: 'chill',  label: 'Chill',  color: '#5eead4' },
    { id: '3d',     label: '3D',     color: '#818cf8' },
    { id: 'horror', label: 'Horror', color: '#f87171' }
  ];

  var CATALOG = [
    { id: 'tanks',    tab: 'retro',  title: 'Tanks',           icon: '🪖', unit: 'очк.',   desc: 'Арена, волны ботов, джойстик и огонь' },
    { id: 'snake',    tab: 'retro',  title: 'Snake',           icon: '🐍', unit: 'очк.',   desc: 'Свайпы, растущая скорость' },
    { id: 'cubehole', tab: 'chill',  title: 'Cube Hole',       icon: '🧊', unit: 'очк.',   desc: 'Скользи кубом и закатывай в лунку' },
    { id: 'memory',   tab: 'chill',  title: 'Memory',          icon: '🃏', unit: 'очк.',   desc: 'Найди все пары, пока идёт время' },
    { id: 'stack',    tab: '3d',     title: 'Stack',           icon: '🏗️', unit: 'блок.',  desc: 'Тап — блок встаёт. Промах режется' },
    { id: 'basement', tab: 'horror', title: 'Basement Escape', icon: '🔦', unit: 'ур.',    desc: 'Тёмный подвал, фонарик и тени' }
  ];

  var els = {
    tabs: document.getElementById('tabs'),
    grid: document.getElementById('grid'),
    view: document.getElementById('game-view'),
    title: document.getElementById('game-title'),
    container: document.getElementById('game-container'),
    loader: document.getElementById('game-loader'),
    back: document.getElementById('btn-back'),
    restart: document.getElementById('btn-restart')
  };

  var state = { tab: 'retro', current: null, opening: false, session: 0 };

  /* ---------- storage ---------- */
  function lsGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (e) { /* ignore */ }
  }
  function bestOf(id) {
    var v = parseInt(lsGet('arcade.' + id + '.best'), 10);
    return isNaN(v) ? 0 : v;
  }

  /* ---------- helpers ---------- */
  function tabById(id) {
    for (var i = 0; i < TABS.length; i++) if (TABS[i].id === id) return TABS[i];
    return TABS[0];
  }
  function gameById(id) {
    for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i];
    return null;
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- viewport (Telegram-aware) ---------- */
  function setAppHeight() {
    var h = (tg && tg.viewportStableHeight) ? tg.viewportStableHeight : window.innerHeight;
    document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
  }

  /* ---------- render hub ---------- */
  function renderTabs() {
    els.tabs.innerHTML = '';
    TABS.forEach(function (t) {
      var b = el('button', 'tab', t.label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(t.id === state.tab));
      b.style.setProperty('--c', t.color);
      b.addEventListener('pointerup', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        selectTab(t.id);
      });
      els.tabs.appendChild(b);
    });
  }

  function renderGrid() {
    var tab = tabById(state.tab);
    els.grid.innerHTML = '';
    els.grid.style.setProperty('--c', tab.color);
    CATALOG.filter(function (g) { return g.tab === state.tab; }).forEach(function (g) {
      var card = el('button', 'card');
      card.type = 'button';
      card.dataset.id = g.id;
      card.style.setProperty('--c', tab.color);
      card.appendChild(el('div', 'card-icon', g.icon));
      card.appendChild(el('div', 'card-title', g.title));
      card.appendChild(el('div', 'card-desc', g.desc));
      var best = bestOf(g.id);
      var bestEl = el('div', 'card-best', best > 0 ? 'Рекорд: ' + best + ' ' + g.unit : 'Новая игра');
      bestEl.dataset.best = g.id;
      card.appendChild(bestEl);
      card.addEventListener('click', function () { openGame(g.id); });
      els.grid.appendChild(card);
    });
  }

  function refreshBests() {
    var nodes = els.grid.querySelectorAll('[data-best]');
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].dataset.best;
      var g = gameById(id);
      var best = bestOf(id);
      nodes[i].textContent = best > 0 ? 'Рекорд: ' + best + ' ' + g.unit : 'Новая игра';
    }
  }

  function selectTab(id) {
    state.tab = id;
    lsSet('arcade.tab', id);
    renderTabs();
    renderGrid();
  }

  /* ---------- game loading ---------- */
  function loadGame(id, cb) {
    if (window.Games[id]) { cb(null); return; }
    var base = 'games/' + id + '/';

    if (!document.querySelector('link[data-game="' + id + '"]')) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = base + 'style.css';
      link.dataset.game = id;
      document.head.appendChild(link);
    }

    var s = document.createElement('script');
    s.src = base + 'game.js';
    s.async = true;
    s.onload = function () { cb(null); };
    s.onerror = function () { cb(new Error('Не удалось загрузить ' + id)); };
    document.head.appendChild(s);
  }

  function showError(meta) {
    els.container.innerHTML = '';
    var box = el('div', 'game-error');
    box.textContent = 'Не удалось запустить «' + meta.title + '». Проверьте соединение и откройте игру ещё раз.';
    els.container.appendChild(box);
  }

  function openGame(id) {
    if (state.current || state.opening) return;
    var meta = gameById(id);
    if (!meta) return;

    state.opening = true;
    var session = ++state.session;

    els.title.textContent = meta.title;
    els.container.innerHTML = '';
    els.view.hidden = false;
    els.loader.hidden = false;
    document.body.classList.add('in-game');
    showBack(true);

    try { history.pushState({ game: id }, '', window.location.href); } catch (e) { /* ignore */ }

    loadGame(id, function (err) {
      if (session !== state.session) return; // closed while loading
      state.opening = false;
      els.loader.hidden = true;
      var api = window.Games[id];
      if (err || !api) { showError(meta); return; }
      state.current = { id: id, api: api };
      try {
        api.init(els.container);
      } catch (e) {
        if (window.console) console.error(e);
        state.current = null;
        showError(meta);
      }
    });
  }

  function closeGame(fromPop) {
    if (els.view.hidden) return;
    state.session++;
    if (state.current) {
      try { state.current.api.destroy(); } catch (e) { if (window.console) console.error(e); }
    }
    state.current = null;
    state.opening = false;
    els.container.innerHTML = '';
    els.view.hidden = true;
    els.loader.hidden = true;
    document.body.classList.remove('in-game');
    showBack(false);
    refreshBests();
    if (!fromPop) {
      try { if (history.state && history.state.game) history.back(); } catch (e) { /* ignore */ }
    }
  }

  function showBack(visible) {
    if (!tg || !tg.BackButton) return;
    try { if (visible) tg.BackButton.show(); else tg.BackButton.hide(); } catch (e) { /* ignore */ }
  }

  /* ---------- wiring ---------- */
  els.back.addEventListener('click', function () { closeGame(false); });
  els.restart.addEventListener('click', function () {
    var c = state.current;
    if (!c) return;
    try { c.api.restart(); } catch (e) { if (window.console) console.error(e); }
  });

  window.addEventListener('popstate', function () {
    if (!els.view.hidden) closeGame(true);
  });

  function pauseCurrent() {
    var c = state.current;
    if (c) { try { c.api.pause(); } catch (e) { /* ignore */ } }
  }
  function resumeCurrent() {
    var c = state.current;
    if (c) { try { c.api.resume(); } catch (e) { /* ignore */ } }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseCurrent(); else resumeCurrent();
  });

  // Block context menu / long-press selection inside the game area.
  els.view.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.addEventListener('resize', setAppHeight);

  /* ---------- Telegram bootstrap ---------- */
  if (tg) {
    try { tg.ready(); } catch (e) { /* ignore */ }
    try { tg.expand(); } catch (e) { /* ignore */ }
    try { if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); } catch (e) { /* ignore */ }
    try { tg.setHeaderColor('#0b0d12'); } catch (e) { /* ignore */ }
    try { tg.setBackgroundColor('#0b0d12'); } catch (e) { /* ignore */ }
    try { tg.BackButton.onClick(function () { closeGame(false); }); } catch (e) { /* ignore */ }
    try { tg.onEvent('viewportChanged', setAppHeight); } catch (e) { /* ignore */ }
    try { tg.onEvent('deactivated', pauseCurrent); } catch (e) { /* ignore */ }
    try { tg.onEvent('activated', resumeCurrent); } catch (e) { /* ignore */ }
  }

  /* ---------- start ---------- */
  setAppHeight();
  var savedTab = lsGet('arcade.tab');
  if (savedTab && tabById(savedTab).id === savedTab) state.tab = savedTab;
  renderTabs();
  renderGrid();
})();
