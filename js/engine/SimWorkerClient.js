import {
  computeVampirePath,
  simulatePlinkoTrajectory,
  filterWalkablePoints,
} from '../workers/sim-worker.js';

/**
 * Main-thread async client for the background simulation Web Worker.
 * Automatically falls back to synchronous in-process execution if Web Workers
 * are unavailable (e.g., Node.js test runtime or restricted CSP/sandbox).
 */
export class SimWorkerClient {
  constructor() {
    this.worker = null;
    this.nextId = 1;
    this.pending = new Map();
    this.usingWorker = false;

    if (typeof Worker !== 'undefined' && typeof window !== 'undefined') {
      try {
        this.worker = new Worker(new URL('../workers/sim-worker.js', import.meta.url), { type: 'module' });
        this.usingWorker = true;
        this.worker.onmessage = (event) => {
          const { id, ok, result, error } = event.data || {};
          const entry = this.pending.get(id);
          if (!entry) return;
          this.pending.delete(id);
          if (ok) entry.resolve(result);
          else entry.reject(new Error(error || 'Worker task failed'));
        };
        this.worker.onerror = () => {
          // Graceful fallback on worker boot/runtime failure
          this.usingWorker = false;
          for (const entry of this.pending.values()) {
            entry.resolve(entry.fallback());
          }
          this.pending.clear();
          try { this.worker?.terminate(); } catch {}
          this.worker = null;
        };
      } catch {
        this.worker = null;
        this.usingWorker = false;
      }
    }
  }

  _dispatch(type, payload, fallback) {
    if (!this.worker || !this.usingWorker) {
      return Promise.resolve(fallback());
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, fallback });
      try {
        this.worker.postMessage({ id, type, payload });
      } catch {
        this.pending.delete(id);
        resolve(fallback());
      }
    });
  }

  computeVampirePath(payload) {
    return this._dispatch('vampire_path', payload, () => computeVampirePath(payload));
  }

  simulatePlinko(payload) {
    return this._dispatch('plinko_sim', payload, () => simulatePlinkoTrajectory(payload));
  }

  filterWalkablePoints(payload) {
    return this._dispatch('grid_filter', payload, () => filterWalkablePoints(payload));
  }

  dispose() {
    for (const entry of this.pending.values()) {
      entry.resolve(entry.fallback());
    }
    this.pending.clear();
    if (this.worker) {
      try { this.worker.terminate(); } catch {}
      this.worker = null;
      this.usingWorker = false;
    }
  }
}

let sharedClient = null;
export function getSimWorker() {
  if (!sharedClient) sharedClient = new SimWorkerClient();
  return sharedClient;
}
