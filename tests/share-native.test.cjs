const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise(resolve => setImmediate(resolve));
}

async function main() {
  const source = fs.readFileSync(path.join(__dirname, '../source-overrides/share.js'), 'utf8');
  const requests = [];
  const shared = [];
  const legacy = [];
  let insideTap = false;
  let resolvePreparation;

  const telegram = {
    initData: 'signed-telegram-init-data',
    initDataUnsafe: { start_param: 'g_drift_2400' },
    isVersionAtLeast: version => version === '8.0',
    shareMessage: (id, callback) => {
      shared.push({ id, calledDuringTap: insideTap });
      if (callback) callback(true);
    },
    openTelegramLink: url => legacy.push({ url, calledDuringTap: insideTap })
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
    setTimeout, clearTimeout,
    fetch: (url, options) => {
      requests.push({ url, options });
      return new Promise(resolve => { resolvePreparation = resolve; });
    }
  };

  const configSource = fs.readFileSync(path.join(__dirname, '../source-overrides/config.js'), 'utf8');
  vm.runInNewContext(configSource, context, { filename: 'config.js' });
  assert.equal(window.ARCADE_CONFIG.botUsername, 'SupersabeGame');
  assert.equal(window.ARCADE_CONFIG.appShortName, 'play');
  assert.equal(window.ARCADE_CONFIG.apiUrl, 'https://mega-arcade-share-vitaliiprudnikov771.onrender.com');
  assert.equal(window.ARCADE_CONFIG.useInlineShare, false);

  vm.runInNewContext(source, context, { filename: 'share.js' });
  assert.equal(typeof window.ArcadeShare.mount, 'function');
  assert.equal(source.includes('switchInlineQuery'), false, 'share path must not use legacy Inline Mode');

  const children = [];
  const container = {
    querySelector() { return null; },
    appendChild(child) { children.push(child); child.parentNode = this; }
  };
  window.ArcadeShare.mount(container, 'drift', 2400, false);
  assert.equal(children.length, 1, 'Game Over should mount the share button');
  assert.match(children[0].innerHTML, /Поделиться/);
  assert.equal(requests.length, 1, 'Game Over should start preparing a message immediately');

  // Critical regression: tap while server preparation is still pending.
  insideTap = true;
  children[0].listeners.click({ stopPropagation() {} });
  insideTap = false;
  assert.equal(legacy.length, 1, 'an early tap must use the immediate fallback');
  assert.equal(legacy[0].calledDuringTap, true, 'fallback must run synchronously inside the tap');
  assert.match(legacy[0].url, /^https:\/\/t\.me\/share\/url\?/);

  const payload = JSON.parse(requests[0].options.body);
  assert.equal(requests[0].url, window.ARCADE_CONFIG.apiUrl + '/api/prepare-share');
  assert.equal(payload.game, 'drift');
  assert.equal(payload.score, 2400);
  assert.equal(payload.initData, 'signed-telegram-init-data');

  // Once the prepared message is ready, the next tap opens Telegram's native picker
  // synchronously, preserving the required user activation.
  resolvePreparation({ ok: true, json: async () => ({ ok: true, id: 'prepared-message-123' }) });
  await flushPromises();
  insideTap = true;
  children[0].listeners.click({ stopPropagation() {} });
  insideTap = false;
  assert.equal(shared.length, 1);
  assert.equal(shared[0].id, 'prepared-message-123');
  assert.equal(shared[0].calledDuringTap, true, 'shareMessage must be invoked synchronously from the tap');

  const parsed = window.ArcadeShare.parseStart();
  assert.equal(parsed.game, 'drift');
  assert.equal(parsed.score, 2400);
  assert.equal(parsed.raw, 'g_drift_2400');
  assert.equal(window.ArcadeShare.param('drift', 2400), 'g_drift_2400');

  console.log('PASS: early tap fallback, prepared native Telegram share, and challenge deep link');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
