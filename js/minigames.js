// ============================================================================
// MULTIPLAYER THEMED MINIGAMES FOR GATHER_HOLIDAYS (OPTIMIZED & EXPANDED)
// - Christmas & Valentine: True 3D FPS Crosshair Raycast Combat, 100 HP & Safe Zone
// - Halloween: Creepy Vampire Boss Autonomous Hunting, Dynamic Safe Zone Sanctuary Escape
// - Tet: Spectacular Multi-Stage Fireworks Engine & Mythical Golden Dragon (Kim Long)
// ============================================================================

import * as THREE from 'three';
import { playSfx, setVampireTension } from './audio.js';
import { buildAerialRing } from './props.js';
import { createDragon } from './dragon.js';
import { HALLOWEEN_LANTERN_PARRY, isHalloweenLanternParryWindowOpen } from './minigame-rules.js';
import { getMapConfig, isPointInSafeZone } from './maps.js';
import { ObjectPool, InstancedSparkPool } from './engine/ObjectPool.js';
import { getSimWorker } from './engine/SimWorkerClient.js';
import { awardActivityReward } from './wallet.js';

const TILE = 2;

// Check if coordinates (in tile space) are within the config-driven TV Cinema & Seating Safe Zone
export function isInSafeZone(x, y, mapConfig = null) {
  return isPointInSafeZone(x, y, mapConfig);
}

// ----------------------------------------------------------------------------
// DRAGON SKINS (PALETTES MATCHING CRYSTAL ARTICULATED DRAGONS)
// ----------------------------------------------------------------------------
export const DRAGON_SKINS = {
  gold: {
    id: 'gold',
    name: 'Hoàng Long (Kim Tinh)',
    color: 0xfacc15,
    darkColor: 0xca8a04,
    accent: 0xdc2626,
    emissive: 0xfacc15,
    desc: 'Rồng Vàng Hoàng Gia quyền uy tối thượng (Mặc định)',
  },
  jade: {
    id: 'jade',
    name: 'Bích Long (Ngọc Lục Bảo)',
    color: 0x10b981,
    darkColor: 0x047857,
    accent: 0xfde047,
    emissive: 0x10b981,
    desc: 'Rồng Ngọc Bích mang lại tài lộc và sinh khí dồi dào',
  },
  ice: {
    id: 'ice',
    name: 'Băng Long (Hàn Tinh Thể)',
    color: 0x06b6d4,
    darkColor: 0x0891b2,
    accent: 0xffffff,
    emissive: 0x22d3ee,
    desc: 'Rồng Băng Giá tinh khiết toát khí lạnh buốt huyền ảo',
  },
  amethyst: {
    id: 'amethyst',
    name: 'Tử Long (Thạch Anh Tím)',
    color: 0x9333ea,
    darkColor: 0x6b21a8,
    accent: 0xf43f5e,
    emissive: 0xa855f7,
    desc: 'Rồng Tím Thần Bí mang năng lượng vũ trụ siêu phàm',
  },
  ruby: {
    id: 'ruby',
    name: 'Hỏa Long (Hỏa Diệm Hoàng Kim)',
    color: 0xef4444,
    darkColor: 0xb91c1c,
    accent: 0xfacc15,
    emissive: 0xf97316,
    desc: 'Rồng Lửa Rực Cháy thiêu rụi tà ma, ngập tràn phúc khí',
  },
  sapphire: {
    id: 'sapphire',
    name: 'Hải Long Thần (Lam Tinh Tối Thượng)',
    color: 0x2563eb,
    darkColor: 0x1e40af,
    accent: 0x38bdf8,
    emissive: 0x60a5fa,
    desc: 'Rồng Biển Thần Thoại thấu hiểu càn khôn quyền năng vô song',
  },
};

// ----------------------------------------------------------------------------
// AERIAL RING FLIGHT QUEST CHALLENGES
// ----------------------------------------------------------------------------
export const FLIGHT_QUESTS = [
  {
    stage: 1,
    ringCount: 5,
    targetSkin: 'jade',
    title: 'Thử Thách 1: Lướt Gió Xuân (5 Vòng Tròn)',
    desc: 'Bay qua 5 vòng tròn cơ bản để mở khóa skin Bích Long (Ngọc Lục Bảo)!',
  },
  {
    stage: 2,
    ringCount: 8,
    targetSkin: 'ice',
    title: 'Thử Thách 2: Hàn Băng Vút Cao (8 Vòng Tròn)',
    desc: 'Bay qua 8 vòng tròn trên cao mây gió mở khóa skin Băng Long (Hàn Tinh Thể)!',
  },
  {
    stage: 3,
    ringCount: 10,
    targetSkin: 'amethyst',
    title: 'Thử Thách 3: Tử Vân Uốn Lượn (10 Vòng Tròn)',
    desc: 'Bay qua 10 vòng tròn uốn lượn liên hoàn mở khóa skin Tử Long (Thạch Anh Tím)!',
  },
  {
    stage: 4,
    ringCount: 12,
    targetSkin: 'ruby',
    title: 'Thử Thách 4: Hỏa Diệm Xuyên Tán (12 Vòng Tròn)',
    desc: 'Bay qua 12 vòng tròn rực lửa xuyên qua tán Mai & Đền Thờ mở khóa skin Hỏa Long!',
  },
  {
    stage: 5,
    ringCount: 15,
    targetSkin: 'sapphire',
    title: 'Thử Thách 5: Vũ Trụ Lam Tinh (15 Vòng Tròn)',
    desc: 'Bay qua 15 vòng tròn tối thượng với tốc độ cao mở khóa skin Hải Long Thần!',
  },
];

const _centerNdc = new THREE.Vector2(0, 0);

export class MinigameManager {
  constructor(scene, camera, getMe, getPeers, emitOp, toast, floaters) {
    this.scene = scene;
    this.camera = camera;
    this.getMe = getMe;
    this.getPeers = getPeers;
    this.emitOp = emitOp;
    this.toast = toast;
    this.floaters = floaters;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.theme = 'christmas';
    this.currentMap = null;
    this.mapConfig = getMapConfig('christmas');
    this.projectiles = []; // active flying projectiles
    this.particles = []; // firework spark particles
    this.worldDrops = []; // collectible Gift Rain boxes & Dragon Golden Lixi drops
    this.skyBanners = []; // active named sky firework banners
    this.scores = new Map(); // name -> { name, score }
    this.raceTimes = new Map(); // name -> { name, bestSec }
    this.lastActionTime = 0;
    this.lastCocoaThrowTime = 0;
    this.lastDragonLixiDropTime = 0;
    this.lastTetFirecrackerTime = null;
    this.tetCooldownNotified = false;
    this.lastHalloweenLanternTime = 0;

    // Community Buffs (Lv5 Tree Gift Rain / Chaos Hour)
    this.giftRainActive = false;
    this.nextGiftRainAt = 0;

    // PvP Health State for Local Player
    this.hp = 100;
    this.maxHp = 100;
    this.isDead = false;

    // Halloween Vampire Hunt & Web Worker A* Stalker State
    this.vampireHunt = null;
    this.nextVampireCheck = performance.now() + 10000;
    this.isBeingJumpscared = false;
    this.vampireMesh = null;
    this.vampirePos = new THREE.Vector3(14.5 * TILE, 1.8, 13.0 * TILE);
    this.vampirePath = [];
    this.vampirePathIndex = 0;
    this.lastVampirePathAt = 0;
    this.vampirePathInFlight = false;

    // Tet Crystal Dragon State & 2-Player Co-op Flight Mount
    this.dragon = null;
    this.currentDragonSkin = localStorage.getItem('gh_dragon_active_skin') || 'gold';
    try {
      this.unlockedDragonSkins = JSON.parse(localStorage.getItem('gh_unlocked_dragon_skins') || '["gold"]');
    } catch (_) {
      this.unlockedDragonSkins = ['gold'];
    }
    this.isRidingDragon = false;
    this.isDragonPassenger = false;
    this.dragonDriverName = null;
    this.dragonFlightTimer = 0;
    this.dragonSpeed = 18.0;
    this.dragonYaw = 0;
    this.dragonPitch = 0;
    this.dragonRoll = 0;
    this.dragonVelocity = new THREE.Vector3();
    this.activeQuest = null;
    this.questStartMs = 0;
    this.flightRings = [];
    this.ringsCollected = 0;
    this.dragonKeys = { forward: false, backward: false, left: false, right: false, up: false, down: false };

    // Cache elements for safe zone check
    this.lastInSafe = null;
    this.badgeEl = null;
    this.speechLayerEl = null;

    // Shared raycaster for 3D cursor & crosshair aiming
    this.raycaster = new THREE.Raycaster();
    this.mouseNdc = new THREE.Vector2(0, 0);

    window.addEventListener(
      'pointermove',
      e => {
        this.mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
        this.mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
      },
      { passive: true }
    );

    // Optimized Geometries & Materials Cache
    this.geos = {
      snowball: new THREE.SphereGeometry(0.22, 10, 10),
      arrowShaft: new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6),
      heartHead: new THREE.ConeGeometry(0.14, 0.26, 6),
      firecracker: new THREE.CylinderGeometry(0.07, 0.07, 0.38, 6),
      cocoaCup: new THREE.CylinderGeometry(0.16, 0.12, 0.28, 10),
      giftBox: new THREE.BoxGeometry(0.55, 0.55, 0.55),
      lixiEnv: new THREE.BoxGeometry(0.36, 0.52, 0.07),
      spark: new THREE.SphereGeometry(0.09, 6, 6),
      circleRing: new THREE.RingGeometry(1.9, 2.3, 32),
      safeFloor: new THREE.PlaneGeometry(1, 1),
    };
    this.geos.arrowShaft.rotateX(Math.PI / 2);
    this.geos.heartHead.rotateX(Math.PI / 2);
    this.geos.circleRing.rotateX(-Math.PI / 2);
    this.geos.safeFloor.rotateX(-Math.PI / 2);

    this.mats = {
      snow: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.8, roughness: 0.2 }),
      pink: new THREE.MeshStandardMaterial({ color: 0xff3377, emissive: 0xff1493, emissiveIntensity: 0.6 }),
      redFirecracker: new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.3 }),
      cocoa: new THREE.MeshStandardMaterial({ color: 0x7c2d12, emissive: 0xf59e0b, emissiveIntensity: 0.45, roughness: 0.35 }),
      giftGreen: new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x22c55e, emissiveIntensity: 0.35, roughness: 0.35 }),
      lixiRed: new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xfacc15, emissiveIntensity: 0.55, roughness: 0.28 }),
      sparkRed: new THREE.MeshBasicMaterial({ color: 0xff2222 }),
      sparkGold: new THREE.MeshBasicMaterial({ color: 0xffdd44 }),
      sparkGreen: new THREE.MeshBasicMaterial({ color: 0x22ee66 }),
      sparkPink: new THREE.MeshBasicMaterial({ color: 0xff44aa }),
      redRing: new THREE.MeshBasicMaterial({ color: 0xff0033, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
      safeFloor: new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.07, side: THREE.DoubleSide }),
      safeBorder: new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.45 }),
    };

    // Zero-GC Object Pools for snowballs, Cupid arrows, firecrackers, warm cocoa & sparks
    this.projectilePools = {
      snowball: new ObjectPool(
        () => {
          const m = new THREE.Mesh(this.geos.snowball, this.mats.snow);
          m.visible = false;
          this.group.add(m);
          return m;
        },
        (m) => { m.visible = true; m.rotation.set(0, 0, 0); },
        8
      ),
      cupid: new ObjectPool(
        () => {
          const g = new THREE.Group();
          const shaft = new THREE.Mesh(this.geos.arrowShaft, this.mats.pink);
          const head = new THREE.Mesh(this.geos.heartHead, this.mats.pink);
          head.position.z = 0.42;
          g.add(shaft, head);
          g.visible = false;
          this.group.add(g);
          return g;
        },
        (g) => { g.visible = true; g.rotation.set(0, 0, 0); },
        8
      ),
      firecracker: new ObjectPool(
        () => {
          const m = new THREE.Mesh(this.geos.firecracker, this.mats.redFirecracker);
          m.visible = false;
          this.group.add(m);
          return m;
        },
        (m) => { m.visible = true; m.rotation.set(0, 0, 0); },
        6
      ),
      cocoa: new ObjectPool(
        () => {
          const m = new THREE.Mesh(this.geos.cocoaCup, this.mats.cocoa);
          m.visible = false;
          this.group.add(m);
          return m;
        },
        (m) => { m.visible = true; m.rotation.set(0, 0, 0); },
        6
      ),
    };
    this.sparkPool = new InstancedSparkPool(this.group, { maxCount: 256, radius: 0.1 });

    // Impact feel callback (Hit-stop + Screen Shake wired to EngineLoop)
    this.onImpactJuice = null;

    // Build the 3D Safe Zone visual barrier
    this.buildSafeZoneField();
  }

  setJuiceHandler(fn) {
    this.onImpactJuice = typeof fn === 'function' ? fn : null;
  }

  triggerJuice(opts = {}) {
    if (this.onImpactJuice) {
      try {
        this.onImpactJuice(opts);
        return;
      } catch {}
    }
    const loop = typeof window !== 'undefined' ? window.__gh_engineLoop : null;
    if (loop) {
      if (opts.hitStopMs) loop.triggerHitStop?.(opts.hitStopMs);
      if (opts.shakeIntensity) loop.triggerScreenShake?.(opts.shakeIntensity, opts.shakeMs || 180);
    }
  }

  isInSafe(x, y) {
    return isPointInSafeZone(x, y, this.mapConfig);
  }

  setMap(map) {
    if (!map) return;
    this.currentMap = map;
    this.mapConfig = getMapConfig(this.theme, map);
    this.updateSafeZoneTransform();
  }

  setGiftRainActive(active) {
    const next = !!active;
    if (next === this.giftRainActive) return;
    this.giftRainActive = next;
    if (next) {
      this.nextGiftRainAt = performance.now() + 1200;
      this.toast('🎁 MƯA QUÀ TẶNG ĐÃ KÍCH HOẠT! Hộp quà phát sáng đang rơi khắp quảng trường!');
    }
  }

  getActiveDrops() {
    return this.worldDrops;
  }

  getVampireWorldPos() {
    if (this.theme !== 'halloween') return null;
    if (this.vampireHunt) {
      return { x: this.vampireHunt.worldX, y: 1.8, z: this.vampireHunt.worldZ };
    }
    if (this.vampireMesh?.visible) {
      return this.vampireMesh.position;
    }
    return null;
  }

  // --------------------------------------------------------------------------
  // 3D SAFE ZONE VISUAL SHIELD FIELD (CONFIG-DRIVEN FROM maps.js)
  // --------------------------------------------------------------------------
  buildSafeZoneField() {
    this.safeZoneGroup = new THREE.Group();
    this.group.add(this.safeZoneGroup);

    this.safeFloorMesh = new THREE.Mesh(this.geos.safeFloor, this.mats.safeFloor);
    this.safeZoneGroup.add(this.safeFloorMesh);

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(6, 78, 59, 0.88)';
    ctx.beginPath();
    ctx.roundRect(10, 10, 492, 76, 24);
    ctx.fill();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText('🛡️ VÙNG AN TOÀN · SAFE ZONE', 256, 48);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.safeBannerSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    this.safeBannerSprite.scale.set(4.2, 0.8, 1);
    this.safeZoneGroup.add(this.safeBannerSprite);

    this.updateSafeZoneTransform();
  }

  updateSafeZoneTransform() {
    const sz = this.mapConfig?.safeZone || { minX: 9.0, maxX: 20.0, minY: 1.5, maxY: 8.2 };
    const cx = ((sz.minX + sz.maxX) * 0.5) * TILE;
    const cz = ((sz.minY + sz.maxY) * 0.5) * TILE;
    const width = Math.max(2, (sz.maxX - sz.minX) * TILE);
    const depth = Math.max(2, (sz.maxY - sz.minY) * TILE);

    if (this.safeFloorMesh) {
      this.safeFloorMesh.position.set(cx, 0.03, cz);
      this.safeFloorMesh.scale.set(width, 1, depth);
    }
    if (this.safeBannerSprite) {
      this.safeBannerSprite.position.set(cx, 4.2, Math.max(2, cz - depth * 0.35));
    }
  }

  ensureVampireStalker() {
    if (this.vampireMesh) {
      this.vampireMesh.visible = true;
      return;
    }
    const g = new THREE.Group();
    const cloak = new THREE.Mesh(
      new THREE.ConeGeometry(0.68, 2.05, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e0b2e, emissive: 0x450a0a, emissiveIntensity: 0.45, roughness: 0.65 })
    );
    cloak.position.y = 1.05;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 })
    );
    head.position.y = 2.15;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff1e42 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
    eyeL.position.set(-0.11, 2.18, 0.28);
    eyeR.position.set(0.11, 2.18, 0.28);
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.05, 24),
      new THREE.MeshBasicMaterial({ color: 0xdc2626, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.06;
    g.add(cloak, head, eyeL, eyeR, aura);
    const pc = this.mapConfig?.patrolCenter || { x: 14.5, y: 13.0 };
    this.vampirePos.set(pc.x * TILE, 0, pc.y * TILE);
    g.position.copy(this.vampirePos);
    this.group.add(g);
    this.vampireMesh = g;
  }

  setTheme(themeKey, map = null) {
    if (map) {
      this.currentMap = map;
      this.mapConfig = getMapConfig(themeKey || this.theme, map);
      this.updateSafeZoneTransform();
    }
    if (this.theme === themeKey) return;
    this.theme = themeKey;
    this.mapConfig = getMapConfig(themeKey, this.currentMap);
    this.updateSafeZoneTransform();
    this.clearAll();
    this.hp = 100;
    this.isDead = false;
    this.updateHUDButton();
    this.updateHpUI();
    this.updateScoreboardUI();

    if (this.theme === 'halloween') {
      this.nextVampireCheck = performance.now() + 8000;
      this.ensureVampireStalker();
    } else {
      setVampireTension(0);
      if (this.theme === 'tet') {
        this.spawnGoldenDragon();
      }
    }
  }

  clearAll() {
    setVampireTension(0);
    for (const p of this.projectiles) {
      if (p.mesh) {
        const pool = this.projectilePools?.[p.type];
        if (pool) pool.release(p.mesh);
        else this.group.remove(p.mesh);
      }
    }
    for (const pt of this.particles) {
      if (pt.mesh) this.group.remove(pt.mesh);
    }
    for (const drop of this.worldDrops) {
      if (drop.mesh) this.group.remove(drop.mesh);
    }
    for (const b of this.skyBanners) {
      if (b.sprite) {
        b.sprite.material?.map?.dispose?.();
        b.sprite.material?.dispose?.();
        this.group.remove(b.sprite);
      }
    }
    this.sparkPool?.clear();
    if (this.vampireHunt?.circleMesh) {
      this.group.remove(this.vampireHunt.circleMesh);
    }
    if (this.vampireMesh) {
      this.vampireMesh.visible = false;
    }
    if (this.dragon?.group) {
      this.group.remove(this.dragon.group);
    }
    this.clearFlightRings();
    this.projectiles = [];
    this.particles = [];
    this.worldDrops = [];
    this.skyBanners = [];
    this.vampireHunt = null;
    this.vampirePath = [];
    this.vampirePathIndex = 0;
    this.dragon = null;
    this.isRidingDragon = false;
    this.isDragonPassenger = false;
    this.dragonDriverName = null;
    this.giftRainActive = false;
    this.scores.clear();

    const scareOverlay = document.getElementById('jumpscareOverlay');
    if (scareOverlay) scareOverlay.classList.add('hidden');
    this.isBeingJumpscared = false;
  }

  updateHUDButton() {
    const btn = document.getElementById('btnMinigame');
    const hint = document.getElementById('seasonMinigameHint');
    const hints = {
      christmas: '🎄 Giáng sinh · Ngắm và ném cầu tuyết vào người chơi. Chạy để né; khu ghế TV chặn đạn.',
      halloween: `🎃 Halloween · Né vòng đỏ hoặc bấm G đúng nhịp (${HALLOWEEN_LANTERN_PARRY.opensAtMs / 1000}–${(HALLOWEEN_LANTERN_PARRY.closesAtMs / 1000).toFixed(2)} giây) để ngắt cú vồ, cứu cả phòng.`,
      tet: '🧧 Tết · Ngắm bắn pháo vào mục tiêu để tạo chuỗi hiệu ứng; cùng lái Kim Long qua các vòng bay để mở skin.',
      valentine: '💝 Valentine · Ngắm bắn cung Cupid, né tên và phối hợp với người chơi khác; khu ghế TV là vùng an toàn.',
    };
    if (hint) hint.textContent = hints[this.theme] || 'Chọn một chủ đề lễ hội để chơi minigame cùng mọi người trong phòng.';
    if (!btn) return;
    const lbl = btn.querySelector('.item-label');
    const setTxt = (txt, fullTxt) => {
      if (lbl) lbl.textContent = fullTxt || txt;
      else btn.textContent = txt;
    };

    switch (this.theme) {
      case 'christmas':
        setTxt('❄️ Tuyết [G]', 'Minigame Bắn Tuyết PvP');
        btn.title = 'Minigame Giáng Sinh: Đấu Súng Cầu Tuyết FPS ngắm tâm (Chuột Trái / phím G)';
        break;
      case 'halloween':
        setTxt('🕯️ Đèn [G]', 'Đèn Lồng Trừ Tà');
        btn.title = 'Halloween: Chạy khỏi vòng đỏ hoặc bấm G đúng nhịp để dùng đèn lồng ngắt cú vồ và cứu cả phòng';
        break;
      case 'tet':
        setTxt('🎆 Pháo [G]', 'Minigame Pháo Thần Công');
        btn.title = 'Minigame Tết: Bắn Pháo Hoa Thần Công ngắm Kim Long rước phúc lộc (Chuột Trái / G)';
        break;
      case 'valentine':
        setTxt('💘 Cung [G]', 'Minigame Cung Cupid');
        btn.title = 'Minigame Valentine: Đấu Cung Cupid PvP ngắm tâm chuẩn xác (Chuột Trái / phím G)';
        break;
      default:
        setTxt('🎮 Minigame', 'Minigame Lễ Hội');
        break;
    }
  }

  updateHpUI() {
    const hpBar = document.getElementById('playerHpBar');
    const hpVal = document.getElementById('hpValue');
    const hpFill = document.getElementById('hpFill');
    if (!hpBar || !hpVal || !hpFill) return;

    const isPvpTheme = this.theme === 'christmas' || this.theme === 'valentine';
    hpBar.classList.toggle('hidden', !isPvpTheme);

    hpVal.textContent = `${Math.max(0, this.hp)} / ${this.maxHp}`;
    const pct = Math.max(0, Math.min(100, (this.hp / this.maxHp) * 100));
    hpFill.style.width = `${pct}%`;
    hpFill.style.background =
      pct > 50
        ? 'linear-gradient(90deg,#22c55e,#4ade80)'
        : pct > 25
        ? 'linear-gradient(90deg,#eab308,#fde047)'
        : 'linear-gradient(90deg,#dc2626,#f87171)';
  }

  // --------------------------------------------------------------------------
  // TRUE 3D FPS CROSSHAIR RAYCAST AIMING
  // --------------------------------------------------------------------------
  getAimTarget() {
    const me = this.getMe();
    if (!me) return new THREE.Vector3(0, 1, 0);

    const ndc = document.pointerLockElement ? _centerNdc : this.mouseNdc;
    this.raycaster.setFromCamera(ndc, this.camera);

    // 1. Raycast against peer player avatars
    const peers = this.getPeers();
    if (peers) {
      for (const p of peers.values()) {
        if (p.av?.root) {
          const hits = this.raycaster.intersectObjects(p.av.root.children, true);
          if (hits && hits.length > 0) {
            return hits[0].point;
          }
        }
      }
    }

    // 2. Raycast against scene objects (walls, obstacles, ground)
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    if (hits && hits.length > 0) {
      for (const h of hits) {
        if (h.object === this.safeZoneGroup || this.safeZoneGroup.getObjectById(h.object.id)) continue;
        if (me.av?.root && (h.object === me.av.root || me.av.root.getObjectById(h.object.id))) continue;
        const d = h.point.distanceTo(this.camera.position);
        if (d > 0.8 && d < 65) {
          return h.point;
        }
      }
    }

    // 3. Fallback: Project straight 40 meters forward along the sight line
    const fallback = new THREE.Vector3();
    this.raycaster.ray.at(42, fallback);
    return fallback;
  }

  // --------------------------------------------------------------------------
  // TRIGGER ACTION (LEFT-CLICK OR 'G' KEY)
  // --------------------------------------------------------------------------
  triggerAction() {
    if (this.isDead || this.isBeingJumpscared) return;

    const me = this.getMe();
    if (!me) {
      this.toast('⚠️ Vui lòng vào phòng lễ hội trước khi kích hoạt Minigame [G]!');
      return;
    }

    if (!this.scene || !this.theme) {
      this.toast('⚠️ Bản đồ 3D chưa sẵn sàng — hãy đợi tải xong rồi bấm [G] lại nhé!');
      return;
    }

    if (this.theme === 'casino') {
      this.toast('🎰 Trong Mật Thất Casino hãy lại gần các bàn Roulette, Blackjack, Slot, Plinko và nhấn [E] để chơi!');
      return;
    }

    const now = performance.now();

    // While riding the Golden Dragon in Tet, [G] drops Golden Lixi down to the plaza community!
    if (this.theme === 'tet' && this.isRidingDragon) {
      this.dropDragonLixi();
      return;
    }

    // Inside Safe Zone during Christmas/Valentine, [G] throws steaming Warm Cocoa to heal teammates outside!
    if ((this.theme === 'christmas' || this.theme === 'valentine') && (this.isInSafe(me.x, me.y) || !!me.seatSlot)) {
      this.actionSafeZoneCocoa();
      return;
    }

    if (
      this.theme === 'tet' &&
      this.lastTetFirecrackerTime !== null &&
      now - this.lastTetFirecrackerTime < 3000
    ) {
      if (!this.tetCooldownNotified) {
        this.toast('🧨 Pháo tép đang hồi chiêu, hãy chờ 3 giây giữa mỗi lần ném.');
        this.tetCooldownNotified = true;
      }
      return;
    }

    // Fast responsive firing rate (0.28s cooldown)
    if (now - this.lastActionTime < 280) return;
    this.lastActionTime = now;

    switch (this.theme) {
      case 'christmas':
        this.actionPvPSnowball();
        break;
      case 'halloween':
        this.actionHalloweenLantern();
        break;
      case 'tet':
        this.actionTetFirecracker();
        break;
      case 'valentine':
        this.actionPvPCupid();
        break;
      default:
        this.toast('🎮 Chủ đề hiện tại chưa có kỹ năng [G].');
        break;
    }
  }

  actionSafeZoneCocoa() {
    const me = this.getMe();
    if (!me) return;
    const now = performance.now();
    if (now - this.lastCocoaThrowTime < 1600) {
      this.toast('☕ Ca Cao Nóng đang pha... chờ 1.6s rồi ném tiếp cho đồng đội nhé!');
      return;
    }
    this.lastCocoaThrowTime = now;
    const aim = this.getAimTarget();
    me.av?.playEmote('interact');
    playSfx('xmas_bell', this.theme);

    const sx = me.x * TILE;
    const sy = (me.h || 0) + 1.35;
    const sz = me.y * TILE;
    this.emitOp({
      k: 'mg_cocoa_heal',
      fromName: me.name,
      sx,
      sy,
      sz,
      tx: aim.x,
      ty: Math.max(0.6, aim.y),
      tz: aim.z,
    });
    this.toast('☕ Đã ném ly Ca Cao Nóng hồi +35 HP ra ngoài quảng trường!');
  }

  dropDragonLixi() {
    const me = this.getMe();
    if (!me || !this.dragon?.group) return false;
    const now = performance.now();
    if (now - this.lastDragonLixiDropTime < 2400) {
      this.toast('🧧 Đang nạp Lì Xì Vàng... chờ 2.4 giây!');
      return false;
    }
    this.lastDragonLixiDropTime = now;
    const pos = this.dragon.group.position;
    const dropId = `lixi_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`;
    this.emitOp({
      k: 'mg_dragon_lixi_drop',
      id: dropId,
      fromName: me.name,
      wx: pos.x,
      wy: Math.max(4.5, pos.y - 1.2),
      wz: pos.z,
    });
    const reward = awardActivityReward('dragon_lixi_drop');
    playSfx('tet_lixi', 'tet');
    this.toast(`🧧 Bạn vừa rải Lì Xì Vàng xuống quảng trường! (+${reward.tokensAdded} Token, +${reward.chipsAdded} Xu)`);
    return true;
  }

  spawnWorldDrop({ id, kind = 'gift', wx, wy = 9.0, wz, fromName = '' }) {
    if (!id || this.worldDrops.some((d) => d.id === id)) return;
    if (this.worldDrops.length >= 10) {
      const oldest = this.worldDrops.shift();
      if (oldest?.mesh) this.group.remove(oldest.mesh);
    }

    const g = new THREE.Group();
    if (kind === 'lixi') {
      const env = new THREE.Mesh(this.geos.lixiEnv, this.mats.lixiRed);
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.09), this.mats.gold);
      g.add(env, ribbon);
    } else {
      const box = new THREE.Mesh(this.geos.giftBox, this.mats.giftGreen);
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.1, 0.1), this.mats.gold);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.58, 0.1), this.mats.gold);
      g.add(box, rib1, rib2);
    }
    g.position.set(wx, wy, wz);
    this.group.add(g);
    this.worldDrops.push({
      id,
      kind,
      fromName,
      mesh: g,
      wx,
      wz,
      y: wy,
      vy: 0,
      bornAt: performance.now(),
      ttlMs: 38000,
    });
  }

  launchNamedSkyFireworks(bannerText = 'GATHER HOLIDAYS!', byName = 'Người chơi') {
    const pc = this.mapConfig?.patrolCenter || { x: 14.5, y: 11.5 };
    const cx = pc.x * TILE;
    const cz = pc.y * TILE;

    const cleanText = String(bannerText || byName || 'LỄ HỘI VUI VẺ').slice(0, 36);
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 768, 160);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.88)');
    grad.addColorStop(0.5, 'rgba(124, 45, 18, 0.88)');
    grad.addColorStop(1, 'rgba(88, 28, 135, 0.88)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(12, 12, 744, 136, 30);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText(`🎆 ${cleanText} 🎆`, 384, 68);
    ctx.fillStyle = '#bae6fd';
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText(`Pháo hoa đặc quyền bởi ${String(byName).slice(0, 20)}`, 384, 118);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sprite.scale.set(11.5, 2.4, 1);
    sprite.position.set(cx, 12.5, cz);
    this.group.add(sprite);
    this.skyBanners.push({ sprite, expiresAt: performance.now() + 12000, baseY: 12.5 });

    // 3-wave celebratory firework barrage
    const offsets = [
      [0, 10.5, 0],
      [-7, 12.0, -4],
      [7, 12.5, -3],
      [-5, 14.0, 5],
      [6, 13.5, 4],
    ];
    offsets.forEach(([ox, oy, oz], idx) => {
      setTimeout(() => {
        if (!this.scene) return;
        this.triggerSpectacularFireworks(cx + ox, oy, cz + oz, byName);
      }, idx * 420);
    });
  }

  actionPvPSnowball() {
    const me = this.getMe();
    const aim = this.getAimTarget();

    me.av?.playEmote('interact');
    playSfx('snow_throw', 'christmas');

    const sx = me.x * TILE;
    const sy = me.h + 1.25;
    const sz = me.y * TILE;

    this.emitOp({
      k: 'mg_snowball_throw',
      fromName: me.name,
      sx,
      sy,
      sz,
      tx: aim.x,
      ty: aim.y,
      tz: aim.z,
    });
  }

  actionPvPCupid() {
    const me = this.getMe();
    const aim = this.getAimTarget();

    me.av?.playEmote('interact');
    playSfx('cupid_arrow_shoot', 'valentine');

    const sx = me.x * TILE;
    const sy = me.h + 1.25;
    const sz = me.y * TILE;

    this.emitOp({
      k: 'mg_cupid_shoot',
      fromName: me.name,
      sx,
      sy,
      sz,
      tx: aim.x,
      ty: aim.y,
      tz: aim.z,
    });
  }

  actionTetFirecracker() {
    const me = this.getMe();
    if (!me) return;
    const aim = this.getAimTarget();

    this.lastTetFirecrackerTime = performance.now();
    this.tetCooldownNotified = false;
    me.av?.playEmote('interact');
    playSfx('firecracker', 'tet');

    const sx = me.x * TILE;
    const sy = me.h + 1.25;
    const sz = me.y * TILE;

    this.emitOp({
      k: 'mg_tet_cannon',
      fromName: me.name,
      sx,
      sy,
      sz,
      tx: aim.x,
      ty: aim.y,
      tz: aim.z,
    });
  }

  actionHalloweenLantern() {
    const me = this.getMe();
    const hunt = this.vampireHunt;
    if (!me) return false;
    if (!hunt) {
      this.toast('🕯️ Giữ đèn lồng sẵn sàng. Khi vòng đỏ xuất hiện, bấm G đúng nhịp để cứu cả phòng.');
      return false;
    }

    const now = performance.now();
    if (now - this.lastHalloweenLanternTime < HALLOWEEN_LANTERN_PARRY.cooldownMs) {
      this.toast('🕯️ Đèn lồng đang hồi sáng. Né vòng đỏ hoặc chạy về khu ghế TV!');
      return false;
    }

    const elapsed = now - hunt.startTime;
    if (!isHalloweenLanternParryWindowOpen(elapsed)) {
      this.toast('⏱️ Chưa đúng nhịp! Canh vòng đỏ co lại rồi bấm G.');
      return false;
    }

    this.lastHalloweenLanternTime = now;
    this.emitOp({ k: 'mg_halloween_lantern', fromName: me.name });
    return true;
  }

  // --------------------------------------------------------------------------
  // SPAWN PROJECTILE (STRAIGHT HIGH-SPEED FPS TRAJECTORY)
  // --------------------------------------------------------------------------
  spawnProjectile(data, type) {
    const pool = this.projectilePools?.[type];
    let mesh = pool ? pool.acquire() : null;
    if (!mesh) {
      if (type === 'snowball') {
        mesh = new THREE.Mesh(this.geos.snowball, this.mats.snow);
      } else if (type === 'cupid') {
        mesh = new THREE.Group();
        const shaft = new THREE.Mesh(this.geos.arrowShaft, this.mats.pink);
        const head = new THREE.Mesh(this.geos.heartHead, this.mats.pink);
        head.position.z = 0.42;
        mesh.add(shaft, head);
      } else if (type === 'firecracker') {
        mesh = new THREE.Mesh(this.geos.firecracker, this.mats.redFirecracker);
      } else if (type === 'cocoa') {
        mesh = new THREE.Mesh(this.geos.cocoaCup, this.mats.cocoa);
      }
      if (mesh) this.group.add(mesh);
    }

    if (!mesh) return;
    mesh.visible = true;
    mesh.position.set(data.sx, data.sy, data.sz);
    mesh.lookAt(data.tx, data.ty, data.tz);

    const dx = data.tx - data.sx;
    const dy = data.ty - data.sy;
    const dz = data.tz - data.sz;
    const dist = Math.hypot(dx, dy, dz);
    const speed = type === 'cocoa' ? 24 : type === 'firecracker' ? 32 : 40;
    const duration = Math.max(0.18, dist / speed);

    this.projectiles.push({
      type,
      mesh,
      pooled: !!pool,
      data,
      startX: data.sx,
      startY: data.sy,
      startZ: data.sz,
      targetX: data.tx,
      targetY: data.ty,
      targetZ: data.tz,
      progress: 0,
      duration,
    });
  }

  // --------------------------------------------------------------------------
  // HIT RESOLUTION (PVP DAMAGE, SAFE ZONE COCOA HEAL & SHIELDING)
  // --------------------------------------------------------------------------
  checkProjectileImpact(proj) {
    const { data, type } = proj;
    const me = this.getMe();
    if (!me) return;

    const myX = me.x * TILE;
    const myY = me.h + 0.9;
    const myZ = me.y * TILE;

    // Warm Cocoa Splash Heal from Safe Zone!
    if (type === 'cocoa') {
      const cx = proj.mesh.position.x;
      const cy = Math.max(0.6, proj.mesh.position.y);
      const cz = proj.mesh.position.z;
      this.sparkPool?.burst(
        { x: cx, y: cy, z: cz },
        { count: 18, colors: [0xfde047, 0xf59e0b, 0x4ade80, 0xffffff], speedMin: 2.0, speedMax: 5.5, upBias: 2.2, maxLife: 0.65, scale: 0.9 }
      );
      const healDist = Math.hypot(cx - myX, cz - myZ);
      if (healDist < 3.0 && !this.isDead && this.hp < this.maxHp) {
        const before = this.hp;
        this.hp = Math.min(this.maxHp, this.hp + 35);
        const gained = this.hp - before;
        this.updateHpUI();
        playSfx('xmas_bell', this.theme);
        this.toast(`☕ Bạn nhận được Ca Cao Nóng từ ${data.fromName} (+${gained} HP)!`);
        if (this.floaters) this.floaters.push({ e: `☕ +${gained} HP`, who: 'me', t: Date.now() });
      }
      if (data.fromName === me.name) {
        const peers = this.getPeers();
        let healedPeer = false;
        if (peers) {
          for (const p of peers.values()) {
            if (Math.hypot(cx - p.x * TILE, cz - p.y * TILE) < 3.4) {
              healedPeer = true;
              break;
            }
          }
        }
        if (healedPeer) {
          const rw = awardActivityReward('cocoa_heal');
          this.toast(`☕ Tiếp sức đồng đội thành công! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)`);
        }
      }
      return;
    }

    const hitDist = Math.hypot(proj.mesh.position.x - myX, proj.mesh.position.z - myZ);
    const hitHeight = Math.abs(proj.mesh.position.y - myY);

    if (data.fromName !== me.name && hitDist < 0.95 && hitHeight < 1.45) {
      const inSafe = this.isInSafe(me.x, me.y) || !!me.seatSlot;

      if (inSafe) {
        // Safe Zone Shielded!
        playSfx('xmas_bell', this.theme);
        this.toast('🛡️ BỤP! VÙNG AN TOÀN ĐÃ CHẶN ĐẠN! Miễn sát thương!');
        if (this.floaters) this.floaters.push({ e: '🛡️ Miễn Sát Thương', who: 'me', t: Date.now() });
        return;
      }

      // Outside Safe Zone: TAKE PVP DAMAGE!
      if (window.adminGodMode) {
        this.toast('🛡️ BẤT TỬ ADMIN (God Mode): Miễn mọi sát thương!');
        if (this.floaters) this.floaters.push({ e: '🛡️ GOD MODE', who: 'me', t: Date.now() });
        return;
      }
      const dmg = 34;
      this.hp = Math.max(0, this.hp - dmg);
      this.updateHpUI();
      this.triggerJuice({ hitStopMs: 30, shakeIntensity: 0.16, shakeMs: 180 });
      this.sparkPool?.burst(
        { x: myX, y: myY + 0.2, z: myZ },
        {
          count: 14,
          colors: type === 'cupid' ? [0xff44aa, 0xffd1dc, 0xffffff] : [0xe0f2fe, 0x38bdf8, 0xffffff],
          speedMin: 2.5,
          speedMax: 6.5,
          upBias: 1.4,
          maxLife: 0.45,
          scale: 0.85,
        }
      );

      if (type === 'snowball') {
        playSfx('snow_hit', 'christmas');
        me.av?.playEmote('scared');
        if (this.floaters) this.floaters.push({ e: `❄️ -${dmg} HP`, who: 'me', t: Date.now() });
      } else if (type === 'cupid') {
        playSfx('cupid_arrow_hit', 'valentine');
        playSfx('valentine_harp', 'valentine');
        me.av?.playEmote('scared');
        if (this.floaters) this.floaters.push({ e: `💘 -${dmg} HP`, who: 'me', t: Date.now() });
      }

      if (this.hp <= 0 && !this.isDead) {
        this.isDead = true;
        this.triggerJuice({ hitStopMs: 45, shakeIntensity: 0.28, shakeMs: 280 });
        this.toast(`💥 BẠN ĐÃ BỊ HẠ GỤC BỞI ${data.fromName}! Đang hồi sinh sau 3s…`);
        me.av?.playEmote('scared');

        this.emitOp({
          k: 'mg_pvp_ko',
          killer: data.fromName,
          victim: me.name,
        });

        setTimeout(() => {
          this.hp = 100;
          this.isDead = false;
          me.h = 0;
          me.vy = 0;
          this.updateHpUI();
          this.toast('✨ Bạn đã hồi sinh đầy 100% máu tại sảnh an toàn!');
        }, 3000);
      }
    }

    // Spectacular Tet Fireworks Burst on detonation
    if (type === 'firecracker') {
      this.triggerSpectacularFireworks(proj.mesh.position.x, proj.mesh.position.y, proj.mesh.position.z, data.fromName);
    }
  }

  // --------------------------------------------------------------------------
  // TET: SPECTACULAR MULTI-STAGE FIREWORKS ENGINE & DRAGON HIT
  // --------------------------------------------------------------------------
  triggerSpectacularFireworks(x, y, z, byName) {
    playSfx('firework_rocket', 'tet');
    playSfx('firecracker', 'tet');

    const me = this.getMe();
    if (me) {
      const dist = Math.hypot(x - me.x * TILE, z - me.y * TILE);
      if (dist < 18) {
        this.triggerJuice({ shakeIntensity: Math.max(0.05, 0.14 * (1 - dist / 18)), shakeMs: 170 });
      }
    }

    // Dynamic Flash Light illuminates map for 0.4s
    const flash = new THREE.PointLight(0xffd700, 4.5, 26);
    flash.position.set(x, y, z);
    this.group.add(flash);
    setTimeout(() => this.group.remove(flash), 400);

    // 32 sparkling star particles via zero-GC InstancedSparkPool
    this.sparkPool?.burst(
      { x, y, z },
      {
        count: 32,
        colors: [0xffdd44, 0xff2222, 0x22ee66, 0xff44aa],
        speedMin: 4.5,
        speedMax: 11.0,
        upBias: 2.0,
        maxLife: 1.0,
        scale: 1.0,
        gravity: -9.8,
      }
    );

    // Check hit against Golden Dragon
    if (this.dragon?.group) {
      const dDist = this.dragon.group.position.distanceTo(new THREE.Vector3(x, y, z));
      if (dDist < 5.2) {
        // DRAGON AWAKENING BLESSING!
        this.dragon.glowUntil = performance.now() + 1500;
        playSfx('firework_rocket', 'tet');
        this.toast(`🐲 ${byName} ĐÃ BẮN TRÚNG KIM LONG HOÀNG KIM! KÍCH HOẠT ĐẠI CÁT ĐẠI LỢI! 🎉`);
        if (this.floaters) this.floaters.push({ e: '🐲 KIM LONG PHÁT TÀI!', who: 'me', t: Date.now() });

        const s = this.scores.get(byName) || { name: byName, score: 0 };
        s.score += 200;
        this.scores.set(byName, s);
        this.updateScoreboardUI('🧧 PHÁO HOA THẦN LONG', 'Điểm Cát Tường');
      }
    }
  }

  // --------------------------------------------------------------------------
  // TET: ARTICULATED CRYSTAL GEM DRAGON (MATCHING CRYSTAL DRAGON PHOTO)
  // --------------------------------------------------------------------------
  setDragonSkin(skinKey) {
    if (!DRAGON_SKINS[skinKey]) return;
    this.currentDragonSkin = skinKey;
    localStorage.setItem('gh_dragon_active_skin', skinKey);
    if (this.theme === 'tet') {
      this.spawnGoldenDragon(skinKey);
    }
  }

  getUnlockedDragonSkins() {
    return this.unlockedDragonSkins;
  }

  spawnGoldenDragon(skinKey = null) {
    if (this.dragon?.group) {
      if (this.dragonInstance?.dispose) {
        this.dragonInstance.dispose();
      } else {
        this.group.remove(this.dragon.group);
      }
      this.dragon = null;
      this.dragonInstance = null;
    }

    const key = skinKey || this.currentDragonSkin || 'gold';
    const skin = DRAGON_SKINS[key] || DRAGON_SKINS.gold;

    // Use the realistic procedural oriental dragon model from dragon.js
    const dragonSkinColors = {
      gold: { top: 0xca8a04, side: 0xfacc15, belly: 0xfef08a, skin: 0xfacc15, mane: 0xffffff, fin: 0xdc2626 },
      jade: { top: 0x047857, side: 0x10b981, belly: 0xa7f3d0, skin: 0x10b981, mane: 0xfde047, fin: 0xfacc15 },
      ice: { top: 0x0891b2, side: 0x06b6d4, belly: 0xcffafe, skin: 0x22d3ee, mane: 0xffffff, fin: 0x67e8f9 },
      amethyst: { top: 0x6b21a8, side: 0x9333ea, belly: 0xf3e8ff, skin: 0xa855f7, mane: 0xf43f5e, fin: 0xc084fc },
      ruby: { top: 0xb91c1c, side: 0xef4444, belly: 0xfee2e2, skin: 0xef4444, mane: 0xfacc15, fin: 0xf97316 },
      sapphire: { top: 0x1e40af, side: 0x2563eb, belly: 0xdbeafe, skin: 0x3b82f6, mane: 0x38bdf8, fin: 0x60a5fa },
    };

    const inst = createDragon({
      quality: 'high',
      castShadow: true,
      pearlLight: true,
      colors: dragonSkinColors[key] || dragonSkinColors.gold,
    });

    this.dragonInstance = inst;
    this.dragonGroup = inst.group;
    this.group.add(this.dragonGroup);

    this.dragon = {
      group: this.dragonGroup,
      head: inst.head,
      mountPoint: inst.mountPoint,
      passengerMountPoint: inst.passengerMountPoint,
      pearl: inst.pearl,
      skinKey: skin.id,
      update: inst.update,
    };
  }

  // --------------------------------------------------------------------------
  // DRAGON MOUNT & 2-PLAYER CO-OP FLIGHT CONTROLS (30S FLIGHT MODE)
  // --------------------------------------------------------------------------
  startDragonRide(questStage = 0) {
    if (!this.dragon?.group) {
      this.spawnGoldenDragon();
    }
    const me = this.getMe();
    if (!me) return;

    this.isRidingDragon = true;
    this.isDragonPassenger = false;
    this.dragonDriverName = me.name;
    this.dragonFlightTimer = 30.0;
    this.dragonSpeed = 18.0;
    this.dragonYaw = this.camera?.rotation?.y || 0;
    this.dragonPitch = 0;
    this.dragonRoll = 0;
    this.dragonVelocity.set(0, 0, 0);

    // Position dragon right at player's location
    this.dragon.group.position.set(me.x * TILE, 3.8, me.y * TILE);

    // Show Flight HUD
    const hud = document.getElementById('dragonFlightHud');
    if (hud) {
      hud.classList.remove('hidden');
      const timeTxt = hud.querySelector('#dragonFlightTimeText');
      if (timeTxt) timeTxt.textContent = '30s';
      const questProg = hud.querySelector('#dragonFlightQuestProgress');
      if (questProg) questProg.textContent = '🧧 Bấm [G] khi đang bay để rải Lì Xì Vàng xuống quảng trường!';
    }

    if (questStage > 0) {
      this.startFlightQuest(questStage);
    } else {
      this.clearFlightRings();
      this.activeQuest = null;
    }

    playSfx('tet_lixi', 'tet');
    this.toast('🐉 BẠN ĐÃ CƯỠI LÊN RỒNG THẦN! W/A/S/D/Space để bay · Bấm [G] rải Lì Xì Vàng!');
    this.emitOp?.({ k: 'dragon_mount', riding: true, fromName: me.name, skin: this.currentDragonSkin, questStage });
  }

  joinCoopDragonRide() {
    if (this.theme !== 'tet' || this.isRidingDragon) return false;
    if (!this.dragon?.group) this.spawnGoldenDragon();
    const me = this.getMe();
    if (!me) return false;
    this.isDragonPassenger = true;
    this.dragonFlightTimer = 25.0;
    const hud = document.getElementById('dragonFlightHud');
    if (hud) {
      hud.classList.remove('hidden');
      const questProg = hud.querySelector('#dragonFlightQuestProgress');
      if (questProg) questProg.textContent = `🐉 Đang cưỡi đôi cùng ${this.dragonDriverName || 'Rồng Thần'}!`;
    }
    const rw = awardActivityReward('dragon_coop_ride');
    playSfx('tet_lixi', 'tet');
    this.toast(`🐉 Bạn đã nhảy lên ghế sau cưỡi Rồng Thần cùng bạn bè! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)`);
    this.emitOp?.({ k: 'mg_dragon_coop_join', fromName: me.name });
    return true;
  }

  leaveCoopDragonRide() {
    if (!this.isDragonPassenger) return;
    this.isDragonPassenger = false;
    const hud = document.getElementById('dragonFlightHud');
    if (hud) hud.classList.add('hidden');
    const me = this.getMe();
    const pb = this.mapConfig?.playableBounds || { minX: 2.0, maxX: 28.0, minY: 2.0, maxY: 20.0 };
    if (me && this.dragon?.group) {
      me.x = Math.max(pb.minX, Math.min(pb.maxX, this.dragon.group.position.x / TILE));
      me.y = Math.max(pb.minY, Math.min(pb.maxY, this.dragon.group.position.z / TILE));
      me.h = 0;
      if (me.av?.root) me.av.root.position.set(me.x * TILE, 0, me.y * TILE);
    }
    this.emitOp?.({ k: 'mg_dragon_coop_leave', fromName: me?.name || '' });
    this.toast('🐉 Bạn đã rời lưng Rồng Thần an toàn!');
  }

  stopDragonRide() {
    if (this.isDragonPassenger) {
      this.leaveCoopDragonRide();
      return;
    }
    if (!this.isRidingDragon) return;
    this.isRidingDragon = false;
    this.dragonDriverName = null;
    this.dragonFlightTimer = 0;

    const hud = document.getElementById('dragonFlightHud');
    if (hud) hud.classList.add('hidden');

    if (this.activeQuest && this.ringsCollected < this.activeQuest.ringCount) {
      this.toast('⏳ Thử thách bay đã hết thời gian! Hãy thử lại ở Đài Triệu Hồi Rồng nhé!');
      this.clearFlightRings();
      this.activeQuest = null;
    }

    const me = this.getMe();
    const pb = this.mapConfig?.playableBounds || { minX: 2.0, maxX: 28.0, minY: 2.0, maxY: 20.0 };
    if (me && this.dragon?.group) {
      me.x = Math.max(pb.minX, Math.min(pb.maxX, this.dragon.group.position.x / TILE));
      me.y = Math.max(pb.minY, Math.min(pb.maxY, this.dragon.group.position.z / TILE));
      me.h = 0;
      if (me.av?.root) {
        me.av.root.position.set(me.x * TILE, 0, me.y * TILE);
      }
    }

    this.toast('🎉 Chuyến bay kết thúc! Rồng Thần đã đưa bạn hạ cánh an toàn.');
    this.emitOp?.({ k: 'dragon_mount', riding: false, fromName: me?.name || '' });
  }

  isRiding() {
    return this.isRidingDragon || this.isDragonPassenger;
  }

  // --------------------------------------------------------------------------
  // AERIAL RING FLIGHT QUEST SYSTEM (TIMED RACE + UNLOCK DRAGON SKINS)
  // --------------------------------------------------------------------------
  startFlightQuest(stageIndex) {
    const quest = FLIGHT_QUESTS[stageIndex - 1] || FLIGHT_QUESTS[0];
    this.activeQuest = quest;
    this.questStartMs = performance.now();
    this.ringsCollected = 0;
    this.spawnQuestRings(quest);

    const hud = document.getElementById('dragonFlightHud');
    if (hud) {
      const questProg = hud.querySelector('#dragonFlightQuestProgress');
      if (questProg) {
        questProg.textContent = `🏁 Đua vòng: 0 / ${quest.ringCount} · Mở khóa: ${DRAGON_SKINS[quest.targetSkin]?.name}`;
      }
    }
    this.toast(`🏁 BẮT ĐẦU ĐƯỜNG ĐUA: ${quest.title}! Bay xuyên ${quest.ringCount} vòng nhanh nhất để lập kỷ lục phòng!`);
  }

  spawnQuestRings(quest) {
    this.clearFlightRings();

    const targetSkin = DRAGON_SKINS[quest.targetSkin] || DRAGON_SKINS.jade;
    const ringColor = targetSkin.accent || '#facc15';

    const waypoints = [
      { x: 14.5 * TILE, y: 12.0, z: 16.5 * TILE },
      { x: 19.5 * TILE, y: 16.5, z: 14.5 * TILE },
      { x: 22.5 * TILE, y: 20.0, z: 11.5 * TILE },
      { x: 18.5 * TILE, y: 25.0, z: 6.5 * TILE },
      { x: 14.5 * TILE, y: 22.0, z: 4.5 * TILE },
      { x: 9.5 * TILE, y: 18.0, z: 7.0 * TILE },
      { x: 6.5 * TILE, y: 14.5, z: 11.5 * TILE },
      { x: 6.5 * TILE, y: 11.5, z: 16.5 * TILE },
      { x: 10.5 * TILE, y: 16.0, z: 19.5 * TILE },
      { x: 14.5 * TILE, y: 28.0, z: 17.5 * TILE },
      { x: 20.5 * TILE, y: 24.0, z: 12.5 * TILE },
      { x: 16.5 * TILE, y: 30.0, z: 8.5 * TILE },
      { x: 11.5 * TILE, y: 21.0, z: 12.5 * TILE },
      { x: 14.5 * TILE, y: 15.0, z: 11.5 * TILE },
      { x: 18.5 * TILE, y: 19.0, z: 15.5 * TILE },
    ];

    for (let i = 0; i < quest.ringCount; i++) {
      const wp = waypoints[i % waypoints.length];
      const ring = buildAerialRing(ringColor, 3.4);
      ring.position.set(wp.x, wp.y, wp.z);
      ring.userData.collected = false;
      ring.userData.radius = 3.4;
      this.group.add(ring);
      this.flightRings.push(ring);
    }
  }

  clearFlightRings() {
    for (const r of this.flightRings) {
      if (!r) continue;
      this.group.remove(r);
      r.traverse((child) => {
        if (child.isMesh) {
          if (child.geometry && !child.geometry.userData?.shared) child.geometry.dispose();
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (m && !m.userData?.shared) m.dispose();
          }
        }
      });
    }
    this.flightRings = [];
  }

  completeFlightQuest() {
    if (!this.activeQuest) return;
    const quest = this.activeQuest;
    const targetSkin = quest.targetSkin;
    const skinInfo = DRAGON_SKINS[targetSkin];
    const timeSec = Math.max(0.5, Math.round(((performance.now() - (this.questStartMs || performance.now())) / 1000) * 10) / 10);

    if (!this.unlockedDragonSkins.includes(targetSkin)) {
      this.unlockedDragonSkins.push(targetSkin);
      localStorage.setItem('gh_unlocked_dragon_skins', JSON.stringify(this.unlockedDragonSkins));
    }
    this.setDragonSkin(targetSkin);

    const rw = awardActivityReward('dragon_race_finish');
    const me = this.getMe();
    this.emitOp?.({
      k: 'mg_dragon_race_finish',
      fromName: me?.name || 'Người chơi',
      stage: quest.stage,
      timeSec,
    });

    playSfx('plinko_win', 'casino');
    this.toast(`🏆 HOÀN THÀNH ĐƯỜNG ĐUA TRONG ${timeSec}s! Mở khóa ${skinInfo?.name} (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)!`);

    const hud = document.getElementById('dragonFlightHud');
    if (hud) {
      const questProg = hud.querySelector('#dragonFlightQuestProgress');
      if (questProg) questProg.textContent = `🏁 Kỷ lục: ${timeSec}s · Mở khóa: ${skinInfo?.name}!`;
    }

    this.clearFlightRings();
    this.activeQuest = null;
  }

  // --------------------------------------------------------------------------
  // HALLOWEEN: WEB WORKER A* VAMPIRE STALKER & CONFIG-DRIVEN SANCTUARY ESCAPE
  // --------------------------------------------------------------------------
  updateVampireAI(now, dt) {
    if (this.theme !== 'halloween') {
      setVampireTension(0);
      return;
    }

    const me = this.getMe();
    if (!me) {
      setVampireTension(0);
      return;
    }

    this.ensureVampireStalker();
    const inSafeNow = this.isInSafe(me.x, me.y) || !!me.seatSlot;

    // 1. Move visible 3D Vampire Stalker using Web Worker A* pathfinding around walls & Safe Zone
    if (this.vampireMesh) {
      const pc = this.mapConfig?.patrolCenter || { x: 14.5, y: 13.0 };
      const goalTileX = inSafeNow ? pc.x : me.x;
      const goalTileY = inSafeNow ? Math.max(10, pc.y) : me.y;

      if (!this.vampirePathInFlight && now - this.lastVampirePathAt > 1350 && this.currentMap?.rows) {
        this.lastVampirePathAt = now;
        this.vampirePathInFlight = true;
        const startTile = {
          x: Math.round(this.vampirePos.x / TILE),
          y: Math.round(this.vampirePos.z / TILE),
        };
        getSimWorker()
          .computeVampirePath({
            rows: this.currentMap.rows,
            start: startTile,
            goal: { x: Math.round(goalTileX), y: Math.round(goalTileY) },
            safeZone: this.mapConfig.safeZone,
          })
          .then((res) => {
            if (Array.isArray(res?.path) && res.path.length > 1) {
              this.vampirePath = res.path;
              this.vampirePathIndex = 1;
            }
          })
          .catch(() => {})
          .finally(() => {
            this.vampirePathInFlight = false;
          });
      }

      const speed = this.vampireHunt ? 6.2 : inSafeNow ? 3.2 : 4.4;
      let targetWX = goalTileX * TILE;
      let targetWZ = goalTileY * TILE;
      if (this.vampirePath.length > this.vampirePathIndex) {
        const wp = this.vampirePath[this.vampirePathIndex];
        targetWX = wp.x * TILE;
        targetWZ = wp.y * TILE;
        if (Math.hypot(targetWX - this.vampirePos.x, targetWZ - this.vampirePos.z) < 0.7) {
          this.vampirePathIndex++;
        }
      }
      const dx = targetWX - this.vampirePos.x;
      const dz = targetWZ - this.vampirePos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.25) {
        const step = Math.min(dist, speed * dt);
        this.vampirePos.x += (dx / dist) * step;
        this.vampirePos.z += (dz / dist) * step;
        this.vampireMesh.rotation.y = Math.atan2(dx, dz);
      }
      this.vampireMesh.position.set(
        this.vampirePos.x,
        0.12 + Math.sin(now * 0.005) * 0.16,
        this.vampirePos.z
      );
    }

    // 2. Check if player enters Safe Zone while being hunted -> INSTANT SANCTUARY ESCAPE!
    if (this.vampireHunt) {
      if (inSafeNow) {
        if (this.vampireHunt.circleMesh) this.group.remove(this.vampireHunt.circleMesh);
        this.vampireHunt = null;
        setVampireTension(0);
        playSfx('xmas_bell', 'halloween');
        const rw = awardActivityReward('vampire_escape');
        this.toast(`🛡️ KỊP TRÚ ẨN VÀO VÙNG AN TOÀN! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)`);
        if (this.floaters) this.floaters.push({ e: '🛡️ Trú Ẩn An Toàn!', who: 'me', t: Date.now() });
        return;
      }
    }

    // 3. Schedule next hunt
    if (!this.vampireHunt && now > this.nextVampireCheck) {
      this.nextVampireCheck = now + 16000 + Math.random() * 7000;

      if (!inSafeNow) {
        const circleMesh = new THREE.Mesh(this.geos.circleRing, this.mats.redRing);
        circleMesh.position.set(me.x * TILE, 0.08, me.y * TILE);
        this.group.add(circleMesh);

        playSfx('spooky_laugh', 'halloween');
        playSfx('ghost_boo', 'halloween');
        this.toast('⚠️ NGUY HIỂM! BÁ TƯỚC MA CÀ RỒNG ĐANG VỒ BẠN! Bấm [G] đúng nhịp hoặc chạy về khu TV! ⚠️');

        this.vampireHunt = {
          worldX: me.x * TILE,
          worldZ: me.y * TILE,
          startTime: now,
          warnDuration: 3200,
          circleMesh,
        };
      }
    }

    // 4. Active Hunt warning & strike + Adaptive Heartbeat Bass tension
    if (this.vampireHunt) {
      const vh = this.vampireHunt;
      const elapsed = now - vh.startTime;
      const progress = Math.max(0, Math.min(1, elapsed / Math.max(1, vh.warnDuration)));
      setVampireTension(0.42 + progress * 0.58);

      if (vh.circleMesh) {
        const pulse = 1.0 + Math.sin(now * 0.015) * 0.18;
        vh.circleMesh.scale.set(pulse, pulse, pulse);
      }

      if (elapsed >= vh.warnDuration) {
        if (vh.circleMesh) this.group.remove(vh.circleMesh);

        const currentDist = Math.hypot(me.x * TILE - vh.worldX, me.y * TILE - vh.worldZ);
        const inSafe = this.isInSafe(me.x, me.y) || !!me.seatSlot;

        if (currentDist < 2.5 && !inSafe && !window.adminGodMode) {
          this.executeVampireJumpscare();
        } else {
          const rw = awardActivityReward('vampire_escape');
          this.toast(`💨 THOÁT HIỂM NGOẠN MỤC! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)`);
        }

        this.vampireHunt = null;
        setVampireTension(0);
      }
    } else if (!inSafeNow && !this.isBeingJumpscared) {
      const vampDist = Math.hypot(me.x * TILE - this.vampirePos.x, me.y * TILE - this.vampirePos.z);
      const proxTension = vampDist < 14 ? (1 - vampDist / 14) * 0.5 : 0;
      const timeToHunt = this.nextVampireCheck - now;
      const timerTension = timeToHunt > 0 && timeToHunt < 5000 ? 0.12 + (1 - timeToHunt / 5000) * 0.22 : 0;
      setVampireTension(Math.max(proxTension, timerTension));
    } else {
      setVampireTension(0);
    }
  }

  executeVampireJumpscare() {
    const me = this.getMe();
    if (!me || this.isBeingJumpscared) return;

    this.isBeingJumpscared = true;
    this.triggerJuice({ hitStopMs: 40, shakeIntensity: 0.34, shakeMs: 420 });
    playSfx('spooky_laugh', 'halloween');
    playSfx('ghost_boo', 'halloween');

    // Lift player into dark sky
    me.h = 5.2;
    me.vy = 0;
    me.av?.playEmote('scared');

    const scareOverlay = document.getElementById('jumpscareOverlay');
    if (scareOverlay) scareOverlay.classList.remove('hidden');

    setTimeout(() => {
      if (scareOverlay) scareOverlay.classList.add('hidden');
      this.isBeingJumpscared = false;

      // Drop player safely to ground clamped inside config-driven map bounds (preserves 36x24 eastern wing!)
      const pb = this.mapConfig?.playableBounds || { minX: 2.0, maxX: 34.0, minY: 2.0, maxY: 22.0 };
      me.h = 0;
      me.vy = 0;
      me.x = Math.max(pb.minX, Math.min(pb.maxX, me.x));
      me.y = Math.max(pb.minY, Math.min(pb.maxY, me.y));
      this.toast('😱 Bạn vừa được thả xuống đất an toàn sau cơn ác mộng!');
    }, 1800);
  }

  updateWorldDrops(dt, now, me) {
    // Periodic Gift Rain spawns during Lv5 Tree buff or Chaos Hour
    if (this.giftRainActive && now >= this.nextGiftRainAt && this.worldDrops.length < 5) {
      this.nextGiftRainAt = now + 6800;
      const pb = this.mapConfig?.playableBounds || { minX: 3.0, maxX: 26.0, minY: 4.0, maxY: 19.0 };
      const tx = pb.minX + 2 + Math.random() * Math.max(4, pb.maxX - pb.minX - 4);
      const ty = pb.minY + 4 + Math.random() * Math.max(4, pb.maxY - pb.minY - 5);
      const dropId = `gift_${Math.floor(now)}_${Math.floor(Math.random() * 999)}`;
      this.spawnWorldDrop({ id: dropId, kind: 'gift', wx: tx * TILE, wy: 11.5, wz: ty * TILE, fromName: 'Cây Thông Lễ Hội' });
    }

    for (let i = this.worldDrops.length - 1; i >= 0; i--) {
      const d = this.worldDrops[i];
      if (now - d.bornAt > d.ttlMs) {
        if (d.mesh) this.group.remove(d.mesh);
        this.worldDrops.splice(i, 1);
        continue;
      }
      if (d.y > 0.55) {
        d.vy = Math.min(6.5, d.vy + 7.5 * dt);
        d.y = Math.max(0.55, d.y - d.vy * dt);
      }
      const bob = d.y <= 0.56 ? Math.sin(now * 0.005 + i) * 0.14 : 0;
      d.mesh.position.set(d.wx, d.y + bob, d.wz);
      d.mesh.rotation.y += dt * 1.9;

      // Ground player walks over to collect!
      if (me && !this.isRiding() && d.y <= 1.2) {
        const dist = Math.hypot(me.x * TILE - d.wx, me.y * TILE - d.wz);
        if (dist < 1.85) {
          this.group.remove(d.mesh);
          this.worldDrops.splice(i, 1);
          const rewardKey = d.kind === 'lixi' ? 'dragon_lixi_collect' : 'gift_rain_collect';
          const rw = awardActivityReward(rewardKey);
          this.sparkPool?.burst(
            { x: d.wx, y: 0.9, z: d.wz },
            { count: 20, colors: [0xfacc15, 0xf97316, 0x4ade80, 0xffffff], speedMin: 2.5, speedMax: 6.5, upBias: 2.5, maxLife: 0.6, scale: 0.9 }
          );
          playSfx(d.kind === 'lixi' ? 'tet_lixi' : 'xmas_bell', this.theme);
          this.toast(
            d.kind === 'lixi'
              ? `🧧 Nhặt được Lì Xì Vàng từ ${d.fromName || 'Rồng Thần'}! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)`
              : `🎁 Nhặt được Hộp Quà Mưa Quà Tặng! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)`
          );
          if (this.floaters) this.floaters.push({ e: d.kind === 'lixi' ? `🧧 +${rw.chipsAdded} Xu` : `🎁 +${rw.tokensAdded} Token`, who: 'me', t: Date.now() });
          this.emitOp?.({ k: 'mg_drop_collect', id: d.id, by: me.name });
        }
      }
    }

    // Update Named Sky Firework Banners
    for (let i = this.skyBanners.length - 1; i >= 0; i--) {
      const b = this.skyBanners[i];
      if (now >= b.expiresAt) {
        if (b.sprite) {
          b.sprite.material?.map?.dispose?.();
          b.sprite.material?.dispose?.();
          this.group.remove(b.sprite);
        }
        this.skyBanners.splice(i, 1);
      } else if (b.sprite) {
        b.sprite.position.y = b.baseY + Math.sin(now * 0.0025 + i) * 0.45;
      }
    }
  }

  // --------------------------------------------------------------------------
  // FRAME UPDATE LOOP (PROJECTILES, PARTICLES, DROPS, DRAGON)
  // --------------------------------------------------------------------------
  update(dt, playerYaw = null) {
    const now = performance.now();
    const me = this.getMe();
    if (playerYaw !== null) this.playerYaw = playerYaw;

    // 1. Config-Driven Safe Zone Detection
    if (me) {
      const inSafe = this.isInSafe(me.x, me.y) || !!me.seatSlot;
      if (inSafe !== this.lastInSafe) {
        this.lastInSafe = inSafe;
        if (!this.badgeEl) this.badgeEl = document.getElementById('safeZoneBadge');
        if (this.badgeEl) this.badgeEl.classList.toggle('hidden', !inSafe);
        if (!this.speechLayerEl) this.speechLayerEl = document.getElementById('speechLayer');
        if (this.speechLayerEl) this.speechLayerEl.classList.toggle('safe-hidden', inSafe);
      }
    }

    // 2. Halloween Vampire AI (A* Stalker + Hunt)
    this.updateVampireAI(now, dt);

    // 2b. Community World Drops (Gift Rain & Dragon Golden Lixi) + Named Sky Banners
    this.updateWorldDrops(dt, now, me);

    // 3. Update Flying Projectiles (Straight High-Speed Trajectory, zero-GC pooled)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;

      if (p.progress >= 1.0) {
        this.checkProjectileImpact(p);
        if (p.mesh) {
          const pool = p.pooled ? this.projectilePools?.[p.type] : null;
          if (pool) pool.release(p.mesh);
          else this.group.remove(p.mesh);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      const t = p.progress;
      const curX = p.startX + (p.targetX - p.startX) * t;
      const arc = p.type === 'cocoa' ? Math.sin(t * Math.PI) * 2.1 : 0;
      const curY = p.startY + (p.targetY - p.startY) * t + arc;
      const curZ = p.startZ + (p.targetZ - p.startZ) * t;

      if (p.mesh) {
        p.mesh.position.set(curX, curY, curZ);
        if (p.type === 'snowball' || p.type === 'cocoa') {
          p.mesh.rotation.x += dt * 9;
        } else if (p.type === 'cupid') {
          p.mesh.lookAt(p.targetX, p.targetY, p.targetZ);
        } else if (p.type === 'firecracker') {
          p.mesh.rotation.x += dt * 12;
        }
      }

      // Continuous swept hit check against local player
      if (me && p.type !== 'cocoa' && p.data.fromName !== me.name) {
        const hitDist = Math.hypot(curX - me.x * TILE, curZ - me.y * TILE);
        if (hitDist < 0.85 && Math.abs(curY - (me.h + 0.9)) < 1.1) {
          this.checkProjectileImpact(p);
          if (p.mesh) {
            const pool = p.pooled ? this.projectilePools?.[p.type] : null;
            if (pool) pool.release(p.mesh);
            else this.group.remove(p.mesh);
          }
          this.projectiles.splice(i, 1);
        }
      }
    }

    // 4. Update Pooled Firework & Impact Particles
    this.sparkPool?.update(dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        if (pt.mesh) this.group.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.vy -= 5.0 * dt;

      const scale = (1 - pt.life / pt.maxLife) * 1.4;
      pt.mesh.scale.set(scale, scale, scale);
    }

    // 5. Update Crystal Dragon (Patrol OR Player-Controlled Flight OR Co-op Passenger)
    if (this.dragon?.group) {
      const air = this.mapConfig?.dragonAirspace || { minX: 3.5, maxX: 26.5, minY: 3.5, maxY: 20.5, minH: 3.2, maxH: 46.0 };
      if (this.isRidingDragon) {
        this.dragonFlightTimer -= dt;
        const hud = document.getElementById('dragonFlightHud');
        if (hud) {
          const timeTxt = hud.querySelector('#dragonFlightTimeText');
          if (timeTxt) timeTxt.textContent = `${Math.max(0, Math.ceil(this.dragonFlightTimer))}s`;
        }

        if (this.dragonFlightTimer <= 0) {
          this.stopDragonRide();
          return;
        }

        const keys = this.dragonKeys;
        const curYaw = this.playerYaw !== undefined && this.playerYaw !== null ? this.playerYaw : (this.camera?.rotation?.y || 0);

        let fwd = (keys.forward ? 1 : 0) - (keys.backward ? 1 : 0);
        let str = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        const isMoving = fwd !== 0 || str !== 0;

        let vy = 0;
        if (keys.up) vy = 11.0;
        else if (keys.down) vy = -11.0;

        const curPos = this.dragon.group.position;

        if (isMoving) {
          let dx = -Math.sin(curYaw) * fwd + Math.cos(curYaw) * str;
          let dz = -Math.cos(curYaw) * fwd - Math.sin(curYaw) * str;
          const len = Math.hypot(dx, dz);
          dx /= len;
          dz /= len;

          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - this.dragonYaw;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;
          this.dragonYaw += diff * Math.min(1, dt * 10);

          const moveSpeed = keys.forward ? 20.0 : 14.0;
          curPos.x += dx * moveSpeed * dt;
          curPos.z += dz * moveSpeed * dt;

          this.dragonPitch = THREE.MathUtils.lerp(this.dragonPitch, keys.forward ? 0.15 : -0.15, dt * 6);
          this.dragonRoll = THREE.MathUtils.lerp(this.dragonRoll, -str * 0.35, dt * 6);
        } else {
          this.dragonPitch = THREE.MathUtils.lerp(this.dragonPitch, 0, dt * 5);
          this.dragonRoll = THREE.MathUtils.lerp(this.dragonRoll, 0, dt * 5);
          curPos.y += Math.sin(now * 0.003) * 0.012;
        }

        curPos.y += vy * dt;

        // Config-driven airspace boundaries clamp
        curPos.y = Math.max(air.minH, Math.min(air.maxH, curPos.y));
        curPos.x = Math.max(air.minX * TILE, Math.min(air.maxX * TILE, curPos.x));
        curPos.z = Math.max(air.minY * TILE, Math.min(air.maxY * TILE, curPos.z));

        this.dragon.group.rotation.y = this.dragonYaw;
        this.dragon.head.rotation.x = this.dragonPitch;
        this.dragon.head.rotation.z = this.dragonRoll;

        if (this.dragon.update) {
          const moveSpeedParam = isMoving ? (keys.forward ? 1.4 : 1.0) : 0.0;
          this.dragon.update(dt, moveSpeedParam);
        }

        if (me?.av?.root && this.dragon.mountPoint) {
          const mountWorld = this.dragon.mountPoint.getWorldPosition(new THREE.Vector3());
          me.av.root.position.copy(mountWorld);
          me.av.root.rotation.y = this.dragonYaw;
          me.r = this.dragonYaw;
          me.x = mountWorld.x / TILE;
          me.y = mountWorld.z / TILE;
          me.h = mountWorld.y;
          me.loco = 'sit';
        }

        // Check aerial ring collection
        if (this.activeQuest && this.flightRings.length > 0) {
          const headPos = this.dragon.head.getWorldPosition(new THREE.Vector3());
          for (const ring of this.flightRings) {
            if (!ring.userData.collected) {
              const d = headPos.distanceTo(ring.position);
              if (d < ring.userData.radius + 1.4) {
                ring.userData.collected = true;
                ring.visible = false;
                this.ringsCollected++;
                awardActivityReward('dragon_ring');
                playSfx('plinko_win', 'casino');
                const elapsedRace = ((performance.now() - (this.questStartMs || performance.now())) / 1000).toFixed(1);
                this.toast(`🎯 Vòng bay (${this.ringsCollected}/${this.activeQuest.ringCount}) · ${elapsedRace}s!`);
                const progEl = document.getElementById('dragonFlightQuestProgress');
                if (progEl) {
                  progEl.textContent = `🏁 ${this.ringsCollected}/${this.activeQuest.ringCount} vòng (${elapsedRace}s) · ${DRAGON_SKINS[this.activeQuest.targetSkin]?.name}`;
                }
                if (this.ringsCollected >= this.activeQuest.ringCount) {
                  this.completeFlightQuest();
                }
              }
            }
          }
        }
      } else {
        // Autonomous figure-8 sky patrol (also carries co-op passenger if mounted!)
        const pc = this.mapConfig?.patrolCenter || { x: 14.5, y: 11.5 };
        const angle = now * 0.00045;
        const tx = (pc.x + Math.sin(angle) * 8.5) * TILE;
        const tz = (pc.y + Math.cos(angle * 2) * 5.5) * TILE;
        const ty = 9.5 + Math.sin(angle * 3) * 2.2;

        const curPos = this.dragon.group.position;
        curPos.x += (tx - curPos.x) * Math.min(1, dt * 2.5);
        curPos.y += (ty - curPos.y) * Math.min(1, dt * 2.5);
        curPos.z += (tz - curPos.z) * Math.min(1, dt * 2.5);

        const dx = tx - curPos.x;
        const dz = tz - curPos.z;
        if (dx * dx + dz * dz > 0.001) {
          this.dragon.group.rotation.y = Math.atan2(dx, dz);
        }

        if (this.dragon.update) {
          this.dragon.update(dt, 0.85);
        }

        if (this.isDragonPassenger && me?.av?.root) {
          this.dragonFlightTimer -= dt;
          const timeTxt = document.getElementById('dragonFlightTimeText');
          if (timeTxt) timeTxt.textContent = `${Math.max(0, Math.ceil(this.dragonFlightTimer))}s`;
          if (this.dragonFlightTimer <= 0) {
            this.leaveCoopDragonRide();
          } else {
            const seatObj = this.dragon.passengerMountPoint || this.dragon.mountPoint;
            const seatWorld = seatObj.getWorldPosition(new THREE.Vector3());
            me.av.root.position.copy(seatWorld);
            me.av.root.rotation.y = this.dragon.group.rotation.y;
            me.r = this.dragon.group.rotation.y;
            me.x = seatWorld.x / TILE;
            me.y = seatWorld.z / TILE;
            me.h = seatWorld.y;
            me.loco = 'sit';
          }
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // HANDLE NETWORK OPS FROM PEERS
  // --------------------------------------------------------------------------
  handleNetworkOp(op) {
    switch (op.k) {
      case 'mg_halloween_lantern': {
        const me = this.getMe();
        const playerName = String(op.fromName || 'Người chơi').replace(/[<>\u0000-\u001f]/g, '').slice(0, 24) || 'Người chơi';
        if (this.vampireHunt?.circleMesh) this.group.remove(this.vampireHunt.circleMesh);
        this.vampireHunt = null;
        setVampireTension(0);
        this.nextVampireCheck = Math.max(this.nextVampireCheck, performance.now() + HALLOWEEN_LANTERN_PARRY.roomGraceMs);
        this.triggerJuice({ hitStopMs: 35, shakeIntensity: 0.14, shakeMs: 210 });
        if (me) {
          this.sparkPool?.burst(
            { x: me.x * TILE, y: (me.h || 0) + 1.4, z: me.y * TILE },
            { count: 24, colors: [0xfde047, 0xf97316, 0xffffff], speedMin: 3, speedMax: 8, upBias: 2.2, maxLife: 0.65, scale: 1.0 }
          );
        }

        const score = this.scores.get(playerName) || { name: playerName, score: 0 };
        score.score += 1;
        this.scores.set(playerName, score);
        this.updateScoreboardUI('🕯️ ĐÈN LỒNG CỨU NGUY', 'Cứu cả phòng');
        playSfx('xmas_bell', 'halloween');
        if (playerName === me?.name) {
          const rw = awardActivityReward('lantern_parry');
          this.toast(`🕯️ Bạn đã ngắt cú vồ cứu cả phòng! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu)`);
          if (this.floaters) this.floaters.push({ e: '🕯️ CỨU CẢ PHÒNG!', who: 'me', t: Date.now() });
        } else {
          this.toast(`🕯️ ${playerName} đã canh đúng nhịp, ngắt cú vồ và cho cả phòng 6 giây an toàn!`);
        }
        break;
      }
      case 'mg_snowball_throw':
        this.spawnProjectile(op, 'snowball');
        break;
      case 'mg_cupid_shoot':
        this.spawnProjectile(op, 'cupid');
        break;
      case 'mg_tet_cannon':
        this.spawnProjectile(op, 'firecracker');
        break;
      case 'mg_cocoa_heal':
        this.spawnProjectile(op, 'cocoa');
        break;
      case 'mg_dragon_lixi_drop': {
        this.spawnWorldDrop({
          id: op.id || `lixi_${Date.now()}`,
          kind: 'lixi',
          wx: Number(op.wx) || 29,
          wy: Number(op.wy) || 9,
          wz: Number(op.wz) || 23,
          fromName: op.fromName || 'Rồng Thần',
        });
        if (op.fromName && op.fromName !== this.getMe()?.name) {
          this.toast(`🧧 ${op.fromName} vừa rải Lì Xì Vàng từ Rồng Thần! Chạy tới nhặt ngay!`);
        }
        break;
      }
      case 'mg_drop_collect': {
        const idx = this.worldDrops.findIndex((d) => d.id === op.id);
        if (idx >= 0) {
          const removed = this.worldDrops.splice(idx, 1)[0];
          if (removed?.mesh) this.group.remove(removed.mesh);
        }
        break;
      }
      case 'mg_dragon_coop_join': {
        if (op.fromName && op.fromName !== this.getMe()?.name) {
          this.toast(`🐉 ${op.fromName} vừa nhảy lên cưỡi Rồng Thần 2 người!`);
        }
        break;
      }
      case 'mg_dragon_race_finish': {
        const name = String(op.fromName || 'Người chơi').slice(0, 24);
        const t = Number(op.timeSec) || 30;
        const prev = this.raceTimes.get(name);
        if (!prev || t < prev.bestSec) {
          this.raceTimes.set(name, { name, bestSec: t });
        }
        const s = this.scores.get(name) || { name, score: 0 };
        s.score = Math.max(s.score, Math.round(Math.max(10, 40 - t) * 10));
        this.scores.set(name, s);
        this.updateScoreboardUI('🏁 ĐUA VÒNG KIM LONG', 'Điểm tốc độ');
        this.toast(`🏁 ${name} hoàn thành Đường Đua Vòng Kim Long (Chặng ${op.stage || 1}) trong ${t}s!`);
        break;
      }
      case 'mg_pvp_ko': {
        const killer = op.killer;
        const victim = op.victim;
        const me = this.getMe();
        if (killer === me?.name) {
          const rw = awardActivityReward('pvp_ko');
          this.toast(`💥 Bạn đã hạ gục ${victim}! (+${rw.tokensAdded} Token, +${rw.chipsAdded} Xu 🏆)`);
        } else {
          this.toast(`💥 ${killer} đã hạ gục ${victim}! (+1 Điểm Chiến Công 🏆)`);
        }

        const s = this.scores.get(killer) || { name: killer, score: 0 };
        s.score += 1;
        this.scores.set(killer, s);
        this.updateScoreboardUI('🏆 BẢNG PHONG THẦN PVP', 'Hạ gục (Kills)');
        break;
      }
    }
  }

  // --------------------------------------------------------------------------
  // SCOREBOARD UI
  // --------------------------------------------------------------------------
  updateScoreboardUI(title = null, metric = 'Điểm') {
    let board = document.getElementById('minigameBoard');
    if (!board) {
      board = document.createElement('div');
      board.id = 'minigameBoard';
      board.className = 'minigame-board';
      document.body.appendChild(board);
    }

    if (this.scores.size === 0) {
      board.classList.add('hidden');
      return;
    }

    board.classList.remove('hidden');
    const sorted = [...this.scores.values()].sort((a, b) => b.score - a.score);

    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let html = `<h4>🏆 ${esc(title || 'BẢNG CHIẾN ĐẤU')}</h4><div class="mg-list">`;
    sorted.slice(0, 5).forEach((entry, idx) => {
      const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '•';
      html += `<div class="mg-row"><span>${medal} ${esc(entry.name)}</span><b>${Number(entry.score) || 0}</b></div>`;
    });
    html += `</div>`;
    board.innerHTML = html;
  }
}
