/*
 * Icons — one consistent set of vector line icons (24×24, stroke = currentColor).
 *   Icons.html('heart', 20)  -> '<svg ...>' string
 *   Icons.el('heart', 20)    -> SVG wrapper element
 * Colour comes from CSS `color`; add class "fill" to fill the shape instead of stroking only.
 */
(function () {
  'use strict';

  var P = {
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    volume: '<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    mute: '<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="m16 9 5 6M21 9l-5 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    restart: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1-1.7 2.5-1.7s2.5.7 2.5 1.7-1 1.5-2.5 1.8-2.5.8-2.5 1.8 1 1.7 2.5 1.7 2.5-.7 2.5-1.7"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
    shield: '<path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.5 1 2 2 2 0-3-1-5 1-8z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    gauge: '<path d="M4 18a9 9 0 1 1 16 0"/><path d="m12 14 4-5"/>',
    crown: '<path d="m3 8 4 4 5-7 5 7 4-4-2 11H5L3 8z"/>',
    medal: '<circle cx="12" cy="15" r="5"/><path d="M8.5 3 12 10l3.5-7"/>',
    diamond: '<path d="M6 4h12l3 5-9 11L3 9l3-5z"/><path d="M3 9h18"/>',
    skull: '<path d="M5 11a7 7 0 0 1 14 0c0 2-1 3.500-2 4.500V19H7v-3.500C6 14.500 5 13 5 11z"/><circle cx="9.5" cy="11" r="1.4"/><circle cx="14.5" cy="11" r="1.4"/><path d="M10.500 19v-2M13.500 19v-2"/>',
    sparkle: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="m19 16 .7 1.800L21.500 18.500l-1.800.700L19 21l-.7-1.800L16.500 18.500l1.800-.700L19 16z"/>',
    arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    ghost: '<path d="M5 20V11a7 7 0 0 1 14 0v9l-2.500-2-2.300 2-2.200-2-2.200 2L7.500 18 5 20z"/><circle cx="9.500" cy="11" r="1.100"/><circle cx="14.500" cy="11" r="1.100"/>',
    tank: '<rect x="3" y="13" width="18" height="6" rx="3"/><path d="M7 13v-3h8v3M15 11.500h6"/>',
    snake: '<path d="M18 19H9a3 3 0 0 1 0-6h6a3 3 0 0 0 0-6H8"/><circle cx="6" cy="7" r="1.600"/>',
    cube: '<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9L12 3z"/><path d="M12 12 4 7.500M12 12l8-4.500M12 12v9"/>',
    cards: '<rect x="3.500" y="6" width="11" height="14" rx="2"/><path d="M8.500 3.500h9a2 2 0 0 1 2 2V16"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 12.500 9 5 9-5M3 16.500l9 5 9-5"/>',
    grid: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    bird: '<path d="M3 9c3 0 5 1 7 3 2-3 5-4 9-3-1 3-3 5-6 6l-3 5-2-5C5 14 3 12 3 9z"/><circle cx="16" cy="9.500" r=".8"/>',
    rocket: '<path d="M12 2c4 2 6 6 6 11l-3 3H9l-3-3c0-5 2-9 6-11z"/><circle cx="12" cy="9" r="2"/><path d="m9 16-2 5 5-2M15 16l2 5-5-2"/>',
    share: '<circle cx="18" cy="5.500" r="2.500"/><circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="18.500" r="2.500"/><path d="m8.200 10.800 7.600-4M8.200 13.200l7.600 4"/>',
    snowflake: '<path d="M12 2v20M3.300 7l17.400 10M3.300 17 20.700 7"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2"/>',
    bomb: '<circle cx="11" cy="14" r="7"/><path d="m16 8 2-2M18 3v2M21 6h-2"/>',
    sword: '<path d="M14.500 4 20 4l0 5.500L9 20.500 3.500 15 14.500 4z"/><path d="m6 12 6 6M3 21l3-3"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2.200-.6-1.300.3-2.800 1.800-2.800H17a4 4 0 0 0 4-4C21 6.500 17 3 12 3z"/><circle cx="7.500" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
    eye: '<path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    tree: '<circle cx="12" cy="5" r="2.500"/><circle cx="5.500" cy="19" r="2.500"/><circle cx="18.500" cy="19" r="2.500"/><path d="M12 7.500v4M12 11.500H5.500v5M12 11.500h6.500v5"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.800 3h10.400a2 2 0 0 0 1.800-3l-5-9V3"/><path d="M7.500 15h9"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    users: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0"/><path d="M16 4.500a3.500 3.500 0 0 1 0 7M18 14a6 6 0 0 1 3.500 6"/>',
    hammer: '<path d="m14 7 3-3 3 3-3 3M13 8 3.500 17.500a2 2 0 0 0 3 3L16 11"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M14 9l2 2"/>',
    door: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16"/><circle cx="14.500" cy="12" r=".9"/>',
    cat: '<path d="M5 10 4 3l5 3h6l5-3-1 7a7.500 7.500 0 0 1-7 10 7.500 7.500 0 0 1-7-10z"/><path d="M9.500 12.500h.01M14.500 12.500h.01M11 16h2"/>',
    ricochet: '<path d="M4 20 12 5l8 15"/><path d="m8 14 8-1"/>',
    mapPin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.500"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    car: '<path d="M4 15v-3l2-5h12l2 5v3"/><path d="M3 15h18v3H3z"/><circle cx="7.500" cy="18.500" r="1.600"/><circle cx="16.500" cy="18.500" r="1.600"/><path d="M6 12h12"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>'
  };

  function html(name, size, cls) {
    var body = P[name];
    if (!body) return '';
    var s = size || 20;
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" width="' + s + '" height="' + s +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  function el(name, size, cls) {
    var span = document.createElement('span');
    span.className = 'ico-wrap';
    span.innerHTML = html(name, size, cls);
    return span;
  }

  window.Icons = { html: html, el: el, has: function (n) { return !!P[n]; }, names: Object.keys(P) };
})();
