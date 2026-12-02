(function () {
  'use strict';

  window.Games = window.Games || {};

  var tg = (window.Telegram && window.Telegram.WebApp) || null;
  var Icons = window.Icons || { html: function () { return ''; } };
  var Audio = window.ArcadeAudio || { play: function () {}, isMuted: function () { return false; }, toggle: function () {}, onChange: function () {} };
  var Ach = window.Achievements || { add: function () {}, max: function () {}, list: function () { return []; }, count: function () { return 0; }, catalog: [] };

  var TABS = window.ARCADE_TABS || [];
  var CATALOG = window.ARCADE_CATALOG || [];
  var Haptic = window.ArcadeHaptic || { select: function () {}, impact: function () {}, notify: function () {} };
  var Share = window.ArcadeShare || { parseStart: function () { return null; } };

  var els = {
    tabs: document.getElementById('tabs'),
    grid: document.getElementById('grid'),
    view: document.getElementById('game-view'),
    title: document.getElementById('game-title'),
    container: document.getElementById('game-container'),
    loader: document.getElementById('game-loader'),
    back: document.getElementById('btn-back'),
    restart: document.getElementById('btn-restart'),
    gsound: document.getElementById('btn-gsound'),
    featured: document.getElementById('featured'),
    splash: document.getElementById('splash'),
    splashFill: document.getElementById('splash-fill'),
    ach: document.getElementById('btn-ach'),
    sound: document.getElementById('btn-sound'),
    achView: document.getElementById('ach-view'),
    achClose: document.getElementById('ach-close'),
    achList: document.getElementById('ach-list'),
    achSub: document.getElementById('ach-sub'),
    achFill: document.getElementById('ach-bar-fill')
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
  function press(node, fn) {
    node.addEventListener('click', function (e) { Audio.play('click'); Haptic.select(); fn(e); });
  }

  /* ---------- viewport (Telegram-aware) ---------- */
  function setAppHeight() {
    var h = (tg && tg.viewportStableHeight) ? tg.viewportStableHeight : window.innerHeight;
    document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
  }

  /* ---------- static icon buttons ---------- */
  function renderStatic() {
    els.back.innerHTML = Icons.html('back', 20) + '<span>Меню</span>';
    els.restart.innerHTML = Icons.html('restart', 22);
    els.achClose.innerHTML = Icons.html('close', 22);
    renderAchButton();
    renderSoundButtons();
  }

  function renderAchButton() {
    els.ach.innerHTML = Icons.html('trophy', 24);
    var n = Ach.count();
    if (n > 0) {
      var b = el('span', 'badge', String(n));
      els.ach.appendChild(b);
    }
  }

  function renderSoundButtons() {
    var name = Audio.isMuted() ? 'mute' : 'volume';
    els.sound.innerHTML = Icons.html(name, 24);
    els.gsound.innerHTML = Icons.html(name, 22);
    els.sound.setAttribute('aria-pressed', String(Audio.isMuted()));
    els.gsound.setAttribute('aria-pressed', String(Audio.isMuted()));
  }

  /* ---------- hub ---------- */
  function renderTabs() {
    els.tabs.innerHTML = '';
    TABS.forEach(function (t) {
      var b = el('button', 'tab', t.label);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(t.id === state.tab));
      b.style.setProperty('--c', t.color);
      b.addEventListener('click', function () { Audio.play('click'); Haptic.select(); selectTab(t.id); });
      els.tabs.appendChild(b);
    });
  }

  function bestText(g) {
    var best = bestOf(g.id);
    return best > 0 ? 'Рекорд: ' + best + ' ' + g.unit : 'Новая игра';
  }

  function renderGrid() {
    var tab = tabById(state.tab);
    els.grid.innerHTML = '';
    CATALOG.filter(function (g) { return g.tab === state.tab && !g.flagship; }).forEach(function (g) {
      var card = el('button', 'card');
      card.type = 'button';
      card.dataset.id = g.id;
      card.style.setProperty('--c', tab.color);
      var ic = el('div', 'card-icon');
      ic.innerHTML = Icons.html(g.icon, 30);
      card.appendChild(ic);
      card.appendChild(el('div', 'card-title', g.title));
      card.appendChild(el('div', 'card-desc', g.desc));
      var bestEl = el('div', 'card-best', bestText(g));
      bestEl.dataset.best = g.id;
      card.appendChild(bestEl);
      card.addEventListener('click', function () { Audio.play('click'); Haptic.impact('light'); openGame(g.id); });
      els.grid.appendChild(card);
    });
  }

  /* ---------- flagship card ---------- */
  function renderFeatured() {
    els.featured.innerHTML = '';
    CATALOG.filter(function (g) { return g.flagship; }).forEach(function (g) {
      var card = el('button', 'featured');
      card.type = 'button';
      card.dataset.id = g.id;
      var art = el('div', 'featured-art');
      art.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>';
      var body = el('div', 'featured-body');
      body.appendChild(el('div', 'featured-tag', 'Флагман'));
      var ttl = el('div', 'featured-title');
      ttl.innerHTML = Icons.html(g.icon, 26) + '<span></span>';
      ttl.lastChild.textContent = g.title;
      body.appendChild(ttl);
      body.appendChild(el('div', 'featured-desc', g.desc));
      var row = el('div', 'featured-row');
      var bestEl = el('div', 'featured-best', bestText(g));
      bestEl.dataset.best = g.id;
      row.appendChild(bestEl);
      var go = el('div', 'featured-go');
      go.innerHTML = Icons.html('play', 18) + '<span>Играть</span>';
      row.appendChild(go);
      body.appendChild(row);
      card.appendChild(art);
      card.appendChild(body);
      card.addEventListener('click', function () { Audio.play('click'); Haptic.impact('medium'); openGame(g.id); });
      els.featured.appendChild(card);
    });
  }

  /* ---------- player profile (real Telegram name + avatar) ---------- */
  function renderProfile() {
    var box = document.getElementById('profile');
    if (!box || !window.ArcadeUser) return;
    var u = window.ArcadeUser.get(), list = Ach.list(), done = 0;
    list.forEach(function (a) { if (a.unlocked) done++; });
    box.innerHTML = '';
    box.appendChild(window.ArcadeUser.avatar(u, 40));
    var t = el('div', 'profile-txt');
    t.appendChild(el('b', null, u.name));
    t.appendChild(el('span', null, 'Достижения: ' + done + ' из ' + list.length + (u.tg ? '' : ' · гостевой режим')));
    box.appendChild(t);
    box.onclick = function () { Audio.play('click'); openAch(); };
  }

  /* ---------- deep link errors: never a blank screen ---------- */
  function showLinkError(text) {
    var old = document.getElementById('link-error');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var box = el('div', 'link-error'); box.id = 'link-error';
    var ico = el('div', 'link-error-ico'); ico.innerHTML = Icons.html('flag', 34);
    var h = el('div', 'link-error-h', 'Не удалось открыть игру');
    var p = el('div', 'link-error-p', text || 'Ссылка устарела или игра недоступна.');
    var b = el('button', 'link-error-btn', 'В главное меню'); b.type = 'button';
    b.addEventListener('click', function () { Audio.play('click'); if (box.parentNode) box.parentNode.removeChild(box); });
    box.appendChild(ico); box.appendChild(h); box.appendChild(p); box.appendChild(b);
    document.body.appendChild(box);
  }

  function refreshBests() {
    var nodes = document.querySelectorAll('[data-best]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = bestText(gameById(nodes[i].dataset.best));
    }
  }

  function selectTab(id) {
    state.tab = id;
    lsSet('arcade.tab', id);
    renderTabs();
    renderGrid();
  }

  /* ---------- achievements panel ---------- */
  function openAch() {
    renderAchList();
    els.achView.hidden = false;
    try { history.pushState({ ach: true }, '', window.location.href); } catch (e) { /* ignore */ }
    showBack(true);
  }

  function closeAch(fromPop) {
    if (els.achView.hidden) return;
    els.achView.hidden = true;
    showBack(false);
    renderAchButton();
    if (!fromPop) {
      try { if (history.state && history.state.ach) history.back(); } catch (e) { /* ignore */ }
    }
  }

  function renderAchList() {
    var list = Ach.list();
    var done = 0;
    els.achList.innerHTML = '';
    // unlocked first, then by closeness to completion
    list.sort(function (a, b) {
      if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
      return (b.progress / b.target) - (a.progress / a.target);
    });
    list.forEach(function (a) {
      if (a.unlocked) done++;
      var item = el('div', 'ach-item' + (a.unlocked ? ' done' : ''));
      var ic = el('div', 'ach-ico');
      ic.innerHTML = Icons.html(a.unlocked ? a.icon : 'lock', 24);
      var body = el('div', 'ach-body');
      body.appendChild(el('div', 'ach-title', a.title));
      body.appendChild(el('div', 'ach-desc', a.desc));
      var prog = el('div', 'ach-prog');
      var bar = document.createElement('i');
      bar.style.width = Math.round(a.progress / a.target * 100) + '%';
      prog.appendChild(bar);
      body.appendChild(prog);
      var st = el('div', 'ach-state', a.unlocked ? 'Готово' : a.progress + '/' + a.target);
      item.appendChild(ic); item.appendChild(body); item.appendChild(st);
      els.achList.appendChild(item);
    });
    els.achSub.textContent = 'Получено ' + done + ' из ' + list.length;
    els.achFill.style.width = (list.length ? Math.round(done / list.length * 100) : 0) + '%';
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

  function showError(meta, linkMode) {
    els.container.innerHTML = '';
    var box = el('div', 'game-error');
    var ico = el('div', 'link-error-ico'); ico.innerHTML = Icons.html('flag', 34);
    box.appendChild(ico);
    box.appendChild(el('div', 'link-error-h', 'Не удалось запустить «' + meta.title + '»'));
    box.appendChild(el('div', 'link-error-p', 'Проверь соединение и попробуй ещё раз.'));
    var b = el('button', 'link-error-btn', 'В главное меню'); b.type = 'button';
    b.addEventListener('click', function () { Audio.play('click'); closeGame(); });
    box.appendChild(b);
    els.container.appendChild(box);
  }

  function openGame(id, opts) {
    if (state.current || state.opening) return;
    opts = opts || {};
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
    if (window.HubBackground) window.HubBackground.stop();
    Audio.music(meta.music || 'action');

    var loadTimer = setTimeout(function () {
      if (session !== state.session || !state.opening) return;
      state.opening = false; els.loader.hidden = true; state.session++;
      showError(meta);
    }, 20000);

    loadGame(id, function (err) {
      clearTimeout(loadTimer);
      if (session !== state.session) return; // closed while loading
      state.opening = false;
      els.loader.hidden = true;
      var api = window.Games[id];
      if (err || !api) { showError(meta); return; }
      state.current = { id: id, api: api };
      try {
        api.init(els.container);
        Ach.add('games.played', 1);
        Ach.max('played.' + id, 1);
        if (opts.link && window.ArcadeBoard) window.ArcadeBoard.showStart(els.container, id, { challenge: opts.link });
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
    if (Audio.heartbeat) Audio.heartbeat(0);
    Audio.music('menu');
    if (window.HubBackground) window.HubBackground.start();
    refreshBests();
    renderAchButton();
    renderProfile();
    if (!fromPop) {
      try { if (history.state && history.state.game) history.back(); } catch (e) { /* ignore */ }
    }
  }

  function showBack(visible) {
    if (!tg || !tg.BackButton) return;
    try { if (visible) tg.BackButton.show(); else tg.BackButton.hide(); } catch (e) { /* ignore */ }
  }

  function goBack() {
    if (!els.achView.hidden) closeAch(false);
    else closeGame(false);
  }

  /* ---------- wiring ---------- */
  press(els.back, function () { closeGame(false); });
  press(els.restart, function () {
    var c = state.current;
    if (!c) return;
    try { c.api.restart(); } catch (e) { if (window.console) console.error(e); }
  });
  press(els.ach, openAch);
  press(els.achClose, function () { closeAch(false); });
  els.sound.addEventListener('click', function () { Audio.toggle(); Audio.play('click'); });
  els.gsound.addEventListener('click', function () { Audio.toggle(); Audio.play('click'); });
  Audio.onChange(renderSoundButtons);

  window.addEventListener('popstate', function () {
    if (!els.achView.hidden) closeAch(true);
    else if (!els.view.hidden) closeGame(true);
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

  els.view.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('resize', setAppHeight);

  /* ---------- Telegram bootstrap ---------- */
  if (tg) {
    try { tg.ready(); } catch (e) { /* ignore */ }
    try { tg.expand(); } catch (e) { /* ignore */ }
    try { if (tg.disableVerticalSwipes) tg.disableVerticalSwipes(); } catch (e) { /* ignore */ }
    try { tg.setHeaderColor('#0b0d12'); } catch (e) { /* ignore */ }
    try { tg.setBackgroundColor('#0b0d12'); } catch (e) { /* ignore */ }
    try { tg.BackButton.onClick(goBack); } catch (e) { /* ignore */ }
    try { tg.onEvent('viewportChanged', setAppHeight); } catch (e) { /* ignore */ }
    try { tg.onEvent('deactivated', pauseCurrent); } catch (e) { /* ignore */ }
    try { tg.onEvent('activated', resumeCurrent); } catch (e) { /* ignore */ }
  }

  /* ---------- start ---------- */
  setAppHeight();
  var savedTab = lsGet('arcade.tab');
  if (savedTab && tabById(savedTab).id === savedTab) state.tab = savedTab;
  renderStatic();
  renderTabs();
  renderFeatured();
  renderGrid();
  Audio.music('menu');

  renderProfile();

  // Deep link: ?startapp=game_<id> or g_<id>_<score> -> skip the menu and open that game straight away.
  var launch = Share.parseStart();
  if (launch) {
    if (launch.game && gameById(launch.game)) {
      try { openGame(launch.game, { link: launch }); } catch (e) { showLinkError(); }
    } else {
      showLinkError('Ссылка устарела или игра недоступна.');
    }
  }

  /* ---------- splash ---------- */
  (function splash() {
    var sp = els.splash;
    if (!sp) return;
    var t0 = Date.now(), MIN = 1500, p = 0;
    var iv = setInterval(function () {
      p = Math.min(0.92, p + (1 - p) * 0.12);
      if (els.splashFill) els.splashFill.style.width = Math.round(p * 100) + '%';
    }, 60);
    function done() {
      var wait = Math.max(0, MIN - (Date.now() - t0));
      setTimeout(function () {
        clearInterval(iv);
        if (els.splashFill) els.splashFill.style.width = '100%';
        sp.classList.add('out');
        setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 600);
      }, wait);
    }
    if (document.readyState === 'complete') done(); else window.addEventListener('load', done);
    setTimeout(done, 4000);
  })();
})();
