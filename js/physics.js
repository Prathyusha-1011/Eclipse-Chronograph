/**
 * physics.js
 * Implements tilting mechanical balance beam physics and fragile crystal payload
 * simulation: gravity, angular acceleration, torque, damping, equilibrium assist,
 * collision detection with the beam surface, and edge-warning / fall states.
 */

window.EclipsePhysics = (() => {
  "use strict";

  class BalancePhysics {
    constructor(beamConfig, width, height) {
      this.config = beamConfig;
      this.width = width;
      this.height = height;

      this.cx = width * 0.5;
      this.cy = height * 0.74;
      this.halfLength = 160;

      // Beam rotational state
      this.angle = 0.025; // slight initial offset so physics feels alive immediately
      this.angularVelocity = 0;
      this.angularAcceleration = 0;

      // Crystal state along beam
      this.crystalOffset = 0; // px from center along beam
      this.crystalVel = 0;    // px/s along beam
      this.crystalRadius = 17;
      this.isAttached = true;
      this.crystalWorldX = this.cx;
      this.crystalWorldY = this.cy - 24;
      this.fallVx = 0;
      this.fallVy = 0;
      this.fallRot = 0;
      this.failureReason = "";

      // Telemetry & scoring metrics
      this.stabilityPct = 100;
      this.inWarning = false;
      this.peakAngleDeg = 0;
      this._stabilitySum = 0;
      this._stabilitySamples = 0;
      this._pulseTime = 0;

      this.resize(width, height);
      this._syncCrystalWorldPos();
    }

    resize(width, height) {
      const prevHalf = this.halfLength || 160;
      const offsetRatio = this.crystalOffset / prevHalf;

      this.width = Math.max(320, width);
      this.height = Math.max(240, height);
      this.cx = this.config.cx * this.width;
      this.cy = this.config.cy * this.height;
      this.halfLength = Math.max(105, Math.min(260, (this.config.lengthRatio * this.width) * 0.5));

      if (this.isAttached) {
        this.crystalOffset = offsetRatio * this.halfLength;
        this._syncCrystalWorldPos();
      }
    }

    _syncCrystalWorldPos() {
      const normalDist = 23;
      this.crystalWorldX =
        this.cx + Math.cos(this.angle) * this.crystalOffset + Math.sin(this.angle) * normalDist;
      this.crystalWorldY =
        this.cy + Math.sin(this.angle) * this.crystalOffset - Math.cos(this.angle) * normalDist;
    }

    getCrystalWorldPos() {
      return { x: this.crystalWorldX, y: this.crystalWorldY };
    }

    getAngleDegrees() {
      return (this.angle * 180) / Math.PI;
    }

    getAverageStability() {
      if (this._stabilitySamples === 0) return Math.round(this.stabilityPct);
      return Math.round(this._stabilitySum / this._stabilitySamples);
    }

    hitTestBeam(px, py) {
      const dx = px - this.cx;
      const dy = py - this.cy;
      const localX = dx * Math.cos(-this.angle) - dy * Math.sin(-this.angle);
      const localY = dx * Math.sin(-this.angle) + dy * Math.cos(-this.angle);
      return Math.abs(localX) <= this.halfLength + 24 && Math.abs(localY) <= 34;
    }

    /**
     * Updates beam angular dynamics & crystal collision/sliding using delta time (seconds).
     * @param {number} dt
     * @param {number} playerInput (-1 left/CCW, +1 right/CW, 0 none)
     * @param {number} shadowDisturbance (-1..1 directional shadow gust)
     * @param {number} syncRatio (0..1 fraction of synchronized relays assisting equilibrium)
     */
    update(dt, playerInput, shadowDisturbance = 0, syncRatio = 0) {
      this._pulseTime += dt;

      if (!this.isAttached) {
        // Free-fall crystal after leaving the beam
        this.fallVy += 680 * dt;
        this.crystalWorldX += this.fallVx * dt;
        this.crystalWorldY += this.fallVy * dt;
        this.fallRot += 4.2 * dt;
        this.stabilityPct = 0;
        return;
      }

      const offsetNorm = this.crystalOffset / this.halfLength;

      // 1. Compute torques on beam
      const crystalTorque = this.config.crystalMassTorque * offsetNorm * Math.cos(this.angle);
      const controlTorque = playerInput * this.config.controlTorque;
      const gustTorque = shadowDisturbance * this.config.shadowGustStrength;
      const restoringTorque = -this.angle * (0.35 + syncRatio * this.config.equilibriumAssist);
      const dampingTorque = -this.config.damping * this.angularVelocity;

      this.angularAcceleration =
        crystalTorque + controlTorque + gustTorque + restoringTorque + dampingTorque;

      this.angularVelocity += this.angularAcceleration * dt;
      this.angle += this.angularVelocity * dt;

      // 2. Crystal sliding physics along the tilted beam surface
      const slideAccel =
        this.config.gravity * Math.sin(this.angle) -
        this.config.friction * this.crystalVel +
        shadowDisturbance * 22;

      this.crystalVel += slideAccel * dt;
      this.crystalOffset += this.crystalVel * dt;

      this._syncCrystalWorldPos();

      // 3. Telemetry & warning calculation
      const angleDeg = Math.abs(this.getAngleDegrees());
      this.peakAngleDeg = Math.max(this.peakAngleDeg, angleDeg);

      const posDanger = Math.min(1, Math.abs(this.crystalOffset) / (this.halfLength - 10));
      const tiltDanger = Math.min(1, angleDeg / this.config.criticalAngleDeg);
      const worstDanger = Math.max(posDanger, tiltDanger);

      this.stabilityPct = Math.max(0, Math.round((1 - worstDanger) * 100));
      this._stabilitySum += this.stabilityPct;
      this._stabilitySamples += 1;

      this.inWarning =
        posDanger >= 0.7 || angleDeg >= this.config.maxSafeAngleDeg * 0.8;

      // 4. Collision / Loss Condition check
      if (Math.abs(this.crystalOffset) > this.halfLength - 6) {
        this._detachCrystal("The fragile crystal slid off the edge of the tilting beam.");
      } else if (angleDeg > this.config.criticalAngleDeg) {
        this._detachCrystal("The beam tilted past its critical safety angle.");
      }
    }

    _detachCrystal(reason) {
      this.isAttached = false;
      this.failureReason = reason;
      this.fallVx = Math.cos(this.angle) * this.crystalVel + Math.sign(this.angle || 1) * 45;
      this.fallVy = Math.sin(this.angle) * this.crystalVel - 35;
    }

    render(ctx) {
      const floorY = this.height * 0.9;

      ctx.save();

      // Central observatory fulcrum pillar
      const pedGrad = ctx.createLinearGradient(this.cx - 24, this.cy, this.cx + 24, floorY);
      pedGrad.addColorStop(0, "#3C2978");
      pedGrad.addColorStop(1, "#12163D");
      ctx.fillStyle = pedGrad;
      ctx.beginPath();
      ctx.moveTo(this.cx - 12, this.cy);
      ctx.lineTo(this.cx + 12, this.cy);
      ctx.lineTo(this.cx + 34, floorY);
      ctx.lineTo(this.cx - 34, floorY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 209, 102, 0.52)";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Tilting beam bar
      ctx.save();
      ctx.translate(this.cx, this.cy);
      ctx.rotate(this.angle);

      const h = 13;
      const beamGrad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      beamGrad.addColorStop(0, "#FFE8A8");
      beamGrad.addColorStop(0.5, "#FFD166");
      beamGrad.addColorStop(1, "#A86C18");

      ctx.fillStyle = beamGrad;
      ctx.strokeStyle = this.inWarning ? "#FF4D5A" : "#FFF2C8";
      ctx.lineWidth = this.inWarning ? 2 : 1.2;

      ctx.beginPath();
      ctx.moveTo(-this.halfLength + 8, -h / 2);
      ctx.lineTo(this.halfLength - 8, -h / 2);
      ctx.lineTo(this.halfLength, 0);
      ctx.lineTo(this.halfLength - 8, h / 2);
      ctx.lineTo(-this.halfLength + 8, h / 2);
      ctx.lineTo(-this.halfLength, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Safe center zone markers
      const safeHalf = this.halfLength * 0.58;
      ctx.fillStyle = "rgba(77, 245, 163, 0.45)";
      ctx.fillRect(-safeHalf, -h / 2 - 2, safeHalf * 2, 2.5);

      // Edge danger markers
      ctx.fillStyle = "rgba(255, 77, 90, 0.72)";
      ctx.fillRect(-this.halfLength + 10, -h / 2 - 2, this.halfLength * 0.25, 2.5);
      ctx.fillRect(this.halfLength - 10 - this.halfLength * 0.25, -h / 2 - 2, this.halfLength * 0.25, 2.5);

      // Draggable counterweight handles at ends
      [-this.halfLength + 8, this.halfLength - 8].forEach((endX) => {
        ctx.fillStyle = "#5B2D9E";
        ctx.strokeStyle = "#FFD166";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(endX, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      ctx.restore();

      // Pivot axle cap
      ctx.fillStyle = "#FFD166";
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, 7.5, 0, Math.PI * 2);
      ctx.fill();

      // Fragile Crystal Payload
      this._renderCrystal(ctx);

      ctx.restore();
    }

    _renderCrystal(ctx) {
      const x = this.crystalWorldX;
      const y = this.crystalWorldY;
      const rot = this.isAttached ? this.angle * 0.5 : this.fallRot;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      // Aura (turns crimson-pulsing when approaching edge)
      const pulse = 0.5 + 0.5 * Math.sin(this._pulseTime * 8);
      const aura = ctx.createRadialGradient(0, 0, 3, 0, 0, 34 + pulse * 6);
      if (this.inWarning || !this.isAttached) {
        aura.addColorStop(0, "rgba(255, 77, 90, 0.75)");
        aura.addColorStop(0.55, "rgba(255, 181, 46, 0.25)");
        aura.addColorStop(1, "rgba(255, 77, 90, 0)");
      } else {
        aura.addColorStop(0, "rgba(85, 223, 255, 0.65)");
        aura.addColorStop(0.55, "rgba(91, 45, 158, 0.2)");
        aura.addColorStop(1, "rgba(85, 223, 255, 0)");
      }
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();

      // Faceted diamond crystal
      const top = { x: 0, y: -21 };
      const right = { x: 13, y: 0 };
      const bottom = { x: 0, y: 19 };
      const left = { x: -13, y: 0 };

      ctx.fillStyle = "#BDF5FF";
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(left.x, left.y);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#55DFFF";
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#229ED9";
      ctx.beginPath();
      ctx.moveTo(left.x, left.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#1060A0";
      ctx.beginPath();
      ctx.moveTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = this.inWarning ? "#FF8E97" : "#FFFFFF";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(left.x, left.y);
      ctx.closePath();
      ctx.stroke();

      ctx.restore();
    }
  }

  return {
    BalancePhysics
  };
})();
