/**
 * Interactive Pointer, Touch & Ripple Physics Engine.
 * Tracks smooth cursor/touch position, velocity, and expanding ripple rings
 * relative to the ASCII canvas coordinate space.
 */

export class InteractionEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this._pointer = {
      active: false,
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      vx: 0,
      vy: 0,
    };
    this._ripples = [];
    this._lastSwipeRipple = 0;

    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);

    canvas.addEventListener('pointermove', this._onPointerMove, { passive: true });
    canvas.addEventListener('pointerdown', this._onPointerDown, { passive: true });
    canvas.addEventListener('pointerleave', this._onPointerLeave, { passive: true });
    canvas.addEventListener('pointercancel', this._onPointerLeave, { passive: true });
  }

  _toCanvasCoords(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  _handlePointerMove(event) {
    const pos = this._toCanvasCoords(event);
    if (!this._pointer.active) {
      this._pointer.x = pos.x;
      this._pointer.y = pos.y;
    }
    this._pointer.active = true;
    this._pointer.targetX = pos.x;
    this._pointer.targetY = pos.y;

    // Emit gentle trail ripple on rapid pointer movement
    const speed = Math.hypot(pos.x - this._pointer.x, pos.y - this._pointer.y);
    const now = performance.now();
    if (speed > 26 && now - this._lastSwipeRipple > 140) {
      this.addRipple(pos.x, pos.y, 0.55, Math.max(pos.width, pos.height) * 0.28);
      this._lastSwipeRipple = now;
    }
  }

  _handlePointerDown(event) {
    const pos = this._toCanvasCoords(event);
    this._pointer.active = true;
    this._pointer.x = pos.x;
    this._pointer.y = pos.y;
    this._pointer.targetX = pos.x;
    this._pointer.targetY = pos.y;
    this.addRipple(pos.x, pos.y, 1.0, Math.max(pos.width, pos.height) * 0.42);
  }

  _handlePointerLeave() {
    this._pointer.active = false;
    this._pointer.vx = 0;
    this._pointer.vy = 0;
  }

  addRipple(x, y, strength = 0.9, maxRadius = 260) {
    if (this._ripples.length >= 6) {
      this._ripples.shift();
    }
    this._ripples.push({
      x,
      y,
      radius: 4,
      maxRadius,
      speed: 220,
      strength,
    });
  }

  step(dt) {
    if (dt <= 0) return;

    if (this._pointer.active) {
      const follow = Math.min(1, dt * 16);
      const prevX = this._pointer.x;
      const prevY = this._pointer.y;
      this._pointer.x += (this._pointer.targetX - this._pointer.x) * follow;
      this._pointer.y += (this._pointer.targetY - this._pointer.y) * follow;

      const instVx = (this._pointer.x - prevX) / Math.max(0.008, dt);
      const instVy = (this._pointer.y - prevY) / Math.max(0.008, dt);
      this._pointer.vx = this._pointer.vx * 0.72 + Math.max(-45, Math.min(45, instVx * 0.08)) * 0.28;
      this._pointer.vy = this._pointer.vy * 0.72 + Math.max(-45, Math.min(45, instVy * 0.08)) * 0.28;
    } else {
      this._pointer.vx *= 0.85;
      this._pointer.vy *= 0.85;
    }

    for (let i = this._ripples.length - 1; i >= 0; i--) {
      const rp = this._ripples[i];
      rp.radius += rp.speed * dt;
      rp.strength *= Math.max(0, 1 - dt * 1.45);
      if (rp.radius >= rp.maxRadius || rp.strength <= 0.03) {
        this._ripples.splice(i, 1);
      }
    }
  }

  getPointerState() {
    return this._pointer;
  }

  getRipples() {
    return this._ripples;
  }

  reset() {
    this._pointer.active = false;
    this._pointer.vx = 0;
    this._pointer.vy = 0;
    this._ripples.length = 0;
  }

  destroy() {
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    this.canvas.removeEventListener('pointercancel', this._onPointerLeave);
    this.reset();
  }
}
