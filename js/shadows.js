/**
 * shadows.js
 * Implements the continuously moving Umbra (darkest core shadow) and
 * Penumbra (larger, semi-transparent outer shadow) across the observatory.
 */

window.EclipseShadows = (() => {
  class ShadowSystem {
    constructor(shadowConfig, canvasWidth, canvasHeight) {
      this.config = shadowConfig;
      this.angle = shadowConfig.initialAngle || 0;
      this.time = 0;
      this.resize(canvasWidth, canvasHeight);
      this.updatePosition();
    }

    resize(canvasWidth, canvasHeight) {
      this.width = canvasWidth;
      this.height = canvasHeight;

      const scaleRef = Math.min(canvasWidth, canvasHeight * 1.25);
      this.umbraRadius = scaleRef * this.config.umbraRadiusRatio;
      this.penumbraRadius = scaleRef * this.config.penumbraRadiusRatio;
      this.updatePosition();
    }

    reset() {
      this.angle = this.config.initialAngle || 0;
      this.time = 0;
      this.updatePosition();
    }

    update(dt) {
      this.time += dt;
      this.angle += this.config.speed * dt;
      this.updatePosition();
    }

    updatePosition() {
      const cx = this.width * this.config.centerX;
      const cy = this.height * this.config.centerY;
      const rx = this.width * this.config.rx;
      const ry = this.height * this.config.ry;

      if (this.config.figureEight) {
        // Smooth Lissajous figure-8 sweep in Level 2
        this.x = cx + Math.sin(this.angle) * rx;
        this.y = cy + Math.sin(this.angle * 2) * ry * 0.72;
      } else {
        // Elliptical solar eclipse sweep in Level 1
        this.x = cx + Math.cos(this.angle) * rx;
        this.y = cy + Math.sin(this.angle) * ry;
      }
    }

    /**
     * Determines shadow zone at world coordinates (px, py).
     * @returns {'umbra' | 'penumbra' | 'clear'}
     */
    getShadowInfluence(px, py) {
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
     * Draws the predicted faint orbit track, Penumbra outer shadow, and Umbra core.
     */
    render(ctx) {
      ctx.save();

      // Subtle dashed trajectory arc so players can anticipate shadow movement
      this._renderOrbitPreview(ctx);

      // 1. PENUMBRA: Larger semi-transparent twilight shadow
      const penGrad = ctx.createRadialGradient(
        this.x,
        this.y,
        this.umbraRadius * 0.7,
        this.x,
        this.y,
        this.penumbraRadius
      );
      penGrad.addColorStop(0, "rgba(22, 10, 44, 0.72)");
      penGrad.addColorStop(0.55, "rgba(56, 28, 105, 0.42)");
      penGrad.addColorStop(0.88, "rgba(96, 56, 165, 0.18)");
      penGrad.addColorStop(1, "rgba(96, 56, 165, 0)");

      ctx.fillStyle = penGrad;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.penumbraRadius, 0, Math.PI * 2);
      ctx.fill();

      // Soft rotating Penumbra boundary ring
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.time * 0.35);
      ctx.strokeStyle = "rgba(155, 109, 255, 0.34)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, this.penumbraRadius * 0.96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 2. UMBRA: Darkest central eclipse core with fiery corona rim
      const umbraCorona = ctx.createRadialGradient(
        this.x,
        this.y,
        this.umbraRadius * 0.65,
        this.x,
        this.y,
        this.umbraRadius * 1.25
      );
      umbraCorona.addColorStop(0, "rgba(4, 3, 12, 0.94)");
      umbraCorona.addColorStop(0.76, "rgba(10, 5, 22, 0.88)");
      umbraCorona.addColorStop(0.88, "rgba(255, 118, 92, 0.38)");
      umbraCorona.addColorStop(1, "rgba(255, 93, 115, 0)");

      ctx.fillStyle = umbraCorona;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.umbraRadius * 1.25, 0, Math.PI * 2);
      ctx.fill();

      // Crisp obsidian disc
      ctx.fillStyle = "rgba(3, 4, 12, 0.88)";
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.umbraRadius * 0.92, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 130, 110, 0.6)";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Subtle labels on the shadow itself for clarity
      ctx.fillStyle = "rgba(255, 180, 180, 0.68)";
      ctx.font = "600 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("UMBRA", this.x, this.y + 3);

      ctx.fillStyle = "rgba(205, 182, 255, 0.55)";
      ctx.fillText("PENUMBRA", this.x, this.y + this.penumbraRadius * 0.78);

      ctx.restore();
    }

    _renderOrbitPreview(ctx) {
      const cx = this.width * this.config.centerX;
      const cy = this.height * this.config.centerY;
      const rx = this.width * this.config.rx;
      const ry = this.height * this.config.ry;

      ctx.save();
      ctx.strokeStyle = "rgba(155, 109, 255, 0.14)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();

      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = this.config.figureEight
          ? cx + Math.sin(a) * rx
          : cx + Math.cos(a) * rx;
        const py = this.config.figureEight
          ? cy + Math.sin(a * 2) * ry * 0.72
          : cy + Math.sin(a) * ry;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  return {
    ShadowSystem
  };
})();
