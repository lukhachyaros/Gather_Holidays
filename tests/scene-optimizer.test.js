import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from '../vendor/three/build/three.module.js';

async function loadSceneOptimizer() {
  const threeUrl = pathToFileURL(path.resolve('./vendor/three/build/three.module.js')).href;
  const src = fs
    .readFileSync(path.resolve('./js/engine/SceneOptimizer.js'), 'utf8')
    .replace(/from\s+['"]three['"]/g, `from '${threeUrl}'`);
  const dataUrl = `data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

test('SceneOptimizer merges duplicate-material static meshes into Lambert batches and preserves animated/sprite nodes', async () => {
  const { optimizeStaticHierarchy, isMeaningfulUpdateFn } = await loadSceneOptimizer();

  assert.equal(isMeaningfulUpdateFn(() => {}), false);
  assert.equal(isMeaningfulUpdateFn(function () {}), false);
  assert.equal(isMeaningfulUpdateFn((t) => t + 1), true);

  const root = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  for (let i = 0; i < 60; i++) {
    // Separate MeshStandardMaterial instances with identical visual parameters (common in procedural design_model loops)
    const m = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? '#8d0f20' : '#4a2a1a', roughness: 0.9 }));
    m.position.set(i * 0.1, 0.5, 0);
    root.add(m);
  }

  // Animated spinner child must NOT be merged away
  const spinner = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: '#ffd60a', metalness: 0.6 }));
  spinner.userData.spin = true;
  root.add(spinner);

  // Oversized decorative InstancedMesh (480 spheres) should be decimated cleanly
  const fuzz = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), 480);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 480; i++) {
    dummy.position.set(i * 0.01, 1, 0);
    dummy.updateMatrix();
    fuzz.setMatrixAt(i, dummy.matrix);
  }
  root.add(fuzz);

  const stats = optimizeStaticHierarchy(root, { maxInstancedDecor: 48 });
  assert.equal(stats.beforeDrawCalls, 62);
  assert.equal(stats.afterDrawCalls, 4); // 2 merged matte Lambert batches + 1 spinner + 1 decimated fuzz InstancedMesh
  assert.equal(fuzz.count, 48);
  assert.ok(fuzz.material.isMeshLambertMaterial);
  assert.ok(root.children.includes(spinner));
  assert.ok(spinner.material.isMeshStandardMaterial, 'High-metalness material remains Standard');
  assert.ok(stats.afterTris < stats.beforeTris, 'Decimated fuzz reduces total triangle count');
});

test('buildInstancedBatchesFromGroups batches static meshes and skips nested InstancedMeshes', async () => {
  const threeUrl = pathToFileURL(path.resolve('./vendor/three/build/three.module.js')).href;
  const src = fs
    .readFileSync(path.resolve('./js/engine/ObjectPool.js'), 'utf8')
    .replace(/from\s+['"]three['"]/g, `from '${threeUrl}'`);
  const { buildInstancedBatchesFromGroups } = await import(`data:text/javascript;base64,${Buffer.from(src, 'utf8').toString('base64')}`);

  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0x8d0f20 });
  const fuzzGeo = new THREE.SphereGeometry(1, 6, 5);
  const fuzzMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

  const groups = [0, 1, 2].map((i) => {
    const g = new THREE.Group();
    g.position.set(i * 3, 0, 0);
    g.add(new THREE.Mesh(geo, mat));
    const im = new THREE.InstancedMesh(fuzzGeo, fuzzMat, 12);
    g.add(im);
    return g;
  });

  const batch = buildInstancedBatchesFromGroups(groups);
  assert.equal(batch.children.length, 1, 'Only the shared plain Mesh should be batched, never nested InstancedMesh');
  assert.equal(batch.children[0].count, 3);
  assert.equal(batch.children[0].geometry, geo);
});
