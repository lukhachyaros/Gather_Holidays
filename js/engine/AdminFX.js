import * as THREE from 'three';
import { TILE } from '../world.js?v=20261114seasonalphase2';
import { mat } from '../props.js';
import { playSfx } from '../audio.js';

let _ctx = {
  getScene: () => null,
  getCamera: () => null,
  getMe: () => null,
  getPeers: () => new Map(),
  getNet: () => null,
  getAdminGodMode: () => false,
  toast: () => {},
  isAdminTarget: () => false,
  findPeerByName: () => null,
};

export function bindAdminFXContext(ctx) {
  _ctx = { ..._ctx, ...ctx };
}

const _scene = () => _ctx.getScene();
const _camera = () => _ctx.getCamera();
const _me = () => _ctx.getMe();
const _peers = () => _ctx.getPeers();
const _net = () => _ctx.getNet();
const _toast = (...args) => _ctx.toast(...args);
const _isAdminTarget = (...args) => _ctx.isAdminTarget(...args);
const _findPeerByName = (...args) => _ctx.findPeerByName(...args);

// ============================================================================
// ADMIN MOB ATTACK & HUNT SYSTEM (:summon / :attack)
// Multi-mob support: bat, zombie, dog, creeper, ghost
// ============================================================================
export function spawnMobAttack(mobType = 'bat', targetName, byAdmin = 'Admin') {
  const type = (mobType || 'bat').toLowerCase();
  const mobNames = {
    bat: '🦇 Dơi Hút Máu Bóng Đêm',
    zombie: '🧟 Xác Sống Khát Máu',
    dog: '🐕 Chó Săn Địa Ngục',
    creeper: '💣 Creeper Phát Nổ',
    ghost: '👻 Hồn Ma Oán Khí',
  };
  const displayName = mobNames[type] || `👾 Quái Vật [${type}]`;
  _toast(`⚡ ${byAdmin} đã phái ${displayName} săn đuổi [${targetName || 'mọi người'}]!`);
  playSfx('spooky_laugh', 'halloween');

  const mobGroup = new THREE.Group();
  let leftWing, rightWing, creeperMat, dogLegs = [];

  if (type === 'zombie') {
    // Zombie: Da xanh, 2 tay duỗi thẳng
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.6 });
    const clothesMat = new THREE.MeshStandardMaterial({ color: 0x0284c7 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), skinMat);
    head.position.y = 1.1;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.55, 0.25), clothesMat);
    body.position.y = 0.65;
    const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.5), skinMat);
    lArm.position.set(-0.25, 0.75, 0.25);
    const rArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.5), skinMat);
    rArm.position.set(0.25, 0.75, 0.25);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 0.2), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    legs.position.y = 0.22;
    mobGroup.add(head, body, lArm, rArm, legs);
  } else if (type === 'dog') {
    // Hound / Dog: 4 chân, thân dài
    const dogMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.7), dogMat);
    body.position.y = 0.35;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.3), dogMat);
    head.position.set(0, 0.5, 0.4);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.18), new THREE.MeshStandardMaterial({ color: 0x1c1917 }));
    snout.position.set(0, 0.45, 0.58);
    mobGroup.add(body, head, snout);
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.1), dogMat);
      leg.position.set((i % 2 === 0 ? -0.15 : 0.15), 0.12, (i < 2 ? 0.22 : -0.22));
      mobGroup.add(leg);
      dogLegs.push(leg);
    }
  } else if (type === 'creeper') {
    // Creeper: Thân đứng, 4 chân ngắn
    creeperMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.5 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), creeperMat);
    head.position.y = 0.95;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 0.22), creeperMat);
    body.position.y = 0.52;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    face.position.set(0, 0.95, 0.2);
    mobGroup.add(head, body, face);
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.12), creeperMat);
      leg.position.set((i % 2 === 0 ? -0.12 : 0.12), 0.12, (i < 2 ? 0.1 : -0.1));
      mobGroup.add(leg);
    }
  } else if (type === 'ghost') {
    // Ghost: Bóng ma trắng mờ
    const ghostMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85, roughness: 0.2 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 0.9, 16), ghostMat);
    body.position.y = 0.6;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), ghostMat);
    head.position.y = 1.05;
    const lEye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    lEye.position.set(-0.1, 1.1, 0.28);
    const rEye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    rEye.position.set(0.1, 1.1, 0.28);
    mobGroup.add(body, head, lEye, rEye);
  } else {
    // Bat: Mặc định
    const bodyGeo = new THREE.SphereGeometry(0.35, 12, 12);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x180024, roughness: 0.4 });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.y = 0.35;
    mobGroup.add(bodyMesh);

    const eyeGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff0044 });
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.14, 0.45, 0.28);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.14, 0.45, 0.28);
    mobGroup.add(leftEye, rightEye);

    const fangGeo = new THREE.ConeGeometry(0.05, 0.16, 6);
    const fangMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    const leftFang = new THREE.Mesh(fangGeo, fangMat);
    leftFang.rotation.x = Math.PI;
    leftFang.position.set(-0.1, 0.24, 0.3);
    const rightFang = new THREE.Mesh(fangGeo, fangMat);
    rightFang.rotation.x = Math.PI;
    rightFang.position.set(0.1, 0.24, 0.3);
    mobGroup.add(leftFang, rightFang);

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(0.6, 0.4);
    wingShape.lineTo(0.9, 0.1);
    wingShape.lineTo(0.5, -0.2);
    wingShape.lineTo(0, 0);
    const wingGeo = new THREE.ShapeGeometry(wingShape);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x3b0764, side: THREE.DoubleSide });

    leftWing = new THREE.Mesh(wingGeo, wingMat);
    leftWing.position.set(-0.25, 0.35, 0);
    leftWing.rotation.y = Math.PI;

    rightWing = new THREE.Mesh(wingGeo, wingMat);
    rightWing.position.set(0.25, 0.35, 0);
    mobGroup.add(leftWing, rightWing);
  }

  mobGroup.position.set(_me().x * TILE, _me().h + 2.5, _me().y * TILE);
  _scene().add(mobGroup);

  const startTime = performance.now();
  const maxDuration = 12000;

  const anim = () => {
    const elapsed = performance.now() - startTime;
    if (elapsed > maxDuration) {
      _scene().remove(mobGroup);
      return;
    }

    if (leftWing && rightWing) {
      const wingFlap = Math.sin(elapsed * 0.02) * 0.7;
      leftWing.rotation.z = wingFlap;
      rightWing.rotation.z = -wingFlap;
    }
    if (dogLegs.length === 4) {
      const legWalk = Math.sin(elapsed * 0.015) * 0.5;
      dogLegs[0].rotation.x = legWalk;
      dogLegs[1].rotation.x = -legWalk;
      dogLegs[2].rotation.x = -legWalk;
      dogLegs[3].rotation.x = legWalk;
    }
    if (creeperMat && elapsed > 2000 && Math.sin(elapsed * 0.03) > 0.3) {
      creeperMat.color.setHex(0xffffff);
    } else if (creeperMat) {
      creeperMat.color.setHex(0x16a34a);
    }

    let tx = _me().x * TILE;
    let ty = _me().h + 0.5;
    let tz = _me().y * TILE;

    if (targetName && !_isAdminTarget(targetName, _me().name)) {
      const pEntry = _findPeerByName(targetName);
      if (pEntry) {
        tx = pEntry[1].x * TILE;
        ty = (pEntry[1].h || 0) + 0.5;
        tz = pEntry[1].y * TILE;
      }
    }

    const dx = tx - mobGroup.position.x;
    const dy = ty - mobGroup.position.y;
    const dz = tz - mobGroup.position.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist > 0.55) {
      mobGroup.position.x += (dx / dist) * 0.24;
      mobGroup.position.y += (dy / dist) * 0.24;
      mobGroup.position.z += (dz / dist) * 0.24;
      mobGroup.lookAt(tx, ty, tz);
      requestAnimationFrame(anim);
    } else {
      playSfx('explosion', 'tet');
      playSfx('splat', 'halloween');

      if (_isAdminTarget(targetName, _me().name) || !targetName) {
        _me().av?.showTomatoSplat?.();
        document.body.classList.add('earthquake-active');
        setTimeout(() => document.body.classList.remove('earthquake-active'), 1200);

        if (!_ctx.getAdminGodMode() && !window.adminGodMode) {
          _toast(`💀 BẠN ĐÃ BỊ ${displayName.toUpperCase()} HẠ GỤC VỀ 0 HP! Đang hồi sinh...`);
          _me().av?.spawnLegoPop?.(0, 1.2, 0);
          _me().av?.setLimbState?.({ head: false, leftArm: false, rightArm: false, legs: false });
          setTimeout(() => {
            _me().x = 14.5;
            _me().y = 18.5;
            _me().h = 0;
            _me().vy = 0;
            if (_me().av?.root) _me().av.root.position.set(_me().x * TILE, 0, _me().y * TILE);
            _me().av?.setLimbState?.({ head: true, leftArm: true, rightArm: true, legs: true });
            _toast('✨ Bạn đã hồi sinh nguyên vẹn tại điểm xuất phát!');
          }, 1500);
        } else {
          _toast('🛡️ BẬT BẤT TỬ (GOD MODE): Quái cắn không xi nhê!');
        }
      }

      _peers().forEach(p => {
        if (_isAdminTarget(targetName, p.name)) {
          p.av?.showTomatoSplat?.();
          p.av?.spawnLegoPop?.(0, 1.2, 0);
          p.av?.playEmote?.('scared');
        }
      });

      _scene().remove(mobGroup);
    }
  };

  requestAnimationFrame(anim);
}

// ============================================================================
// ADMIN CLONE HORDE & GUILLOTINE SYSTEM
// ============================================================================
export function spawnCloneHorde(targetName) {
  _toast(`👥 ĐÃ TRIỆU HỒI ĐÀN PHÂN THÂN TRUY LÙNG [${targetName || 'Mục tiêu'}]!`);
  playSfx('spooky_laugh', 'halloween');

  let tx = _me().x * TILE;
  let tz = _me().y * TILE;
  if (targetName && !_isAdminTarget(targetName, _me().name)) {
    const pEntry = _findPeerByName(targetName);
    if (pEntry) {
      tx = pEntry[1].x * TILE;
      tz = pEntry[1].y * TILE;
    }
  }

  const clones = [];
  const hordeGroup = new THREE.Group();
  _scene().add(hordeGroup);

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const dist = 6 + Math.random() * 3;
    const cloneMesh = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.5 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), mat);
    head.position.y = 1.0;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.5, 0.22), mat);
    body.position.y = 0.6;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.2), mat);
    legs.position.y = 0.2;
    cloneMesh.add(head, body, legs);
    cloneMesh.position.set(tx + Math.cos(angle) * dist, 0, tz + Math.sin(angle) * dist);
    hordeGroup.add(cloneMesh);
    clones.push(cloneMesh);
  }

  const startT = performance.now();
  const animClones = () => {
    const elapsed = performance.now() - startT;
    if (elapsed > 7000) {
      _scene().remove(hordeGroup);
      return;
    }

    let allHit = true;
    clones.forEach(c => {
      const cdx = tx - c.position.x;
      const cdz = tz - c.position.z;
      const cdist = Math.sqrt(cdx * cdx + cdz * cdz);
      if (cdist > 0.4) {
        allHit = false;
        c.position.x += (cdx / cdist) * 0.18;
        c.position.z += (cdz / cdist) * 0.18;
        c.lookAt(tx, 0.5, tz);
        c.rotation.z = Math.sin(elapsed * 0.02) * 0.15;
      }
    });

    if (!allHit) {
      requestAnimationFrame(animClones);
    } else {
      playSfx('explosion', 'tet');
      if (_isAdminTarget(targetName, _me().name) || !targetName) {
        _me().av?.spawnLegoPop?.(0, 1.2, 0);
        _toast(`💀 ĐÀN PHÂN THÂN ĐÃ TÚM ĐƯỢC VÀ DẬP BẠN TƠI TẢ!`);
        _me().vy = 8;
      }
      _scene().remove(hordeGroup);
    }
  };
  requestAnimationFrame(animClones);
}

export function spawnGuillotineStrike(targetName) {
  _toast(`⚔️ MÁY CHÉM GUILLOTINE KHỔNG LỒ GIÁNG XUỐNG [${targetName || 'Mục tiêu'}]!`);
  let tx = _me().x * TILE;
  let tz = _me().y * TILE;
  if (targetName && !_isAdminTarget(targetName, _me().name)) {
    const pEntry = _findPeerByName(targetName);
    if (pEntry) {
      tx = pEntry[1].x * TILE;
      tz = pEntry[1].y * TILE;
    }
  }

  const gGroup = new THREE.Group();
  gGroup.position.set(tx, 0, tz);

  // Khung máy chém bằng gỗ
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c2b14, roughness: 0.8 });
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.2, 0.2), woodMat);
  p1.position.set(-0.6, 2.1, 0);
  const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.2, 0.2), woodMat);
  p2.position.set(0.6, 2.1, 0);
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 0.25), woodMat);
  topBar.position.set(0, 4.1, 0);

  // Lưỡi dao sắc bén
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.9, roughness: 0.2 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.5, 0.06), bladeMat);
  blade.position.set(0, 3.8, 0);

  gGroup.add(p1, p2, topBar, blade);
  _scene().add(gGroup);

  const startT = performance.now();
  const animBlade = () => {
    const elapsed = performance.now() - startT;
    if (elapsed < 800) {
      // Dao đứng im trên đỉnh rung rung
      blade.position.x = (Math.random() - 0.5) * 0.04;
      requestAnimationFrame(animBlade);
    } else if (elapsed < 1200) {
      // Rơi vút xuống
      const progress = (elapsed - 800) / 400;
      blade.position.y = 3.8 - progress * 2.5;
      requestAnimationFrame(animBlade);
    } else {
      // Trúng đích: XOẸT!
      playSfx('wood');
      playSfx('splat', 'halloween');
      if (_isAdminTarget(targetName, _me().name) || !targetName) {
        _me().av?.spawnLegoPop?.(0, 1.4, 0);
        _me().av?.setLimbState?.({ head: false });
        _toast('🪓 XOẸT! Bạn đã bị chém bay đầu rơi Lego!');
        setTimeout(() => {
          _me().av?.setLimbState?.({ head: true });
        }, 3500);
      }
      _peers().forEach(p => {
        if (_isAdminTarget(targetName, p.name)) {
          p.av?.spawnLegoPop?.(0, 1.4, 0);
          p.av?.setLimbState?.({ head: false });
          setTimeout(() => p.av?.setLimbState?.({ head: true }), 3500);
        }
      });
      setTimeout(() => _scene().remove(gGroup), 1800);
    }
  };
  requestAnimationFrame(animBlade);
}

// ============================================================================
// TRƯỜNG GIANG SLIME CUBE TROLL ENTITY (:truonggiang)
// Minecraft style slime bouncing cube with 6-sided comedian Trường Giang face,
// hopping around and chasing a random non-admin player with funny quotes
// ============================================================================
export const activeTruongGiangSlimes = new Map();
const MAX_TRUONGGIANG_SLIMES = 12;
let truongGiangTexture = null;
let truongGiangTextureUsers = 0;

export function removeTruongGiangSlime(entityId = null) {
  const slimes = entityId
    ? [activeTruongGiangSlimes.get(entityId)].filter(Boolean)
    : Array.from(activeTruongGiangSlimes.values());
  for (const slime of slimes) {
    if (slime.animFrame) cancelAnimationFrame(slime.animFrame);
    if (slime.speechTimer) clearTimeout(slime.speechTimer);
    if (slime.speechEl) slime.speechEl.remove();
    _scene().remove(slime.group);
    slime.group.traverse(object => {
      if (!object.isMesh) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(material => material.dispose());
    });
    activeTruongGiangSlimes.delete(slime.entityId);
    truongGiangTextureUsers--;
  }
  if (truongGiangTextureUsers === 0 && truongGiangTexture) {
    truongGiangTexture.dispose();
    truongGiangTexture = null;
  }
}

export function showTruongGiangImpact(targetId) {
  if (targetId !== _net()?.selfId) return;
  _me().vx = (Math.random() - 0.5) * 6;
  _me().vy = 4;
  _me().av?.showTomatoSplat?.();
  playSfx('truonggiang_catch', 'casino');
  _toast('Bạn đã bị DÊ !');

  const flash = document.createElement('div');
  flash.className = 'truonggiang-hit-flash';
  document.body.appendChild(flash);
  requestAnimationFrame(() => flash.classList.add('visible'));
  setTimeout(() => flash.remove(), 280);
}

export function spawnTruongGiangSlime(targetName = null, byAdmin = 'Admin', options = {}) {
  const target = targetName || _me().name;
  const entityId = options.entityId || `${_net()?.selfId || 'local'}:${Date.now()}:${Math.random()}`;
  removeTruongGiangSlime(entityId);
  if (activeTruongGiangSlimes.size >= MAX_TRUONGGIANG_SLIMES) {
    if (!options.entityId) _toast(`⚠️ Đã đạt giới hạn ${MAX_TRUONGGIANG_SLIMES} slime Trường Giang cùng lúc.`);
    return;
  }
  const ownerId = options.ownerId || _net()?.selfId;
  const targetId = options.targetId || _net()?.selfId;
  const isAuthority = ownerId === _net()?.selfId;

  _toast(`🤪 ${byAdmin} đã triệu hồi Khối Slime TRƯỜNG GIANG săn đuổi [${target}]!`);
  playSfx('duck_quack', 'casino');

  const slimeGroup = new THREE.Group();
  if (!truongGiangTexture) {
    truongGiangTexture = new THREE.TextureLoader().load('assets/truonggiang.webp');
    truongGiangTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const tgTex = truongGiangTexture;
  truongGiangTextureUsers++;

  const cubeGeo = new THREE.BoxGeometry(1.25, 1.25, 1.25);
  // Apply Trường Giang face to all 6 faces of the cube
  const cubeMat = new THREE.MeshStandardMaterial({
    map: tgTex,
    roughness: 0.35,
    metalness: 0.1,
  });
  const slimeMesh = new THREE.Mesh(cubeGeo, cubeMat);
  slimeMesh.castShadow = true;
  slimeMesh.position.y = 0.625;
  slimeGroup.add(slimeMesh);

  slimeGroup.position.set(
    Number.isFinite(options.spawnX) ? options.spawnX : _me().x * TILE + 2,
    0,
    Number.isFinite(options.spawnZ) ? options.spawnZ : _me().y * TILE + 2,
  );
  _scene().add(slimeGroup);

  // Speech bubble DOM element attached to 3D world position
  const speechEl = document.createElement('div');
  speechEl.className = 'speech-bubble-3d';
  speechEl.style.display = 'none';
  document.body.appendChild(speechEl);

  const funnyQuotes = [
    'Ủa alo?! Gì dị ba?! 😱',
    'Ai đó cứu tui dới chèn ơi! 😭',
    'Em xui quá anh em ơi! 🤦‍♂️',
    'Mười Khó tới kiếm chuyện nè! 💥',
    'Chạy đâu cho thoát hả cưng! 🏃💨',
    'Nhìn cái mặt tui quạu ghê hôn?! 😡',
    'Trời ơi là trời! Đau ruột thừa ghê! 🤣',
    'Bữa nay xui tận mạng rồi! 💀',
    'Ủa em làm cái gì sai hả đại ca?! 🥺',
    'Đứng lại đó nói chiện đàng hoàng coi! 🥊',
    'Né ra coi, mỡ nó dồn lên não rồi! 😂',
  ];

  function showSpeech(text, durationMs = 2800) {
    speechEl.textContent = text;
    speechEl.style.display = 'block';
    if (slime.speechTimer) clearTimeout(slime.speechTimer);
    slime.speechTimer = setTimeout(() => {
      speechEl.style.display = 'none';
      slime.speechTimer = null;
    }, durationMs);
  }

  let vy = 0;
  let onGround = true;
  let hopTimer = 0.4;
  let pesterCooldown = 0;
  let lastTime = performance.now();
  let lastStateBroadcastAt = 0;
  let stateSequence = 0;
  let impactId = 0;

  const slime = {
    group: slimeGroup,
    mesh: slimeMesh,
    speechEl,
    speechTimer: null,
    target,
    targetId,
    ownerId,
    entityId,
    isAuthority,
    impactId,
    lastStateSequence: 0,
    lastStateAt: performance.now(),
    remotePosition: slimeGroup.position.clone(),
    remoteRotationY: 0,
    remoteMeshRotationX: 0,
    remoteMeshScale: slimeMesh.scale.clone(),
    animFrame: null,
  };
  activeTruongGiangSlimes.set(entityId, slime);
  showSpeech('Mười Khó xuất chiêu! Chạy đâu con sâu! 🏃💨', 3200);

  function updateSlime() {
    const active = activeTruongGiangSlimes.get(entityId);
    if (!active) return;

    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    if (!isAuthority) {
      if (now - active.lastStateAt > 1500) {
        removeTruongGiangSlime(entityId);
        return;
      }
      slimeGroup.position.lerp(active.remotePosition, Math.min(1, dt * 12));
      slimeGroup.rotation.y += (active.remoteRotationY - slimeGroup.rotation.y) * Math.min(1, dt * 12);
      slimeMesh.rotation.x += (active.remoteMeshRotationX - slimeMesh.rotation.x) * Math.min(1, dt * 12);
      slimeMesh.scale.lerp(active.remoteMeshScale, Math.min(1, dt * 12));
    } else {
      pesterCooldown = Math.max(0, pesterCooldown - dt);
      let tx = _me().x * TILE;
      let tz = _me().y * TILE;
      if (targetId !== _net()?.selfId) {
        const targetPeer = _peers().get(targetId);
        if (targetPeer) {
          tx = targetPeer.x * TILE;
          tz = targetPeer.y * TILE;
        }
      }

      const dx = tx - slimeGroup.position.x;
      const dz = tz - slimeGroup.position.z;
      const dist = Math.hypot(dx, dz);

      if (onGround) {
        hopTimer -= dt;
        slimeMesh.scale.set(1.4, 0.6, 1.4);

        if (hopTimer <= 0) {
          onGround = false;
          vy = 7.0 + Math.random() * 2.5;
          slimeMesh.scale.set(0.75, 1.4, 0.75);
          hopTimer = 0.6 + Math.random() * 0.4;
          playSfx('plinko_peg', 'casino');
        }
      } else {
        vy -= 22.0 * dt;
        slimeGroup.position.y += vy * dt;

        if (dist > 0.3) {
          const speed = 4.8;
          slimeGroup.position.x += (dx / dist) * speed * dt;
          slimeGroup.position.z += (dz / dist) * speed * dt;
          slimeGroup.rotation.y = Math.atan2(dx, dz);
        }

        slimeMesh.rotation.x += dt * 3.5;

        if (slimeGroup.position.y <= 0) {
          slimeGroup.position.y = 0;
          vy = 0;
          onGround = true;
          slimeMesh.rotation.x = 0;
          slimeMesh.scale.set(1.4, 0.6, 1.4);
          playSfx('plinko_peg', 'casino');

          if (dist < 2.0 && pesterCooldown <= 0) {
            pesterCooldown = 3.0;
            const randomQuote = funnyQuotes[Math.floor(Math.random() * funnyQuotes.length)];
            showSpeech(randomQuote, 2500);
            impactId += 1;
            active.impactId = impactId;
            showTruongGiangImpact(targetId);
          }
        }
      }

      if (_net() && now - lastStateBroadcastAt >= 100) {
        lastStateBroadcastAt = now;
        _net().send('op', {
          k: 'admin_truonggiang_state',
          entityId,
          ownerId,
          target,
          targetId,
          by: byAdmin,
          spawnX: Number.isFinite(options.spawnX) ? options.spawnX : _me().x * TILE + 2,
          spawnZ: Number.isFinite(options.spawnZ) ? options.spawnZ : _me().y * TILE + 2,
          stateSequence: ++stateSequence,
          x: slimeGroup.position.x,
          y: slimeGroup.position.y,
          z: slimeGroup.position.z,
          rotationY: slimeGroup.rotation.y,
          meshRotationX: slimeMesh.rotation.x,
          meshScale: slimeMesh.scale.toArray(),
          impactId,
          impactTargetId: targetId,
          v: Date.now(),
        });
      }
    }

    if (speechEl.style.display !== 'none' && _camera()) {
      const slimePos = slimeGroup.position.clone();
      slimePos.y += 1.8;
      slimePos.project(_camera());
      if (slimePos.z < 1) {
        const sx = (slimePos.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-(slimePos.y * 0.5) + 0.5) * window.innerHeight;
        speechEl.style.left = `${sx}px`;
        speechEl.style.top = `${sy}px`;
      } else {
        speechEl.style.display = 'none';
      }
    }

    active.animFrame = requestAnimationFrame(updateSlime);
  }

  slime.animFrame = requestAnimationFrame(updateSlime);
}

// ============================================================================
// ADMIN VISUAL FX: LASER, BLACK HOLE, CONFETTI, TORNADO
// ============================================================================
export function spawnLaserStrike(x, y, targetName, byAdmin = 'Admin') {
  _toast(`⚡ ${byAdmin} ĐÃ GIÁNG CHÙM TIA LASER HỦY DIỆT XUỐNG [${targetName || 'Mục tiêu'}]!`);
  playSfx('explosion', 'tet');

  const laserGeo = new THREE.CylinderGeometry(0.28, 0.45, 36, 16);
  const laserMat = new THREE.MeshBasicMaterial({
    color: 0xff0033,
    transparent: true,
    opacity: 0.92,
  });
  const laserMesh = new THREE.Mesh(laserGeo, laserMat);
  laserMesh.position.set(x * TILE, 18, y * TILE);
  _scene().add(laserMesh);

  const ringGeo = new THREE.RingGeometry(0.2, 1.8, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffdd00,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.set(x * TILE, 0.08, y * TILE);
  _scene().add(ringMesh);

  const flash = document.createElement('div');
  flash.className = 'laser-flash-overlay';
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 700);

  if (_isAdminTarget(targetName, _me().name)) {
    _me().vy = 8;
    _me().h += 1.2;
    _me().av?.showTomatoSplat?.();
    document.body.classList.add('earthquake-active');
    setTimeout(() => document.body.classList.remove('earthquake-active'), 1000);
  }

  _peers().forEach(p => {
    if (_isAdminTarget(targetName, p.name)) {
      p.av?.showTomatoSplat?.();
    }
  });

  let start = performance.now();
  const anim = () => {
    const elapsed = performance.now() - start;
    if (elapsed > 600) {
      _scene().remove(laserMesh);
      _scene().remove(ringMesh);
      laserGeo.dispose();
      laserMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      return;
    }
    const f = 1 - (elapsed / 600);
    laserMat.opacity = f * 0.92;
    ringMat.opacity = f * 0.9;
    ringMesh.scale.set(1 + (1 - f) * 1.5, 1 + (1 - f) * 1.5, 1);
    requestAnimationFrame(anim);
  };
  requestAnimationFrame(anim);
}

export function spawnBlackHole(byAdmin = 'Admin') {
  _toast(`🌌 ${byAdmin} ĐÃ MỞ RA MỘT HỐ ĐEN VŨ TRỤ HÚT XOÁY TOÀN PHÒNG!`);
  playSfx('explosion', 'tet');

  const bhGroup = new THREE.Group();
  const coreGeo = new THREE.SphereGeometry(1.6, 24, 24);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x05010a });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  bhGroup.add(coreMesh);

  const ringGeo = new THREE.RingGeometry(1.8, 3.8, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x9333ea,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.8,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = Math.PI / 3;
  bhGroup.add(ringMesh);

  bhGroup.position.set(14.5 * TILE, 3.2, 18.5 * TILE);
  _scene().add(bhGroup);

  const startTime = performance.now();
  const duration = 4000;

  const anim = () => {
    const elapsed = performance.now() - startTime;
    if (elapsed > duration) {
      _scene().remove(bhGroup);
      playSfx('explosion', 'tet');
      const angle = Math.random() * Math.PI * 2;
      _me().vy = 7;
      _me().x += Math.cos(angle) * 3;
      _me().y += Math.sin(angle) * 3;
      _toast('💥 HỐ ĐEN PHÁT NỔ TỐNG VĂNG TẤT CẢ RA NGOÀI!');
      return;
    }

    bhGroup.rotation.y += 0.08;
    ringMesh.rotation.z += 0.12;

    const dx = 14.5 - _me().x;
    const dy = 18.5 - _me().y;
    const d = Math.hypot(dx, dy);
    if (d > 0.8) {
      _me().x += (dx / d) * 0.08;
      _me().y += (dy / d) * 0.08;
      _me().h = Math.min(2.5, _me().h + 0.02);
    }

    requestAnimationFrame(anim);
  };
  requestAnimationFrame(anim);
}

export function spawnConfettiShower(byAdmin = 'Admin') {
  _toast(`🎉 ${byAdmin} BẮN PHÁO HOA GIẤY CẦU VỒNG TOÀN SERVER!`);
  playSfx('plinko_win', 'casino');

  const confettiCount = 90;
  const colors = [0xef4444, 0x3b82f6, 0x10b981, 0xfacc15, 0xec4899, 0x8b5cf6, 0x06b6d4];
  const items = [];

  for (let i = 0; i < confettiCount; i++) {
    const geo = new THREE.PlaneGeometry(0.18, 0.18);
    const mat = new THREE.MeshBasicMaterial({
      color: colors[Math.floor(Math.random() * colors.length)],
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(
      (14.5 + (Math.random() - 0.5) * 22) * TILE,
      7 + Math.random() * 5,
      (18.5 + (Math.random() - 0.5) * 22) * TILE
    );
    _scene().add(mesh);
    items.push({
      mesh,
      geo,
      mat,
      vy: 1.5 + Math.random() * 2,
      rx: (Math.random() - 0.5) * 6,
      ry: (Math.random() - 0.5) * 6,
    });
  }

  const startTime = performance.now();
  const anim = () => {
    const elapsed = performance.now() - startTime;
    if (elapsed > 4500) {
      items.forEach(it => {
        _scene().remove(it.mesh);
        it.geo.dispose();
        it.mat.dispose();
      });
      return;
    }
    const dt = 0.016;
    items.forEach(it => {
      it.mesh.position.y -= it.vy * dt;
      it.mesh.rotation.x += it.rx * dt;
      it.mesh.rotation.y += it.ry * dt;
    });
    requestAnimationFrame(anim);
  };
  requestAnimationFrame(anim);
}

export function spawnTornado(targetName, byAdmin = 'Admin') {
  _toast(`🌪️ ${byAdmin} ĐÃ THẢ LỐC XOÁY CUỐN BAY [${targetName || 'Mọi người'}]!`);
  playSfx('spooky_laugh', 'halloween');

  const tornadoGroup = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const r = 0.4 + i * 0.28;
    const ringGeo = new THREE.RingGeometry(r - 0.05, r + 0.05, 16);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = i * 0.65;
    tornadoGroup.add(ring);
  }

  let tx = _me().x * TILE;
  let tz = _me().y * TILE;
  if (targetName && !_isAdminTarget(targetName, _me().name)) {
    const pEntry = _findPeerByName(targetName);
    if (pEntry) {
      tx = pEntry[1].x * TILE;
      tz = pEntry[1].y * TILE;
    }
  }

  tornadoGroup.position.set(tx, 0.2, tz);
  _scene().add(tornadoGroup);

  const startTime = performance.now();
  const anim = () => {
    const elapsed = performance.now() - startTime;
    if (elapsed > 4000) {
      _scene().remove(tornadoGroup);
      return;
    }
    tornadoGroup.rotation.y += 0.25;
    if (_isAdminTarget(targetName, _me().name)) {
      _me().vy = 8.5;
      _me().r += 0.2;
    }
    requestAnimationFrame(anim);
  };
  requestAnimationFrame(anim);
}

