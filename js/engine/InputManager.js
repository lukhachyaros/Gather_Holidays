/**
 * Centralized InputManager:
 * - Tracks normalized movement & sprint axes (keyboard + analog virtual joystick)
 * - Auto-detects coarse touch devices for Dual-Stick mobile controls
 * - Right-hand touch-look swipe pad for smooth mobile camera yaw/pitch rotation
 * - Modal/overlay input gating so hotkeys never misfire behind dialogs
 */
export class InputManager {
  constructor({
    onLookDelta = () => {},
    onJump = () => {},
    onInteract = () => {},
    onAction = () => {},
    onEmote = () => {},
  } = {}) {
    this.keys = new Set();
    this.onLookDelta = onLookDelta;
    this.onJump = onJump;
    this.onInteract = onInteract;
    this.onAction = onAction;
    this.onEmote = onEmote;

    // Analog left-stick state (-1..1)
    this.joyMoveX = 0;
    this.joyMoveY = 0;
    this.joyMagnitude = 0;
    this.joyActive = false;

    // Touch-look right-pad state
    this.lookTouchId = null;
    this.lookLastX = 0;
    this.lookLastY = 0;

    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches);
    this.forceMobileControls = false;
  }

  hasVisibleOverlay() {
    if (typeof document === 'undefined') return false;
    const overlays = document.querySelectorAll('.overlay');
    for (let i = 0; i < overlays.length; i++) {
      if (!overlays[i].classList.contains('hidden')) return true;
    }
    return false;
  }

  clearKeys() {
    this.keys.clear();
    this.joyMoveX = 0;
    this.joyMoveY = 0;
    this.joyMagnitude = 0;
    this.joyActive = false;
  }

  setMobileVisible(visible) {
    const el = typeof document !== 'undefined' ? document.getElementById('mobileControls') : null;
    if (!el) return;
    el.classList.toggle('hidden', !visible);
  }

  syncMobileVisibility(inRoom) {
    const shouldShow = !!inRoom && (this.isTouchDevice || this.forceMobileControls);
    this.setMobileVisible(shouldShow);
  }

  getMoveInput() {
    let f = 0;
    let s = 0;
    if (this.keys.has('w') || this.keys.has('KeyW') || this.keys.has('ư') || this.keys.has('arrowup') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('s') || this.keys.has('KeyS') || this.keys.has('arrowdown') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('d') || this.keys.has('KeyD') || this.keys.has('arrowright') || this.keys.has('ArrowRight')) s += 1;
    if (this.keys.has('a') || this.keys.has('KeyA') || this.keys.has('arrowleft') || this.keys.has('ArrowLeft')) s -= 1;

    if (this.joyActive) {
      s += this.joyMoveX;
      f -= this.joyMoveY;
    }

    const len = Math.hypot(f, s);
    if (len > 1) {
      f /= len;
      s /= len;
    }
    return {
      forward: f,
      strafe: s,
      moving: len > 0.05,
      sprinting: this.keys.has('shift') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.joyMagnitude > 0.85,
    };
  }

  /**
   * Bind Dual-Stick mobile controls:
   * - Left zone: floating analog movement joystick
   * - Right zone (#mobileLookPad or right-half swipe): smooth camera yaw/pitch look
   * - Quick action buttons (Jump, Interact [E], Minigame [G], Emote [F])
   */
  bindDualStickControls() {
    if (typeof document === 'undefined') return;
    const controls = document.getElementById('mobileControls');
    const zone = document.getElementById('joystickZone');
    const thumb = document.getElementById('joystickThumb');
    const lookPad = document.getElementById('mobileLookPad');
    if (!controls || !zone || !thumb) return;

    if (controls.dataset.dualStickBound) return;
    controls.dataset.dualStickBound = 'true';

    let joyTouchId = null;
    let joyOriginX = 0;
    let joyOriginY = 0;
    const maxRadius = 46;

    const resetJoy = () => {
      joyTouchId = null;
      this.joyActive = false;
      this.joyMoveX = 0;
      this.joyMoveY = 0;
      this.joyMagnitude = 0;
      thumb.style.transform = 'translate(0px, 0px)';
    };

    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      if (!t || joyTouchId !== null) return;
      joyTouchId = t.identifier;
      const rect = zone.getBoundingClientRect();
      joyOriginX = rect.left + rect.width / 2;
      joyOriginY = rect.top + rect.height / 2;
      this.joyActive = true;
    }, { passive: false });

    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (joyTouchId === null) return;
      let t = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === joyTouchId) { t = e.touches[i]; break; }
      }
      if (!t) return;
      const dx = t.clientX - joyOriginX;
      const dy = t.clientY - joyOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const ang = Math.atan2(dy, dx);
      const ox = Math.cos(ang) * clamped;
      const oy = Math.sin(ang) * clamped;
      thumb.style.transform = `translate(${ox}px, ${oy}px)`;
      this.joyMoveX = ox / maxRadius;
      this.joyMoveY = oy / maxRadius;
      this.joyMagnitude = clamped / maxRadius;
    }, { passive: false });

    zone.addEventListener('touchend', (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyTouchId) resetJoy();
      }
    });
    zone.addEventListener('touchcancel', resetJoy);

    // Right-stick camera swipe pad
    if (lookPad) {
      lookPad.addEventListener('touchstart', (e) => {
        if (this.hasVisibleOverlay()) return;
        const t = e.changedTouches[0];
        if (!t || this.lookTouchId !== null) return;
        this.lookTouchId = t.identifier;
        this.lookLastX = t.clientX;
        this.lookLastY = t.clientY;
      }, { passive: true });

      lookPad.addEventListener('touchmove', (e) => {
        if (this.lookTouchId === null) return;
        e.preventDefault();
        for (let i = 0; i < e.touches.length; i++) {
          const t = e.touches[i];
          if (t.identifier === this.lookTouchId) {
            const dx = t.clientX - this.lookLastX;
            const dy = t.clientY - this.lookLastY;
            this.lookLastX = t.clientX;
            this.lookLastY = t.clientY;
            this.onLookDelta(dx * 1.45, dy * 1.35);
            break;
          }
        }
      }, { passive: false });

      const endLook = (e) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.lookTouchId) {
            this.lookTouchId = null;
          }
        }
      };
      lookPad.addEventListener('touchend', endLook);
      lookPad.addEventListener('touchcancel', endLook);
    }

    const bindBtn = (id, fn) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); fn(); }, { passive: false });
      el.addEventListener('click', (e) => { e.preventDefault(); fn(); });
    };
    bindBtn('btnMobileJump', () => this.onJump());
    bindBtn('btnMobileInteract', () => this.onInteract());
    bindBtn('btnMobileAction', () => this.onAction());
    bindBtn('btnMobileEmote', () => this.onEmote());
  }
}
