import * as THREE from 'three';

const _projVec = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _toTarget = new THREE.Vector3();

/**
 * Decoupled HUDManager handling:
 * - Diegetic world-anchored [E] prompt projected directly onto the 3D interactable
 * - Edge-of-screen directional radar arrows (Vampire Boss, Voice Chat peers, Golden Dragon)
 * - Clean HTML-escaped scoreboard & HP bar updates (decoupled from minigame physics)
 */
export class HUDManager {
  constructor() {
    this._diegeticEl = null;
    this._diegeticRing = null;
    this._diegeticLabel = null;
    this._diegeticVisible = false;
    this._diegeticX = -9999;
    this._diegeticY = -9999;
    this._diegeticKeyText = '';
    this._diegeticLabelText = '';
    this._radarLayer = null;
    this._radarNodes = new Map();
    this._esc = (s) =>
      String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  _ensureDiegeticPrompt() {
    if (this._diegeticEl || typeof document === 'undefined') return this._diegeticEl;
    let el = document.getElementById('diegeticPrompt');
    if (!el) {
      el = document.createElement('button');
      el.id = 'diegeticPrompt';
      el.type = 'button';
      el.className = 'diegetic-prompt hidden';
      el.innerHTML = `<span class="diegetic-ring">E</span><span class="diegetic-label">Tương tác</span>`;
      document.body.appendChild(el);
    }
    this._diegeticEl = el;
    this._diegeticRing = el.querySelector('.diegetic-ring');
    this._diegeticLabel = el.querySelector('.diegetic-label');
    return el;
  }

  _ensureRadarLayer() {
    if (this._radarLayer || typeof document === 'undefined') return this._radarLayer;
    let el = document.getElementById('edgeRadarLayer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'edgeRadarLayer';
      el.className = 'edge-radar-layer';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    this._radarLayer = el;
    return el;
  }

  bindDiegeticClick(handler) {
    const el = this._ensureDiegeticPrompt();
    if (!el || el.dataset.bound) return;
    el.dataset.bound = 'true';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      handler?.();
    });
  }

  /**
   * Projects a 3D world point (wx, wy, wz) to screen space and places the circular [E] prompt
   * right on top of the interactive object.
   */
  updateDiegeticPrompt({ visible, label = '', worldPos = null, camera = null, keyLabel = 'E' } = {}) {
    if (!visible || !worldPos || !camera) {
      if (this._diegeticVisible && this._diegeticEl) {
        this._diegeticEl.classList.add('hidden');
        this._diegeticVisible = false;
      }
      return;
    }
    const el = this._ensureDiegeticPrompt();
    if (!el) return;

    _projVec.set(worldPos.x, worldPos.y, worldPos.z).project(camera);
    const inFront = _projVec.z >= -1 && _projVec.z <= 1;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;

    let sx = (_projVec.x * 0.5 + 0.5) * w;
    let sy = (-_projVec.y * 0.5 + 0.5) * h;

    if (!inFront) {
      sx = w * 0.5;
      sy = h - 128;
    } else {
      sx = Math.max(96, Math.min(w - 96, sx));
      sy = Math.max(76, Math.min(h - 115, sy));
    }

    const rx = Math.round(sx);
    const ry = Math.round(sy);
    if (!this._diegeticVisible) {
      el.classList.remove('hidden');
      this._diegeticVisible = true;
    }
    if (rx !== this._diegeticX || ry !== this._diegeticY) {
      this._diegeticX = rx;
      this._diegeticY = ry;
      el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
    }
    if (this._diegeticRing && this._diegeticKeyText !== keyLabel) {
      this._diegeticKeyText = keyLabel;
      this._diegeticRing.textContent = keyLabel;
    }
    if (this._diegeticLabel && this._diegeticLabelText !== label) {
      this._diegeticLabelText = label;
      this._diegeticLabel.textContent = label;
    }
  }

  /**
   * Renders directional indicators around screen margins for off-screen points of interest:
   * - type: 'vampire' | 'voice' | 'dragon' | 'gift'
   */
  updateEdgeRadar(targets = [], camera = null) {
    if ((!targets || targets.length === 0) && this._radarNodes.size === 0) return;
    const layer = this._ensureRadarLayer();
    if (!layer || !camera) return;

    if (!targets || targets.length === 0) {
      this.clearRadar();
      return;
    }

    const seen = new Set();
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    const margin = 42;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rx = Math.max(80, cx - margin);
    const ry = Math.max(80, cy - margin - 26);

    camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    if (_camForward.lengthSq() > 1e-6) _camForward.normalize();
    _camRight.crossVectors(_camForward, THREE.Object3D.DEFAULT_UP).normalize();

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (!t || !t.id || !t.worldPos) continue;

      _projVec.set(t.worldPos.x, t.worldPos.y, t.worldPos.z).project(camera);
      const onScreen = _projVec.z >= -1 && _projVec.z <= 1 && Math.abs(_projVec.x) <= 0.92 && Math.abs(_projVec.y) <= 0.88;
      if (onScreen && !t.alwaysShow) continue;

      seen.add(t.id);
      let entry = this._radarNodes.get(t.id);
      if (!entry) {
        const node = document.createElement('div');
        node.className = `edge-radar-pill radar-${t.type || 'voice'}`;
        node.innerHTML = `<span class="radar-arrow">▲</span><span class="radar-icon"></span><span class="radar-text"></span>`;
        layer.appendChild(node);
        entry = {
          node,
          arrow: node.querySelector('.radar-arrow'),
          icon: node.querySelector('.radar-icon'),
          text: node.querySelector('.radar-text'),
          cls: node.className,
          x: -9999,
          y: -9999,
          deg: -9999,
          iconTxt: '',
          labelTxt: '',
        };
        this._radarNodes.set(t.id, entry);
      }

      // Compute horizontal angle relative to camera forward
      _toTarget.set(t.worldPos.x - camera.position.x, 0, t.worldPos.z - camera.position.z);
      const dist = _toTarget.length();
      if (dist > 0.001) _toTarget.divideScalar(dist);
      const fwdDot = _toTarget.dot(_camForward);
      const rightDot = _toTarget.dot(_camRight);
      const screenAngle = Math.atan2(-fwdDot, rightDot); // 0 = right, -PI/2 = top

      const px = Math.round(cx + Math.cos(screenAngle) * rx);
      const py = Math.round(cy + Math.sin(screenAngle) * ry);
      const deg = Math.round((screenAngle * 180) / Math.PI + 90);

      if (px !== entry.x || py !== entry.y) {
        entry.x = px;
        entry.y = py;
        entry.node.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%)`;
      }
      const nextCls = `edge-radar-pill radar-${t.type || 'voice'}${t.urgent ? ' urgent' : ''}`;
      if (entry.cls !== nextCls) {
        entry.cls = nextCls;
        entry.node.className = nextCls;
      }
      if (entry.arrow && entry.deg !== deg) {
        entry.deg = deg;
        entry.arrow.style.transform = `rotate(${deg}deg)`;
      }
      const nextIcon = t.icon || '📍';
      if (entry.icon && entry.iconTxt !== nextIcon) {
        entry.iconTxt = nextIcon;
        entry.icon.textContent = nextIcon;
      }
      const distLabel = `${t.label || ''} ${Math.round(dist)}m`.trim();
      if (entry.text && entry.labelTxt !== distLabel) {
        entry.labelTxt = distLabel;
        entry.text.textContent = distLabel;
      }
    }

    for (const [id, entry] of this._radarNodes) {
      if (!seen.has(id)) {
        entry.node.remove();
        this._radarNodes.delete(id);
      }
    }
  }

  clearRadar() {
    for (const entry of this._radarNodes.values()) entry.node.remove();
    this._radarNodes.clear();
  }

  updateHpBar({ visible, hp = 100, maxHp = 100 } = {}) {
    if (typeof document === 'undefined') return;
    const bar = document.getElementById('playerHpBar');
    if (!bar) return;
    bar.classList.toggle('hidden', !visible);
    if (!visible) return;
    const valEl = document.getElementById('hpValue');
    const fillEl = document.getElementById('hpFill');
    const clamped = Math.max(0, Math.min(maxHp, Math.round(hp)));
    if (valEl) valEl.textContent = `${clamped}/${maxHp}`;
    if (fillEl) {
      const pct = Math.max(0, Math.min(100, (clamped / Math.max(1, maxHp)) * 100));
      fillEl.style.width = `${pct}%`;
      if (pct > 55) fillEl.style.background = 'linear-gradient(90deg, #22c55e, #4ade80)';
      else if (pct > 25) fillEl.style.background = 'linear-gradient(90deg, #eab308, #facc15)';
      else fillEl.style.background = 'linear-gradient(90deg, #ef4444, #f87171)';
    }
  }

  updateScoreboard(title, sortedEntries = []) {
    if (typeof document === 'undefined') return;
    let board = document.getElementById('minigameBoard');
    if (!board) {
      board = document.createElement('div');
      board.id = 'minigameBoard';
      board.className = 'minigame-board';
      document.body.appendChild(board);
    }
    if (!sortedEntries.length) {
      board.classList.add('hidden');
      return;
    }
    board.classList.remove('hidden');
    let html = `<h4>🏆 ${this._esc(title || 'BẢNG CHIẾN ĐẤU')}</h4><div class="mg-list">`;
    sortedEntries.slice(0, 5).forEach((entry, idx) => {
      const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '•';
      html += `<div class="mg-row"><span>${medal} ${this._esc(entry.name)}</span><b>${Number(entry.score) || 0}</b></div>`;
    });
    html += `</div>`;
    board.innerHTML = html;
  }
}
