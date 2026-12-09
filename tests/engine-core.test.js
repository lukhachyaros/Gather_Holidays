import test from 'node:test';
import assert from 'node:assert/strict';
import { EngineLoop } from '../js/engine/EngineLoop.js';
import { computeInterestIntervalMs, NetworkSync } from '../js/engine/NetworkSync.js';
import {
  computeVampirePath,
  simulatePlinkoTrajectory,
  filterWalkablePoints,
} from '../js/workers/sim-worker.js';

test('EngineLoop clamps large tab-switch deltaTime and steps fixed physics deterministically', () => {
  let fixedSteps = 0;
  let fixedDtSeen = 0;
  let rendered = 0;
  const loop = new EngineLoop({
    fixedStep: 1 / 60,
    maxDelta: 0.05,
    maxSubSteps: 4,
    onFixedUpdate: (dt) => {
      fixedSteps += 1;
      fixedDtSeen = dt;
    },
    onRender: () => {
      rendered += 1;
    },
  });

  loop.stepFrame(1000); // bootstrap timestamp
  const hugeJump = loop.stepFrame(1000 + 8000); // 8s background tab jump
  assert.equal(hugeJump.dt, 0.05);
  assert.ok(fixedSteps >= 2 && fixedSteps <= 4);
  assert.equal(fixedDtSeen, 1 / 60);
  assert.equal(rendered, 2);

  // Hit-stop freezes simulation physics while still rendering camera shake
  loop.triggerHitStop(30);
  loop.triggerScreenShake(0.25, 180);
  const before = fixedSteps;
  const res = loop.stepFrame(1000 + 8000 + 16);
  assert.equal(res.hitStopped, true);
  assert.equal(fixedSteps, before);
  assert.ok(loop.shakeTime > 0);
});

test('NetworkSync Interest Zone prioritizes 20-30Hz near peers and 2-5Hz for far or Casino peers', () => {
  assert.ok(computeInterestIntervalMs({ nearestPeerTiles: 5, peerCount: 3, theme: 'christmas', moving: true }) <= 50);
  assert.ok(computeInterestIntervalMs({ nearestPeerTiles: 16, peerCount: 3, theme: 'christmas', moving: true }) >= 100);
  assert.ok(computeInterestIntervalMs({ nearestPeerTiles: 28, peerCount: 3, theme: 'christmas', moving: true }) >= 250);
  assert.ok(computeInterestIntervalMs({ nearestPeerTiles: 3, peerCount: 3, theme: 'casino', moving: true }) >= 200);

  const sync = new NetworkSync();
  const base = { x: 10, y: 10, r: 0, a: 'walk', h: 0, seatId: null, lean: 0, pose: null };
  assert.equal(sync.shouldSendPosition(base, 1000, { nearestPeerTiles: 4, peerCount: 2, theme: 'christmas' }), true);
  // 20ms later with slight move -> throttled
  assert.equal(sync.shouldSendPosition({ ...base, x: 10.1 }, 1020, { nearestPeerTiles: 4, peerCount: 2, theme: 'christmas' }), false);
  // 50ms later near peer -> allowed (~20-24Hz)
  assert.equal(sync.shouldSendPosition({ ...base, x: 10.2 }, 1050, { nearestPeerTiles: 4, peerCount: 2, theme: 'christmas' }), true);
  // Far peer 100ms later -> throttled until ~320ms
  assert.equal(sync.shouldSendPosition({ ...base, x: 10.3 }, 1150, { nearestPeerTiles: 30, peerCount: 2, theme: 'christmas' }), false);
  assert.equal(sync.shouldSendPosition({ ...base, x: 10.4 }, 1400, { nearestPeerTiles: 30, peerCount: 2, theme: 'christmas' }), true);
});

test('Web Worker Vampire A* pathfinding routes around walls and Safe Zone', () => {
  const rows = [
    '############',
    '#..........#',
    '#....##....#',
    '#....##....#',
    '#....##....#',
    '#..........#',
    '############',
  ];
  const path = computeVampirePath({
    rows,
    w: 12,
    h: 7,
    start: { x: 2, y: 3 },
    goal: { x: 9, y: 3 },
    safeZone: { minX: 4, maxX: 6, minY: 1, maxY: 2 },
  });
  assert.ok(path.length > 0);
  const last = path[path.length - 1];
  assert.deepEqual(last, { x: 9, y: 3 });
  for (const step of path) {
    assert.notEqual(rows[step.y][step.x], '#');
  }
});

test('Web Worker Plinko simulation is deterministic for identical seeds and bounded within 11 bins', () => {
  const runA = simulatePlinkoTrajectory({ xOffset: 1.5, seed: 424242 });
  const runB = simulatePlinkoTrajectory({ xOffset: 1.5, seed: 424242 });
  assert.deepEqual(runA, runB);
  assert.ok(runA.frames.length >= 20);
  assert.ok(runA.binIdx >= 0 && runA.binIdx <= 10);
});

test('Web Worker map grid filter drops solid tiles and sorts nearest walkable points', () => {
  const rows = [
    '#####',
    '#.#.#',
    '#...#',
    '#####',
  ];
  const kept = filterWalkablePoints({
    rows,
    w: 5,
    h: 4,
    origin: { x: 1.5, y: 2.5 },
    maxRadius: 3,
    points: [
      { id: 'wall', x: 2.2, y: 1.2 },
      { id: 'far', x: 3.5, y: 1.5 },
      { id: 'near', x: 1.6, y: 2.4 },
    ],
  });
  assert.deepEqual(kept.map((p) => p.id), ['near', 'far']);
});
