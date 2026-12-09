import * as THREE from 'three';
import { Avatar } from '../avatar.js?v=20261114avatarfit1';

/**
 * Single-Context 3D Avatar Studio Stage:
 * Renders the Avatar Studio preview inside the EXACT SAME single WebGLRenderer
 * as the main game world using viewport + scissor clipping aligned over
 * #avatarPreviewCanvas (zero 2nd WebGL context, zero VRAM duplication!).
 *
 * Also supports:
 * - Day / Night Studio lighting toggle
 * - Live 17-emote preview right on the Studio pedestal
 * - Smooth 360° drag rotation & auto-turntable option
 */
export class StudioStage {
  constructor(renderer) {
    this.renderer = renderer;
    this.active = false;
    this.targetEl = null;
    this.rotY = 0;
    this.autoRotate = false;
    this.lightingMode = 'night'; // 'night' | 'day'

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1224');

    this.camera = new THREE.PerspectiveCamera(38, 0.85, 0.1, 40);
    this.camera.position.set(0, 1.15, 3.3);

    // Lighting rig (switchable Day / Night)
    this.ambient = new THREE.AmbientLight(0xffffff, 1.05);
    this.scene.add(this.ambient);

    this.hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.65);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.keyLight.position.set(2.5, 4.2, 3.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(512, 512);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    this.fillLight.position.set(-2.6, 2.2, -1.5);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xf472b6, 1.0);
    this.rimLight.position.set(0, 3.0, -3.2);
    this.scene.add(this.rimLight);

    // Pedestal + glowing turntable ring
    const floorGeo = new THREE.CylinderGeometry(1.18, 1.28, 0.08, 36);
    this.pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.42,
    });
    this.pedestal = new THREE.Mesh(floorGeo, this.pedestalMat);
    this.pedestal.position.set(0, -0.04, 0);
    this.pedestal.receiveShadow = true;
    this.scene.add(this.pedestal);

    const ringGeo = new THREE.RingGeometry(1.04, 1.14, 40);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.set(0, 0.004, 0);
    this.scene.add(this.ring);

    this.avatar = null;
    this._box = new THREE.Box3();
    this._size = new THREE.Vector3();
    this._center = new THREE.Vector3();
  }

  activate(targetCanvasEl, cfg, initialRotY = 0) {
    if (!this.renderer || !targetCanvasEl) return false;
    this.targetEl = targetCanvasEl;
    this.ctx2d = targetCanvasEl.getContext('2d');
    if (!this.ctx2d) return false;
    this.rotY = initialRotY;
    this.active = true;

    this.updateConfig(cfg, initialRotY);
    this.applyLighting(this.lightingMode);
    return true;
  }

  deactivate() {
    this.active = false;
  }

  setRotation(rotY) {
    this.rotY = rotY;
    if (this.avatar?.root) this.avatar.root.rotation.y = rotY;
  }

  setAutoRotate(enabled) {
    this.autoRotate = !!enabled;
  }

  applyLighting(mode = 'night') {
    this.lightingMode = mode === 'day' ? 'day' : 'night';
    if (this.lightingMode === 'day') {
      this.scene.background.set('#dbeafe');
      this.ambient.intensity = 1.25;
      this.hemi.color.set('#ffffff');
      this.hemi.groundColor.set('#94a3b8');
      this.hemi.intensity = 0.85;
      this.keyLight.color.set('#fff7ed');
      this.keyLight.intensity = 2.0;
      this.fillLight.color.set('#60a5fa');
      this.fillLight.intensity = 0.7;
      this.rimLight.color.set('#fde68a');
      this.rimLight.intensity = 0.75;
      this.pedestalMat.color.set('#e2e8f0');
      this.ringMat.color.set('#0284c7');
    } else {
      this.scene.background.set('#0b1224');
      this.ambient.intensity = 1.05;
      this.hemi.color.set('#93c5fd');
      this.hemi.groundColor.set('#1e293b');
      this.hemi.intensity = 0.65;
      this.keyLight.color.set('#fffbeb');
      this.keyLight.intensity = 1.85;
      this.fillLight.color.set('#38bdf8');
      this.fillLight.intensity = 1.15;
      this.rimLight.color.set('#f472b6');
      this.rimLight.intensity = 1.0;
      this.pedestalMat.color.set('#1e293b');
      this.ringMat.color.set('#38bdf8');
    }
  }

  playEmote(clipKey) {
    if (!this.avatar) return;
    if (!clipKey || clipKey === 'idle') {
      this.avatar.emote = null;
      this.avatar.emoteHold = false;
      this.avatar.setLocomotion('idle');
      return;
    }
    this.avatar.playEmote(clipKey, true);
  }

  updateConfig(cfg, rotY = this.rotY) {
    if (!cfg) return;
    this.rotY = rotY;
    if (!this.avatar) {
      this.avatar = new Avatar(null, { name: 'Studio', hue: 200 });
      if (this.avatar.label) this.avatar.label.visible = false;
      this.scene.add(this.avatar.root);
    }
    this.avatar.applyCustomization(cfg);
    if (cfg.equippedAccessory !== undefined) this.avatar.setAccessory(cfg.equippedAccessory || null);
    if (cfg.equippedAura !== undefined) this.avatar.setAura(cfg.equippedAura || null);
    this.avatar.root.position.set(0, 0, 0);
    this.avatar.root.rotation.y = this.rotY;
    this._fitCamera();
  }

  _fitCamera() {
    if (!this.avatar) return;
    this.avatar.body.updateMatrixWorld(true);
    this._box.setFromObject(this.avatar.body);
    if (this._box.isEmpty()) return;
    this._box.getSize(this._size);
    this._box.getCenter(this._center);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.camera.aspect);
    const dist = Math.max(
      this._size.y / (2 * Math.tan(vFov / 2)),
      this._size.x / (2 * Math.tan(hFov / 2))
    ) * 1.28;
    this.camera.position.set(this._center.x, this._center.y + this._size.y * 0.04, this._center.z + dist);
    this.camera.lookAt(this._center);
  }

  /**
   * Call BEFORE rendering the main world scene in the same animation frame.
   * Uses the single shared WebGLRenderer in a scissor viewport, blits synchronously
   * into #avatarPreviewCanvas's lightweight 2D context, then restores full viewport
   * for the world render pass. Zero 2nd WebGL context!
   */
  render(dt) {
    if (!this.active || !this.renderer || !this.targetEl || !this.ctx2d) return;
    const rect = this.targetEl.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    if (this.autoRotate) {
      this.rotY += dt * 0.85;
      if (this.avatar?.root) this.avatar.root.rotation.y = this.rotY;
    }
    if (this.avatar) {
      this.avatar.update(dt);
    }

    const viewW = Math.max(1, window.innerWidth || 1);
    const viewH = Math.max(1, window.innerHeight || 1);
    const cssW = Math.min(Math.round(rect.width), viewW);
    const cssH = Math.min(Math.round(rect.height), viewH);
    const dpr = this.renderer.getPixelRatio();
    const pxW = Math.max(32, Math.min(this.renderer.domElement.width, Math.round(cssW * dpr)));
    const pxH = Math.max(32, Math.min(this.renderer.domElement.height, Math.round(cssH * dpr)));

    if (this.targetEl.width !== pxW || this.targetEl.height !== pxH) {
      this.targetEl.width = pxW;
      this.targetEl.height = pxH;
    }

    const aspect = cssW / Math.max(1, cssH);
    if (Math.abs(this.camera.aspect - aspect) > 0.01) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this._fitCamera();
    }

    // Render Studio into top-left scissor viewport of the shared WebGL buffer
    const glY = Math.max(0, viewH - cssH);
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, glY, cssW, cssH);
    this.renderer.setViewport(0, glY, cssW, cssH);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.scene, this.camera);

    // Blit top-left pixel rect synchronously to #avatarPreviewCanvas (2D context)
    this.ctx2d.clearRect(0, 0, pxW, pxH);
    this.ctx2d.drawImage(this.renderer.domElement, 0, 0, pxW, pxH, 0, 0, pxW, pxH);

    // Restore full viewport for the main 3D world render pass immediately after
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, viewW, viewH);
  }

  createBridge() {
    return {
      activate: (canvasEl, cfg, rotY) => this.activate(canvasEl, cfg, rotY),
      deactivate: () => this.deactivate(),
      updateConfig: (cfg, rotY) => this.updateConfig(cfg, rotY),
      setRotation: (rotY) => this.setRotation(rotY),
      setAutoRotate: (on) => this.setAutoRotate(on),
      setLighting: (mode) => this.applyLighting(mode),
      playEmote: (clip) => this.playEmote(clip),
    };
  }
}
