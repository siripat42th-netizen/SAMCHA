const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const root = path.join(__dirname, '..');
const kt = fs.readFileSync(path.join(root, 'app/src/main/java/com/gangsamcha/thaadao/MainActivity.kt'), 'utf8');
const manifest = fs.readFileSync(path.join(root, 'app/src/main/AndroidManifest.xml'), 'utf8');
const webSwitchSrc = fs.readFileSync(path.join(root, 'docs/js/core/WebSwitch.js'), 'utf8');
const hostGateSrc = fs.readFileSync(path.join(root, 'docs/js/core/HostGate.js'), 'utf8');
const transportSrc = fs.readFileSync(path.join(root, 'docs/js/party/PartyTransport.js'), 'utf8');

// 1. MainActivity.kt WebView navigation allowlist & bridge origin isolation
assert(kt.includes('override fun shouldOverrideUrlLoading('), 'MainActivity must override shouldOverrideUrlLoading');
assert(kt.includes('isTrustedAppUri(uri)'), 'MainActivity must check isTrustedAppUri');
assert(kt.includes('openInExternalBrowser(uri)'), 'MainActivity must route external links to external browser');
assert(kt.includes('removeJavascriptInterface("AndroidBridge")'), 'MainActivity must detach AndroidBridge on untrusted origin');
assert(kt.includes('verifyCallerOnTrustedOrigin()'), 'Every AndroidBridge method must verify caller origin');
assert(kt.includes('allowFileAccess = false'), 'WebView allowFileAccess must be disabled');
assert(kt.includes('allowFileAccessFromFileURLs = false'), 'WebView allowFileAccessFromFileURLs must be disabled');
assert(kt.includes('allowUniversalAccessFromFileURLs = false'), 'WebView allowUniversalAccessFromFileURLs must be disabled');
assert(kt.includes('mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW'), 'Mixed content must never be allowed');
assert(kt.includes('ALLOWED_GITHUB_API_URL'), 'GitHub bridge must pin exact repo config URL');

// 2. AndroidManifest.xml backup hardening
assert(manifest.includes('android:allowBackup="false"'), 'AndroidManifest must disable allowBackup');
assert(manifest.includes('android:fullBackupContent="@xml/backup_rules"'), 'AndroidManifest must define fullBackupContent exclusions');
assert(manifest.includes('android:dataExtractionRules="@xml/data_extraction_rules"'), 'AndroidManifest must define dataExtractionRules');
assert(manifest.includes('android:usesCleartextTraffic="false"'), 'AndroidManifest must disable cleartext traffic');

// 3. WebSwitch.js token storage hardening (no persistent localStorage PAT)
assert(!webSwitchSrc.includes("localStorage.setItem("), 'WebSwitch must never persist PAT in localStorage');
assert(webSwitchSrc.includes("sessionStorage.setItem(SESSION_TOKEN_KEY"), 'WebSwitch must use sessionStorage on web');
assert(webSwitchSrc.includes('githubRequestWithStoredToken'), 'WebSwitch must use native-mediated PAT storage inside APK');

// Test WebSwitch behavior in simulated browser context (no AndroidBridge)
const localStore = { gsc_gh_web_switch_token_v1: 'legacy_leaked_token_1234567890' };
const sessionStore = {};
const wsCtx = {
  window: null, console, TextEncoder, TextDecoder, btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  setTimeout, clearTimeout,
  localStorage: {
    getItem: (k) => (k in localStore ? localStore[k] : null),
    setItem: (k, v) => { localStore[k] = String(v); },
    removeItem: (k) => { delete localStore[k]; }
  },
  sessionStorage: {
    getItem: (k) => (k in sessionStore ? sessionStore[k] : null),
    setItem: (k, v) => { sessionStore[k] = String(v); },
    removeItem: (k) => { delete sessionStore[k]; }
  },
  document: {
    getElementById: () => ({ value: '', textContent: '', className: '', open: false, disabled: false, classList: { toggle() {} }, addEventListener() {} }),
    querySelectorAll: () => []
  },
  fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ content: Buffer.from('webEnabled: true').toString('base64'), sha: 'abc' }) })
};
wsCtx.window = wsCtx;
vm.createContext(wsCtx);
vm.runInContext(webSwitchSrc, wsCtx);
assert.strictEqual(localStore.gsc_gh_web_switch_token_v1, undefined, 'Legacy localStorage token must be purged immediately on boot');

// 4. HostGate.js UX gate boundary documentation & PIN check
assert(hostGateSrc.includes('UX deterrence gate only'), 'HostGate must explicitly document client-side UX boundary');
assert(!hostGateSrc.includes('005161'), 'HostGate must not contain plaintext PIN');

// 5. PartyTransport.js PeerJS version pin & local-first fallback
assert(transportSrc.includes("PEERJS_VERSION = '1.5.4'"), 'PeerJS version must be pinned');
assert(transportSrc.includes("js/vendor/peerjs.min.js"), 'PartyTransport must check local vendor bundle first');

console.log('PASS WebView navigation allowlist; AndroidBridge origin isolation; native PAT mediation; sessionStorage-only web token; backup exclusion; HostGate boundary.');
