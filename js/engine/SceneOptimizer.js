import * as THREE from 'three';

function mergeNormalizedGeometries(geometries, keepUv) {
  let totalVerts = 0;
  for (let i = 0; i < geometries.length; i++) {
    const pos = geometries[i]?.attributes?.position;
    if (!pos) return null;
    totalVerts += pos.count;
  }
  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = keepUv ? new Float32Array(totalVerts * 2) : null;

  let offset = 0;
  for (let i = 0; i < geometries.length; i++) {
    const g = geometries[i];
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = keepUv ? g.attributes.uv : null;
    const count = pos.count;
    for (let v = 0; v < count; v++) {
      const i3 = (offset + v) * 3;
      positions[i3] = pos.getX(v);
      positions[i3 + 1] = pos.getY(v);
      positions[i3 + 2] = pos.getZ(v);
      if (norm) {
        normals[i3] = norm.getX(v);
        normals[i3 + 1] = norm.getY(v);
        normals[i3 + 2] = norm.getZ(v);
      }
      if (uvs && uv) {
        const i2 = (offset + v) * 2;
        uvs[i2] = uv.getX(v);
        uvs[i2 + 1] = uv.getY(v);
      }
    }
    offset += count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();

/**
 * Detects empty no-op `userData.update = () => {}` placeholders (e.g. love_seat.js)
 * so static models aren't misclassified as animated every frame.
 */
export function isMeaningfulUpdateFn(fn) {
  if (typeof fn !== 'function') return false;
  const compact = fn.toString().replace(/\s+/g, '');
  return compact !== '()=>{}' && compact !== 'function(){}' && compact !== 'functionupdate(){}';
}

/**
 * Converts low-metalness mapless/diffuse-only MeshStandardMaterial / MeshPhysicalMaterial
 * into lightweight MeshLambertMaterial (~3-5x cheaper GPU fragment shader on integrated GPUs).
 */
export function toFastMaterial(material) {
  if (!material) return material;
  if (Array.isArray(material)) return material.map(toFastMaterial);
  if (material.isMeshLambertMaterial || material.isMeshBasicMaterial || material.isSpriteMaterial) {
    return material;
  }

  const isPbr = material.isMeshStandardMaterial || material.isMeshPhysicalMaterial;
  if (!isPbr) return material;

  const hasComplexPbrMaps = !!(
    material.normalMap ||
    material.roughnessMap ||
    material.metalnessMap ||
    material.envMap ||
    material.bumpMap ||
    material.displacementMap ||
    material.transmission > 0
  );
  const metalness = Number(material.metalness) || 0;

  // Matte / stylized diffuse materials -> MeshLambertMaterial
  if (!hasComplexPbrMaps && metalness <= 0.22) {
    const fast = new THREE.MeshLambertMaterial({
      color: material.color ? material.color.clone() : new THREE.Color(0xffffff),
      emissive: material.emissive ? material.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: material.emissiveIntensity ?? 1,
      map: material.map || null,
      alphaMap: material.alphaMap || null,
      transparent: !!material.transparent,
      opacity: material.opacity ?? 1,
      alphaTest: material.alphaTest ?? 0,
      depthWrite: material.depthWrite ?? true,
      depthTest: material.depthTest ?? true,
      side: material.side ?? THREE.FrontSide,
      flatShading: !!material.flatShading,
      vertexColors: !!material.vertexColors,
    });
    fast.name = material.name || '';
    if (material.userData?.shared) fast.userData = { shared: true };
    return fast;
  }

  // Metallic MeshPhysicalMaterial (clearcoat/sheen) -> lighter MeshStandardMaterial
  if (material.isMeshPhysicalMaterial) {
    const std = new THREE.MeshStandardMaterial({
      color: material.color ? material.color.clone() : new THREE.Color(0xffffff),
      emissive: material.emissive ? material.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: material.emissiveIntensity ?? 1,
      roughness: material.roughness ?? 0.5,
      metalness: material.metalness ?? 0.2,
      map: material.map || null,
      transparent: !!material.transparent,
      opacity: material.opacity ?? 1,
      side: material.side ?? THREE.FrontSide,
      flatShading: !!material.flatShading,
      vertexColors: !!material.vertexColors,
    });
    std.name = material.name || '';
    if (material.userData?.shared) std.userData = { shared: true };
    return std;
  }

  return material;
}

/**
 * Canonical signature for deduplicating identical procedural materials created inside loops.
 */
export function getMaterialSignature(m) {
  if (!m) return 'none';
  const type = m.type || 'Material';
  const color = m.color ? m.color.getHexString() : 'none';
  const emissive = m.emissive ? m.emissive.getHexString() : 'none';
  const emi = Math.round((m.emissiveIntensity ?? 1) * 100);
  const rough = m.roughness !== undefined ? Math.round(m.roughness * 20) : -1;
  const metal = m.metalness !== undefined ? Math.round(m.metalness * 20) : -1;
  const opa = Math.round((m.opacity ?? 1) * 100);
  const trans = m.transparent ? 1 : 0;
  const at = Math.round((m.alphaTest ?? 0) * 100);
  const dw = m.depthWrite === false ? 0 : 1;
  const dt = m.depthTest === false ? 0 : 1;
  const side = m.side ?? 0;
  const flat = m.flatShading ? 1 : 0;
  const vc = m.vertexColors ? 1 : 0;
  const mapId = m.map?.uuid || '0';
  const alphaId = m.alphaMap?.uuid || '0';
  const normId = m.normalMap?.uuid || '0';
  return `${type}|${color}|${emissive}|${emi}|${rough}|${metal}|${opa}|${trans}|${at}|${dw}|${dt}|${side}|${flat}|${vc}|${mapId}|${alphaId}|${normId}`;
}

/**
 * Subsamples overly dense decorative InstancedMeshes (e.g. 480-sphere sofa fuzz,
 * 640-bead throne trims, 1970-leaf kumquat trees) evenly while preserving visual fullness.
 */
export function decimateInstancedMesh(im, maxCount = 64) {
  if (!im?.isInstancedMesh || !Number.isFinite(maxCount) || maxCount < 1) return false;
  const oldCount = im.count;
  if (oldCount <= maxCount) return false;

  const boost = Math.min(1.28, Math.pow(oldCount / maxCount, 0.14));
  const hasColor = !!im.instanceColor;

  for (let i = 0; i < maxCount; i++) {
    const srcIdx = Math.min(oldCount - 1, Math.floor((i * oldCount) / maxCount));
    im.getMatrixAt(srcIdx, _mat4);
    _mat4.decompose(_pos, _quat, _scale);
    _scale.multiplyScalar(boost);
    _mat4.compose(_pos, _quat, _scale);
    im.setMatrixAt(i, _mat4);
    if (hasColor) {
      im.getColorAt(srcIdx, _col);
      im.setColorAt(i, _col);
    }
  }

  im.count = maxCount;
  im.instanceMatrix.needsUpdate = true;
  if (hasColor && im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = false;
  return true;
}

function countStats(root) {
  let drawCalls = 0;
  let tris = 0;
  root.traverse((c) => {
    if (!c.visible) return;
    if (c.isInstancedMesh) {
      drawCalls += 1;
      const g = c.geometry;
      const per = g?.index ? g.index.count / 3 : (g?.attributes?.position ? g.attributes.position.count / 3 : 0);
      tris += per * c.count;
    } else if (c.isMesh) {
      drawCalls += 1;
      const g = c.geometry;
      tris += g?.index ? g.index.count / 3 : (g?.attributes?.position ? g.attributes.position.count / 3 : 0);
    }
  });
  return { drawCalls, tris: Math.round(tris) };
}

function prepareGeometryForMerge(geometry, matrix, keepUv) {
  let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (!g.attributes.position) return null;

  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName === 'position' || attrName === 'normal') continue;
    if (attrName === 'uv' && keepUv) continue;
    g.deleteAttribute(attrName);
  }
  g.clearGroups();
  g.applyMatrix4(matrix);
  if (matrix.determinant() < 0) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a = i + 1;
      const b = i + 2;
      const px = pos.getX(a), py = pos.getY(a), pz = pos.getZ(a);
      pos.setXYZ(a, pos.getX(b), pos.getY(b), pos.getZ(b));
      pos.setXYZ(b, px, py, pz);
      if (norm) {
        const nx = norm.getX(a), ny = norm.getY(a), nz = norm.getZ(a);
        norm.setXYZ(a, norm.getX(b), norm.getY(b), norm.getZ(b));
        norm.setXYZ(b, nx, ny, nz);
      }
      if (uv) {
        const ux = uv.getX(a), uy = uv.getY(a);
        uv.setXY(a, uv.getX(b), uv.getY(b));
        uv.setXY(b, ux, uy);
      }
    }
  }
  return g;
}

/**
 * Optimizes a static 3D model hierarchy in-place:
 * 1. Deduplicates identical procedural materials & converts non-metallic PBR to fast MeshLambertMaterial
 * 2. Decimates micro-decorative InstancedMeshes to sane triangle budgets
 * 3. Merges static child meshes sharing the same material into 1 draw call per material
 */
export function optimizeStaticHierarchy(
  root,
  {
    maxInstancedDecor = 72,
    convertLambert = true,
    mergeStatic = true,
    skipSubtreePredicate = null,
  } = {}
) {
  if (!root?.isObject3D) return { beforeDrawCalls: 0, afterDrawCalls: 0, beforeTris: 0, afterTris: 0, mergedGroups: 0 };

  const before = countStats(root);
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();

  const matPool = new Map();
  const dedupMat = (m) => {
    const converted = convertLambert ? toFastMaterial(m) : m;
    if (Array.isArray(converted)) return converted.map(dedupMat);
    const sig = getMaterialSignature(converted);
    if (!matPool.has(sig)) {
      matPool.set(sig, converted);
    }
    return matPool.get(sig);
  };

  const buckets = new Map();
  const isProtected = (node) => {
    if (!node) return false;
    if (node.userData?.spin || node.userData?.bob || node.userData?.flames || node.userData?.keepSeparate) return true;
    if (node.userData?.envelopes) return true;
    if (/^statue-ong-/.test(node.name || '')) return true;
    if (skipSubtreePredicate && skipSubtreePredicate(node)) return true;
    return false;
  };

  const walk = (node, protectedAncestor) => {
    const nodeProtected = protectedAncestor || (node !== root && isProtected(node));

    if (node.isInstancedMesh) {
      if (node.material) node.material = dedupMat(node.material);
      if (!nodeProtected && node.count > maxInstancedDecor) {
        // Keep foliage-heavy trees slightly fuller than tiny chair fuzz
        const cap = node.count >= 1000 ? Math.max(maxInstancedDecor, 120) : maxInstancedDecor;
        decimateInstancedMesh(node, cap);
      }
      return;
    }

    if (node.isMesh && !node.isSkinnedMesh) {
      if (node.material) node.material = dedupMat(node.material);

      // Disable shadow casting on microscopic detail meshes (buttons, berries, pins)
      if (node.castShadow && node.geometry) {
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
        if (node.geometry.boundingBox) {
          _box.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
          _box.getSize(_size);
          if (_size.x * _size.y * _size.z < 0.004) {
            node.castShadow = false;
          }
        }
      }

      if (
        mergeStatic &&
        !nodeProtected &&
        node.visible &&
        node.geometry &&
        node.geometry.attributes?.position &&
        node.material &&
        !Array.isArray(node.material) &&
        node.children.length === 0
      ) {
        const sig = getMaterialSignature(node.material);
        let bucket = buckets.get(sig);
        if (!bucket) {
          bucket = { material: node.material, items: [], castShadow: false, receiveShadow: false };
          buckets.set(sig, bucket);
        }
        bucket.items.push(node);
        if (node.castShadow) bucket.castShadow = true;
        if (node.receiveShadow) bucket.receiveShadow = true;
      }
      return;
    }

    // Recurse over a shallow snapshot of children
    const children = node.children ? [...node.children] : [];
    for (let i = 0; i < children.length; i++) {
      walk(children[i], nodeProtected);
    }
  };

  walk(root, false);

  let mergedGroups = 0;
  if (mergeStatic) {
    for (const bucket of buckets.values()) {
      if (bucket.items.length < 2) continue;

      const needsUv = !!(bucket.material.map || bucket.material.alphaMap || bucket.material.normalMap);
      const allHaveUv = bucket.items.every((m) => !!m.geometry.attributes?.uv);
      const keepUv = needsUv && allHaveUv;
      if (needsUv && !allHaveUv) continue; // Don't break textured meshes with mixed UVs

      const prepared = [];
      let ok = true;
      for (let i = 0; i < bucket.items.length; i++) {
        const mesh = bucket.items[i];
        const localMat = invRoot.clone().multiply(mesh.matrixWorld);
        const pg = prepareGeometryForMerge(mesh.geometry, localMat, keepUv);
        if (!pg) {
          ok = false;
          break;
        }
        prepared.push(pg);
      }

      if (!ok || prepared.length < 2) {
        prepared.forEach((g) => g.dispose());
        continue;
      }

      let merged = null;
      try {
        merged = mergeNormalizedGeometries(prepared, keepUv);
      } catch {
        merged = null;
      }
      prepared.forEach((g) => g.dispose());

      if (!merged) continue;
      merged.computeBoundingSphere();

      const mergedMesh = new THREE.Mesh(merged, bucket.material);
      mergedMesh.name = 'MergedStaticBatch';
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = bucket.receiveShadow;
      root.add(mergedMesh);

      for (let i = 0; i < bucket.items.length; i++) {
        const old = bucket.items[i];
        old.parent?.remove(old);
        if (old.geometry && !old.geometry.userData?.shared) old.geometry.dispose();
      }
      mergedGroups += 1;
    }

    // Prune now-empty intermediate Groups (never touch root or labeled/userData groups)
    const prune = (node) => {
      const kids = node.children ? [...node.children] : [];
      for (const k of kids) prune(k);
      if (
        node !== root &&
        node.isGroup &&
        node.children.length === 0 &&
        !node.name &&
        Object.keys(node.userData || {}).length === 0
      ) {
        node.parent?.remove(node);
      }
    };
    prune(root);
  }

  const after = countStats(root);
  return {
    beforeDrawCalls: before.drawCalls,
    afterDrawCalls: after.drawCalls,
    beforeTris: before.tris,
    afterTris: after.tris,
    mergedGroups,
  };
}

/**
 * Lightweight pass for animated models (preserves child hierarchy & animated object references):
 * deduplicates/converts materials to fast Lambert, decimates huge decorative InstancedMeshes,
 * and disables castShadow on microscopic parts.
 */
export function optimizeAnimatedHierarchy(root, { maxInstancedDecor = 64, convertLambert = true } = {}) {
  if (!root?.isObject3D) return;
  const matPool = new Map();
  const dedupMat = (m) => {
    const converted = convertLambert ? toFastMaterial(m) : m;
    if (Array.isArray(converted)) return converted.map(dedupMat);
    const sig = getMaterialSignature(converted);
    if (!matPool.has(sig)) matPool.set(sig, converted);
    return matPool.get(sig);
  };

  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (node.isInstancedMesh) {
      if (node.material) node.material = dedupMat(node.material);
      if (node.count > maxInstancedDecor) {
        decimateInstancedMesh(node, maxInstancedDecor);
      }
      return;
    }
    if (node.isMesh) {
      if (node.material) node.material = dedupMat(node.material);
      if (node.castShadow && node.geometry) {
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
        if (node.geometry.boundingBox) {
          _box.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
          _box.getSize(_size);
          if (_size.x * _size.y * _size.z < 0.005) {
            node.castShadow = false;
          }
        }
      }
    }
  });
}
