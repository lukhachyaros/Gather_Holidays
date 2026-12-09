// ============================================================================
// AVATAR STUDIO SEASONAL PRESET SLOTS & 17-EMOTE PREVIEW CATALOG
// Backward-compatible multi-slot preset storage migrating gh_avatar_customization.
// Pure ES module (Node-testable without DOM or Three.js).
// ============================================================================

export const AVATAR_CUSTOM_STORAGE_KEY = 'gh_avatar_customization';
export const AVATAR_PRESETS_STORAGE_KEY = 'gh_avatar_presets_v2';

export const AVATAR_PRESET_SLOTS = [
  { id: 'custom', icon: '⭐', label: 'Mặc định' },
  { id: 'christmas', icon: '🎄', label: 'Noel' },
  { id: 'halloween', icon: '🎃', label: 'Halloween' },
  { id: 'tet', icon: '🧧', label: 'Tết' },
  { id: 'valentine', icon: '💝', label: 'Valentine' },
];

export const STUDIO_EMOTE_LIST = [
  { id: 'idle', icon: '🧍', label: 'Đứng yên' },
  { id: 'wave', icon: '👋', label: 'Vẫy tay' },
  { id: 'dance', icon: '💃', label: 'Nhảy' },
  { id: 'cheer', icon: '🙌', label: 'Cổ vũ' },
  { id: 'flex', icon: '💪', label: 'Gồng cơ' },
  { id: 'cheer_jump', icon: '🕺', label: 'Nhảy mừng' },
  { id: 'starfish', icon: '⭐', label: 'Sao biển' },
  { id: 'head_heart', icon: '🙆', label: 'Tim đầu' },
  { id: 'dab', icon: '😎', label: 'Dab' },
  { id: 'handshake', icon: '🤝', label: 'Bắt tay' },
  { id: 'hug', icon: '🤗', label: 'Ôm' },
  { id: 'trickOrTreat', icon: '🎃', label: 'Xin kẹo' },
  { id: 'love', icon: '❤️', label: 'Thả tim' },
  { id: 'scared', icon: '😱', label: 'Hốt hoảng' },
  { id: 'despair', icon: '🙇', label: 'Gục ngã' },
  { id: 'lay_chill', icon: '🛌', label: 'Nằm chill' },
  { id: 'kneel', icon: '🧎', label: 'Quỳ lễ phép' },
  { id: 'interact', icon: '✨', label: 'Tương tác' },
];

function getStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function mergeConfig(base, raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    ...base,
    ...src,
    skin: { ...(base.skin || {}), ...(src.skin || {}) },
    layeredClothing: { ...(base.layeredClothing || {}), ...(src.layeredClothing || {}) },
    classicClothing: { ...(base.classicClothing || {}), ...(src.classicClothing || {}) },
  };
}

export function loadPresetStore(defaultFactory) {
  const makeDefault = () => (typeof defaultFactory === 'function' ? defaultFactory() : {});
  const store = getStorage();
  const fallback = { activeSlot: 'custom', slots: { custom: makeDefault() } };
  if (!store) return fallback;

  try {
    const rawV2 = store.getItem(AVATAR_PRESETS_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && typeof parsed === 'object' && parsed.slots && typeof parsed.slots === 'object') {
        const activeSlot = AVATAR_PRESET_SLOTS.some((s) => s.id === parsed.activeSlot) ? parsed.activeSlot : 'custom';
        const normalizedSlots = {};
        for (const [k, v] of Object.entries(parsed.slots)) {
          if (AVATAR_PRESET_SLOTS.some((s) => s.id === k) && v && typeof v === 'object') {
            normalizedSlots[k] = mergeConfig(makeDefault(), v);
          }
        }
        if (!normalizedSlots[activeSlot]) normalizedSlots[activeSlot] = makeDefault();
        return { activeSlot, slots: normalizedSlots };
      }
    }

    // Migrate legacy single gh_avatar_customization object into slot 'custom'
    const rawLegacy = store.getItem(AVATAR_CUSTOM_STORAGE_KEY);
    if (rawLegacy) {
      const legacyParsed = JSON.parse(rawLegacy);
      const migrated = {
        activeSlot: 'custom',
        slots: { custom: mergeConfig(makeDefault(), legacyParsed) },
      };
      store.setItem(AVATAR_PRESETS_STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch {}
  return fallback;
}

export function savePresetSlot(slotId, cfg, defaultFactory) {
  const validSlot = AVATAR_PRESET_SLOTS.some((s) => s.id === slotId) ? slotId : 'custom';
  const makeDefault = () => (typeof defaultFactory === 'function' ? defaultFactory() : {});
  const data = loadPresetStore(makeDefault);
  const cleanCfg = mergeConfig(makeDefault(), cfg);
  data.activeSlot = validSlot;
  data.slots[validSlot] = cleanCfg;
  const store = getStorage();
  if (store) {
    try {
      store.setItem(AVATAR_PRESETS_STORAGE_KEY, JSON.stringify(data));
      store.setItem(AVATAR_CUSTOM_STORAGE_KEY, JSON.stringify(cleanCfg));
    } catch {}
  }
  return data;
}

export function selectPresetSlot(slotId, defaultFactory) {
  const validSlot = AVATAR_PRESET_SLOTS.some((s) => s.id === slotId) ? slotId : 'custom';
  const makeDefault = () => (typeof defaultFactory === 'function' ? defaultFactory() : {});
  const data = loadPresetStore(makeDefault);
  data.activeSlot = validSlot;
  if (!data.slots[validSlot]) {
    data.slots[validSlot] = mergeConfig(makeDefault(), data.slots.custom || makeDefault());
  }
  const store = getStorage();
  if (store) {
    try {
      store.setItem(AVATAR_PRESETS_STORAGE_KEY, JSON.stringify(data));
      store.setItem(AVATAR_CUSTOM_STORAGE_KEY, JSON.stringify(data.slots[validSlot]));
    } catch {}
  }
  return { activeSlot: validSlot, config: data.slots[validSlot], slots: data.slots };
}
