/**
 * physics.js
 * Handles the tilting balance beam(s) and fragile crystal physics.
 * - Level 1: Single central balance beam with gravity, torque, and damping.
 * - Level 2: Two interconnected balancing beams (a lower drive beam coupled via
 *   spring-damper brass linkages to an upper crystal-bearing beam).
 */

window.EclipsePhysics = (() => {
  const DEG_TO_RAD = Math.PI / 180;
  const RAD_TO_DEG = 180 / Math.PI;

  class BalanceSystem {
    constructor(beamConfig, canvasWidth, canvasHeight) {
      this.config = beamConfig;
      this.resize(canvasWidth, canvasHeight);
      this.reset();
    }

    resize(canvasWidth, canvasHeight) {
      this.width = canvasWidth;
      this.height = canvasHeight;

      const baseSpan = Math.min(canvasWidth * 0.92, canvasHeight * 1.45);
      this.beamHalfLength = (baseSpan * this.config.lengthRatio) / 2;
      this.pivotX = canvasWidth * this.config.centerX;
      this.pivotY = canvasHeight * this.config.centerY;

      if (this.config.interconnected) {
        this.lowerHalfLength = (baseSpan * this.config.lowerLengthRatio) / 2;
        this.lowerPivotX = this.pivotX;
        this.lowerPivotY = canvasHeight * this.config.lowerCenterY;
      }

      this.crystalRadius = Math.max(12, Math.min(18, baseSpan * 0.017));
    }

    reset() {
      // Upper (primary crystal) beam state
      this.angle = 0.035; // slight initial tilt to keep player engaged
      this.angularVel = 0;

      // Lower interconnected beam state (Level 2)
      this.lowerAngle = 0;
      this.lowerAngularVel = 0;

      // Crystal position along upper beam (pixels from center, -half..+half)
      this.crystalOffset = 8;
      this.crystalVel = 0;

      // Free-fall state if crystal detaches
      this.crystalDetached = false;
      this.crystalFallX = 0;
      this.crystalFallY = 0;
      this.crystalFallVx = 0;
      this.crystalFallVy = 0;
      this.crystalSpin = 0;

      // Telemetry
      this.peakAngleDeg = 0;
      this.dangerTimer = 0;
      this.shadowPerturbation = 0;
      this.inWarning = false;
      this.failureReason = null;
      this.time = 0;
    }

    /**
     * Computes world coordinates of the crystal on the upper beam.
     */
    getCrystalWorldPos() {
      if (this.crystalDetached) {
        return { x: this.crystalFallX, y: this.crystalFallY };
      }
      const cosA = Math.cos(this.angle);
      const sinA = Math.sin(this.angle);
      const perpOffset = this.crystalRadius + 7;
      return {
        x: this.pivotX + this.crystalOffset * cosA + perpOffset * sinA,
        y: this.pivotY + this.crystalOffset * sinA - perpOffset * cosA
      };
    }

    /**
     * Steps the physics simulation by dt seconds.
     * @param {number} dt - Delta time in seconds
     * @param {number} inputDir - -1 (A/left), 0, or +1 (D/right)
     * @param {string} shadowExposure - 'clear' | 'penumbra' | 'umbra'
     */
    update(dt, inputDir, shadowExposure) {
      this.time += dt;

      if (this.crystalDetached) {
        // Animate falling crystal under gravity
        this.crystalFallVy += 920 * dt;
        this.crystalFallX += this.crystalFallVx * dt;
        this.crystalFallY += this.crystalFallVy * dt;
        this.crystalSpin += 6.5 * dt;
        return;
      }

      const cfg = this.config;

      // Subtle celestial tide + shadow gust torque
      let shadowMult = 0.12;
      if (shadowExposure === "penumbra") shadowMult = 0.65;
      else if (shadowExposure === "umbra") shadowMult = 1.15;

      const ambientWave =
        Math.sin(this.time * 1.35) * 0.48 + Math.cos(this.time * 2.15) * 0.25;
      this.shadowPerturbation = ambientWave * cfg.shadowGustStrength * shadowMult;

      // Crystal weight applies gravitational torque proportional to normalized beam offset
      const offsetNorm = this.crystalOffset / Math.max(1, this.beamHalfLength);
      const crystalTorque =
        cfg.crystalMassTorque * offsetNorm * Math.cos(this.angle);

      const playerTorque = inputDir * cfg.controlTorque;

      if (cfg.interconnected) {
        // Level 2: Player drives the lower counterweight beam, which pulls the
        // upper crystal beam through dual spring-damper mechanical linkages.
        const lowerAlpha =
          playerTorque * 1.15 -
          cfg.damping * this.lowerAngularVel -
          cfg.linkageStiffness * 0.35 * (this.lowerAngle - this.angle) -
          this.lowerAngle * 0.85;

        this.lowerAngularVel += lowerAlpha * dt;
        this.lowerAngle += this.lowerAngularVel * dt;

        // Clamp mechanical linkage hard stops slightly past critical angle
        const hardStop = (cfg.criticalAngleDeg + 8) * DEG_TO_RAD;
        if (this.lowerAngle > hardStop) {
          this.lowerAngle = hardStop;
          this.lowerAngularVel *= -0.25;
        } else if (this.lowerAngle < -hardStop) {
          this.lowerAngle = -hardStop;
          this.lowerAngularVel *= -0.25;
        }

        const linkageTorque =
          cfg.linkageStiffness * (this.lowerAngle - this.angle) +
          cfg.linkageDamping * (this.lowerAngularVel - this.angularVel);

        const upperAlpha =
          linkageTorque +
          crystalTorque +
          this.shadowPerturbation -
          cfg.damping * 0.9 * this.angularVel;

        this.angularVel += upperAlpha * dt;
        this.angle += this.angularVel * dt;
      } else {
        // Level 1: Single direct balance beam
        const alpha =
          playerTorque +
          crystalTorque +
          this.shadowPerturbation -
          cfg.damping * this.angularVel;

        this.angularVel += alpha * dt;
        this.angle += this.angularVel * dt;
      }

      // Crystal sliding along the inclined beam: a = g * sin(theta) - friction * v
      const slideAccel =
        cfg.gravity * Math.sin(this.angle) - cfg.crystalFriction * this.crystalVel;
      this.crystalVel += slideAccel * dt;
      this.crystalOffset += this.crystalVel * dt;

      // Telemetry & warning state
      const absAngleDeg = Math.abs(this.angle) * RAD_TO_DEG;
      if (absAngleDeg > this.peakAngleDeg) {
        this.peakAngleDeg = absAngleDeg;
      }

      const edgeRatio = Math.abs(this.crystalOffset) / this.beamHalfLength;
      this.inWarning =
        absAngleDeg >= cfg.maxSafeAngleDeg * 0.72 || edgeRatio >= 0.72;

      // Check failure conditions:
      // 1. Crystal rolled past the safe edge of the beam
      if (Math.abs(this.crystalOffset) >= this.beamHalfLength - this.crystalRadius * 0.2) {
        this.detachCrystal("The fragile crystal slid off the balance beam!");
        return;
      }

      // 2. Beam tilted beyond the critical safe angle
      if (absAngleDeg >= cfg.criticalAngleDeg) {
        this.detachCrystal("The balance beam tilted beyond its critical safe angle!");
        return;
      }

      // 3. Sustained over-tilt past maxSafeAngleDeg
      if (absAngleDeg >= cfg.maxSafeAngleDeg) {
        this.dangerTimer += dt;
        if (this.dangerTimer >= 0.45) {
          this.detachCrystal("Sustained beam tilt destabilized the crystal!");
        }
      } else {
        this.dangerTimer = Math.max(0, this.dangerTimer - dt * 1.5);
      }
    }

    detachCrystal(reason) {
      const pos = this.getCrystalWorldPos();
      this.crystalDetached = true;
      this.crystalFallX = pos.x;
      this.crystalFallY = pos.y;
      this.crystalFallVx =
        this.crystalVel * Math.cos(this.angle) + Math.sign(this.angle || 1) * 75;
      this.crystalFallVy = this.crystalVel * Math.sin(this.angle) - 40;
      this.failureReason = reason;
    }

    /**
     * Draws the balance beam assembly, linkage (in Level 2), inclinometer, and crystal.
     */
    render(ctx, isSynchronizedClimax = false) {
      ctx.save();

      if (this.config.interconnected) {
        this._renderInterconnectedSystem(ctx);
      } else {
        this._renderSinglePedestal(ctx);
      }

      // Render primary upper balance beam
      this._renderBeam(
        ctx,
        this.pivotX,
        this.pivotY,
        this.beamHalfLength,
        this.angle,
        true
      );

      // Render safe angle inclinometer arc
      this._renderInclinometer(ctx);

      // Render crystal
      this._renderCrystal(ctx, isSynchronizedClimax);

      ctx.restore();
    }

    _renderSinglePedestal(ctx) {
      const px = this.pivotX;
      const py = this.pivotY;

      // Stone & brass astronomical pedestal
      const grad = ctx.createLinearGradient(px - 40, py, px + 40, this.height);
      grad.addColorStop(0, "#3a2e4d");
      grad.addColorStop(1, "#141830");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(px - 18, py + 8);
      ctx.lineTo(px + 18, py + 8);
      ctx.lineTo(px + 48, this.height);
      ctx.lineTo(px - 48, this.height);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(245, 196, 94, 0.4)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Pivot brass gear
      this._drawBrassGear(ctx, px, py, 20, 10, this.angle);
    }

    _renderInterconnectedSystem(ctx) {
      const ux = this.pivotX;
      const uy = this.pivotY;
      const lx = this.lowerPivotX;
      const ly = this.lowerPivotY;

      // Pedestal column supporting both pivots
      ctx.fillStyle = "rgba(25, 29, 58, 0.9)";
      ctx.fillRect(lx - 14, uy, 28, this.height - uy);
      ctx.strokeStyle = "rgba(245, 196, 94, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(lx - 14, uy, 28, this.height - uy);

      // Linkage rods connecting lower beam ends to upper beam attachment points
      const attachOffset = this.lowerHalfLength * 0.78;
      const uCos = Math.cos(this.angle);
      const uSin = Math.sin(this.angle);
      const lCos = Math.cos(this.lowerAngle);
      const lSin = Math.sin(this.lowerAngle);

      [-1, 1].forEach((side) => {
        const uxPt = ux + side * attachOffset * uCos;
        const uyPt = uy + side * attachOffset * uSin;
        const lxPt = lx + side * attachOffset * lCos;
        const lyPt = ly + side * attachOffset * lSin;

        // Brass pushrod
        ctx.strokeStyle = "#d9a94e";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(lxPt, lyPt);
        ctx.lineTo(uxPt, uyPt);
        ctx.stroke();

        // Joint rivets
        ctx.fillStyle = "#ffe59e";
        ctx.beginPath();
        ctx.arc(uxPt, uyPt, 4.5, 0, Math.PI * 2);
        ctx.arc(lxPt, lyPt, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });

      // Lower drive beam
      this._renderBeam(
        ctx,
        lx,
        ly,
        this.lowerHalfLength,
        this.lowerAngle,
        false
      );

      // Pivot gears
      this._drawBrassGear(ctx, lx, ly, 18, 8, this.lowerAngle);
      this._drawBrassGear(ctx, ux, uy, 18, 8, this.angle);
    }

    _renderBeam(ctx, px, py, halfLen, angle, isPrimary) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      const thickness = isPrimary ? 13 : 10;
      const beamGrad = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
      beamGrad.addColorStop(0, "#7f561a");
      beamGrad.addColorStop(0.5, "#f5c45e");
      beamGrad.addColorStop(1, "#7f561a");

      // Safe center zone highlight on primary beam
      if (isPrimary) {
        ctx.fillStyle = "rgba(114, 228, 255, 0.16)";
        ctx.fillRect(-halfLen * 0.35, -thickness / 2 - 4, halfLen * 0.7, 4);
      }

      // Beam bar
      ctx.fillStyle = beamGrad;
      ctx.strokeStyle = this.inWarning && isPrimary ? "#ff5d73" : "#ffe59e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-halfLen, -thickness / 2, halfLen * 2, thickness, 5);
      ctx.fill();
      ctx.stroke();

      // End bumpers / brass caps
      ctx.fillStyle = isPrimary ? "#d49836" : "#9b6dff";
      ctx.beginPath();
      ctx.arc(-halfLen, 0, isPrimary ? 7 : 6, 0, Math.PI * 2);
      ctx.arc(halfLen, 0, isPrimary ? 7 : 6, 0, Math.PI * 2);
      ctx.fill();

      // Center notch mark
      ctx.fillStyle = "#10152e";
      ctx.fillRect(-2, -thickness / 2, 4, thickness);

      ctx.restore();
    }

    _renderInclinometer(ctx) {
      const px = this.pivotX;
      const py = this.pivotY;
      const radius = 58;
      const safeRad = this.config.maxSafeAngleDeg * DEG_TO_RAD;

      ctx.save();
      ctx.translate(px, py);

      // Safe zone arc
      ctx.beginPath();
      ctx.arc(0, 0, radius, -Math.PI / 2 - safeRad, -Math.PI / 2 + safeRad);
      ctx.strokeStyle = this.inWarning
        ? "rgba(255, 93, 115, 0.75)"
        : "rgba(114, 228, 255, 0.35)";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Needle showing current tilt
      ctx.rotate(this.angle);
      ctx.strokeStyle = this.inWarning ? "#ff5d73" : "#ffe59e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -radius + 8);
      ctx.lineTo(0, -radius - 6);
      ctx.stroke();

      ctx.restore();
    }

    _renderCrystal(ctx, isSynchronizedClimax) {
      const pos = this.getCrystalWorldPos();
      const r = this.crystalRadius;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(this.crystalDetached ? this.crystalSpin : this.angle);

      // Outer glow
      const glowRadius = r * (isSynchronizedClimax ? 3.2 : 2.3);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, glowRadius);
      if (this.inWarning && !this.crystalDetached) {
        glow.addColorStop(0, "rgba(255, 110, 130, 0.8)");
        glow.addColorStop(1, "rgba(255, 93, 115, 0)");
      } else if (isSynchronizedClimax) {
        glow.addColorStop(0, "rgba(255, 229, 158, 0.95)");
        glow.addColorStop(1, "rgba(245, 196, 94, 0)");
      } else {
        glow.addColorStop(0, "rgba(114, 228, 255, 0.75)");
        glow.addColorStop(1, "rgba(114, 228, 255, 0)");
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Faceted diamond crystal
      const bodyGrad = ctx.createLinearGradient(-r, -r, r, r);
      bodyGrad.addColorStop(0, "#e6fbff");
      bodyGrad.addColorStop(0.5, this.inWarning ? "#ff8fa3" : "#6fe3ff");
      bodyGrad.addColorStop(1, "#6b47c9");

      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.25);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r * 1.1);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner facet line
      ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.25);
      ctx.lineTo(0, r * 1.1);
      ctx.moveTo(-r * 0.85, 0);
      ctx.lineTo(r * 0.85, 0);
      ctx.stroke();

      ctx.restore();
    }

    _drawBrassGear(ctx, x, y, r, teeth, rotation) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);

      ctx.fillStyle = "#c99335";
      ctx.strokeStyle = "#ffe59e";
      ctx.lineWidth = 1.2;

      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const angle = (i * Math.PI) / teeth;
        const rad = i % 2 === 0 ? r : r * 0.78;
        const px = Math.cos(angle) * rad;
        const py = Math.sin(angle) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#121733";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  return {
    BalanceSystem
  };
})();
