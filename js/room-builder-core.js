// ============================================================================
// LIVE ROOM BUILDER CORE (PURE NODE-TESTABLE ENGINE)
// Tile editing tools (Brush, Rect, Flood Fill), JSON serialization/import,
// and real-time map validation compatible with js/maps.js.
// ============================================================================

import { TILES, isSolid, validMap, buildThemeMap, getMapConfig } from './maps.js';

export const ALLOWED_TILE_CHARS = new Set(TILES.map((t) => t.ch));
export const BUILDER_THEMES = ['christmas', 'halloween', 'tet', 'valentine', 'casino'];

export function createGridFromMap(map) {
  const m = validMap(map) ? map : buildThemeMap('christmas');
  return m.rows.map((r) => r.split(''));
}

export function gridToRows(grid) {
  return grid.map((row) => row.join(''));
}

export function resizeGrid(grid, newW, newH) {
  const w = Math.max(12, Math.min(60, Math.floor(Number(newW) || 30)));
  const h = Math.max(12, Math.min(50, Math.floor(Number(newH) || 22)));
  const out = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return '#';
      const oldCh = grid[y]?.[x];
      if (oldCh && ALLOWED_TILE_CHARS.has(oldCh) && !(y === grid.length - 1 || x === (grid[0]?.length || 0) - 1)) {
        return oldCh;
      }
      return '.';
    })
  );
  return out;
}

export function rectFillGrid(grid, x0, y0, x1, y1, tileCh) {
  if (!ALLOWED_TILE_CHARS.has(tileCh) || !grid?.length) return 0;
  const h = grid.length;
  const w = grid[0].length;
  const minX = Math.max(1, Math.min(x0, x1));
  const maxX = Math.min(w - 2, Math.max(x0, x1));
  const minY = Math.max(1, Math.min(y0, y1));
  const maxY = Math.min(h - 2, Math.max(y0, y1));
  let changed = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (grid[y][x] !== tileCh) {
        grid[y][x] = tileCh;
        changed++;
      }
    }
  }
  return changed;
}

export function floodFillGrid(grid, startX, startY, tileCh) {
  if (!ALLOWED_TILE_CHARS.has(tileCh) || !grid?.length) return 0;
  const h = grid.length;
  const w = grid[0].length;
  if (startX <= 0 || startY <= 0 || startX >= w - 1 || startY >= h - 1) return 0;
  const orig = grid[startY][startX];
  if (orig === tileCh) return 0;
  const stack = [[startX, startY]];
  let changed = 0;
  while (stack.length > 0 && changed < w * h) {
    const [x, y] = stack.pop();
    if (x <= 0 || y <= 0 || x >= w - 1 || y >= h - 1) continue;
    if (grid[y][x] !== orig) continue;
    grid[y][x] = tileCh;
    changed++;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return changed;
}

export function validateBuilderMap(map) {
  const errors = [];
  if (!validMap(map)) {
    return { ok: false, errors: ['Cấu trúc bản đồ không hợp lệ (kích thước phải từ 8×8 đến 80×80 và đủ số hàng/cột).'], walkableCount: 0 };
  }

  let walkableCount = 0;
  let invalidChars = 0;
  for (let y = 0; y < map.h; y++) {
    const row = map.rows[y];
    for (let x = 0; x < map.w; x++) {
      const ch = row[x];
      if (!ALLOWED_TILE_CHARS.has(ch)) invalidChars++;
      else if (!isSolid(ch)) walkableCount++;
    }
  }
  if (invalidChars > 0) errors.push(`Phát hiện ${invalidChars} ô có ký tự không hỗ trợ.`);
  if (walkableCount < 16) errors.push(`Cần tối thiểu 16 ô đi bộ được (hiện có ${walkableCount}).`);

  if (!Array.isArray(map.spawn) || map.spawn.length < 2) {
    errors.push('Thiếu tọa độ điểm xuất phát (spawn).');
  } else {
    const sx = Math.floor(Number(map.spawn[0]));
    const sy = Math.floor(Number(map.spawn[1]));
    if (sx < 1 || sy < 1 || sx >= map.w - 1 || sy >= map.h - 1) {
      errors.push('Điểm xuất phát (spawn) đang nằm ngoài vùng hợp lệ.');
    } else if (isSolid(map.rows[sy][sx])) {
      errors.push('Điểm xuất phát (spawn) đang nằm đè lên ô cản (Tường / Cây / Nước).');
    }
  }

  return { ok: errors.length === 0, errors, walkableCount };
}

export function serializeBuilderMap({ name = 'Bản Đồ Tùy Chỉnh', theme = 'christmas', grid, spawn, safeZone }) {
  const rows = gridToRows(grid);
  const h = rows.length;
  const w = rows[0]?.length || 0;
  const cleanTheme = BUILDER_THEMES.includes(theme) ? theme : 'christmas';
  const cfg = getMapConfig(cleanTheme, { w, h, safeZone });
  return {
    name: String(name || 'Bản Đồ Tùy Chỉnh').slice(0, 40),
    theme: cleanTheme,
    custom: true,
    w,
    h,
    spawn: Array.isArray(spawn) && spawn.length >= 2
      ? [Math.round(Number(spawn[0]) * 10) / 10, Math.round(Number(spawn[1]) * 10) / 10]
      : [Math.floor(w / 2) + 0.5, Math.max(2, h - 4) + 0.5],
    safeZone: cfg.safeZone,
    rows,
  };
}

export function parseBuilderMapJson(rawText) {
  let parsed;
  try {
    parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
  } catch {
    return { ok: false, errors: ['Tệp JSON sai cú pháp.'], map: null };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, errors: ['Nội dung JSON không phải đối tượng bản đồ.'], map: null };
  }
  const cleanTheme = BUILDER_THEMES.includes(parsed.theme) ? parsed.theme : 'christmas';
  const map = {
    name: String(parsed.name || 'Bản Đồ Nhập').slice(0, 40),
    theme: cleanTheme,
    custom: true,
    w: parsed.w,
    h: parsed.h,
    spawn: Array.isArray(parsed.spawn) ? parsed.spawn : [Math.floor((parsed.w || 30) / 2) + 0.5, Math.max(2, (parsed.h || 22) - 4) + 0.5],
    ...(parsed.safeZone ? { safeZone: parsed.safeZone } : {}),
    rows: parsed.rows,
  };
  const check = validateBuilderMap(map);
  return { ok: check.ok, errors: check.errors, walkableCount: check.walkableCount, map: check.ok ? map : null };
}
