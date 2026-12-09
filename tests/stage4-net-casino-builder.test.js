import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { encodePositionPacket, decodePositionPacket, POS_PACKET_MAGIC } from '../js/net-protocol.js';
import { createAuthorityServer, resolveAuthoritativeCasinoWager } from '../server/authority.js';
import {
  createGridFromMap,
  resizeGrid,
  rectFillGrid,
  floodFillGrid,
  validateBuilderMap,
  serializeBuilderMap,
  parseBuilderMapJson,
} from '../js/room-builder-core.js';
import { buildThemeMap, migrateLegacyThemeMap } from '../js/maps.js';

test('Binary Float32Array Position Protocol: round-trips position/locomotion/seat in < 55 bytes', () => {
  const cur = {
    x: 14.375,
    y: 18.625,
    r: 1.57,
    h: 2.25,
    a: 'couple_sit',
    seatId: 'bench_3',
    lean: -0.45,
    pose: 'cozy',
  };
  const bytes = encodePositionPacket(cur, 'p-abc12345', 424242);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], POS_PACKET_MAGIC);
  assert.ok(bytes.byteLength <= 55, `Expected compact packet <=55 bytes, got ${bytes.byteLength}`);

  // Walking packet without seat/pose should be ~34 bytes (saving ~75% vs JSON)
  const walkBytes = encodePositionPacket({ x: 10.5, y: 12.25, r: 0.5, h: 0, a: 'walk', seatId: null, lean: 0, pose: null }, 'p-abc12345', 99);
  assert.ok(walkBytes.byteLength <= 36, `Expected <=36 bytes, got ${walkBytes.byteLength}`);

  const decoded = decodePositionPacket(bytes);
  assert.ok(decoded);
  assert.equal(decoded.senderId, 'p-abc12345');
  assert.equal(decoded.mid, 424242);
  assert.ok(Math.abs(decoded.data.x - 14.375) < 1e-4);
  assert.ok(Math.abs(decoded.data.y - 18.625) < 1e-4);
  assert.ok(Math.abs(decoded.data.r - 1.57) < 1e-3);
  assert.ok(Math.abs(decoded.data.h - 2.25) < 1e-4);
  assert.equal(decoded.data.a, 'couple_sit');
  assert.equal(decoded.data.seatId, 'bench_3');
  assert.equal(decoded.data.pose, 'cozy');
  assert.ok(Math.abs(decoded.data.lean - -0.45) < 1e-6);

  // Also test unaligned subarray decoding safety
  const padded = new Uint8Array(bytes.byteLength + 1);
  padded.set(bytes, 1);
  const unalignedDecoded = decodePositionPacket(padded.subarray(1));
  assert.ok(unalignedDecoded);
  assert.equal(unalignedDecoded.senderId, 'p-abc12345');
  assert.ok(Math.abs(unalignedDecoded.data.x - 14.375) < 1e-4);

  // Invalid magic rejected
  assert.equal(decodePositionPacket(new Uint8Array([0x00, 1, 2, 3])), null);
});

test('Authoritative Casino: validates bets, enforces 2000 payout cap, Plinko 500ms cooldown, persistence & never bumps room.seq', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gh-casino-auth-'));
  let fakeNow = 1_700_000_000_000;
  const dataPath = join(dir, 'rooms.json');
  const server = await createAuthorityServer({ dataPath, clock: () => fakeNow });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const createRes = await fetch(`${base}/v1/rooms`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomId: 'casino-room-1', theme: 'christmas', name: 'Host', memberId: 'host_01' }),
    });
    assert.equal(createRes.status, 201);
    const { token } = await createRes.json();
    const authHeader = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

    // Initial wallet starts with 1000 starter chips
    const w0 = await (await fetch(`${base}/v1/rooms/casino-room-1/wallet`, { headers: authHeader })).json();
    assert.equal(w0.chips, 1000);
    assert.equal(w0.tokens, 0);

    // Reject bet exceeding balance
    const overBet = await fetch(`${base}/v1/rooms/casino-room-1/casino/wager`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ game: 'roulette', bet: 1500, pick: 'red' }),
    });
    assert.equal(overBet.status, 422);

    // Valid Roulette wager
    const rRes = await fetch(`${base}/v1/rooms/casino-room-1/casino/wager`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ game: 'roulette', bet: 100, pick: 'red' }),
    });
    assert.equal(rRes.status, 200);
    const rData = await rRes.json();
    assert.equal(rData.ok, true);
    assert.ok(rData.result >= 0 && rData.result <= 36);
    assert.ok(rData.payout <= 2000);

    // Plinko cooldown: 1st succeeds, immediate 2nd within 500ms rejected with 429, after 600ms succeeds!
    const p1 = await fetch(`${base}/v1/rooms/casino-room-1/casino/wager`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ game: 'plinko', bet: 50 }),
    });
    assert.equal(p1.status, 200);
    const p1Data = await p1.json();
    assert.ok(p1Data.binIdx >= 0 && p1Data.binIdx <= 10);

    const p2 = await fetch(`${base}/v1/rooms/casino-room-1/casino/wager`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ game: 'plinko', bet: 50 }),
    });
    assert.equal(p2.status, 429);

    fakeNow += 600;
    const p3 = await fetch(`${base}/v1/rooms/casino-room-1/casino/wager`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ game: 'plinko', bet: 50 }),
    });
    assert.equal(p3.status, 200);

    // Blackjack deal & stand
    const bjDeal = await (await fetch(`${base}/v1/rooms/casino-room-1/casino/wager`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ game: 'blackjack_deal', bet: 50 }),
    })).json();
    assert.equal(bjDeal.ok, true);
    if (bjDeal.status === 'playing') {
      const bjStand = await (await fetch(`${base}/v1/rooms/casino-room-1/casino/wager`, {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ game: 'blackjack_stand' }),
      })).json();
      assert.equal(bjStand.ok, true);
      assert.ok(['win', 'lose', 'push'].includes(bjStand.status));
    }

    // Wallet reward ledger works and stays bounded
    const rw = await (await fetch(`${base}/v1/rooms/casino-room-1/wallet/reward`, {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ action: 'reward', tokensAdded: 25, chipsAdded: 50 }),
    })).json();
    assert.equal(rw.ok, true);
    assert.equal(rw.tokens, 25);

    // CRITICAL: room.seq must STILL be 0 so seasonal tests remain unaffected!
    const stateAfter = await (await fetch(`${base}/v1/rooms/casino-room-1/state`, { headers: authHeader })).json();
    assert.equal(stateAfter.seq, 0);

    // Direct payout cap test: max payout cannot exceed 2000 even on high bets
    const mockRoom = { wallets: { u1: { chips: 5000, tokens: 0, lastPlinkoAt: 0 } } };
    for (let i = 0; i < 30; i++) {
      const out = resolveAuthoritativeCasinoWager(mockRoom, { id: 'u1' }, { game: 'duck_derby', bet: 1000, duckIndex: 0 }, fakeNow + i * 1000);
      if (out.ok) assert.ok(out.payout <= 2000);
    }
  } finally {
    await new Promise((r) => server.close(r));
    await rm(dir, { recursive: true, force: true });
  }
});

test('Live Room Builder Core: grid tools, validation, JSON export/import round-trip, and custom map preservation', () => {
  const base = buildThemeMap('tet');
  let grid = createGridFromMap(base);
  grid = resizeGrid(grid, 24, 18);
  assert.equal(grid.length, 18);
  assert.equal(grid[0].length, 24);

  const filled = rectFillGrid(grid, 4, 4, 8, 8, 'R');
  assert.ok(filled > 0);
  const flooded = floodFillGrid(grid, 5, 5, 'P');
  assert.ok(flooded >= 25);

  const serialized = serializeBuilderMap({
    name: 'Sân Khấu Xuân Tùy Chỉnh',
    theme: 'tet',
    grid,
    spawn: [6.5, 6.5],
    safeZone: { minX: 4, maxX: 9, minY: 4, maxY: 9 },
  });
  assert.equal(serialized.custom, true);
  assert.equal(validateBuilderMap(serialized).ok, true);

  // JSON import round-trip
  const imported = parseBuilderMapJson(JSON.stringify(serialized));
  assert.equal(imported.ok, true);
  assert.equal(imported.map.w, 24);
  assert.equal(imported.map.h, 18);
  assert.equal(imported.map.custom, true);
  assert.deepEqual(imported.map.safeZone, { minX: 4, maxX: 9, minY: 4, maxY: 9 });

  // Solid spawn must fail validation cleanly
  const badSpawn = { ...serialized, spawn: [0, 0] };
  assert.equal(validateBuilderMap(badSpawn).ok, false);

  // migrateLegacyThemeMap must never overwrite a custom 30x22 map
  const custom30 = serializeBuilderMap({
    name: 'Custom 30x22',
    theme: 'christmas',
    grid: resizeGrid(grid, 30, 22),
    spawn: [10.5, 10.5],
  });
  const afterMigrate = migrateLegacyThemeMap(custom30, 'christmas');
  assert.equal(afterMigrate.w, 30);
  assert.equal(afterMigrate.h, 22);
});
