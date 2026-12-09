// ============================================================================
// GATHER HOLIDAYS — LIVE 2D/3D ROOM BUILDER STUDIO (admin.html)
// Interactive 2D Tile Canvas + Real-time Three.js 3D World Preview,
// Undo/Redo, Safe Zone Editor, JSON Export/Import & 1-Click Live Play.
// ============================================================================

import * as THREE from 'three';
import { TILES, buildThemeMap, getMapConfig } from './maps.js';
import { World, TILE } from './world.js?v=20261114seasonalphase2';
import { initSiteStats } from './net.js';
import {
  createGridFromMap,
  resizeGrid,
  rectFillGrid,
  floodFillGrid,
  validateBuilderMap,
  serializeBuilderMap,
  parseBuilderMapJson,
} from './room-builder-core.js';

const DRAFTS_KEY = 'gh_custom_maps_v1';
const PENDING_MAP_KEY = 'gh_pending_custom_map';

const TILE_COLORS = {
  '.': '#334155',
  'P': '#94a3b8',
  'R': '#be123c',
  '#': '#0f172a',
  'T': '#15803d',
  '~': '#0284c7',
};

const $ = (id) => document.getElementById(id);

// Live Website Visitor Counter (preserved #adminVisitorBadge contract)
initSiteStats((stats) => {
  const onlEl = $('adminOnlineVisitors');
  const totEl = $('adminTotalVisits');
  if (onlEl) onlEl.textContent = Math.max(1, Number(stats.onlineVisitors) || 1).toLocaleString('vi-VN');
  if (totEl) totEl.textContent = Math.max(1, Number(stats.totalVisits) || 1).toLocaleString('vi-VN');
});

// Builder State
let currentTheme = 'christmas';
let mapName = 'Quảng Trường Lễ Hội Tùy Chỉnh';
let grid = createGridFromMap(buildThemeMap(currentTheme));
let spawn = [14.5, 18.5];
let safeZone = getMapConfig(currentTheme, { w: grid[0].length, h: grid.length }).safeZone;
let activeTile = 'P';
let activeTool = 'brush'; // 'brush' | 'rect' | 'fill' | 'spawn' | 'safezone'
let undoStack = [];
let redoStack = [];

// 2D Canvas interaction
const canvas2d = $('builder2dCanvas');
const ctx2d = canvas2d?.getContext('2d');
let isPointerDown = false;
let dragStart = null;
let dragHover = null;

// 3D Preview state
let renderer3d = null;
let scene3d = null;
let camera3d = null;
let world3d = null;
let previewYaw = 0.65;
let previewPitch = 0.62;
let previewDist = 42;
let isOrbiting = false;
let orbitLastX = 0;
let orbitLastY = 0;
let rebuildTimer = null;
let bcPreview = null;
try {
  bcPreview = new BroadcastChannel('gh-custom-map-preview');
} catch {}

function toast(msg) {
  const el = $('builderToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2800);
}

function cloneSnapshot() {
  return {
    grid: grid.map((r) => [...r]),
    spawn: [...spawn],
    safeZone: { ...safeZone },
  };
}

function pushUndo() {
  undoStack.push(cloneSnapshot());
  if (undoStack.length > 40) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}

function updateUndoButtons() {
  if ($('btnUndo')) $('btnUndo').disabled = undoStack.length === 0;
  if ($('btnRedo')) $('btnRedo').disabled = redoStack.length === 0;
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(cloneSnapshot());
  const snap = undoStack.pop();
  grid = snap.grid;
  spawn = snap.spawn;
  safeZone = snap.safeZone;
  syncDimensionInputs();
  renderAll(true);
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(cloneSnapshot());
  const snap = redoStack.pop();
  grid = snap.grid;
  spawn = snap.spawn;
  safeZone = snap.safeZone;
  syncDimensionInputs();
  renderAll(true);
}

function currentSerializedMap() {
  return serializeBuilderMap({
    name: $('inMapName')?.value.trim() || mapName,
    theme: currentTheme,
    grid,
    spawn,
    safeZone,
  });
}

function syncDimensionInputs() {
  if ($('inMapW')) $('inMapW').value = String(grid[0]?.length || 30);
  if ($('inMapH')) $('inMapH').value = String(grid.length || 22);
}

function renderValidation() {
  const map = currentSerializedMap();
  const res = validateBuilderMap(map);
  const badge = $('builderValidBadge');
  if (badge) {
    if (res.ok) {
      badge.className = 'valid-pill ok';
      badge.textContent = `✅ Hợp lệ · ${map.w}×${map.h} (${res.walkableCount} ô đi bộ)`;
    } else {
      badge.className = 'valid-pill err';
      badge.textContent = `⚠️ ${res.errors[0]}`;
    }
  }
  return { map, res };
}

function render2D() {
  if (!canvas2d || !ctx2d) return;
  const h = grid.length;
  const w = grid[0]?.length || 1;
  const cellSize = Math.max(12, Math.min(24, Math.floor(Math.min(680 / w, 480 / h))));
  const pxW = w * cellSize;
  const pxH = h * cellSize;
  if (canvas2d.width !== pxW || canvas2d.height !== pxH) {
    canvas2d.width = pxW;
    canvas2d.height = pxH;
  }

  ctx2d.clearRect(0, 0, pxW, pxH);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = grid[y][x];
      ctx2d.fillStyle = TILE_COLORS[ch] || '#334155';
      ctx2d.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      ctx2d.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx2d.strokeRect(x * cellSize + 0.5, y * cellSize + 0.5, cellSize - 1, cellSize - 1);
    }
  }

  // Safe Zone overlay
  if (safeZone) {
    ctx2d.fillStyle = 'rgba(16, 185, 129, 0.22)';
    ctx2d.strokeStyle = '#34d399';
    ctx2d.lineWidth = 2;
    const sx = safeZone.minX * cellSize;
    const sy = safeZone.minY * cellSize;
    const sw = (safeZone.maxX - safeZone.minX) * cellSize;
    const sh = (safeZone.maxY - safeZone.minY) * cellSize;
    ctx2d.fillRect(sx, sy, sw, sh);
    ctx2d.strokeRect(sx, sy, sw, sh);
    ctx2d.fillStyle = '#a7f3d0';
    ctx2d.font = 'bold 11px system-ui, sans-serif';
    ctx2d.fillText('🛡️ SAFE ZONE', sx + 4, sy + 13);
  }

  // Rect / SafeZone drag preview
  if (isPointerDown && dragStart && dragHover && (activeTool === 'rect' || activeTool === 'safezone')) {
    const x0 = Math.min(dragStart.x, dragHover.x) * cellSize;
    const y0 = Math.min(dragStart.y, dragHover.y) * cellSize;
    const rw = (Math.abs(dragHover.x - dragStart.x) + 1) * cellSize;
    const rh = (Math.abs(dragHover.y - dragStart.y) + 1) * cellSize;
    ctx2d.strokeStyle = activeTool === 'safezone' ? '#34d399' : '#facc15';
    ctx2d.lineWidth = 2;
    ctx2d.strokeRect(x0, y0, rw, rh);
  }

  // Spawn Pin marker
  const spX = spawn[0] * cellSize;
  const spY = spawn[1] * cellSize;
  ctx2d.beginPath();
  ctx2d.arc(spX, spY, Math.max(5, cellSize * 0.36), 0, Math.PI * 2);
  ctx2d.fillStyle = '#facc15';
  ctx2d.fill();
  ctx2d.strokeStyle = '#0f172a';
  ctx2d.lineWidth = 2;
  ctx2d.stroke();
  ctx2d.fillStyle = '#0f172a';
  ctx2d.font = 'bold 10px system-ui, sans-serif';
  ctx2d.textAlign = 'center';
  ctx2d.textBaseline = 'middle';
  ctx2d.fillText('S', spX, spY);
  ctx2d.textAlign = 'start';
  ctx2d.textBaseline = 'alphabetic';
}

function tileFromPointer(ev) {
  const rect = canvas2d.getBoundingClientRect();
  const h = grid.length;
  const w = grid[0]?.length || 1;
  const x = Math.floor(((ev.clientX - rect.left) / Math.max(1, rect.width)) * w);
  const y = Math.floor(((ev.clientY - rect.top) / Math.max(1, rect.height)) * h);
  return {
    x: Math.max(0, Math.min(w - 1, x)),
    y: Math.max(0, Math.min(h - 1, y)),
  };
}

function schedule3DPreview() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    const { map, res } = renderValidation();
    if (!world3d || !res.ok) return;
    world3d.sync(
      {
        theme: map.theme,
        map,
        decor: [],
        cards: [],
        treeOrnaments: [],
        seasonalEvents: {},
      },
      'builder-preview'
    );
    try {
      bcPreview?.postMessage({ type: 'map_preview', map });
    } catch {}
  }, 160);
}

function renderAll(trigger3d = false) {
  render2D();
  renderValidation();
  updateUndoButtons();
  if (trigger3d) schedule3DPreview();
}

// ---------- 3D Preview Engine ----------
function init3DPreview() {
  const canvas3d = $('builder3dCanvas');
  if (!canvas3d) return;
  try {
    renderer3d = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, alpha: true });
    renderer3d.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    scene3d = new THREE.Scene();
    camera3d = new THREE.PerspectiveCamera(58, 16 / 10, 0.2, 260);
    world3d = new World(scene3d);

    const syncSize = () => {
      const box = canvas3d.parentElement?.getBoundingClientRect();
      const w = Math.max(200, Math.round(box?.width || 560));
      const h = Math.max(200, Math.round(box?.height || 360));
      renderer3d.setSize(w, h, false);
      camera3d.aspect = w / h;
      camera3d.updateProjectionMatrix();
    };
    syncSize();
    new ResizeObserver(syncSize).observe(canvas3d.parentElement || canvas3d);

    canvas3d.addEventListener('pointerdown', (e) => {
      isOrbiting = true;
      orbitLastX = e.clientX;
      orbitLastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!isOrbiting) return;
      previewYaw -= (e.clientX - orbitLastX) * 0.008;
      previewPitch = Math.max(0.22, Math.min(1.42, previewPitch + (e.clientY - orbitLastY) * 0.007));
      orbitLastX = e.clientX;
      orbitLastY = e.clientY;
    });
    window.addEventListener('pointerup', () => { isOrbiting = false; });
    canvas3d.addEventListener('wheel', (e) => {
      e.preventDefault();
      previewDist = Math.max(14, Math.min(95, previewDist + Math.sign(e.deltaY) * 3.5));
    }, { passive: false });

    let prev = performance.now();
    const tick = (now) => {
      requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const cx = ((grid[0]?.length || 30) * TILE) / 2;
      const cz = ((grid.length || 22) * TILE) / 2;
      camera3d.position.set(
        cx + Math.cos(previewYaw) * Math.cos(previewPitch) * previewDist,
        Math.sin(previewPitch) * previewDist,
        cz + Math.sin(previewYaw) * Math.cos(previewPitch) * previewDist
      );
      camera3d.lookAt(cx, 1.5, cz);
      world3d.update(dt, { x: cx, z: cz }, camera3d);
      if (world3d.bgColor) renderer3d.setClearColor(world3d.bgColor, 1);
      renderer3d.render(scene3d, camera3d);
    };
    requestAnimationFrame(tick);
    schedule3DPreview();
  } catch (err) {
    console.warn('3D Builder preview unavailable:', err);
    const note = $('builder3dStatus');
    if (note) note.textContent = '⚠️ WebGL 3D tạm ẩn — bạn vẫn có thể thiết kế & xuất JSON 2D bình thường.';
  }
}

// ---------- UI Wiring ----------
function buildPalettes() {
  const tileBox = $('tilePalette');
  if (tileBox) {
    tileBox.innerHTML = '';
    TILES.forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `builder-chip ${activeTile === t.ch ? 'active' : ''}`;
      btn.innerHTML = `<span class="swatch" style="background:${TILE_COLORS[t.ch]}"></span> ${t.label} (<code>${t.ch}</code>)`;
      btn.onclick = () => {
        activeTile = t.ch;
        if (activeTool === 'spawn' || activeTool === 'safezone') activeTool = 'brush';
        buildPalettes();
      };
      tileBox.appendChild(btn);
    });
  }
  document.querySelectorAll('[data-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === activeTool);
  });
}

document.querySelectorAll('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeTool = btn.dataset.tool;
    buildPalettes();
  });
});

canvas2d?.addEventListener('pointerdown', (e) => {
  const pt = tileFromPointer(e);
  isPointerDown = true;
  dragStart = pt;
  dragHover = pt;
  pushUndo();

  if (activeTool === 'brush') {
    if (pt.x > 0 && pt.y > 0 && pt.x < grid[0].length - 1 && pt.y < grid.length - 1) {
      grid[pt.y][pt.x] = activeTile;
      renderAll(false);
    }
  } else if (activeTool === 'fill') {
    floodFillGrid(grid, pt.x, pt.y, activeTile);
    renderAll(true);
  } else if (activeTool === 'spawn') {
    spawn = [pt.x + 0.5, pt.y + 0.5];
    renderAll(true);
  } else {
    render2D();
  }
});

canvas2d?.addEventListener('pointermove', (e) => {
  if (!isPointerDown) return;
  const pt = tileFromPointer(e);
  dragHover = pt;
  if (activeTool === 'brush') {
    if (pt.x > 0 && pt.y > 0 && pt.x < grid[0].length - 1 && pt.y < grid.length - 1) {
      if (grid[pt.y][pt.x] !== activeTile) {
        grid[pt.y][pt.x] = activeTile;
        renderAll(false);
      }
    }
  } else if (activeTool === 'rect' || activeTool === 'safezone') {
    render2D();
  }
});

window.addEventListener('pointerup', () => {
  if (!isPointerDown) return;
  isPointerDown = false;
  if (dragStart && dragHover) {
    if (activeTool === 'rect') {
      rectFillGrid(grid, dragStart.x, dragStart.y, dragHover.x, dragHover.y, activeTile);
      renderAll(true);
    } else if (activeTool === 'safezone') {
      safeZone = {
        minX: Math.max(1, Math.min(dragStart.x, dragHover.x)),
        maxX: Math.min(grid[0].length - 1, Math.max(dragStart.x, dragHover.x) + 1),
        minY: Math.max(1, Math.min(dragStart.y, dragHover.y)),
        maxY: Math.min(grid.length - 1, Math.max(dragStart.y, dragHover.y) + 1),
      };
      renderAll(true);
    } else if (activeTool === 'brush') {
      schedule3DPreview();
    }
  }
  dragStart = null;
  dragHover = null;
});

$('selBuilderTheme')?.addEventListener('change', (e) => {
  currentTheme = e.target.value;
  renderAll(true);
});

$('btnLoadTemplate')?.addEventListener('click', () => {
  pushUndo();
  const tpl = buildThemeMap(currentTheme);
  grid = createGridFromMap(tpl);
  spawn = [...tpl.spawn];
  safeZone = getMapConfig(currentTheme, tpl).safeZone;
  syncDimensionInputs();
  renderAll(true);
  toast(`🗺️ Đã tải bản đồ mẫu chủ đề ${currentTheme}!`);
});

$('btnResizeMap')?.addEventListener('click', () => {
  pushUndo();
  grid = resizeGrid(grid, $('inMapW')?.value, $('inMapH')?.value);
  spawn = [
    Math.min(grid[0].length - 2, Math.max(2, spawn[0])),
    Math.min(grid.length - 2, Math.max(2, spawn[1])),
  ];
  safeZone = getMapConfig(currentTheme, { w: grid[0].length, h: grid.length, safeZone }).safeZone;
  syncDimensionInputs();
  renderAll(true);
  toast(`📐 Đã đổi kích thước bản đồ sang ${grid[0].length}×${grid.length}!`);
});

$('btnUndo')?.addEventListener('click', undo);
$('btnRedo')?.addEventListener('click', redo);

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  }
});

$('btnExportJson')?.addEventListener('click', () => {
  const { map, res } = renderValidation();
  if (!res.ok) return toast(`⚠️ ${res.errors[0]}`);
  const blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gather-map-${map.theme}-${map.w}x${map.h}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('💾 Đã xuất tệp JSON bản đồ hợp lệ!');
});

$('btnImportJson')?.addEventListener('click', () => $('inJsonFile')?.click());
$('inJsonFile')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  const parsed = parseBuilderMapJson(text);
  if (!parsed.ok) {
    toast(`⚠️ ${parsed.errors[0]}`);
    return;
  }
  pushUndo();
  currentTheme = parsed.map.theme;
  if ($('selBuilderTheme')) $('selBuilderTheme').value = currentTheme;
  if ($('inMapName')) $('inMapName').value = parsed.map.name;
  grid = createGridFromMap(parsed.map);
  spawn = [...parsed.map.spawn];
  safeZone = getMapConfig(currentTheme, parsed.map).safeZone;
  syncDimensionInputs();
  renderAll(true);
  toast(`📂 Đã nhập bản đồ "${parsed.map.name}" thành công!`);
  e.target.value = '';
});

$('btnSaveDraft')?.addEventListener('click', () => {
  const { map, res } = renderValidation();
  if (!res.ok) return toast(`⚠️ ${res.errors[0]}`);
  try {
    const drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]');
    const next = [map, ...drafts.filter((d) => d.name !== map.name)].slice(0, 8);
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
    renderDrafts();
    toast(`💾 Đã lưu nháp "${map.name}" trên trình duyệt!`);
  } catch {}
});

$('btnPlayCustomMap')?.addEventListener('click', () => {
  const { map, res } = renderValidation();
  if (!res.ok) return toast(`⚠️ ${res.errors[0]}`);
  try {
    localStorage.setItem(PENDING_MAP_KEY, JSON.stringify(map));
    window.location.href = 'index.html?customMap=1';
  } catch {
    toast('⚠️ Không thể lưu tạm bản đồ trên trình duyệt này.');
  }
});

function renderDrafts() {
  const box = $('builderDraftsList');
  if (!box) return;
  let drafts = [];
  try {
    drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]');
  } catch {}
  box.innerHTML = '';
  if (!drafts.length) {
    box.innerHTML = '<span class="hint">Chưa có bản nháp nào.</span>';
    return;
  }
  drafts.forEach((d) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'builder-chip';
    chip.textContent = `🗺️ ${d.name} (${d.w}×${d.h})`;
    chip.onclick = () => {
      pushUndo();
      currentTheme = d.theme || 'christmas';
      if ($('selBuilderTheme')) $('selBuilderTheme').value = currentTheme;
      if ($('inMapName')) $('inMapName').value = d.name || '';
      grid = createGridFromMap(d);
      spawn = [...(d.spawn || [14.5, 18.5])];
      safeZone = getMapConfig(currentTheme, d).safeZone;
      syncDimensionInputs();
      renderAll(true);
      toast(`📂 Đã mở bản nháp "${d.name}"!`);
    };
    box.appendChild(chip);
  });
}

// Initial boot
syncDimensionInputs();
buildPalettes();
renderDrafts();
renderAll(false);
init3DPreview();
