const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

async function main() {
  const source = fs.readFileSync(path.join(__dirname, '../source-overrides/share.js'), 'utf8');
  const requests = [];
  const shared = [];
  let insideTap = false;
  const telegram = {
    initData: 'signed-telegram-init-data',
    initDataUnsafe: { start_param: 'g_drift_2400' },
    isVersionAtLeast: version => version === '8.0',
    shareMessage: (id, callback) => {
      shared.push({ id, calledDuringTap: insideTap });
      if (callback) callback(true);
    }
  };

  function element() {
    return {
      className: '',
      type: '',
      innerHTML: '',
      textContent: '',
      parentNode: null,
      listeners: {},
      addEventListener(name, callback) { this.listeners[name] = callback; },
      appendChild(child) { child.parentNode = this; }
    };
  }
  const document = {
    body: { appendChild(node) { node.parentNode = this; } },
    createElement: element
  };
  const window = {
    ARCADE_CATALOG: [{ id: 'drift', title: 'Neon Drift', unit: 'очк.' }],
    Telegram: { WebApp: telegram },
    Achievements: { add() {} },
    ArcadeUser: { get: () => ({ first: 'Alex' }) },
    ArcadeBoard: { submit() {} },
    Icons: { html: () => '' },
    ArcadeHaptic: { select() {} },
    ArcadeAudio: { play() {} },
    location: { href: 'https://vitaliiprudnikov771-png.github.io/mega-arcade/' },
    console
  };
  const context = {
    window, document, navigator: {},
    URLSearchParams, Promise, Math, Date,
    setTimeout, clearTimeout, fetch: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => ({ ok: true, id: 'prepared-message-123' }) };
    }
  };

  const configSource = fs.readFileSync(path.join(__dirname, '../source-overrides/config.js'), 'utf8');
  vm.runInNewContext(configSource, context, { filename: 'config.js' });
  assert.equal(window.ARCADE_CONFIG.botUsername, 'SupersabeGame');
  assert.equal(window.ARCADE_CONFIG.appShortName, 'play');
  assert.equal(window.ARCADE_CONFIG.apiUrl, 'https://mega-arcade-share-vitaliiprudnikov771-png.onrender.com');
  assert.equal(window.ARCADE_CONFIG.useInlineShare, false);

  vm.runInNewContext(source, context, { filename: 'share.js' });
  assert.equal(typeof window.ArcadeShare.mount, 'function');
  assert.equal(source.includes('switchInlineQuery'), false, 'new share path must not use legacy Inline Mode');

  const children = [];
  const container = {
    querySelector() { return null; },
    appendChild(child) { children.push(child); child.parentNode = this; }
  };
  window.ArcadeShare.mount(container, 'drift', 2400, false);
  assert.equal(children.length, 1, 'Game Over should mount the share button');
  assert.match(children[0].innerHTML, /Поделиться/);

  await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(requests.length, 1, 'Game Over should pre-prepare a message');
  assert.equal(requests[0].url, window.ARCADE_CONFIG.apiUrl + '/api/prepare-share');
  const payload = JSON.parse(requests[0].options.body);
  assert.equal(payload.game, 'drift');
  assert.equal(payload.score, 2400);
  assert.equal(payload.initData, 'signed-telegram-init-data');

  insideTap = true;
  window.ArcadeShare.share('drift', 2400);
  insideTap = false;
  assert.equal(shared.length, 1);
  assert.equal(shared[0].id, 'prepared-message-123');
  assert.equal(shared[0].calledDuringTap, true, 'prewarmed shareMessage must be invoked synchronously from the tap');
  const parsed = window.ArcadeShare.parseStart();
  assert.equal(parsed.game, 'drift');
  assert.equal(parsed.score, 2400);
  assert.equal(parsed.raw, 'g_drift_2400');
  assert.equal(window.ArcadeShare.param('drift', 2400), 'g_drift_2400');

  console.log('PASS: Game Over button, backend preparation, direct Telegram shareMessage tap, and challenge deep link');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
