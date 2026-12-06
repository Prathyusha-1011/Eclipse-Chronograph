/**
 * shadow.js
 * Manages the moving Umbra and Penumbra solar shadow system.
 * - Umbra: Complete darkness core; blocks/disables covered relay stations.
 * - Penumbra: Partially illuminated outer region; introduces timing drift & slows lock speed.
 */

window.EclipseShadow = (() => {
  "use strict";

  class ShadowSystem {
    constructor(shadowConfig, width, height) {
      this.config = shadowConfig;
      this.width = width;
      this.height = height;
      this.angle = shadowConfig.initialAngle || 0;
      this.x = width * 0.5;
      this.y = height * 0.43;
      this.prevX = this.x;
      this.vx = 0;
      this.umbraRadius = 48;
      this.penumbraRadius = 115;

      this.resize(width, height);
      this._updatePosition(0);
    }

    resize(width, height) {
      this.width = Math.max(320, width);
      this.height = Math.max(240, height);
      const base = Math.min(this.width, this.height);
      this.umbraRadius = Math.max(34, base * this.config.umbraRadiusRatio);
      this.penumbraRadius = Math.max(82, base * this.config.penumbraRadiusRatio);
    }

    _updatePosition(dt) {
      this.prevX = this.x;
      const cx = this.config.centerX * this.width;
      const cy = this.config.centerY * this.height;
      const rx = this.config.rx * this.width;
      const ry = this.config.ry * this.height;

      if (this.config.figureEight) {
        this.x = cx + Math.sin(this.angle) * rx;
        this.y = cy + Math.sin(this.angle * 2) * ry * 0.72;
      } else {
        this.x = cx + Math.cos(this.angle) * rx;
        this.y = cy + Math.sin(this.angle) * ry;
      }

      this.vx = dt > 0 ? (this.x - this.prevX) / dt : 0;
    }

    update(dt) {
      this.angle += this.config.speed * dt;
      this._updatePosition(dt);
    }

    /**
     * Returns 'umbra', 'penumbra', or 'clear' for a given canvas coordinate.
     */
    getShadowAtPoint(px, py) {
      const dx = px - this.x;
      const dy = py - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= this.umbraRadius) {
        return "umbra";
      }
      if (dist <= this.penumbraRadius) {
        return "penumbra";
      }
      return "clear";
    }

    /**
     * Returns a directional gust factor (-1..1) when shadows sweep near the crystal/beam.
     */
    getBeamDisturbance(beamX, beamY) {
      const dx = this.x - beamX;
      const dy = this.y - beamY;
      const dist = Math.hypot(dx, dy);
      const influenceRange = this.penumbraRadius * 2.1;
      if (dist > influenceRange) return 0;

      const proximity = 1 - dist / influenceRange;
      const dir = Math.sign(this.vx) || (dx >= 0 ? 1 : -1);
      return dir * proximity;
    }

    render(ctx) {
      ctx.save();

      // 1. Penumbra (partial outer shadow)
      const penGrad = ctx.createRadialGradient(
        this.x,
        this.y,
        this.umbraRadius * 0.8,
        this.x,
        this.y,
        this.penumbraRadius
      );
      penGrad.addColorStop(0, "rgba(24, 12, 58, 0.74)");
      penGrad.addColorStop(0.55, "rgba(91, 45, 158, 0.36)");
      penGrad.addColorStop(0.88, "rgba(18, 22, 66, 0.14)");
      penGrad.addColorStop(1, "rgba(8, 13, 43, 0)");

      ctx.fillStyle = penGrad;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.penumbraRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(165, 125, 255, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.penumbraRadius * 0.96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 2. Umbra (complete darkness core)
      const umbraGrad = ctx.createRadialGradient(
        this.x,
        this.y,
        this.umbraRadius * 0.15,
        this.x,
        this.y,
        this.umbraRadius
      );
      umbraGrad.addColorStop(0, "rgba(2, 3, 10, 0.96)");
      umbraGrad.addColorStop(0.78, "rgba(8, 5, 22, 0.9)");
      umbraGrad.addColorStop(1, "rgba(32, 14, 58, 0.55)");

      ctx.fillStyle = umbraGrad;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.umbraRadius, 0, Math.PI * 2);
      ctx.fill();

      // Visible eclipse corona boundary
      ctx.strokeStyle = "rgba(255, 92, 92, 0.72)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "rgba(255, 77, 90, 0.55)";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.umbraRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Subtle labels for clarity
      ctx.font = "700 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255, 165, 172, 0.82)";
      ctx.fillText("UMBRA", this.x, this.y + 3);

      ctx.fillStyle = "rgba(216, 192, 255, 0.72)";
      ctx.fillText("PENUMBRA", this.x, this.y - this.umbraRadius - 10);

      ctx.restore();
    }
  }

  return {
    ShadowSystem
  };
})();
