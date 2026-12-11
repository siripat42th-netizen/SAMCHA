const fs = require('fs');
const vm = require('vm');
const sent = [];
const players = {};
for (let i = 1; i <= 4; i++) {
  const id = `player_${i}`;
  players[id] = { id, name: `Player ${i}`, avatar: 'images/avatars/animal_cat.webp', online: true };
}
const GSC = {
  PartyScoring: { state: { players } },
  PartyHostOverlay: { roomCode: 'ABCD', hostSessionId: 'host1', transport: { sendTo: (id, msg) => sent.push({id, msg}) } },
  HistoryTracker: { pickUnseen: (_key, arr) => [arr[0]], markPlayed: () => {} },
  SPYFALL_LOCATIONS: [{ id: 'loc1', name: 'โรงพยาบาล', icon: '🏥', roles: ['หมอ', 'พยาบาล', 'คนไข้'] }],
  AudioEngine: { playBoss: () => {}, playTap: () => {}, playFinish: () => {} },
  VfxEngine: { burst: () => {}, shake: () => {} },
  UI: { toast: () => {} }
};
const context = {
  GSC, window: null,
  document: { getElementById: () => null, querySelectorAll: () => [] },
  console, Math, Date, Set, Object, String, Array, Number, JSON,
};
context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(require('path').join(__dirname, '../app/src/main/assets/www/js/engine/SpyEngine.js'), 'utf8'), context);
const spy = GSC.SpyEngine;
spy.onlineInviteActive = true;
spy.onlineMaxPlayers = 4;
spy.onlinePlayerIds = Object.keys(players);
spy.onlineRound = { phase: 'lobby', id: 'invite1' };
if (spy.canAcceptOnlineJoin('player_5') !== false) throw new Error('Capacity gate failed');
if (spy.canAcceptOnlineJoin('player_1') !== true) throw new Error('Known player reconnect should be allowed');
spy.spyCount = 1;
if (!spy.startOnline()) throw new Error('Online Spyfall did not start');
const round = spy.onlineRound;
if (round.players.length !== 4) throw new Error('Wrong participant count');
if (round.players.filter(p => p.isSpy).length !== 1) throw new Error('Wrong spy allocation');
const spyId = round.players.find(p => p.isSpy).id;
const privateMsgs = sent.filter(x => x.msg.type === 'spy_private');
if (privateMsgs.length !== 4 || new Set(privateMsgs.map(x => x.id)).size !== 4) throw new Error('Private role cards were not delivered individually');
const publicState = spy.getOnlinePublicState();
if (JSON.stringify(publicState).includes('isSpy')) throw new Error('Public state leaks spy roles');
let current = round.players.find(p => p.id === round.currentTurnId);
let ack;
spy.handleOnlineQuestion({ playerId: 'intruder', roundId: round.id, question: 'ถามหน่อย' }, x => ack = x);
if (ack.accepted !== false) throw new Error('Out-of-room user question accepted');
for (let i = 0; i < round.players.length; i++) {
  current = round.players.find(p => p.id === round.currentTurnId);
  if (!current) throw new Error('No current turn player found');
  spy.handleOnlineQuestion({ playerId: current.id, roundId: round.id, question: `คำถาม ${i + 1}` }, x => ack = x);
  if (ack.accepted !== true) throw new Error('Question submission rejected for current player: ' + ack.message);
  spy.handleOnlineQuestion({ playerId: current.id, roundId: round.id, question: 'ถามซ้ำ' }, x => ack = x);
  if (ack.accepted !== false) throw new Error('Duplicate question was accepted');
}
if (round.phase !== 'vote') throw new Error('Vote phase did not begin after every player asked once');
for (const p of round.players) {
  const target = p.id === spyId ? round.players.find(x => !x.isSpy).id : spyId;
  spy.handleOnlineVote({ playerId: p.id, roundId: round.id, targetId: target }, x => ack = x);
  if (ack.accepted !== true) throw new Error('Vote submission rejected: ' + ack.message);
  spy.handleOnlineVote({ playerId: p.id, roundId: round.id, targetId: target }, x => ack = x);
  if (ack.accepted !== false) throw new Error('Duplicate vote was accepted');
}
if (round.phase !== 'result' || !round.result || round.result.winner !== 'civilian') throw new Error('Correct spy vote did not award civilian win');
// Host cannot announce a meaningless result when nobody has voted yet.
spy.onlineRound = { ...round, phase: 'vote', votes: {}, result: null };
if (spy.finishOnlineVote(true) !== false) throw new Error('Host closed an empty vote');
// Host may close a vote with partial submissions after at least one player votes.
spy.onlineRound.votes = { [round.players[0].id]: round.players.find(p => p.isSpy).id };
if (spy.finishOnlineVote(true) !== true || spy.onlineRound.phase !== 'result') throw new Error('Host could not close a partial vote');

// Existing connected room members should be carried into a fresh Spyfall lobby;
// closing the Host pane should also clear the guests' previous round.
spy.onlineInviteActive = false;
spy.onlinePlayerIds = [];
spy.onlineRound = null;
GSC.PartyHostOverlay.refreshQrVisuals = () => {};
GSC.PartyHostOverlay.toggleQrModal = () => {};
if (!spy.openOnlineInvite()) throw new Error('Could not open Spyfall invite lobby');
if (spy.onlinePlayerIds.length !== 4) throw new Error('Existing connected room members were not carried into the lobby');
if (!sent.some(x => x.msg.type === 'spy_state' && x.msg.state.phase === 'lobby')) throw new Error('Spy lobby snapshot was not sent to connected guests');
spy.resetOnlineSession();
if (spy.onlineInviteActive || spy.onlinePlayerIds.length !== 0) throw new Error('Spy online session did not reset');
if (!sent.some(x => x.msg.type === 'spy_closed')) throw new Error('Guests were not notified when Host closed Spyfall');

const html = fs.readFileSync(require('path').join(__dirname, '../app/src/main/assets/www/index.html'), 'utf8');
const playerHtml = fs.readFileSync(require('path').join(__dirname, '../app/src/main/assets/www/player.html'), 'utf8');
const playerJs = fs.readFileSync(require('path').join(__dirname, '../app/src/main/assets/www/js/party/PlayerApp.js'), 'utf8');
for (const id of ['spy-online-max', 'btn-spy-open-room', 'btn-spy-start-online', 'btn-spy-online-force-vote', 'btn-spy-online-end-vote']) {
  if (!html.includes(`id=\"${id}\"`)) throw new Error(`Host UI missing ${id}`);
}
for (const id of ['scr-spy', 'p-spy-question', 'btn-spy-submit-question', 'p-spy-vote-box', 'p-spy-vote-grid']) {
  if (!playerHtml.includes(`id=\"${id}\"`)) throw new Error(`Player UI missing ${id}`);
}
if (!playerJs.includes("msg.type === 'spy_closed'")) throw new Error('Player does not handle Host closing Spyfall');
if (!playerJs.includes('previousRoundId !== publicState.roundId')) throw new Error('Player stale private role is not cleared on a new round');
console.log('PASS capacity gate; reconnect; private role delivery; no public role leak; one question/vote each; automatic voting; forced partial vote; fresh lobby reuse; close notification; Host/Player UI hooks.');
