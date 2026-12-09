// ============================================================================
// COMPACT BINARY Float32Array POSITION PROTOCOL (STAGE 4)
// Encodes player position/rotation/height/locomotion/seat into a ~32-44 byte
// Uint8Array with 4-byte aligned Float32Array(4) coordinates [x, y, r, h],
// saving ~75% bandwidth vs JSON while remaining 100% Node-testable.
// ============================================================================

export const POS_PACKET_MAGIC = 0xb1;

const LOCO_LIST = ['idle', 'walk', 'run', 'jump', 'sit', 'couple_sit'];
const LOCO_TO_CODE = Object.fromEntries(LOCO_LIST.map((k, i) => [k, i]));

const utf8Enc = new TextEncoder();
const utf8Dec = new TextDecoder();

/**
 * Encodes a player movement snapshot into a compact binary Uint8Array:
 *  [0]     magic (0xB1)
 *  [1]     locoCode (low 4 bits) | flags (bit 4: hasSeat, bit 5: hasPose)
 *  [2]     lean (int8, range -1.27..1.27 scaled x100)
 *  [3]     senderId UTF-8 byte length (<= 48)
 *  [4..7]  uint32 message id (mid) for multi-broker dedup
 *  [8..23] Float32Array(4): [x, y, r, h] (4-byte aligned!)
 *  [24..]  senderId UTF-8 bytes + optional [seatLen, seatBytes] + optional [poseLen, poseBytes]
 */
export function encodePositionPacket(cur, senderId, mid = (Math.random() * 0xffffffff) >>> 0) {
  const idBytes = utf8Enc.encode(String(senderId || '').slice(0, 48));
  const seatBytes = cur?.seatId ? utf8Enc.encode(String(cur.seatId).slice(0, 48)) : null;
  const poseBytes = cur?.pose ? utf8Enc.encode(String(cur.pose).slice(0, 24)) : null;

  const extraLen = (seatBytes ? 1 + seatBytes.length : 0) + (poseBytes ? 1 + poseBytes.length : 0);
  const totalLen = 24 + idBytes.length + extraLen;

  const buf = new ArrayBuffer(totalLen);
  const u8 = new Uint8Array(buf);
  const view = new DataView(buf);

  const locoCode = LOCO_TO_CODE[cur?.a] ?? 0;
  let flags = locoCode & 0x0f;
  if (seatBytes) flags |= 0x10;
  if (poseBytes) flags |= 0x20;

  u8[0] = POS_PACKET_MAGIC;
  u8[1] = flags;
  const leanClamped = Math.max(-127, Math.min(127, Math.round((Number(cur?.lean) || 0) * 100)));
  view.setInt8(2, leanClamped);
  u8[3] = idBytes.length;
  view.setUint32(4, mid >>> 0, true);

  // 4-byte aligned Float32Array payload for [x, y, r, h]
  const f32 = new Float32Array(buf, 8, 4);
  f32[0] = Number(cur?.x) || 0;
  f32[1] = Number(cur?.y) || 0;
  f32[2] = Number(cur?.r) || 0;
  f32[3] = Number(cur?.h) || 0;

  let off = 24;
  u8.set(idBytes, off);
  off += idBytes.length;

  if (seatBytes) {
    u8[off++] = seatBytes.length;
    u8.set(seatBytes, off);
    off += seatBytes.length;
  }
  if (poseBytes) {
    u8[off++] = poseBytes.length;
    u8.set(poseBytes, off);
  }
  return u8;
}

/**
 * Decodes a binary position Uint8Array / ArrayBuffer back into { senderId, mid, data }.
 * Returns null if magic or length validation fails.
 */
export function decodePositionPacket(input) {
  if (!input) return null;
  let u8;
  if (input instanceof Uint8Array) {
    // Copy slice if byteOffset is not 4-byte aligned for Float32Array view
    u8 = (input.byteOffset % 4 === 0) ? input : new Uint8Array(input);
  } else if (input instanceof ArrayBuffer) {
    u8 = new Uint8Array(input);
  } else {
    return null;
  }
  if (u8.byteLength < 24 || u8[0] !== POS_PACKET_MAGIC) return null;

  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const flags = u8[1];
  const locoCode = flags & 0x0f;
  const hasSeat = !!(flags & 0x10);
  const hasPose = !!(flags & 0x20);
  const lean = view.getInt8(2) / 100;
  const idLen = u8[3];
  const mid = view.getUint32(4, true);

  if (24 + idLen > u8.byteLength) return null;

  const f32 = new Float32Array(u8.buffer, u8.byteOffset + 8, 4);
  let off = 24;
  const senderId = utf8Dec.decode(u8.subarray(off, off + idLen));
  off += idLen;

  let seatId = null;
  if (hasSeat) {
    if (off >= u8.byteLength) return null;
    const sLen = u8[off++];
    if (off + sLen > u8.byteLength) return null;
    seatId = utf8Dec.decode(u8.subarray(off, off + sLen));
    off += sLen;
  }

  let pose = null;
  if (hasPose) {
    if (off >= u8.byteLength) return null;
    const pLen = u8[off++];
    if (off + pLen > u8.byteLength) return null;
    pose = utf8Dec.decode(u8.subarray(off, off + pLen));
  }

  return {
    senderId,
    mid,
    data: {
      x: f32[0],
      y: f32[1],
      r: f32[2],
      h: f32[3],
      a: LOCO_LIST[locoCode] || 'idle',
      seatId,
      lean,
      pose,
    },
  };
}
