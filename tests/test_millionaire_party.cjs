const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');

const webRoot = path.join(__dirname, '../app/src/main/assets/www');

// 1. Verify PartyScoring Millionaire idempotency, host participation, and zero elimination
const scoringCtx = { window: null, console, Math, Date, Set, Map, Object, String, Array, Number, JSON, localStorage: { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } } };
scoringCtx.window = scoringCtx;
vm.createContext(scoringCtx);
vm.runInContext(fs.readFileSync(path.join(webRoot, 'js/party/PartyScoring.js'), 'utf8'), scoringCtx);

const S = scoringCtx.GSC.PartyScoring;
S.init('M101');
S.registerPlayer({ playerId: 'p_correct', name: 'Alice', avatar: 'images/avatars/animal_cat.webp', table: 'T1' });
S.registerPlayer({ playerId: 'p_wrong', name: 'Bob', avatar: 'images/avatars/animal_shiba.webp', table: 'T1' });
S.registerPlayer({ playerId: 'p_silent', name: 'Charlie', avatar: 'images/avatars/animal_rabbit.webp', table: 'T2' });

const round = S.startRound({
  gameType: 'millionaire',
  title: 'เกมเศรษฐี ข้อ 1/10',
  prompt: 'เมืองหลวงของไทยคือข้อใด?',
  choices: ['เชียงใหม่', 'กรุงเทพมหานคร', 'ภูเก็ต', 'ขอนแก่น'],
  correctIdx: 1,
  durationSec: 15,
  category: 'ภูมิศาสตร์'
});
assert(round && round.id, 'Round should start');
assert.strictEqual(round.correctIdx, 1);

// Host answers once; duplicate host answers must be rejected
const h1 = S.submitHostAnswer(1);
assert.strictEqual(h1.accepted, true, 'Host first answer should be accepted');
const h2 = S.submitHostAnswer(0);
assert.strictEqual(h2.accepted, false, 'Host duplicate answer must be rejected');
assert.strictEqual(h2.reason, 'already_answered');

// Players submit right, wrong, and silent
assert.strictEqual(S.submitAnswer('p_correct', round.id, 1).accepted, true);
assert.strictEqual(S.submitAnswer('p_wrong', round.id, 2).accepted, true);

// First reveal computes scores once and never eliminates anyone
const sum1 = S.revealCurrentRound();
assert(sum1, 'First reveal must return summary');
assert.strictEqual(sum1.allPlayersEliminated, false, 'Zero elimination must be enforced');
assert.strictEqual(S.isEliminated('p_wrong'), false, 'Wrong player must not be eliminated');
assert.strictEqual(S.isEliminated('p_silent'), false, 'Silent player must not be eliminated');
assert(S.state.players['host_player'].score > 0, 'Host must earn points when answering correctly');
assert(S.state.players['p_correct'].score > 0, 'Correct player must earn points');
assert.strictEqual(S.state.players['p_wrong'].score, 0, 'Wrong player gets 0');

const hostScoreAfterFirst = S.state.players['host_player'].score;
const aliceScoreAfterFirst = S.state.players['p_correct'].score;

// Second reveal on the same round must be strictly idempotent (zero duplicate points)
const sum2 = S.revealCurrentRound();
assert.strictEqual(S.state.players['host_player'].score, hostScoreAfterFirst, 'Host score must not double-count on repeat reveal');
assert.strictEqual(S.state.players['p_correct'].score, aliceScoreAfterFirst, 'Player score must not double-count on repeat reveal');
assert.strictEqual(sum2.roundId, sum1.roundId);

// 2. Verify MillionaireEngine 10 questions, lock-once, auto-reveal at expiry, and cleanup
const emitted = [];
const scheduled = [];
const cleared = new Set();
const domStubs = {};
function getEl(id) {
  if (!domStubs[id]) {
    domStubs[id] = {
      id, textContent: '', innerHTML: '', value: 'all',
      dataset: {},
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      querySelectorAll: () => []
    };
  }
  return domStubs[id];
}

const listeners = {};
const milCtx = {
  window: null, console, Math, Date, Set, Array, Object, String, Number, JSON,
  setTimeout: (fn, ms) => { const id = scheduled.length + 1; scheduled.push({ id, fn, ms, active: true }); return id; },
  clearTimeout: (id) => { cleared.add(id); const item = scheduled.find(x => x.id === id); if (item) item.active = false; },
  document: {
    body: { classList: { toggle() {}, remove() {} } },
    getElementById: getEl,
    querySelectorAll: () => []
  },
  GSC: {
    PartyScoring: S,
    MILLIONAIRE_QUESTIONS: Array.from({ length: 12 }, (_, i) => ({
      id: `mq_${i + 1}`,
      cat: 'ทั่วไป',
      diff: i < 4 ? 1 : (i < 7 ? 2 : 3),
      q: `คำถามที่ ${i + 1}`,
      o: ['ตัวเลือก A', 'ตัวเลือก B', 'ตัวเลือก C', 'ตัวเลือก D'],
      a: i % 4,
      fact: `เกร็ดความรู้ข้อ ${i + 1}`
    })),
    HistoryTracker: { pickUnseen: (_k, pool, _fn, n) => pool.slice(0, n), markPlayed: () => {} },
    AudioEngine: { playBoss: () => {}, playTap: () => {}, playCorrect: () => {}, playWrong: () => {}, playFinish: () => {}, playGiggle: () => {} },
    NativeBridge: { vibrate: () => {} },
    VfxEngine: { setClimax: () => {}, floatScore: () => {}, burst: () => {}, shake: () => {} },
    MascotDirector: { pickCollab: () => ({ a: 'yellow', b: 'green' }), renderCollabStage: () => {}, react: () => {} },
    UI: { autoFitText: () => {}, toast: () => {} },
    SceneManager: { go: () => {} },
    PartyHostOverlay: {
      _roundTickId: 99,
      recordHostAnswer: (idx) => S.submitHostAnswer(idx)
    },
    EventBus: {
      on: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
      emit: (ev, payload) => { emitted.push({ ev, payload }); (listeners[ev] || []).forEach(fn => fn(payload)); }
    }
  }
};
milCtx.window = milCtx;
vm.createContext(milCtx);
vm.runInContext(fs.readFileSync(path.join(webRoot, 'js/engine/MillionaireEngine.js'), 'utf8'), milCtx);

const M = milCtx.GSC.MillionaireEngine;
assert.strictEqual(M.LADDER.length, 10, 'Millionaire ladder must have 10 questions');
assert.strictEqual(M.TOTAL_QUESTIONS, 10, 'TOTAL_QUESTIONS must be 10');

M.start('classic');
assert.strictEqual(emitted.length, 1, 'Should emit 1 party:question on start');
assert.strictEqual(emitted[0].payload.gameType, 'millionaire');
assert.strictEqual(emitted[0].payload.durationSec, 15);
assert.strictEqual(emitted[0].payload.correctIdx, M.currentQ.a);
assert.deepStrictEqual(emitted[0].payload.choices, M.currentQ.o);

// Host selects answer before timeout -> locks choice without revealing early
const firstCorrect = M.currentQ.a;
M.selectChoice(firstCorrect, null);
assert.strictEqual(M.hostChoiceIdx, firstCorrect);
assert.strictEqual(M.locked, false, 'Must NOT reveal early before timer expires');

// Clicking another choice after locking must be ignored
M.selectChoice((firstCorrect + 1) % 4, null);
assert.strictEqual(M.hostChoiceIdx, firstCorrect, 'Host choice must remain locked to first pick');

// Simulate PartyHostOverlay auto-reveal at timer expiry
emitted.push({ ev: 'trigger_auto', payload: null });
(listeners['party:hostAutoReveal'] || []).forEach(fn => fn({ gameType: 'millionaire', correctIdx: firstCorrect }));
assert.strictEqual(M.locked, true, 'Question must be revealed when auto-reveal fires');
assert.strictEqual(M.step, 1, 'Step must advance to next question after reveal');
assert.strictEqual(M.correctCount, 1, 'Host correctCount must increment once');

// Calling revealQuestion again before next loadQuestion must be a no-op
M.revealQuestion();
assert.strictEqual(M.step, 1, 'Duplicate revealQuestion must not advance step twice');
assert.strictEqual(M.correctCount, 1, 'Duplicate revealQuestion must not increment score twice');

// Cleanup clears timers and resets state
M.cleanup();
assert.strictEqual(M._timers.length, 0, 'cleanup() must clear all pending timers');
assert.strictEqual(M.hostChoiceIdx, -1, 'cleanup() must reset hostChoiceIdx');
assert.strictEqual(M.locked, false, 'cleanup() must reset locked');
assert.strictEqual(M._finished, false, 'cleanup() must reset _finished');

// Also verify PartyHostOverlay strict no-early-reveal guard exists
const overlaySrc = fs.readFileSync(path.join(webRoot, 'js/party/PartyHostOverlay.js'), 'utf8');
assert(overlaySrc.includes('isRoundTimeRemaining()'), 'PartyHostOverlay must enforce isRoundTimeRemaining()');
assert(overlaySrc.includes('if (!silent && !forceAllowEarly && this.isRoundTimeRemaining())'), 'PartyHostOverlay must block early reveal');

console.log('PASS Millionaire 10-question flow; zero elimination; idempotent reveal; host lock-once; no-early-reveal guard; clean state teardown.');
