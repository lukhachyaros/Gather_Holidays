import { createServer } from 'node:http';
import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applySeasonalEventOperation } from '../js/seasonal-activities.js';

const THEMES = new Set(['christmas', 'halloween', 'valentine', 'tet']);
const digest = token => createHash('sha256').update(token).digest('hex');
const safeName = name => String(name || 'Người chơi').replace(/[<>\u0000-\u001f]/g, '').slice(0, 24) || 'Người chơi';
const safeRoomId = id => /^[a-z0-9_-]{2,48}$/i.test(String(id || '')) ? String(id) : '';
const safeMemberId = id => /^[a-z0-9_-]{3,96}$/i.test(String(id || '')) ? String(id) : randomBytes(12).toString('hex');
const tokenMatches = (token, expected) => {
  if (typeof token !== 'string' || typeof expected !== 'string') return false;
  const actualHash = Buffer.from(digest(token));
  const expectedHash = Buffer.from(expected);
  return actualHash.length === expectedHash.length && timingSafeEqual(actualHash, expectedHash);
};

function recordServerEvent(room, user, action, now) {
  room.seq++;
  room.events.push({ seq: room.seq, userId: user.id, action, at: now });
  if (room.events.length > 500) room.events.splice(0, room.events.length - 500);
}

function publicSeasonalEvents(room, userId) {
  const snapshot = JSON.parse(JSON.stringify(room.seasonalEvents || {}));
  const runs = snapshot.christmas?.sled?.runs;
  if (Array.isArray(runs)) {
    snapshot.christmas.sled.runs = runs.filter(run => run.idOwner === userId).map(run => {
      const { sequence, ...publicRun } = run;
      publicRun.currentGate = run.active ? sequence[run.step] || null : null;
      return publicRun;
    });
  }
  const dance = snapshot.valentine?.dance;
  if (Array.isArray(dance?.runs)) {
    dance.runs = dance.runs.filter(run => run.idOwner === userId).map(run => {
      const { sequence, ...publicRun } = run;
      const now = Date.now();
      const tempoMs = run.mode === 'copy' ? 820 : run.mode === 'memory' ? 900 : 650;
      const presentation = run.mode === 'memory' && now < run.inputStartAt;
      publicRun.previewCue = presentation ? sequence[Math.max(0, Math.min(sequence.length - 1, Math.floor((now - run.startAt) / 520)))] || null : null;
      publicRun.currentCue = run.active && !presentation ? sequence[Math.max(0, Math.min(sequence.length - 1, Math.floor((now - run.inputStartAt) / tempoMs)))] || null : null;
      return publicRun;
    });
  }
  const runwayRound = snapshot.halloween?.costume?.round;
  if (runwayRound?.id) {
    const now = Date.now();
    runwayRound.status = now < runwayRound.startAt ? 'ready' : now < runwayRound.endAt ? 'voting' : 'complete';
    runwayRound.remainingMs = Math.max(0, runwayRound.endAt - now);
  }
  return snapshot;
}

function applyServerRunwayEvent(room, user, op, now) {
  const data = op.data || {};
  const costume = (room.seasonalEvents.halloween ||= {}).costume ||= { entries: [], votes: [] };
  costume.entries ||= [];
  costume.votes ||= [];
  if (op.action === 'costume_round_start') {
    if (user.id !== room.hostId) return false;
    if (costume.round && now < costume.round.endAt) return false;
    if (costume.entries.length < 2) return false;
    const id = randomBytes(12).toString('hex');
    costume.round = { id, participantIds: costume.entries.map(entry => entry.id), startAt: now + 5000, endAt: now + 50000, status: 'ready' };
    costume.votes = [];
    recordServerEvent(room, user, op.action, now);
    return true;
  }
  if (op.action === 'costume_entry') {
    if (costume.round && now < costume.round.endAt) return false;
    return applySeasonalEventOperation(room, op, user.id, user.name) && (recordServerEvent(room, user, op.action, now), true);
  }
  if (op.action === 'costume_vote') {
    const round = costume.round;
    const targetId = String(data.targetId || '');
    if (!round || now < round.startAt || now >= round.endAt || targetId === user.id || !round.participantIds.includes(user.id) || !round.participantIds.includes(targetId)) return false;
    if (costume.votes.some(vote => vote.roundId === round.id && vote.id === user.id)) return false;
    costume.votes.push({ id: user.id, targetId, roundId: round.id, at: now });
    recordServerEvent(room, user, op.action, now);
    return true;
  }
  return null;
}

function finishServerDanceRun(room, user, run, now) {
  run.active = false;
  run.finishedAt = now;
  const dance = room.seasonalEvents.valentine.dance;
  const previous = dance.records.find(item => item.id === user.id && item.mode === run.mode);
  const result = { id: user.id, name: user.name, mode: run.mode, score: run.score, correct: run.correct, at: now };
  if (!previous) dance.records.push(result);
  else if (result.score > previous.score) Object.assign(previous, result);
}

function applyServerDanceEvent(room, user, op, now) {
  const data = op.data || {};
  const dance = (room.seasonalEvents.valentine ||= {}).dance ||= { records: [], runs: [] };
  dance.records ||= [];
  dance.runs ||= [];
  if (op.action === 'dance_start') {
    const mode = ['rhythm', 'memory', 'copy'].includes(data.mode) ? data.mode : '';
    if (!mode) return false;
    if (dance.runs.length >= 100) dance.runs = dance.runs.slice(-80);
    const sequence = Array.from({ length: mode === 'memory' ? 5 : 8 }, () => ['left', 'right', 'up', 'down'][randomInt(4)]);
    const startAt = now + 1200;
    const playbackMs = mode === 'memory' ? sequence.length * 520 : 0;
    const run = { id: randomBytes(12).toString('hex'), idOwner: user.id, name: user.name, mode, sequence, startAt, inputStartAt: startAt + playbackMs, step: 0, score: 0, correct: 0, timingPenalty: 0, active: true };
    dance.runs = dance.runs.filter(item => item.idOwner !== user.id);
    dance.runs.push(run);
    recordServerEvent(room, user, op.action, now);
    return true;
  }
  if (op.action !== 'dance_input' || !['left', 'right', 'up', 'down'].includes(data.direction)) return false;
  const run = dance.runs.find(item => item.id === data.runId && item.idOwner === user.id && item.active);
  if (!run || now < run.inputStartAt) return false;
  const tempoMs = run.mode === 'copy' ? 820 : run.mode === 'memory' ? 900 : 650;
  const windowMs = run.mode === 'memory' ? 440 : run.mode === 'copy' ? 300 : 250;
  const elapsed = now - run.inputStartAt;
  const expectedStep = Math.floor(elapsed / tempoMs);
  if (expectedStep < run.step || expectedStep >= run.sequence.length) return false;
  if (expectedStep > run.step) run.step = expectedStep;
  const delta = Math.abs(elapsed - expectedStep * tempoMs);
  if (delta > windowMs) return false;
  if (data.direction === run.sequence[expectedStep]) {
    run.correct++;
    if (delta > 110) run.timingPenalty += 4;
    run.score = Math.min(100, Math.max(0, Math.round(run.correct * 100 / run.sequence.length) - run.timingPenalty));
  }
  run.step = expectedStep + 1;
  if (run.step === run.sequence.length) finishServerDanceRun(room, user, run, now);
  recordServerEvent(room, user, op.action, now);
  return true;
}

function finishServerSledRun(room, user, run, now) {
  run.active = false;
  run.timeMs = Math.min(300000, Math.max(5000, now - run.startAt + run.penaltyMs));
  const previous = room.seasonalEvents.christmas.sled.records.find(item => item.id === user.id);
  const result = { id: user.id, name: user.name, timeMs: run.timeMs, gatesHit: run.gatesHit, shortcuts: run.shortcuts, collisions: run.collisions, at: now };
  if (!previous) room.seasonalEvents.christmas.sled.records.push(result);
  else if (result.gatesHit > previous.gatesHit || (result.gatesHit === previous.gatesHit && result.shortcuts > previous.shortcuts) || (result.gatesHit === previous.gatesHit && result.shortcuts === previous.shortcuts && result.collisions < previous.collisions) || (result.gatesHit === previous.gatesHit && result.shortcuts === previous.shortcuts && result.collisions === previous.collisions && result.timeMs < previous.timeMs)) Object.assign(previous, result);
}

function applyServerSledEvent(room, user, op, now) {
  const data = op.data || {};
  const season = room.seasonalEvents.christmas ||= {};
  const sled = season.sled ||= { records: [], runs: [] };
  sled.records ||= [];
  sled.runs ||= [];
  if (op.action === 'sled_start') {
    if (sled.runs.length >= 100) sled.runs = sled.runs.slice(-80);
    const sequence = Array.from({ length: 8 }, () => {
      const shortcut = randomInt(3);
      let safe = randomInt(2);
      if (safe >= shortcut) safe++;
      return { shortcutLane: ['left', 'center', 'right'][shortcut], safeLane: ['left', 'center', 'right'][safe], obstacleLane: ['left', 'center', 'right'][3 - shortcut - safe] };
    });
    const run = { id: randomBytes(12).toString('hex'), idOwner: user.id, name: user.name, sequence, step: 0, gatesHit: 0, shortcuts: 0, collisions: 0, penaltyMs: 0, startAt: now + 1500, active: true };
    sled.runs = sled.runs.filter(item => item.idOwner !== user.id);
    sled.runs.push(run);
    recordServerEvent(room, user, op.action, now);
    return true;
  }
  if (op.action !== 'sled_checkpoint' || !['left', 'center', 'right'].includes(data.lane)) return false;
  const run = sled.runs.find(item => item.id === data.runId && item.idOwner === user.id && item.active);
  if (!run || run.step >= run.sequence.length) return false;
  const elapsed = now - run.startAt;
  const expectedStep = Math.floor(elapsed / 1450);
  if (expectedStep < run.step) return false;
  if (expectedStep > run.step) {
    while (run.step < Math.min(expectedStep, run.sequence.length)) {
      run.collisions++;
      run.penaltyMs += 1450;
      run.step++;
    }
    if (run.step >= run.sequence.length) finishServerSledRun(room, user, run, now);
    recordServerEvent(room, user, op.action, now);
    return true;
  }
  if (run.step >= run.sequence.length) {
    finishServerSledRun(room, user, run, now);
    recordServerEvent(room, user, op.action, now);
    return true;
  }
  if (elapsed < run.step * 1450 || elapsed > (run.step + 1) * 1450) return false;
  const gate = run.sequence[run.step];
  if (data.lane === gate.obstacleLane) { run.collisions++; run.penaltyMs += 1250; }
  else {
    run.gatesHit++;
    if (data.lane === gate.shortcutLane) { run.shortcuts++; run.penaltyMs = Math.max(0, run.penaltyMs - 350); }
  }
  run.step++;
  if (run.step === 8) finishServerSledRun(room, user, run, now);
  recordServerEvent(room, user, op.action, now);
  return true;
}

export function applyAuthoritativeEvent(room, user, op, now = Date.now()) {
  if (!room || !user || !op || op.k !== 'seasonal_event' || op.season !== room.theme || !THEMES.has(room.theme)) return false;
  room.kickedIds ||= [];
  room.seasonalEvents ||= {};
  if (op.season === 'christmas' && ['sled_start', 'sled_checkpoint'].includes(op.action)) return applyServerSledEvent(room, user, op, now);
  if (op.season === 'valentine' && ['dance_start', 'dance_input'].includes(op.action)) return applyServerDanceEvent(room, user, op, now);
  if (op.season === 'halloween' && ['costume_round_start', 'costume_entry', 'costume_vote'].includes(op.action)) {
    const runwayResult = applyServerRunwayEvent(room, user, op, now);
    if (runwayResult !== null) return runwayResult;
  }
  if (op.action === 'sled_record' || op.action === 'dance_record') return false;
  if (!applySeasonalEventOperation(room, op, user.id, user.name)) return false;
  room.seq++;
  room.events.push({ seq: room.seq, userId: user.id, action: op.action, at: now });
  if (room.events.length > 500) room.events.splice(0, room.events.length - 500);
  return true;
}

// ----------------------------------------------------------------------------
// AUTHORITATIVE SERVER-SIDE CASINO & CANONICAL WALLET LEDGER (STAGE 4)
// Persisted on room.wallets WITHOUT mutating room.seq (preserves seasonal sync).
// ----------------------------------------------------------------------------
const MAX_CASINO_PAYOUT = 2000;
const ROULETTE_REDS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const SLOT_SYMBOLS = ['🍒', '🍋', '🍇', '🔔', '💎', '7️⃣'];
const PLINKO_MULTS = [5, 3, 2, 1.2, 0.5, 0.2, 0.5, 1.2, 2, 3, 5];

function ensureMemberWallet(room, userId) {
  room.wallets ||= {};
  if (!room.wallets[userId]) {
    room.wallets[userId] = { chips: 1000, tokens: 0, lastPlinkoAt: 0, lastRewardAt: 0, blackjack: null };
  }
  return room.wallets[userId];
}

function drawCardValue() {
  const rank = randomInt(1, 14); // 1=A, 11=J, 12=Q, 13=K
  return rank;
}

function handTotal(cards) {
  let total = 0;
  let aces = 0;
  for (const r of cards) {
    if (r === 1) { total += 11; aces++; }
    else total += Math.min(10, r);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

export function resolveAuthoritativeCasinoWager(room, user, body = {}, now = Date.now()) {
  if (!room || !user) return { ok: false, status: 401, error: 'unauthorized' };
  const wallet = ensureMemberWallet(room, user.id);
  const game = String(body.game || '');

  if (game === 'blackjack_hit' || game === 'blackjack_stand') {
    const bj = wallet.blackjack;
    if (!bj || !bj.active) return { ok: false, status: 422, error: 'no active blackjack hand' };
    if (game === 'blackjack_hit') {
      bj.player.push(drawCardValue());
      const pTot = handTotal(bj.player);
      if (pTot > 21) {
        bj.active = false;
        return { ok: true, game, status: 'bust', player: bj.player, dealer: bj.dealer, playerTotal: pTot, dealerTotal: handTotal(bj.dealer), payout: 0, balance: wallet.chips };
      }
      return { ok: true, game, status: 'playing', player: bj.player, dealer: [bj.dealer[0]], playerTotal: pTot, payout: 0, balance: wallet.chips };
    }
    // Stand: dealer draws to 17
    while (handTotal(bj.dealer) < 17) bj.dealer.push(drawCardValue());
    const pTot = handTotal(bj.player);
    const dTot = handTotal(bj.dealer);
    bj.active = false;
    let payout = 0;
    let outcome = 'lose';
    if (dTot > 21 || pTot > dTot) {
      payout = Math.min(MAX_CASINO_PAYOUT, Math.floor(bj.bet * 2));
      outcome = 'win';
    } else if (pTot === dTot) {
      payout = bj.bet;
      outcome = 'push';
    }
    wallet.chips += payout;
    return { ok: true, game, status: outcome, player: bj.player, dealer: bj.dealer, playerTotal: pTot, dealerTotal: dTot, payout, isJackpot: payout >= 1500, balance: wallet.chips };
  }

  const bet = Math.floor(Number(body.bet) || 0);
  if (!Number.isFinite(bet) || bet < 1 || bet > MAX_CASINO_PAYOUT) {
    return { ok: false, status: 400, error: 'invalid bet amount' };
  }
  if (wallet.chips < bet) {
    return { ok: false, status: 422, error: 'insufficient chips', balance: wallet.chips };
  }

  if (game === 'plinko') {
    if (now - (wallet.lastPlinkoAt || 0) < 500) {
      return { ok: false, status: 429, error: 'plinko cooldown active', balance: wallet.chips };
    }
    wallet.lastPlinkoAt = now;
    wallet.chips -= bet;
    const seed = randomInt(1, 0x7fffffff);
    let binIdx = 0;
    for (let step = 0; step < 10; step++) binIdx += randomInt(2); // 0..10 binomial
    const mult = PLINKO_MULTS[binIdx] ?? 0.2;
    const payout = Math.min(MAX_CASINO_PAYOUT, Math.floor(bet * mult));
    wallet.chips += payout;
    return {
      ok: true,
      game,
      seed,
      binIdx,
      multiplier: mult,
      multLabel: `${mult}x`,
      payout,
      won: payout >= bet,
      isJackpot: mult >= 5,
      balance: wallet.chips,
    };
  }

  if (game === 'roulette') {
    const pick = body.pick;
    const validStr = ['red', 'black', 'green', 'even', 'odd'].includes(pick);
    const numPick = Number.isInteger(pick) && pick >= 0 && pick <= 36;
    if (!validStr && !numPick) return { ok: false, status: 400, error: 'invalid roulette pick' };
    wallet.chips -= bet;
    const result = randomInt(37);
    let mult = 0;
    if (numPick && pick === result) mult = 36;
    else if (pick === 'green' && result === 0) mult = 14;
    else if (pick === 'red' && ROULETTE_REDS.has(result)) mult = 2;
    else if (pick === 'black' && result !== 0 && !ROULETTE_REDS.has(result)) mult = 2;
    else if (pick === 'even' && result !== 0 && result % 2 === 0) mult = 2;
    else if (pick === 'odd' && result % 2 === 1) mult = 2;
    const payout = Math.min(MAX_CASINO_PAYOUT, Math.floor(bet * mult));
    wallet.chips += payout;
    return { ok: true, game, result, won: payout > 0, payout, isJackpot: payout >= 1500, balance: wallet.chips };
  }

  if (game === 'duck_derby') {
    const duckIndex = Math.floor(Number(body.duckIndex));
    if (!Number.isInteger(duckIndex) || duckIndex < 0 || duckIndex > 3) {
      return { ok: false, status: 400, error: 'invalid duck index' };
    }
    wallet.chips -= bet;
    const winner = randomInt(4);
    const won = winner === duckIndex;
    const payout = won ? Math.min(MAX_CASINO_PAYOUT, Math.floor(bet * 3.5)) : 0;
    wallet.chips += payout;
    return { ok: true, game, winner, won, payout, isJackpot: payout >= 1500, balance: wallet.chips };
  }

  if (game === 'slot_machine') {
    wallet.chips -= bet;
    const reels = [
      SLOT_SYMBOLS[randomInt(SLOT_SYMBOLS.length)],
      SLOT_SYMBOLS[randomInt(SLOT_SYMBOLS.length)],
      SLOT_SYMBOLS[randomInt(SLOT_SYMBOLS.length)],
    ];
    let mult = 0;
    if (reels[0] === reels[1] && reels[1] === reels[2]) {
      mult = reels[0] === '7️⃣' ? 25 : reels[0] === '💎' ? 15 : reels[0] === '🔔' ? 8 : 5;
    } else if (reels[0] === reels[1] || reels[1] === reels[2] || reels[0] === reels[2]) {
      mult = 1.5;
    }
    const payout = Math.min(MAX_CASINO_PAYOUT, Math.floor(bet * mult));
    wallet.chips += payout;
    return { ok: true, game, reels, won: payout > 0, payout, isJackpot: mult >= 15, balance: wallet.chips };
  }

  if (game === 'blackjack_deal') {
    wallet.chips -= bet;
    const player = [drawCardValue(), drawCardValue()];
    const dealer = [drawCardValue(), drawCardValue()];
    const pTot = handTotal(player);
    if (pTot === 21) {
      const payout = Math.min(MAX_CASINO_PAYOUT, Math.floor(bet * 2.5));
      wallet.chips += payout;
      wallet.blackjack = { active: false, bet, player, dealer };
      return { ok: true, game, status: 'blackjack', player, dealer, playerTotal: 21, dealerTotal: handTotal(dealer), payout, isJackpot: true, balance: wallet.chips };
    }
    wallet.blackjack = { active: true, bet, player, dealer };
    return { ok: true, game, status: 'playing', player, dealer: [dealer[0]], playerTotal: pTot, payout: 0, balance: wallet.chips };
  }

  return { ok: false, status: 400, error: 'unsupported casino game' };
}

function applyAuthoritativeWalletAction(room, user, body = {}, now = Date.now()) {
  const wallet = ensureMemberWallet(room, user.id);
  const action = String(body.action || '');
  if (action === 'reward') {
    if (now - (wallet.lastRewardAt || 0) < 400) {
      return { ok: false, status: 429, error: 'reward rate limited', chips: wallet.chips, tokens: wallet.tokens };
    }
    wallet.lastRewardAt = now;
    const tokensAdded = Math.max(0, Math.min(100, Math.floor(Number(body.tokensAdded) || 0)));
    const chipsAdded = Math.max(0, Math.min(250, Math.floor(Number(body.chipsAdded) || 0)));
    wallet.tokens += tokensAdded;
    wallet.chips += chipsAdded;
    return { ok: true, chips: wallet.chips, tokens: wallet.tokens };
  }
  return { ok: false, status: 400, error: 'invalid wallet action' };
}

export async function createAuthorityServer({ dataPath = resolve('data/rooms.json'), allowedOrigin = '*', clock = Date.now } = {}) {
  const file = resolve(dataPath);
  let rooms = {};
  try { rooms = JSON.parse(await readFile(file, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  let writes = Promise.resolve();
  const persist = () => {
    writes = writes.then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const temp = file + '.tmp';
      await writeFile(temp, JSON.stringify(rooms), { mode: 0o600 });
      await rename(temp, file);
    });
    return writes;
  };
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify({ ...body, serverNow: clock() })); };
    if (req.url === '/health' && req.method === 'GET') return send(200, { ok: true, rooms: Object.keys(rooms).length });
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    const readBody = () => new Promise((resolveBody, reject) => {
      let raw = ''; req.on('data', chunk => { raw += chunk; if (raw.length > 16384) reject(new Error('body too large')); });
      req.on('end', () => { try { resolveBody(JSON.parse(raw || '{}')); } catch { reject(new Error('invalid JSON')); } });
      req.on('error', reject);
    });
    try {
      if (req.method === 'POST' && url.pathname === '/v1/rooms') {
        const body = await readBody(); const roomId = safeRoomId(body.roomId); if (!roomId || !THEMES.has(body.theme)) return send(400, { error: 'invalid room or theme' });
        if (rooms[roomId]) return send(409, { error: 'room exists' });
        const token = randomBytes(32).toString('base64url'); const userId = safeMemberId(body.memberId);
        rooms[roomId] = { theme: body.theme, hostId: userId, users: [{ id: userId, name: safeName(body.name), tokenHash: digest(token) }], seq: 0, events: [], seasonalEvents: {}, kickedIds: [], updatedAt: clock() };
        await persist(); return send(201, { roomId, userId, token, host: true, state: { theme: body.theme, seq: 0, seasonalEvents: {} } });
      }
      if (parts[0] !== 'v1' || parts[1] !== 'rooms' || !safeRoomId(parts[2])) return send(404, { error: 'not found' });
      const roomId = parts[2]; const room = rooms[roomId]; if (!room) return send(404, { error: 'room not found' });
      if (parts[3] === 'join' && req.method === 'POST') {
        const body = await readBody(); const token = randomBytes(32).toString('base64url'); const userId = safeMemberId(body.memberId);
        if (room.users.length >= 100) return send(409, { error: 'room full' });
        if (room.users.some(item => item.id === userId)) return send(409, { error: 'member already joined' });
        room.users.push({ id: userId, name: safeName(body.name), tokenHash: digest(token) });
        await persist(); return send(201, { roomId, userId, token, host: false, state: { theme: room.theme, seq: room.seq, seasonalEvents: publicSeasonalEvents(room, userId) } });
      }
      const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const user = room.users.find(item => tokenMatches(auth, item.tokenHash)); if (!user) return send(401, { error: 'unauthorized' });
      if (req.method === 'POST' && parts[3] === 'theme') {
        if (user.id !== room.hostId) return send(403, { error: 'host required' });
        const body = await readBody();
        if (!THEMES.has(body.theme)) return send(400, { error: 'invalid theme' });
        room.theme = body.theme;
        room.seq++;
        room.updatedAt = clock();
        await persist();
        return send(200, { theme: room.theme, seq: room.seq, seasonalEvents: publicSeasonalEvents(room, user.id) });
      }
      if (req.method === 'GET' && parts[3] === 'state') return send(200, { theme: room.theme, seq: room.seq, seasonalEvents: publicSeasonalEvents(room, user.id), events: room.events });
      if (req.method === 'GET' && parts[3] === 'events') return send(200, { events: room.events.filter(event => event.seq > Number(url.searchParams.get('after') || 0)) });
      if (req.method === 'POST' && parts[3] === 'events') {
        const body = await readBody();
        if (!applyAuthoritativeEvent(room, user, body.operation, clock())) return send(422, { error: 'operation rejected' });
        room.updatedAt = clock(); await persist(); return send(200, { theme: room.theme, seq: room.seq, seasonalEvents: publicSeasonalEvents(room, user.id) });
      }
      if (req.method === 'GET' && parts[3] === 'wallet') {
        const w = ensureMemberWallet(room, user.id);
        return send(200, { chips: w.chips, tokens: w.tokens });
      }
      if (req.method === 'POST' && parts[3] === 'casino' && parts[4] === 'wager') {
        const body = await readBody();
        const result = resolveAuthoritativeCasinoWager(room, user, body, clock());
        if (!result.ok) return send(result.status || 422, result);
        room.updatedAt = clock();
        await persist();
        return send(200, result);
      }
      if (req.method === 'POST' && parts[3] === 'wallet' && parts[4] === 'reward') {
        const body = await readBody();
        const result = applyAuthoritativeWalletAction(room, user, body, clock());
        if (!result.ok) return send(result.status || 422, result);
        room.updatedAt = clock();
        await persist();
        return send(200, result);
      }
      return send(404, { error: 'not found' });
    } catch (error) { return send(error.message === 'body too large' ? 413 : 400, { error: error.message || 'bad request' }); }
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const server = await createAuthorityServer({ dataPath: process.env.GH_AUTHORITY_DATA || resolve('data/rooms.json'), allowedOrigin: process.env.GH_AUTHORITY_ORIGIN || '*' });
  const port = Number(process.env.PORT || 8787);
  server.listen(port, () => console.log(`Gather Holidays authority listening on ${port}`));
}
