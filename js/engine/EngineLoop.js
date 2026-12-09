/**
 * Fixed-timestep simulation loop with clamped deltaTime, render interpolation alpha,
 * Hit-Stop freeze frames (game feel), Screen Shake impulse, and FPS telemetry.
 */
export class EngineLoop {
  constructor({
    fixedStep = 1 / 60,
    maxDelta = 0.05,
    maxSubSteps = 4,
    onFixedUpdate = () => {},
    onRender = () => {},
    onFpsSample = () => {},
  } = {}) {
    this.fixedStep = fixedStep;
    this.maxDelta = maxDelta;
    this.maxSubSteps = maxSubSteps;
    this.onFixedUpdate = onFixedUpdate;
    this.onRender = onRender;
    this.onFpsSample = onFpsSample;

    this.running = false;
    this.rafId = 0;
    this.lastNow = 0;
    this.accumulator = 0;

    // FPS tracking
    this.fpsFrames = 0;
    this.fpsLastSample = 0;
    this.currentFps = 60;

    // Game-feel: Hit-Stop & Screen Shake
    this.hitStopRemaining = 0;
    this.shakeTime = 0;
    this.shakeDuration = 0;
    this.shakeIntensity = 0;
    this.shakeOffset = { x: 0, y: 0, z: 0 };

    this._tick = this._tick.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    const now = performance.now();
    this.lastNow = now;
    this.fpsLastSample = now;
    this.fpsFrames = 0;
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  /**
   * Brief impact freeze-frame (e.g. 30ms on snowball/Cupid hit or Lantern Parry).
   */
  triggerHitStop(durationMs = 30) {
    this.hitStopRemaining = Math.max(this.hitStopRemaining, Math.min(0.12, durationMs / 1000));
  }

  /**
   * Camera impulse shake decaying smoothly over durationMs.
   */
  triggerScreenShake(intensity = 0.18, durationMs = 220) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(this.shakeDuration, durationMs / 1000);
    this.shakeTime = this.shakeDuration;
  }

  _updateShake(dt) {
    if (this.shakeTime > 0 && this.shakeDuration > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const ratio = this.shakeTime / this.shakeDuration;
      const amp = this.shakeIntensity * ratio * ratio;
      this.shakeOffset.x = (Math.random() * 2 - 1) * amp;
      this.shakeOffset.y = (Math.random() * 2 - 1) * amp * 0.7;
      this.shakeOffset.z = (Math.random() * 2 - 1) * amp * 0.5;
      if (this.shakeTime <= 0) {
        this.shakeIntensity = 0;
        this.shakeDuration = 0;
        this.shakeOffset.x = 0;
        this.shakeOffset.y = 0;
        this.shakeOffset.z = 0;
      }
    } else {
      this.shakeOffset.x = 0;
      this.shakeOffset.y = 0;
      this.shakeOffset.z = 0;
    }
  }

  /**
   * Pure deterministic step helper (also unit-testable in Node!).
   */
  stepFrame(now) {
    if (!this.lastNow) this.lastNow = now;
    const rawDt = Math.max(0, (now - this.lastNow) / 1000);
    this.lastNow = now;

    // Clamp deltaTime so returning from a background tab never jumps or tunnels through walls
    const dt = Math.min(this.maxDelta, rawDt);

    // FPS telemetry
    this.fpsFrames += 1;
    if (now - this.fpsLastSample >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / Math.max(1, now - this.fpsLastSample));
      this.fpsFrames = 0;
      this.fpsLastSample = now;
      this.onFpsSample(this.currentFps, now);
    }

    this._updateShake(dt);

    // Hit-stop freezes simulation physics briefly while still rendering shake/flash
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - dt);
      const alpha = this.accumulator / this.fixedStep;
      this.onRender(0, alpha, now, this.shakeOffset);
      return { dt: 0, steps: 0, alpha, hitStopped: true };
    }

    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < this.maxSubSteps) {
      this.onFixedUpdate(this.fixedStep, now);
      this.accumulator -= this.fixedStep;
      steps += 1;
    }
    // Discard excess backlog to prevent spiral of death on very slow frames
    if (this.accumulator > this.fixedStep * this.maxSubSteps) {
      this.accumulator = 0;
    }

    const alpha = Math.min(1, Math.max(0, this.accumulator / this.fixedStep));
    this.onRender(dt, alpha, now, this.shakeOffset);
    return { dt, steps, alpha, hitStopped: false };
  }

  _tick(now) {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this._tick);
    this.stepFrame(now);
  }
}
