import assert from 'node:assert/strict';
import test from 'node:test';

// Stub minimal browser globals so js/audio.js imports cleanly under Node
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

import { setBgmDuck, setVampireTension, getAdaptiveAudioState } from '../js/audio.js';

test('Adaptive Audio: setBgmDuck ref-counts multiple ducking sources and computes min gain/cutoff', () => {
  setBgmDuck('tv', { active: false });
  setBgmDuck('voice', { active: false });
  let st = getAdaptiveAudioState();
  assert.equal(st.activeSources.length, 0);
  assert.equal(st.duckGain, 1);
  assert.equal(st.cutoffHz, 20000);

  setBgmDuck('voice', { active: true, gain: 0.35, cutoffHz: 1200 });
  st = getAdaptiveAudioState();
  assert.deepEqual(st.activeSources, ['voice']);
  assert.ok(Math.abs(st.duckGain - 0.35) < 1e-6);
  assert.equal(st.cutoffHz, 1200);

  // TV ducking is stronger (0.24 / 900Hz) -> should win while both active
  setBgmDuck('tv', { active: true, gain: 0.24, cutoffHz: 900 });
  st = getAdaptiveAudioState();
  assert.equal(st.activeSources.length, 2);
  assert.ok(Math.abs(st.duckGain - 0.24) < 1e-6);
  assert.equal(st.cutoffHz, 900);

  // Releasing TV must keep voice ducking active instead of restoring 100% prematurely
  setBgmDuck('tv', { active: false });
  st = getAdaptiveAudioState();
  assert.deepEqual(st.activeSources, ['voice']);
  assert.ok(Math.abs(st.duckGain - 0.35) < 1e-6);
  assert.equal(st.cutoffHz, 1200);

  setBgmDuck('voice', { active: false });
  st = getAdaptiveAudioState();
  assert.equal(st.activeSources.length, 0);
  assert.equal(st.duckGain, 1);
});

test('Adaptive Audio: setVampireTension clamps smoothly within [0, 1]', () => {
  setVampireTension(1.8);
  assert.equal(getAdaptiveAudioState().vampireTension, 1);
  setVampireTension(-0.4);
  assert.equal(getAdaptiveAudioState().vampireTension, 0);
  setVampireTension(0.65);
  assert.ok(Math.abs(getAdaptiveAudioState().vampireTension - 0.65) < 1e-6);
  setVampireTension(0);
  assert.equal(getAdaptiveAudioState().vampireTension, 0);
});
