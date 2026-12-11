const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const root = path.join(__dirname, '..');
const webRoot = path.join(root, 'app/src/main/assets/www');
const overlaySource = fs.readFileSync(path.join(webRoot, 'js/party/PartyHostOverlay.js'), 'utf8');
const mainSource = fs.readFileSync(path.join(webRoot, 'js/main.js'), 'utf8');
const html = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');

function extractBody(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert(start >= 0, `Missing method marker: ${startMarker}`);
  const bodyStart = source.indexOf('{', start) + 1;
  const end = source.indexOf(endMarker, bodyStart);
  assert(end > bodyStart, `Missing end marker: ${endMarker}`);
  return source.slice(bodyStart, end).replace(/\n  \},?\s*$/, '');
}

const normalizeBody = extractBody(mainSource, 'normalizePartyWebBase(raw) {', '\n  savePartyWebBase(');
const normalize = new Function('raw', 'URL', normalizeBody);
assert.strictEqual(normalize(' https://username.github.io/my-game/ ', URL), 'https://username.github.io/my-game');
assert.strictEqual(normalize('https://username.github.io/my-game/player.html?room=abc#x', URL), 'https://username.github.io/my-game');
assert.strictEqual(normalize('http://localhost:8787/player.html', URL), 'http://localhost:8787');
assert.strictEqual(normalize('javascript:alert(1)', URL), null);
assert.strictEqual(normalize('not-a-url', URL), null);

const joinBody = extractBody(overlaySource, "getJoinUrl(page = 'player.html') {", '\n  connectHost(');
const getJoinUrl = new Function('GSC', 'window', 'page', joinBody);
const baseWindow = { location: { href: 'file:///android_asset/www/index.html' } };
const configuredGSC = { App: { settings: { partyWebBase: 'https://username.github.io/my-game' } } };
const host = { roomCode: 'AB12', mcToken: 'secret-token' };
assert.strictEqual(
  getJoinUrl.call(host, configuredGSC, baseWindow, 'player.html'),
  'https://username.github.io/my-game/player.html?room=AB12'
);
const qrContext = { window: null, Uint8Array, Uint32Array, Math, Number, String, Array, Map, Set, Object, JSON };
qrContext.window = qrContext;
vm.createContext(qrContext);
vm.runInContext(fs.readFileSync(path.join(webRoot, 'js/party/QrGen.js'), 'utf8'), qrContext);
const qrSvg = qrContext.GSC.QrGen.toSvg(
  getJoinUrl.call(host, configuredGSC, baseWindow, 'player.html'), 4
);
assert(qrSvg.startsWith('<svg'), 'QR generator should produce an SVG for a GitHub Pages player URL');
assert.strictEqual(
  getJoinUrl.call(host, configuredGSC, baseWindow, 'mc.html'),
  'https://username.github.io/my-game/mc.html#room=AB12&token=secret-token'
);
const androidGSC = {
  App: { settings: { partyWebBase: '' } },
  NativeBridge: { isAndroid: () => true, getPartyJoinUrl: code => `http://192.168.1.7:8787/player.html?room=${code}` }
};
assert.strictEqual(getJoinUrl.call(host, androidGSC, baseWindow, 'player.html'), 'http://192.168.1.7:8787/player.html?room=AB12');
const browserGSC = { App: { settings: { partyWebBase: '' } } };
assert.strictEqual(
  getJoinUrl.call(host, browserGSC, { location: { href: 'https://example.com/game/index.html?x=1#top' } }, 'player.html'),
  'https://example.com/game/player.html?room=AB12'
);

for (const id of ['inp-party-web-base', 'btn-save-party-web-base', 'btn-clear-party-web-base', 'party-web-base-status']) {
  assert(html.includes(`id="${id}"`), `Settings UI is missing ${id}`);
}
assert(html.includes('GitHub Pages URL'), 'Settings UI should identify the GitHub Pages URL field');

console.log('PASS GitHub Pages URL normalization; player and MC links; Android LAN fallback; browser folder fallback; URL settings controls.');
