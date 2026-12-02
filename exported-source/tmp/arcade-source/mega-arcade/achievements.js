/*
 * Achievements — stat-driven achievements saved in localStorage.
 *
 * Games never unlock anything by hand; they only report stats:
 *     Achievements.add('tanks.kills', 1);      // running total
 *     Achievements.max('snake.score', 31);     // best value so far
 * After each report the module checks the catalogue and shows a toast on unlock.
 *
 * Stat names used by the games:
 *   games.played (hub)          played.<gameId> (hub)
 *   tanks.kills  tanks.wave(max) tanks.boss  tanks.upgrades
 *   snake.score(max) snake.golden snake.poison
 *   stack.score(max) stack.perfect
 *   memory.score(max) memory.round(max)
 *   cubehole.score(max)
 *   basement.level(max)
 *   g2048.tile(max) g2048.score(max)
 *   flapper.score(max)
 *   sky.height(max) sky.coins
 *   V3: tanks.skin(max) tanks.prestige  snake.combo(max)  basement.mimic  share.count
 *       invaders.score(max) invaders.wave(max)  colorsort.level(max)  runner.dist(max) runner.coins drift.score(max) drift.combo(max) drift.laps
 *       ghosthunt.wave(max) ghosthunt.kills  tactics.wins tactics.tech(max) tactics.units
 */
(function () {
  'use strict';

  var K_STATS = 'arcade.ach.stats';
  var K_DONE = 'arcade.ach.done';

  var CATALOG = [
    { id: 'first_run',   icon: 'play',    title: 'Первый запуск',     desc: 'Запусти любую игру',               stat: 'games.played', target: 1 },
    { id: 'regular',     icon: 'flame',   title: 'Завсегдатай',       desc: 'Запусти игры 25 раз',              stat: 'games.played', target: 25 },
    { id: 'explorer',    icon: 'grid',    title: 'Исследователь',     desc: 'Попробуй все 15 игр',               prefix: 'played.',    target: 15 },

    { id: 'tank_20',     icon: 'tank',    title: 'Танкист',           desc: 'Уничтожь 50 вражеских танков',     stat: 'tanks.kills',  target: 50 },
    { id: 'tank_wave5',  icon: 'target',  title: 'Лицом к боссу',     desc: 'Дойди до 5-й волны в Tanks',       stat: 'tanks.wave',   target: 5 },
    { id: 'tank_boss',   icon: 'crown',   title: 'Убийца боссов',     desc: 'Победи босса в Tanks',             stat: 'tanks.boss',   target: 1 },
    { id: 'tank_shop',   icon: 'gauge',   title: 'Механик',           desc: 'Купи 5 улучшений в Tanks',         stat: 'tanks.upgrades', target: 5 },

    { id: 'snake_15',    icon: 'snake',   title: 'Ползущий',          desc: 'Набери 15 в Snake',                stat: 'snake.score',  target: 15 },
    { id: 'snake_40',    icon: 'medal',   title: 'Анаконда',          desc: 'Набери 40 в Snake',                stat: 'snake.score',  target: 40 },
    { id: 'snake_gold',  icon: 'diamond', title: 'Золотая лихорадка', desc: 'Съешь 5 золотых плодов',           stat: 'snake.golden', target: 5 },
    { id: 'snake_poison',icon: 'skull',   title: 'Отравленный',       desc: 'Съешь ядовитый плод',              stat: 'snake.poison', target: 1 },

    { id: 'stack_10',    icon: 'layers',  title: 'Строитель',         desc: 'Построй башню в 10 блоков',        stat: 'stack.score',  target: 10 },
    { id: 'stack_30',    icon: 'crown',   title: 'Небоскрёб',         desc: 'Построй башню в 30 блоков',        stat: 'stack.score',  target: 30 },
    { id: 'stack_perfect', icon: 'sparkle', title: 'Снайпер',         desc: 'Сделай 10 идеальных попаданий',    stat: 'stack.perfect', target: 10 },

    { id: 'mem_r3',      icon: 'cards',   title: 'Хорошая память',    desc: 'Пройди 3 раунда в Memory',         stat: 'memory.round', target: 4 },
    { id: 'mem_300',     icon: 'star',    title: 'Феномен',           desc: 'Набери 300 очков в Memory',        stat: 'memory.score', target: 300 },

    { id: 'cube_10',     icon: 'cube',    title: 'В лунку!',          desc: 'Закати куб в лунку 10 раз',        stat: 'cubehole.score', target: 10 },

    { id: 'base_3',      icon: 'ghost',   title: 'Не оглядывайся',    desc: 'Дойди до 3-го уровня подвала',     stat: 'basement.level', target: 3 },
    { id: 'base_7',      icon: 'shield',  title: 'Выживший',          desc: 'Дойди до 7-го уровня подвала',     stat: 'basement.level', target: 7 },

    { id: 'g2048_256',   icon: 'grid',    title: 'Двести пятьдесят шесть', desc: 'Собери плитку 256',           stat: 'g2048.tile',   target: 256 },
    { id: 'g2048_2048',  icon: 'crown',   title: '2048',              desc: 'Собери плитку 2048',               stat: 'g2048.tile',   target: 2048 },

    { id: 'flap_10',     icon: 'bird',    title: 'Взлёт',             desc: 'Пролети 10 труб в Neon Flapper',   stat: 'flapper.score', target: 10 },
    { id: 'flap_50',     icon: 'bolt',    title: 'Неоновый ас',       desc: 'Пролети 50 труб в Neon Flapper',   stat: 'flapper.score', target: 50 },

    { id: 'sky_500',     icon: 'rocket',  title: 'Выше облаков',      desc: 'Допрыгай до 500 в Sky Jumper',     stat: 'sky.height',   target: 500 },
    { id: 'sky_2500',    icon: 'arrowUp', title: 'Космонавт',         desc: 'Допрыгай до 2500 в Sky Jumper',    stat: 'sky.height',   target: 2500 },

    { id: 'tank_skin2',  icon: 'cat',     title: 'Новый облик',       desc: 'Открой 2-й скин в Cyber Tanks',    stat: 'tanks.skin',   target: 2 },
    { id: 'tank_prestige', icon: 'snowflake', title: 'Престиж',       desc: 'Открой способность престижа',      stat: 'tanks.prestige', target: 1 },
    { id: 'snake_combo', icon: 'flame',   title: 'Комбо-мастер',      desc: 'Сделай комбо x5 в Snake',          stat: 'snake.combo',  target: 5 },
    { id: 'base_mimic',  icon: 'eye',     title: 'Не доверяй дверям', desc: 'Разоблачи Мимика в подвале',       stat: 'basement.mimic', target: 1 },
    { id: 'share_1',     icon: 'share',   title: 'Поделился',         desc: 'Поделись результатом с другом',    stat: 'share.count',  target: 1 },

    { id: 'inv_w5',      icon: 'rocket',  title: 'Защитник Земли',    desc: 'Дойди до 5-й волны в Neon Invaders', stat: 'invaders.wave', target: 5 },
    { id: 'inv_2000',    icon: 'star',    title: 'Звёздный пилот',    desc: 'Набери 2000 в Neon Invaders',      stat: 'invaders.score', target: 2000 },
    { id: 'sort_10',     icon: 'palette', title: 'Колорист',          desc: 'Пройди 10 уровней Color Sort',     stat: 'colorsort.level', target: 11 },
    { id: 'run_500',     icon: 'bolt',    title: 'Спринтер',          desc: 'Пробеги 500 м в Neon Runner',      stat: 'runner.dist',  target: 500 },
    { id: 'run_coins',   icon: 'coin',    title: 'Собиратель',        desc: 'Собери 50 монет в Neon Runner',    stat: 'runner.coins', target: 50 },
    { id: 'ghost_w5',    icon: 'eye',     title: 'Охотник',           desc: 'Пережди 5 волн в Ghost Hunter',    stat: 'ghosthunt.wave', target: 5 },
    { id: 'ghost_50',    icon: 'ghost',   title: 'Экзорцист',         desc: 'Изгони 50 призраков',              stat: 'ghosthunt.kills', target: 50 },

    { id: 'tac_win1',    icon: 'flag',    title: 'Первая победа',     desc: 'Выиграй бой в Neon Tactics',       stat: 'tactics.wins', target: 1 },
    { id: 'tac_win10',   icon: 'sword',   title: 'Полководец',        desc: 'Выиграй 10 боёв в Neon Tactics',   stat: 'tactics.wins', target: 10 },
    { id: 'tac_tech5',   icon: 'tree',    title: 'Технолог',          desc: 'Изучи 5 технологий в Neon Tactics', stat: 'tactics.tech', target: 5 },

    { id: 'drift_1500',  icon: 'car',     title: 'Дрифтер',           desc: 'Набери 1500 очков в Neon Drift',   stat: 'drift.score',  target: 1500 },
    { id: 'drift_x4',    icon: 'flame',   title: 'Король заносов',    desc: 'Достигни множителя ×4 в Neon Drift', stat: 'drift.combo', target: 4 },
    { id: 'drift_lap',   icon: 'flag',    title: 'Полный круг',       desc: 'Проедь круг в Neon Drift',         stat: 'drift.laps',   target: 1 }
  ];

  var stats = {}, done = {}, toastBox = null, queue = [], showing = false, listeners = [];

  function load(key) {
    try { var v = JSON.parse(window.localStorage.getItem(key)); return (v && typeof v === 'object') ? v : {}; }
    catch (e) { return {}; }
  }
  function save(key, obj) {
    try { window.localStorage.setItem(key, JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }

  stats = load(K_STATS);
  done = load(K_DONE);

  function value(a) {
    if (a.prefix) {
      var n = 0;
      for (var k in stats) if (Object.prototype.hasOwnProperty.call(stats, k) && k.indexOf(a.prefix) === 0 && stats[k] > 0) n++;
      return n;
    }
    return stats[a.stat] || 0;
  }

  function check() {
    for (var i = 0; i < CATALOG.length; i++) {
      var a = CATALOG[i];
      if (!done[a.id] && value(a) >= a.target) unlockNow(a);
    }
  }

  function unlockNow(a) {
    done[a.id] = Date.now();
    save(K_DONE, done);
    queue.push(a);
    if (!showing) showNext();
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](a); } catch (e) { /* ignore */ }
    }
  }

  /* ---------- toast ---------- */
  function ensureBox() {
    if (toastBox && toastBox.parentNode) return toastBox;
    toastBox = document.createElement('div');
    toastBox.className = 'ach-toast-box';
    toastBox.setAttribute('aria-live', 'polite');
    (document.body || document.documentElement).appendChild(toastBox);
    return toastBox;
  }

  function showNext() {
    var a = queue.shift();
    if (!a) { showing = false; return; }
    showing = true;
    var box = ensureBox();
    var t = document.createElement('div');
    t.className = 'ach-toast';
    var ic = (window.Icons && window.Icons.html(a.icon, 22)) || '';
    t.innerHTML = '<div class="ach-toast-ico">' + ic + '</div>' +
      '<div class="ach-toast-txt"><b>Достижение получено</b><span></span></div>';
    t.querySelector('span').textContent = a.title;
    box.appendChild(t);
    if (window.ArcadeAudio) window.ArcadeAudio.play('achievement');
    setTimeout(function () { t.classList.add('out'); }, 2600);
    setTimeout(function () {
      if (t.parentNode) t.parentNode.removeChild(t);
      showNext();
    }, 3000);
  }

  /* ---------- public API ---------- */
  var API = {
    catalog: CATALOG,

    add: function (stat, n) {
      stats[stat] = (stats[stat] || 0) + (n == null ? 1 : n);
      save(K_STATS, stats);
      check();
    },

    max: function (stat, v) {
      if (typeof v !== 'number' || isNaN(v)) return;
      if (v > (stats[stat] || 0)) {
        stats[stat] = v;
        save(K_STATS, stats);
        check();
      }
    },

    get: function (stat) { return stats[stat] || 0; },

    unlock: function (id) {
      for (var i = 0; i < CATALOG.length; i++) {
        if (CATALOG[i].id === id && !done[id]) { unlockNow(CATALOG[i]); return; }
      }
    },

    isUnlocked: function (id) { return !!done[id]; },

    count: function () {
      var n = 0;
      for (var i = 0; i < CATALOG.length; i++) if (done[CATALOG[i].id]) n++;
      return n;
    },

    list: function () {
      return CATALOG.map(function (a) {
        var v = value(a);
        return {
          id: a.id, icon: a.icon, title: a.title, desc: a.desc, target: a.target,
          progress: Math.min(v, a.target), unlocked: !!done[a.id]
        };
      });
    },

    onUnlock: function (fn) { listeners.push(fn); },

    reset: function () { stats = {}; done = {}; save(K_STATS, stats); save(K_DONE, done); }
  };

  window.Achievements = API;
  // Catch up in case thresholds changed between versions.
  check();
})();
