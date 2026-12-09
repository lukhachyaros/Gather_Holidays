// ============================================================================
// UNIFIED SOFT-REWARD WALLET & PLAZA PERKS ECONOMY
// Bridges Seasonal Tokens (earned across all minigames & community activities)
// with Casino Chips to unlock room-wide social perks (Priority TV Cast,
// Custom Named Sky Fireworks, Holiday Chaos Hour, Night Weather Control).
// Pure ES module (Node-testable without DOM or Three.js).
// ============================================================================

export const SEASONAL_TOKENS_KEY = 'gh_seasonal_tokens';
export const UNLOCKED_PERKS_KEY = 'gh_unlocked_plaza_perks';

export const ACTIVITY_REWARDS = {
  pvp_ko: { tokens: 18, chips: 35, label: 'Hạ gục đối thủ PvP' },
  cocoa_heal: { tokens: 15, chips: 30, label: 'Tiếp sức Ca Cao Nóng từ Safe Zone' },
  lantern_parry: { tokens: 25, chips: 50, label: 'Đèn Lồng Trừ Tà cứu cả phòng' },
  vampire_escape: { tokens: 10, chips: 20, label: 'Thoát khỏi Bá Tước Ma Cà Rồng' },
  dragon_ring: { tokens: 8, chips: 15, label: 'Bay xuyên vòng Kim Long' },
  dragon_race_finish: { tokens: 35, chips: 80, label: 'Hoàn thành đường đua vòng Kim Long' },
  dragon_lixi_drop: { tokens: 12, chips: 25, label: 'Rải Lì Xì Vàng từ bầu trời Tết' },
  dragon_lixi_collect: { tokens: 14, chips: 45, label: 'Nhặt Lì Xì Vàng từ Rồng Thần' },
  dragon_coop_ride: { tokens: 16, chips: 35, label: 'Cưỡi Rồng Thần 2 người' },
  gift_rain_collect: { tokens: 14, chips: 40, label: 'Nhặt quà Mưa Quà Tặng' },
  tree_contribute: { tokens: 15, chips: 30, label: 'Trang trí Cây Thông Cộng Đồng' },
  dance_finish: { tokens: 20, chips: 45, label: 'Hoàn thành Vũ Điệu Lễ Hội' },
  sled_finish: { tokens: 22, chips: 50, label: 'Về đích Đua Xe Trượt Tuyết' },
  photo_pin: { tokens: 12, chips: 25, label: 'Ghim ảnh lên Tường Ảnh 3D' },
  coop_emote: { tokens: 10, chips: 20, label: 'Tương tác Emote đôi' },
  mansion_unlock: { tokens: 28, chips: 60, label: 'Giải mã 3 chìa khóa Dinh Thự' },
  runway_win: { tokens: 40, chips: 100, label: 'Chiến thắng Sàn Diễn Hóa Trang' },
};

export const PLAZA_PERKS = [
  {
    id: 'priority_tv',
    icon: '🎬',
    name: 'Đổi Video TV Ưu Tiên',
    desc: 'Phát ngay video YouTube hoặc trang web của bạn lên màn hình rạp chiếu trung tâm cho cả phòng!',
    costTokens: 50,
    costChips: 200,
  },
  {
    id: 'named_fireworks',
    icon: '🎆',
    name: 'Pháo Hoa Tên Riêng Trên Bầu Trời',
    desc: 'Bắn dàn pháo hoa 3D rực rỡ kèm bảng chữ phát sáng mang tên bạn hoặc lời chúc giữa quảng trường!',
    costTokens: 80,
    costChips: 300,
  },
  {
    id: 'chaos_hour',
    icon: '⚡',
    name: 'Holiday Chaos Hour (60s)',
    desc: 'Kích hoạt 60 giây Lễ Hội Bùng Nổ toàn phòng: x2 phần thưởng hoạt động, pháo hoa bầu trời & Mưa Quà Tặng!',
    costTokens: 150,
    costChips: 500,
  },
  {
    id: 'night_weather',
    icon: '🌙',
    name: 'Điều Khiển Thời Tiết Đêm',
    desc: 'Thay đổi bầu trời & thời tiết huyền bí cả phòng (Trăng Máu, Sương Ma Thuật, Bão Sét, Cực Quang). Miễn phí cho người thắng Sàn Diễn Halloween!',
    costTokens: 60,
    costChips: 240,
  },
];

export const NIGHT_WEATHER_PRESETS = {
  default: { id: 'default', icon: '🌌', label: 'Mặc định theo mùa' },
  blood_moon: { id: 'blood_moon', icon: '🩸', label: 'Trăng Máu Đỏ Rực' },
  mystic_fog: { id: 'mystic_fog', icon: '🌫️', label: 'Sương Mù Ma Thuật' },
  lightning_storm: { id: 'lightning_storm', icon: '⛈️', label: 'Bão Sét Đêm Lễ Hội' },
  aurora_night: { id: 'aurora_night', icon: '🌌', label: 'Cực Quang Huyền Ảo' },
};

let chipsBridge = {
  getChips: () => 0,
  addChips: () => 0,
  spendChips: () => false,
};

let authorityWalletHandler = null;
let onWalletChangeCb = null;
let runwayWeatherWinner = false;
let chaosHourUntil = 0;

function readStorage(key, fallback = null) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, String(value));
  } catch {}
}

export function setWalletChipsBridge(bridge = {}) {
  chipsBridge = {
    getChips: typeof bridge.getChips === 'function' ? bridge.getChips : chipsBridge.getChips,
    addChips: typeof bridge.addChips === 'function' ? bridge.addChips : chipsBridge.addChips,
    spendChips: typeof bridge.spendChips === 'function' ? bridge.spendChips : chipsBridge.spendChips,
  };
}

export function setWalletAuthorityHandler(fn) {
  authorityWalletHandler = typeof fn === 'function' ? fn : null;
}

export function setWalletChangeListener(fn) {
  onWalletChangeCb = typeof fn === 'function' ? fn : null;
}

function notifyWalletChange() {
  try {
    onWalletChangeCb?.({
      tokens: getSeasonalTokens(),
      chips: getUnifiedChips(),
      chaosActive: isChaosHourActive(),
      runwayWeatherWinner,
    });
  } catch {}
}

export function getSeasonalTokens() {
  const n = Number.parseInt(readStorage(SEASONAL_TOKENS_KEY, '0'), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function setSeasonalTokens(value) {
  const clean = Math.max(0, Math.floor(Number(value) || 0));
  writeStorage(SEASONAL_TOKENS_KEY, clean);
  notifyWalletChange();
  return clean;
}

export function addSeasonalTokens(delta) {
  const d = Math.floor(Number(delta) || 0);
  if (d === 0) return getSeasonalTokens();
  return setSeasonalTokens(getSeasonalTokens() + d);
}

export function spendSeasonalTokens(amount) {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  const cur = getSeasonalTokens();
  if (cost <= 0) return true;
  if (cur < cost) return false;
  setSeasonalTokens(cur - cost);
  return true;
}

export function getUnifiedChips() {
  try {
    return Math.max(0, Math.floor(Number(chipsBridge.getChips()) || 0));
  } catch {
    return 0;
  }
}

export function setChaosHourUntil(tsMs) {
  chaosHourUntil = Math.max(0, Number(tsMs) || 0);
  notifyWalletChange();
}

export function isChaosHourActive(now = Date.now()) {
  return chaosHourUntil > now;
}

export function getChaosHourRemainingSec(now = Date.now()) {
  return Math.max(0, Math.ceil((chaosHourUntil - now) / 1000));
}

export function grantRunwayWeatherPrivilege(active = true) {
  runwayWeatherWinner = !!active;
  notifyWalletChange();
}

export function hasRunwayWeatherPrivilege() {
  return runwayWeatherWinner;
}

/**
 * Awards unified Seasonal Tokens + Casino Chips for completing an in-world activity.
 * Automatically doubles payouts when Holiday Chaos Hour is active.
 */
export function awardActivityReward(activityKey, { bonusMultiplier = 1, now = Date.now() } = {}) {
  const spec = ACTIVITY_REWARDS[activityKey];
  if (!spec) {
    return { ok: false, tokensAdded: 0, chipsAdded: 0, label: '' };
  }
  const mult = Math.max(1, Number(bonusMultiplier) || 1) * (isChaosHourActive(now) ? 2 : 1);
  const tokensAdded = Math.round(spec.tokens * mult);
  const chipsAdded = Math.round(spec.chips * mult);

  const nextTokens = addSeasonalTokens(tokensAdded);
  let nextChips = getUnifiedChips();
  if (chipsAdded > 0) {
    try {
      chipsBridge.addChips(chipsAdded);
      nextChips = getUnifiedChips();
    } catch {}
  }

  // Optional async server sync in Stage 4 (best-effort, non-blocking)
  if (authorityWalletHandler) {
    Promise.resolve(authorityWalletHandler({ action: 'reward', activityKey, tokensAdded, chipsAdded }))
      .then((res) => {
        if (res && typeof res.tokens === 'number') setSeasonalTokens(res.tokens);
      })
      .catch(() => {});
  }

  notifyWalletChange();
  return {
    ok: true,
    activityKey,
    tokensAdded,
    chipsAdded,
    tokens: nextTokens,
    chips: nextChips,
    chaosBoosted: isChaosHourActive(now),
    label: spec.label,
  };
}

/**
 * Purchases a Plaza Perk using either 'tokens', 'chips', or free privilege (e.g. Runway winner night weather).
 */
export function purchasePerk(perkId, currency = 'tokens') {
  const perk = PLAZA_PERKS.find((p) => p.id === perkId);
  if (!perk) return { ok: false, reason: 'Đặc quyền không tồn tại.' };

  if (perkId === 'night_weather' && runwayWeatherWinner) {
    return { ok: true, perk, currency: 'free_runway_winner', cost: 0, tokens: getSeasonalTokens(), chips: getUnifiedChips() };
  }

  if (currency === 'chips') {
    const curChips = getUnifiedChips();
    if (curChips < perk.costChips) {
      return {
        ok: false,
        reason: `Cần ${perk.costChips} Xu (hiện có ${curChips} Xu).`,
        tokens: getSeasonalTokens(),
        chips: curChips,
      };
    }
    const spent = chipsBridge.spendChips(perk.costChips);
    if (!spent) {
      return { ok: false, reason: 'Không thể trừ Xu Casino.', tokens: getSeasonalTokens(), chips: getUnifiedChips() };
    }
    notifyWalletChange();
    return { ok: true, perk, currency: 'chips', cost: perk.costChips, tokens: getSeasonalTokens(), chips: getUnifiedChips() };
  }

  // Default: spend Seasonal Tokens
  const curTokens = getSeasonalTokens();
  if (curTokens < perk.costTokens) {
    return {
      ok: false,
      reason: `Cần ${perk.costTokens} Token Mùa Lễ (hiện có ${curTokens} Token).`,
      tokens: curTokens,
      chips: getUnifiedChips(),
    };
  }
  spendSeasonalTokens(perk.costTokens);
  return { ok: true, perk, currency: 'tokens', cost: perk.costTokens, tokens: getSeasonalTokens(), chips: getUnifiedChips() };
}
