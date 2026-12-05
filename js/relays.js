/**
 * relays.js
 * Manages the Central Master Clock and Mechanical Relay Stations.
 * Each relay rotates on its cadence and must be phase-aligned to the Master Beat
 * while avoiding Umbra disruption and compensating for Penumbra drift.
 */

window.EclipseRelays = (() => {
  /**
   * Wraps an angle/phase difference into [-0.5, 0.5].
   */
  function wrapPhase(value) {
    let v = ((value % 1) + 1) % 1;
    if (v > 0.5) v -= 1;
    return v;
  }

  class RelayManager {
    constructor(levelConfig, canvasWidth, canvasHeight) {
      this.level = levelConfig;
      this.masterBeatDuration = levelConfig.masterBeatDuration;
      this.masterClockCfg = levelConfig.masterClock;

      this.elapsedBeats = 0;
      this.masterPhase = 0;
      this.beatCount = 0;
      this.beatPulse = 0; // 1.0 on beat, decays to 0

      this.selectedIndex = 0;
      this.justSyncedEvents = []; // particles / audio hooks
      this.beatTriggeredThisFrame = false;

      this.relays = levelConfig.relays.map((cfg, idx) => ({
        index: idx,
        id: cfg.id,
        label: cfg.label,
        nx: cfg.nx,
        ny: cfg.ny,
        x: 0,
        y: 0,
        radius: 36,
        cadence: cfg.cadence,
        phaseOffset: wrapPhase(cfg.initialOffset),
        tolerance: cfg.tolerance,
        resonance: 0, // 0..100
        synchronized: false,
        aligned: false,
        shadowState: "clear", // 'clear' | 'penumbra' | 'umbra'
        relayPhase: 0,
        relayPulse: 0,
        prevCycleInt: 0
      }));

      this.resize(canvasWidth, canvasHeight);
    }

    resize(canvasWidth, canvasHeight) {
      this.width = canvasWidth;
      this.height = canvasHeight;

      this.masterX = canvasWidth * this.masterClockCfg.nx;
      this.masterY = canvasHeight * this.masterClockCfg.ny;
      this.masterRadius = Math.max(44, Math.min(62, Math.min(canvasWidth, canvasHeight) * 0.085));

      const relayRadius = Math.max(28, Math.min(40, Math.min(canvasWidth, canvasHeight) * 0.056));
      this.relays.forEach((relay) => {
        relay.x = canvasWidth * relay.nx;
        relay.y = canvasHeight * relay.ny;
        relay.radius = relayRadius;
      });
    }

    reset() {
      this.elapsedBeats = 0;
      this.masterPhase = 0;
      this.beatCount = 0;
      this.beatPulse = 0;
      this.selectedIndex = 0;
      this.justSyncedEvents = [];
      this.beatTriggeredThisFrame = false;

      this.level.relays.forEach((cfg, idx) => {
        const relay = this.relays[idx];
        relay.phaseOffset = wrapPhase(cfg.initialOffset);
        relay.resonance = 0;
        relay.synchronized = false;
        relay.aligned = false;
        relay.shadowState = "clear";
        relay.relayPhase = ((relay.phaseOffset % 1) + 1) % 1;
        relay.relayPulse = 0;
        relay.prevCycleInt = 0;
      });
    }

    selectRelay(index) {
      if (index >= 0 && index < this.relays.length) {
        this.selectedIndex = index;
      }
    }

    getSelectedRelay() {
      return this.relays[this.selectedIndex] || null;
    }

    /**
     * Hit-tests canvas coordinates against relay stations.
     * Returns index if clicked, or -1 otherwise.
     */
    handleCanvasClick(px, py) {
      for (let i = 0; i < this.relays.length; i++) {
        const r = this.relays[i];
        const dx = px - r.x;
        const dy = py - r.y;
        if (dx * dx + dy * dy <= (r.radius + 14) * (r.radius + 14)) {
          this.selectedIndex = i;
          return i;
        }
      }
      return -1;
    }

    /**
     * Adjusts the currently selected relay's timing phase offset.
     * @param {number} dir - -1 (Left) or +1 (Right)
     * @param {number} dt - Delta time in seconds
     */
    tuneSelected(dir, dt) {
      const relay = this.getSelectedRelay();
      if (!relay || dir === 0) return;

      // Slightly slower tuning inside Umbra to simulate mechanical resistance
      const speed = relay.shadowState === "umbra" ? 0.22 : 0.36;
      relay.phaseOffset = wrapPhase(relay.phaseOffset + dir * speed * dt);
    }

    /**
     * Updates Master Clock beat, relay phases, shadow effects, and resonance.
     * @param {number} dt
     * @param {object} shadowSystem
     */
    update(dt, shadowSystem) {
      this.justSyncedEvents = [];
      this.beatTriggeredThisFrame = false;

      const prevBeatInt = Math.floor(this.elapsedBeats);
      this.elapsedBeats += dt / this.masterBeatDuration;
      this.masterPhase = this.elapsedBeats % 1;

      const currentBeatInt = Math.floor(this.elapsedBeats);
      if (currentBeatInt > prevBeatInt) {
        this.beatCount += currentBeatInt - prevBeatInt;
        this.beatPulse = 1.0;
        this.beatTriggeredThisFrame = true;
      } else {
        this.beatPulse = Math.max(0, this.beatPulse - dt * 2.4);
      }

      for (const relay of this.relays) {
        // Check moving Umbra / Penumbra influence at this relay's position
        relay.shadowState = shadowSystem
          ? shadowSystem.getShadowInfluence(relay.x, relay.y)
          : "clear";

        // Penumbra causes gradual timing drift; Umbra causes stronger disruption
        if (relay.shadowState === "penumbra" && !relay.synchronized) {
          relay.phaseOffset = wrapPhase(relay.phaseOffset + 0.032 * dt);
        } else if (relay.shadowState === "umbra") {
          relay.phaseOffset = wrapPhase(relay.phaseOffset - 0.048 * dt);
        }

        // Compute live rotating relay phase
        const rawCycles = this.elapsedBeats * relay.cadence + relay.phaseOffset;
        relay.relayPhase = ((rawCycles % 1) + 1) % 1;

        const cycleInt = Math.floor(rawCycles);
        if (cycleInt > relay.prevCycleInt) {
          relay.relayPulse = 1.0;
        } else {
          relay.relayPulse = Math.max(0, relay.relayPulse - dt * 2.6);
        }
        relay.prevCycleInt = cycleInt;

        // Alignment check: phaseOffset within tolerance of 0 (12 o'clock Master Beat)
        const error = Math.abs(wrapPhase(relay.phaseOffset));
        relay.aligned = error <= relay.tolerance;

        const wasSynced = relay.synchronized;

        if (relay.shadowState === "umbra") {
          // Umbra blocks charging and drains existing resonance
          relay.resonance = Math.max(0, relay.resonance - 24 * dt);
          if (relay.resonance < 100) {
            relay.synchronized = false;
          }
        } else if (relay.aligned) {
          // Charge resonance toward 100%
          const chargeRate = relay.shadowState === "penumbra" ? 19 : 44;
          relay.resonance = Math.min(100, relay.resonance + chargeRate * dt);
          if (relay.resonance >= 100) {
            relay.synchronized = true;
          }
        } else {
          // Decay if not yet locked, or slowly lose stability if drifting far off
          if (!relay.synchronized) {
            relay.resonance = Math.max(0, relay.resonance - 16 * dt);
          } else if (error > relay.tolerance * 1.8) {
            relay.resonance = Math.max(0, relay.resonance - 20 * dt);
            if (relay.resonance < 100) relay.synchronized = false;
          }
        }

        if (!wasSynced && relay.synchronized) {
          this.justSyncedEvents.push({
            x: relay.x,
            y: relay.y,
            id: relay.id
          });
        }
      }
    }

    getSyncedCount() {
      return this.relays.filter((r) => r.synchronized).length;
    }

    areAllSynchronized() {
      return this.relays.length > 0 && this.relays.every((r) => r.synchronized);
    }

    /**
     * Renders conduits, Master Clock, and all Relay Stations on Canvas.
     */
    render(ctx, allSyncedClimax = false) {
      ctx.save();
      this._renderConduits(ctx, allSyncedClimax);
      this._renderMasterClock(ctx, allSyncedClimax);
      this.relays.forEach((relay, idx) => {
        this._renderRelay(ctx, relay, idx === this.selectedIndex);
      });
      ctx.restore();
    }

    _renderConduits(ctx, allSyncedClimax) {
      for (const relay of this.relays) {
        ctx.save();

        // Quadratic curve from relay to master clock
        const midX = (relay.x + this.masterX) / 2;
        const midY = Math.min(relay.y, this.masterY) - 24;

        ctx.beginPath();
        ctx.moveTo(relay.x, relay.y);
        ctx.quadraticCurveTo(midX, midY, this.masterX, this.masterY);

        if (relay.synchronized) {
          ctx.strokeStyle = allSyncedClimax ? "#ffe59e" : "#5cf2a9";
          ctx.lineWidth = allSyncedClimax ? 3.5 : 2.6;
          ctx.shadowColor = allSyncedClimax ? "#f5c45e" : "#5cf2a9";
          ctx.shadowBlur = 12;
        } else if (relay.aligned && relay.shadowState !== "umbra") {
          ctx.strokeStyle = "rgba(114, 228, 255, 0.68)";
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 6]);
          ctx.lineDashOffset = -this.elapsedBeats * 45;
        } else if (relay.shadowState === "umbra") {
          ctx.strokeStyle = "rgba(255, 93, 115, 0.35)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 8]);
        } else {
          ctx.strokeStyle = "rgba(155, 109, 255, 0.28)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 7]);
        }

        ctx.stroke();
        ctx.restore();
      }
    }

    _renderMasterClock(ctx, allSyncedClimax) {
      const mx = this.masterX;
      const my = this.masterY;
      const r = this.masterRadius;

      ctx.save();
      ctx.translate(mx, my);

      // Expanding Master Beat shockwave ring
      if (this.beatPulse > 0.02) {
        const waveR = r + (1 - this.beatPulse) * 42;
        ctx.beginPath();
        ctx.arc(0, 0, waveR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(245, 196, 94, ${this.beatPulse * 0.55})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Outer astrolabe halo
      const halo = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.55);
      halo.addColorStop(0, allSyncedClimax ? "rgba(255, 229, 158, 0.45)" : "rgba(245, 196, 94, 0.2)");
      halo.addColorStop(1, "rgba(245, 196, 94, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
      ctx.fill();

      // Clock dial background
      ctx.fillStyle = "#0a0f25";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = allSyncedClimax ? "#ffe59e" : "#d49b38";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Inner decorative ring
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(245, 196, 94, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 12 clock tick marks
      for (let i = 0; i < 12; i++) {
        const ang = (i * Math.PI) / 6 - Math.PI / 2;
        const inner = i === 0 ? r * 0.66 : r * 0.76;
        const outer = r * 0.92;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
        ctx.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
        ctx.strokeStyle = i === 0 ? "#ffe59e" : "rgba(245, 196, 94, 0.5)";
        ctx.lineWidth = i === 0 ? 3 : 1.4;
        ctx.stroke();
      }

      // 12 o'clock Master Beat Diamond
      ctx.fillStyle = this.beatPulse > 0.3 ? "#ffffff" : "#f5c45e";
      ctx.beginPath();
      ctx.moveTo(0, -r - 8);
      ctx.lineTo(6, -r);
      ctx.lineTo(0, -r + 6);
      ctx.lineTo(-6, -r);
      ctx.closePath();
      ctx.fill();

      // Sweeping Master Clock Hand
      const handAng = this.masterPhase * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = "#ffe59e";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(handAng) * (r * 0.74), Math.sin(handAng) * (r * 0.74));
      ctx.stroke();

      // Center sun core
      ctx.fillStyle = "#f5c45e";
      ctx.beginPath();
      ctx.arc(0, 0, 6 + this.beatPulse * 2, 0, Math.PI * 2);
      ctx.fill();

      // Label beneath clock
      ctx.fillStyle = "#ffe59e";
      ctx.font = "600 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("MASTER CLOCK", 0, r + 18);

      ctx.restore();
    }

    _renderRelay(ctx, relay, isSelected) {
      const rx = relay.x;
      const ry = relay.y;
      const r = relay.radius;

      ctx.save();
      ctx.translate(rx, ry);

      // Balcony stone pedestal base
      ctx.fillStyle = "rgba(20, 24, 52, 0.88)";
      ctx.strokeStyle = "rgba(155, 109, 255, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-r * 1.15, r * 0.65, r * 2.3, 12, 4);
      ctx.fill();
      ctx.stroke();

      // Selection halo
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(0, 0, r + 11, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 229, 158, 0.85)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Shadow status aura
      if (relay.shadowState === "umbra") {
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 93, 115, 0.8)";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (relay.shadowState === "penumbra") {
        ctx.beginPath();
        ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(155, 109, 255, 0.75)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Dial body
      ctx.fillStyle = relay.synchronized ? "#0e2226" : "#0b1028";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Base ring
      ctx.strokeStyle = relay.synchronized
        ? "#5cf2a9"
        : relay.aligned
          ? "#72e4ff"
          : "#6c57a8";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Resonance progress arc
      if (relay.resonance > 0) {
        const resFrac = relay.resonance / 100;
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          r - 5,
          -Math.PI / 2,
          -Math.PI / 2 + resFrac * Math.PI * 2
        );
        ctx.strokeStyle = relay.synchronized ? "#5cf2a9" : "#72e4ff";
        ctx.lineWidth = 4;
        ctx.stroke();
      }

      // Target sync bracket at 12 o'clock
      const tolAngle = relay.tolerance * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 2, -Math.PI / 2 - tolAngle, -Math.PI / 2 + tolAngle);
      ctx.strokeStyle = "#ffe59e";
      ctx.lineWidth = 4;
      ctx.stroke();

      // Outer timing gear pip showing current phaseOffset relative to 12 o'clock
      const pipAng = relay.phaseOffset * Math.PI * 2 - Math.PI / 2;
      const pipX = Math.cos(pipAng) * (r + 2);
      const pipY = Math.sin(pipAng) * (r + 2);
      ctx.fillStyle = relay.aligned ? "#5cf2a9" : "#f5c45e";
      ctx.beginPath();
      ctx.arc(pipX, pipY, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#080b18";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Rotating live relay needle
      const needleAng = relay.relayPhase * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = relay.synchronized
        ? "#5cf2a9"
        : relay.relayPulse > 0.35
          ? "#ffffff"
          : "#c7b8ff";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(needleAng) * (r * 0.62), Math.sin(needleAng) * (r * 0.62));
      ctx.stroke();

      // Center hub
      ctx.fillStyle = relay.synchronized ? "#5cf2a9" : "#f5c45e";
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Relay ID + Cadence badge above dial
      const cadenceLabel =
        relay.cadence === 1 ? "1:1" : relay.cadence === 2 ? "2:1" : "1:2";
      ctx.fillStyle = isSelected ? "#ffe59e" : "#cfd7f5";
      ctx.font = "700 11px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${relay.id} [${cadenceLabel}]`, 0, -r - 12);

      // Status or directional tuning hint below pedestal
      let statusText = `${Math.round(relay.resonance)}%`;
      let statusColor = "#9aa7d1";
      if (relay.shadowState === "umbra") {
        statusText = "UMBRA BLOCKED";
        statusColor = "#ff7c8f";
      } else if (relay.synchronized) {
        statusText = "SYNC LOCKED";
        statusColor = "#5cf2a9";
      } else if (relay.aligned) {
        statusText = `SYNCING ${Math.round(relay.resonance)}%`;
        statusColor = "#72e4ff";
      } else if (isSelected) {
        const err = wrapPhase(relay.phaseOffset);
        statusText = err > 0 ? "< TUNE LEFT" : "TUNE RIGHT >";
        statusColor = "#ffe59e";
      }

      ctx.fillStyle = statusColor;
      ctx.font = "600 10px Segoe UI, sans-serif";
      ctx.fillText(statusText, 0, r + 28);

      ctx.restore();
    }
  }

  return {
    RelayManager,
    wrapPhase
  };
})();
