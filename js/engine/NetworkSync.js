/**
 * Interest-Zone & NetworkSync controller:
 * - Adaptive position broadcast frequency:
 *   • Near peers (<= 10 tiles, outside Casino): 20–25 Hz (~45ms)
 *   • Mid peers (10..22 tiles): ~8 Hz (~125ms)
 *   • Far peers (> 22 tiles) or inside Casino / solo: 2–4 Hz (~300–500ms)
 * - Immediate flush on discrete state transitions (locomotion, seat, pose, large teleport)
 * - Distance-tiered peer animation update budget (far peers animate at half rate)
 */
export function computeInterestIntervalMs({ nearestPeerTiles = Infinity, peerCount = 0, theme = 'christmas', moving = false } = {}) {
  if (peerCount <= 0) return 1000;
  if (theme === 'casino') {
    return moving ? 220 : 480; // 2–4.5 Hz inside Casino tables
  }
  if (nearestPeerTiles <= 10) return moving ? 42 : 120; // ~24 Hz active near combat/social
  if (nearestPeerTiles <= 22) return moving ? 120 : 280; // ~8 Hz mid-range
  return moving ? 320 : 500; // 2–3 Hz far-range
}

export class NetworkSync {
  constructor() {
    this.lastSendAt = 0;
    this.lastSent = null;
    this.frameCounter = 0;
  }

  reset() {
    this.lastSendAt = 0;
    this.lastSent = null;
  }

  /**
   * Computes nearest peer distance in tiles and checks if any legacy peer (< proto 2) exists.
   */
  analyzePeers(me, peers) {
    let nearest = Infinity;
    let hasLegacyPeer = false;
    for (const p of peers.values()) {
      const d = Math.hypot((p.x || 0) - me.x, (p.y || 0) - me.y);
      if (d < nearest) nearest = d;
      if ((p.proto || 1) < 2) hasLegacyPeer = true;
    }
    return { nearestPeerTiles: nearest, peerCount: peers.size, hasLegacyPeer };
  }

  /**
   * Decides whether a position snapshot should be broadcast this tick under Interest Zone throttling.
   */
  shouldSendPosition(cur, now, { nearestPeerTiles, peerCount, theme }) {
    const prev = this.lastSent;
    const discreteChanged =
      !prev ||
      prev.a !== cur.a ||
      prev.seatId !== cur.seatId ||
      prev.lean !== cur.lean ||
      prev.pose !== cur.pose;

    const movedDist = prev ? Math.hypot(cur.x - prev.x, cur.y - prev.y) : 99;
    const rotDelta = prev ? Math.abs(cur.r - prev.r) : 99;
    const hDelta = prev ? Math.abs((cur.h || 0) - (prev.h || 0)) : 99;
    const moving = movedDist > 0.005 || rotDelta > 0.04 || hDelta > 0.01;

    if (!discreteChanged && !moving) {
      // Periodic 2.5s keepalive heartbeat when stationary with peers present
      if (peerCount > 0 && now - this.lastSendAt > 2500) {
        this.lastSendAt = now;
        this.lastSent = cur;
        return true;
      }
      return false;
    }

    const minInterval = discreteChanged
      ? 35
      : computeInterestIntervalMs({ nearestPeerTiles, peerCount, theme, moving });

    if (now - this.lastSendAt < minInterval) return false;

    this.lastSendAt = now;
    this.lastSent = cur;
    return true;
  }

  /**
   * Smoothly interpolates peers and throttles distant avatar bone/bubble updates
   * to keep CPU load flat when rooms fill up.
   */
  updatePeers(peers, me, dt, camera, { lerpAngleFn, TILE = 2 } = {}) {
    this.frameCounter = (this.frameCounter + 1) & 1023;
    const lerpT = Math.min(1, dt * 11);
    let idx = 0;

    for (const p of peers.values()) {
      idx += 1;
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      if (dx * dx + dy * dy > 36) {
        // Snap large teleports immediately instead of sliding through walls
        p.x = p.tx;
        p.y = p.ty;
      } else {
        p.x += dx * lerpT;
        p.y += dy * lerpT;
      }
      p.h += (p.th - p.h) * lerpT;
      p.r = lerpAngleFn ? lerpAngleFn(p.r, p.tr, lerpT) : p.tr;

      if (!p.av) continue;
      p.av.root.position.set(p.x * TILE, p.h, p.y * TILE);
      p.av.root.rotation.y = p.r;
      p.av.setLocomotion(p.a, p.seatId ? { pose: p.pose, lean: p.lean || 0 } : null);

      const distTiles = me ? Math.hypot(p.x - me.x, p.y - me.y) : 0;
      const far = distTiles > 20;
      if (!far || ((this.frameCounter + idx) % 2 === 0)) {
        p.av.update(far ? dt * 2 : dt);
      }
      if (camera && (!far || ((this.frameCounter + idx) % 3 === 0))) {
        p.av.updateBubble(camera);
      }
    }
  }
}
