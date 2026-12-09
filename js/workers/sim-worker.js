/**
 * Background Simulation Web Worker
 * Offloads Vampire Boss A-star / BFS pathfinding, Plinko 75-peg collision physics,
 * and spatial map grid filtering off the browser render thread.
 */

const SOLID_TILES = new Set(['#', 'T', '~']);

function isTileBlocked(rows, w, h, tx, ty, safeZone) {
  if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) return true;
  const ch = rows[ty]?.[tx];
  if (!ch || SOLID_TILES.has(ch)) return true;
  if (safeZone && tx >= safeZone.minX && tx <= safeZone.maxX && ty >= safeZone.minY && ty <= safeZone.maxY) {
    return true;
  }
  return false;
}

/**
 * Shortest grid path avoiding solid tiles and optional Safe Zone (A* with octile heuristic).
 */
export function computeVampirePath({ rows, w, h, start, goal, safeZone = null, maxNodes = 650 }) {
  if (!Array.isArray(rows) || !w || !h || !start || !goal) return [];
  const sx = Math.max(1, Math.min(w - 2, Math.round(start.x)));
  const sy = Math.max(1, Math.min(h - 2, Math.round(start.y)));
  const gx = Math.max(1, Math.min(w - 2, Math.round(goal.x)));
  const gy = Math.max(1, Math.min(h - 2, Math.round(goal.y)));
  if (sx === gx && sy === gy) return [{ x: gx, y: gy }];

  const key = (x, y) => y * w + x;
  const startK = key(sx, sy);
  const goalK = key(gx, gy);

  const gScore = new Map([[startK, 0]]);
  const cameFrom = new Map();
  const open = [{ x: sx, y: sy, k: startK, f: Math.hypot(gx - sx, gy - sy) }];
  const closed = new Set();

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
  ];

  let bestK = startK;
  let bestH = Math.hypot(gx - sx, gy - sy);
  let expanded = 0;

  while (open.length > 0 && expanded < maxNodes) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (cur.k === goalK) {
      bestK = cur.k;
      break;
    }
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);
    expanded += 1;

    const hDist = Math.hypot(gx - cur.x, gy - cur.y);
    if (hDist < bestH) {
      bestH = hDist;
      bestK = cur.k;
    }

    const curG = gScore.get(cur.k) ?? Infinity;
    for (const [dx, dy, cost] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      if (nk !== goalK && isTileBlocked(rows, w, h, nx, ny, safeZone)) continue;
      // Prevent diagonal corner-cutting
      if (dx !== 0 && dy !== 0) {
        if (isTileBlocked(rows, w, h, cur.x + dx, cur.y, safeZone) || isTileBlocked(rows, w, h, cur.x, cur.y + dy, safeZone)) {
          continue;
        }
      }
      const nextG = curG + cost;
      if (nextG < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, nextG);
        cameFrom.set(nk, cur.k);
        open.push({ x: nx, y: ny, k: nk, f: nextG + Math.hypot(gx - nx, gy - ny) });
      }
    }
  }

  const path = [];
  let cursor = bestK;
  while (cursor !== undefined && cursor !== startK) {
    path.push({ x: cursor % w, y: Math.floor(cursor / w) });
    cursor = cameFrom.get(cursor);
  }
  path.reverse();
  return path;
}

/**
 * Deterministic seeded PRNG (Mulberry32) for consistent Plinko bounces across Worker & Authority.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Offloaded Plinko 75-peg collision physics simulation at fixed 60Hz steps.
 * Returns compact keyframes [x0, y0, x1, y1, ...] and final bin index.
 */
export function simulatePlinkoTrajectory({ xOffset = 0, seed = 1337 } = {}) {
  const pegs = [];
  const startY = 55;
  const rowHeight = 32;
  const pegSpacing = 36;
  for (let r = 0; r < 10; r++) {
    const pinsInRow = r + 3;
    const rowWidth = (pinsInRow - 1) * pegSpacing;
    const startX = 230 - rowWidth / 2;
    for (let c = 0; c < pinsInRow; c++) {
      pegs.push({ x: startX + c * pegSpacing, y: startY + r * rowHeight });
    }
  }

  const rand = mulberry32(seed);
  const clampedOffset = Math.max(-4, Math.min(4, Number(xOffset) || 0));
  let x = 230 + clampedOffset;
  let y = 20;
  let vx = (rand() - 0.5) * 0.4;
  let vy = 0;

  const leftWall = 36.5;
  const rightWall = 423.5;
  const binStartX = 30;
  const binWidth = 400 / 11;
  const binY = 385;
  const frames = [x, y];

  for (let step = 0; step < 360; step++) {
    vy += 0.2;
    x += vx;
    y += vy;

    if (x < leftWall) {
      x = leftWall;
      vx = Math.abs(vx) * 0.65;
    } else if (x > rightWall) {
      x = rightWall;
      vx = -Math.abs(vx) * 0.65;
    }

    for (let i = 0; i < pegs.length; i++) {
      const peg = pegs[i];
      const dx = x - peg.x;
      const dy = y - peg.y;
      if (dx * dx + dy * dy < 100) {
        vx = (dx >= 0 ? 1 : -1) * (0.9 + rand() * 1.1);
        vy = -Math.abs(vy) * 0.38;
        y = peg.y - 4;
        break;
      }
    }

    frames.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    if (y >= binY) break;
  }

  const rawBin = Math.floor((x - binStartX) / binWidth);
  const binIdx = Math.max(0, Math.min(10, rawBin));
  const binOffset = (x - binStartX) - binIdx * binWidth;
  const hitDivider = binOffset < 1 || binOffset >= binWidth - 1;

  return {
    frames,
    binIdx,
    hitDivider,
    finalX: x,
    finalY: y,
  };
}

/**
 * Spatial map grid passability & radius filter for large crowds / dynamic map queries.
 */
export function filterWalkablePoints({ rows, w, h, points = [], origin = null, maxRadius = Infinity }) {
  if (!Array.isArray(rows) || !Array.isArray(points)) return [];
  const r2 = maxRadius * maxRadius;
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const tx = Math.floor(pt.x);
    const ty = Math.floor(pt.y);
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
    const ch = rows[ty]?.[tx];
    if (!ch || SOLID_TILES.has(ch)) continue;
    if (origin) {
      const dx = pt.x - origin.x;
      const dy = pt.y - origin.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      out.push({ ...pt, distSq: d2 });
    } else {
      out.push(pt);
    }
  }
  if (origin) out.sort((a, b) => a.distSq - b.distSq);
  return out;
}

// Web Worker message bridge (only attaches inside real Worker global scope)
if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  self.onmessage = (event) => {
    const { id, type, payload } = event.data || {};
    try {
      let result = null;
      if (type === 'vampire_path') result = computeVampirePath(payload);
      else if (type === 'plinko_sim') result = simulatePlinkoTrajectory(payload);
      else if (type === 'grid_filter') result = filterWalkablePoints(payload);
      self.postMessage({ id, ok: true, result });
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
  };
}
