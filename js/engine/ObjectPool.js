import * as THREE from 'three';

/**
 * Zero-GC reusable object pool for projectiles, balls, and temporary gameplay entities.
 */
export class ObjectPool {
  constructor(factory, reset = null, initialSize = 0) {
    this._factory = factory;
    this._reset = reset;
    this._free = [];
    this.createdCount = 0;
    for (let i = 0; i < initialSize; i++) {
      this._free.push(this._create());
    }
  }

  _create() {
    this.createdCount += 1;
    return this._factory();
  }

  acquire() {
    const item = this._free.length > 0 ? this._free.pop() : this._create();
    if (this._reset) this._reset(item);
    return item;
  }

  release(item) {
    if (!item) return;
    if (item.visible !== undefined) item.visible = false;
    this._free.push(item);
  }

  get available() {
    return this._free.length;
  }
}

/**
 * Single-draw-call InstancedMesh spark/particle pool to eliminate GC churn from
 * snowballs, fireworks, confetti, and hit bursts.
 */
export class InstancedSparkPool {
  constructor(sceneOrGroup, { maxCount = 512, radius = 0.14 } = {}) {
    this.maxCount = maxCount;
    this.geo = new THREE.SphereGeometry(radius, 6, 5);
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, maxCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    sceneOrGroup.add(this.mesh);

    this.items = [];
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
  }

  spawn({ x, y, z, vx = 0, vy = 0, vz = 0, color = 0xffffff, scale = 1, maxLife = 0.8, gravity = -9.8, drag = 0.96 } = {}) {
    if (this.items.length >= this.maxCount) {
      // Recycle oldest spark instead of allocating or exceeding instance buffer
      this.items.shift();
    }
    this.items.push({
      x, y, z, vx, vy, vz,
      color, scale,
      life: 0,
      maxLife: Math.max(0.05, maxLife),
      gravity,
      drag,
    });
  }

  burst(origin, { count = 24, colors = [0xffffff], speedMin = 3, speedMax = 10, upBias = 2, maxLife = 0.9, scale = 1, gravity = -11 } = {}) {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      const col = colors[i % colors.length];
      this.spawn({
        x: origin.x,
        y: origin.y,
        z: origin.z,
        vx: Math.sin(phi) * Math.cos(theta) * sp,
        vy: Math.cos(phi) * sp + upBias,
        vz: Math.sin(phi) * Math.sin(theta) * sp,
        color: col,
        scale: scale * (0.7 + Math.random() * 0.6),
        maxLife: maxLife * (0.7 + Math.random() * 0.5),
        gravity,
      });
    }
  }

  update(dt) {
    if (this.items.length === 0) {
      if (this.mesh.count !== 0) {
        this.mesh.count = 0;
        this.mesh.instanceMatrix.needsUpdate = true;
      }
      return;
    }

    const dragPow = Math.min(1, dt * 60);
    let writeIdx = 0;
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      p.life += dt;
      if (p.life >= p.maxLife) continue;

      const damp = Math.pow(p.drag, dragPow);
      p.vx *= damp;
      p.vz *= damp;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.06) {
        p.y = 0.06;
        p.vy = -p.vy * 0.3;
      }

      const fade = Math.max(0.01, 1 - p.life / p.maxLife);
      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.scale.setScalar(p.scale * fade);
      this._dummy.updateMatrix();
      this.mesh.setMatrixAt(writeIdx, this._dummy.matrix);
      this._color.set(p.color);
      this.mesh.setColorAt(writeIdx, this._color);

      if (writeIdx !== i) this.items[writeIdx] = p;
      writeIdx += 1;
    }

    this.items.length = writeIdx;
    this.mesh.count = writeIdx;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() {
    this.items.length = 0;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.clear();
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}

/**
 * Batches an array of static Three.js groups/meshes into shared InstancedMesh draw calls
 * grouped by (geometry.uuid, material.uuid). Preserves world transforms accurately.
 */
export function buildInstancedBatchesFromGroups(groups) {
  const buckets = new Map();
  const invRoot = new THREE.Matrix4();

  for (const grp of groups) {
    if (!grp) continue;
    grp.updateMatrixWorld(true);
    grp.traverse((child) => {
      if (!child.isMesh || child.isInstancedMesh || !child.geometry || !child.material || Array.isArray(child.material)) return;
      const key = `${child.geometry.uuid}:${child.material.uuid}:${child.castShadow ? 1 : 0}:${child.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          geometry: child.geometry,
          material: child.material,
          castShadow: child.castShadow,
          receiveShadow: child.receiveShadow,
          matrices: [],
        };
        buckets.set(key, bucket);
      }
      bucket.matrices.push(child.matrixWorld.clone());
    });
  }

  const out = new THREE.Group();
  out.name = 'InstancedPropBatch';
  for (const bucket of buckets.values()) {
    const im = new THREE.InstancedMesh(bucket.geometry, bucket.material, bucket.matrices.length);
    im.castShadow = bucket.castShadow;
    im.receiveShadow = bucket.receiveShadow;
    for (let i = 0; i < bucket.matrices.length; i++) {
      invRoot.copy(bucket.matrices[i]);
      im.setMatrixAt(i, invRoot);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere?.();
    out.add(im);
  }
  return out;
}
