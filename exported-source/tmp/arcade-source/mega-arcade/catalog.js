/* Single source of truth for tabs and games (used by the hub and by share.js). */
window.ARCADE_TABS = [
  { id: 'retro',  label: 'Retro',  color: '#fbbf24' },
  { id: 'chill',  label: 'Chill',  color: '#5eead4' },
  { id: '3d',     label: '3D',     color: '#818cf8' },
  { id: 'horror', label: 'Horror', color: '#f87171' }
];

/* music: tracks defined in audio.js — menu | tanks | action | chill | horror | tactics */
window.ARCADE_CATALOG = [
  { id: 'tanks',     tab: 'retro',  title: 'Cyber Tanks',     icon: 'tank',   unit: 'очк.',  music: 'tanks',   desc: 'Кибер-робот, скины, прокачка и престиж' },
  { id: 'snake',     tab: 'retro',  title: 'Snake',           icon: 'snake',  unit: 'очк.',  music: 'action',  desc: 'Комбо, золотые и ядовитые плоды' },
  { id: 'flapper',   tab: 'retro',  title: 'Neon Flapper',    icon: 'bird',   unit: 'очк.',  music: 'action',  desc: 'Неоновый полёт между труб' },
  { id: 'invaders',  tab: 'retro',  title: 'Neon Invaders',   icon: 'rocket', unit: 'очк.',  music: 'action',  desc: 'Отбивай волны пришельцев' },
  { id: 'cubehole',  tab: 'chill',  title: 'Cube Hole',       icon: 'cube',   unit: 'очк.',  music: 'chill',   desc: 'Скользи кубом и закатывай в лунку' },
  { id: 'memory',    tab: 'chill',  title: 'Memory',          icon: 'cards',  unit: 'очк.',  music: 'chill',   desc: 'Найди пары и получи бонусное время' },
  { id: 'g2048',     tab: 'chill',  title: '2048',            icon: 'grid',   unit: 'очк.',  music: 'chill',   desc: 'Свайпай и собирай плитки' },
  { id: 'colorsort', tab: 'chill',  title: 'Color Sort',      icon: 'palette', unit: 'ур.',  music: 'chill',   desc: 'Переливай цвета по колбам' },
  { id: 'stack',     tab: '3d',     title: 'Stack',           icon: 'layers', unit: 'блок.', music: 'action',  desc: 'Башня со скинами и идеальными попаданиями' },
  { id: 'skyjumper', tab: '3d',     title: 'Sky Jumper',      icon: 'arrowUp', unit: 'м',    music: 'action',  desc: 'Прыгай по платформам всё выше' },
  { id: 'drift',     tab: '3d',     title: 'Neon Drift',      icon: 'car',    unit: 'очк.',  music: 'action',  desc: 'Дрифт-гонка по неоновой трассе: копи серию заносов' },
  { id: 'runner',    tab: '3d',     title: 'Neon Runner',     icon: 'bolt',   unit: 'м',     music: 'action',  desc: 'Бесконечный забег по неоновому тоннелю' },
  { id: 'basement',  tab: 'horror', title: 'Basement Escape', icon: 'ghost',  unit: 'ур.',   music: 'horror',  desc: 'Тёмный подвал, три вида монстров' },
  { id: 'ghosthunt', tab: 'horror', title: 'Ghost Hunter',    icon: 'eye',    unit: 'волн',  music: 'horror',  desc: 'Фонарь против призраков' },
  { id: 'tactics',   tab: 'chill',  title: 'Neon Tactics',    icon: 'tree',   unit: 'побед', music: 'tactics', flagship: true, desc: 'Пошаговая стратегия: юниты, ресурсы, древо прокачки' }
];
