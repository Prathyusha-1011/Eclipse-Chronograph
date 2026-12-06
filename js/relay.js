/**
 * relay.js
 * Manages the Master Chronograph beat and interconnected Relay Stations.
 * - Mouse/Touch drag rotates each relay's timing dial.
 * - Green / Yellow / Red status indicates alignment against the Master Beat.
 * - Penumbra introduces timing drift & slower charge; Umbra temporarily blocks relays.
 * - When all relays reach 100% sync, the Final Observatory Mechanism becomes ready.
 */

window.EclipseRelay = (() => {
  "use strict";

  function wrapSigned(turns) {
    let v = ((turns + 0.5) % 1 + 1) % 1 - 0.5;
    if (v === -0.5) v = 0.5;
    return v;
  }

  class RelayManager {
    constructor(levelConfig, width, height) {
      this.config = levelConfig;
      this.width = width;
      this.height = height;

      this.beatDuration = levelConfig.masterClock.beatDuration;
      this.masterPhase = 0; // 0..1
      this.beatCount = 0;
      this.beatPulse = 0;
      this.beatTriggeredThisFrame = false;

      this.selectedIndex = 0;
      this.justSyncedEvents = [];
      this.mechanismReady = false;
      this.mechanismActivated = false;
      this.activationFlash = 0;
      this.totalAccuracySum = 0;
      this.lockedCountTotal = 0;

      this.masterClockPos = { x: width * 0.5, y: height * 0.21, radius: 52 };

      this.relays = levelConfig.relays.map((r, index) => ({
        index,
        id: r.id,
        name: r.name,
        nx: r.nx,
        ny: r.ny,
        x: 0,
        y: 0,
        radius: 34,
        cadence: r.cadence || 1,
        staggerOffset: r.initialDialOffset || 0,
        dialOffset: 0, // Player-adjusted rotation in turns (-0.5..0.5)
        greenTolerance: r.greenTolerance,
        yellowTolerance: r.yellowTolerance,
        chargeRate: r.chargeRate,
        drainRate: r.drainRate,
        phaseError: r.initialDialOffset || 0,
        pulsePhase: 0,
        resonance: 0, // 0..1
        synchronized: false,
        syncAccuracy: 0,
        statusColor: "red", // 'green' | 'yellow' | 'red'
        shadowState: "clear", // 'clear' | 'penumbra' | 'umbra'
        blockedByUmbra: false,
        pulseFlash: 0
      }));

      this.resize(width, height);
      this._recomputeRelayStates();
    }

    resize(width, height) {
      this.width = Math.max(320, width);
      this.height = Math.max(240, height);
      const base = Math.min(this.width, this.height);

      this.masterClockPos = {
        x: this.config.masterClock.nx * this.width,
        y: this.config.masterClock.ny * this.height,
        radius: Math.max(40, Math.min(62, base * 0.088))
      };

      const relayRadius = Math.max(26, Math.min(38, base * 0.056));
      this.relays.forEach((relay) => {
        relay.x = relay.nx * this.width;
        relay.y = relay.ny * this.height;
        relay.radius = relayRadius;
      });
    }

    _recomputeRelayStates() {
      this.relays.forEach((relay) => {
        relay.phaseError = wrapSigned(relay.staggerOffset + relay.dialOffset);
        relay.pulsePhase = ((this.masterPhase * relay.cadence + relay.phaseError) % 1 + 1) % 1;

        if (relay.synchronized) {
          relay.statusColor = "green";
          return;
        }

        if (relay.blockedByUmbra) {
          relay.statusColor = "red";
          return;
        }

        const absErr = Math.abs(relay.phaseError);
        if (absErr <= relay.greenTolerance) {
          relay.statusColor = "green";
        } else if (absErr <= relay.yellowTolerance) {
          relay.statusColor = "yellow";
        } else {
          relay.statusColor = "red";
        }
      });
    }

    /**
     * Rotates a relay's timing dial directly from pointer angle (radians, 0 at 12 o'clock).
     */
    setRelayDialFromAngle(index, angleRad) {
      const relay = this.relays[index];
      if (!relay || relay.synchronized || relay.blockedByUmbra) return false;

      // Convert clockwise angle from 12 o'clock (-PI/2) into turns (-0.5..0.5)
      const targetErrorTurns = wrapSigned((angleRad + Math.PI / 2) / (Math.PI * 2));
      relay.dialOffset = wrapSigned(targetErrorTurns - relay.staggerOffset);
      this._recomputeRelayStates();
      return true;
    }

    /**
     * Nudges a relay dial smoothly by deltaTurns (used for HUD quick-tune or mouse wheel).
     */
    nudgeRelayDial(index, deltaTurns) {
      const relay = this.relays[index];
      if (!relay || relay.synchronized || relay.blockedByUmbra) return false;
      relay.dialOffset = wrapSigned(relay.dialOffset + deltaTurns);
      this._recomputeRelayStates();
      return true;
    }

    selectRelay(index) {
      if (index >= 0 && index < this.relays.length) {
        this.selectedIndex = index;
      }
    }

    hitTestRelay(px, py) {
      for (let i = 0; i < this.relays.length; i += 1) {
        const r = this.relays[i];
        const dist = Math.hypot(px - r.x, py - r.y);
        if (dist <= r.radius + 18) {
          return i;
        }
      }
      return -1;
    }

    hitTestMasterClock(px, py) {
      const mc = this.masterClockPos;
      return Math.hypot(px - mc.x, py - mc.y) <= mc.radius + 14;
    }

    activateFinalMechanism() {
      if (!this.mechanismReady || this.mechanismActivated) return false;
      this.mechanismActivated = true;
      this.activationFlash = 1;
      return true;
    }

    getSyncedCount() {
      return this.relays.filter((r) => r.synchronized).length;
    }

    areAllSynchronized() {
      return this.relays.every((r) => r.synchronized);
    }

    getSyncAccuracyPercent() {
      if (this.lockedCountTotal === 0) return 100;
      return Math.round((this.totalAccuracySum / this.lockedCountTotal) * 100);
    }

    update(dt, shadowSystem) {
      this.beatTriggeredThisFrame = false;
      this.justSyncedEvents = [];

      // Advance Master Clock beat
      const prevPhase = this.masterPhase;
      this.masterPhase = (this.masterPhase + dt / this.beatDuration) % 1;
      if (this.masterPhase < prevPhase) {
        this.beatCount += 1;
        this.beatPulse = 1;
        this.beatTriggeredThisFrame = true;
      } else {
        this.beatPulse = Math.max(0, this.beatPulse - dt * 2.8);
      }

      if (this.activationFlash > 0) {
        this.activationFlash = Math.max(0, this.activationFlash - dt * 1.4);
      }

      const penumbraDrift = this.config.shadow.penumbraDriftRate || 0.045;

      this.relays.forEach((relay) => {
        const prevPulse = relay.pulsePhase;
        relay.shadowState = shadowSystem ? shadowSystem.getShadowAtPoint(relay.x, relay.y) : "clear";
        relay.blockedByUmbra = !relay.synchronized && relay.shadowState === "umbra";

        // Penumbra causes gradual timing drift on unlocked relays
        if (!relay.synchronized && relay.shadowState === "penumbra") {
          const driftDir = relay.index % 2 === 0 ? 1 : -1;
          relay.staggerOffset = wrapSigned(relay.staggerOffset + driftDir * penumbraDrift * dt);
        }

        // Compute pulse phase and flash when crossing 12 o'clock
        relay.phaseError = wrapSigned(relay.staggerOffset + relay.dialOffset);
        relay.pulsePhase = ((this.masterPhase * relay.cadence + relay.phaseError) % 1 + 1) % 1;
        if (relay.pulsePhase < prevPulse) {
          relay.pulseFlash = 1;
        } else {
          relay.pulseFlash = Math.max(0, relay.pulseFlash - dt * 3.0);
        }

        if (relay.synchronized) {
          relay.statusColor = "green";
          return;
        }

        if (relay.blockedByUmbra) {
          relay.statusColor = "red";
          relay.resonance = Math.max(0, relay.resonance - relay.drainRate * 1.8 * dt);
          return;
        }

        const absErr = Math.abs(relay.phaseError);
        const speedMult = relay.shadowState === "penumbra" ? 0.52 : 1.0;

        if (absErr <= relay.greenTolerance) {
          relay.statusColor = "green";
          relay.resonance = Math.min(1, relay.resonance + relay.chargeRate * speedMult * dt);
          if (relay.resonance >= 1) {
            relay.synchronized = true;
            const acc = Math.max(0.75, 1 - (absErr / relay.greenTolerance) * 0.25);
            relay.syncAccuracy = acc;
            this.totalAccuracySum += acc;
            this.lockedCountTotal += 1;
            this.justSyncedEvents.push({
              id: relay.id,
              x: relay.x,
              y: relay.y,
              accuracy: acc
            });
          }
        } else if (absErr <= relay.yellowTolerance) {
          relay.statusColor = "yellow";
          relay.resonance = Math.min(0.65, relay.resonance + relay.chargeRate * 0.14 * speedMult * dt);
        } else {
          relay.statusColor = "red";
          relay.resonance = Math.max(0, relay.resonance - relay.drainRate * dt);
        }
      });

      this.mechanismReady = this.areAllSynchronized();
    }

    render(ctx) {
      this._renderConnections(ctx);
      this._renderMasterClock(ctx);
      this.relays.forEach((relay) => this._renderRelay(ctx, relay));
    }

    _renderConnections(ctx) {
      const mc = this.masterClockPos;
      ctx.save();

      (this.config.connections || []).forEach((conn) => {
        const fromRelay = this.relays[conn.from];
        if (!fromRelay) return;

        let tx;
        let ty;
        let active;

        if (conn.to === "clock") {
          tx = mc.x;
          ty = mc.y;
          active = fromRelay.synchronized;
        } else {
          const toRelay = this.relays[conn.to];
          if (!toRelay) return;
          tx = toRelay.x;
          ty = toRelay.y;
          active = fromRelay.synchronized && toRelay.synchronized;
        }

        // Conduit tube
        ctx.strokeStyle = active ? "rgba(77, 245, 163, 0.78)" : "rgba(255, 209, 102, 0.2)";
        ctx.lineWidth = active ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(fromRelay.x, fromRelay.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Traveling light pulse along synchronized conduits
        if (active) {
          const t = (this.masterPhase * 2) % 1;
          const px = fromRelay.x + (tx - fromRelay.x) * t;
          const py = fromRelay.y + (ty - fromRelay.y) * t;
          ctx.fillStyle = "#55DFFF";
          ctx.beginPath();
          ctx.arc(px, py, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      ctx.restore();
    }

    _renderMasterClock(ctx) {
      const { x, y, radius } = this.masterClockPos;
      const ready = this.mechanismReady;
      const activated = this.mechanismActivated;

      ctx.save();
      ctx.translate(x, y);

      // Expanding beat pulse ring
      if (this.beatPulse > 0.02) {
        const pulseR = radius + (1 - this.beatPulse) * 34;
        ctx.strokeStyle = ready
          ? `rgba(77, 245, 163, ${this.beatPulse * 0.7})`
          : `rgba(255, 209, 102, ${this.beatPulse * 0.55})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Ready glow halo
      if (ready) {
        const readyGrad = ctx.createRadialGradient(0, 0, radius * 0.5, 0, 0, radius * 1.75);
        readyGrad.addColorStop(0, activated ? "rgba(85, 223, 255, 0.55)" : "rgba(77, 245, 163, 0.4)");
        readyGrad.addColorStop(1, "rgba(77, 245, 163, 0)");
        ctx.fillStyle = readyGrad;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 1.75, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clock body
      const bodyGrad = ctx.createRadialGradient(0, 0, 5, 0, 0, radius);
      bodyGrad.addColorStop(0, "#241957");
      bodyGrad.addColorStop(0.75, "#11163E");
      bodyGrad.addColorStop(1, "#070B24");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = ready ? "#4DF5A3" : "#FFD166";
      ctx.lineWidth = ready ? 3 : 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();

      // 12 o'clock Master Beat Notch
      ctx.fillStyle = "#55DFFF";
      ctx.beginPath();
      ctx.moveTo(0, -radius - 7);
      ctx.lineTo(6, -radius + 4);
      ctx.lineTo(-6, -radius + 4);
      ctx.closePath();
      ctx.fill();

      // Dial ticks
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        ctx.strokeStyle = i === 0 ? "#55DFFF" : "rgba(255, 209, 102, 0.65)";
        ctx.lineWidth = i % 3 === 0 ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * radius * 0.78, Math.sin(a) * radius * 0.78);
        ctx.lineTo(Math.cos(a) * radius * 0.92, Math.sin(a) * radius * 0.92);
        ctx.stroke();
      }

      // Rotating Master Sweep Hand
      const sweepAngle = this.masterPhase * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = "#55DFFF";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(sweepAngle) * radius * 0.74, Math.sin(sweepAngle) * radius * 0.74);
      ctx.stroke();

      // Center core
      ctx.fillStyle = ready ? "#4DF5A3" : "#FFD166";
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#F4F7FF";
      ctx.font = "700 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(ready ? "CLICK / SPACE TO ACTIVATE" : "MASTER CHRONOGRAPH", 0, radius + 16);

      ctx.restore();
    }

    _renderRelay(ctx, relay) {
      const r = relay.radius;
      const isSelected = relay.index === this.selectedIndex;
      const statusHex =
        relay.statusColor === "green"
          ? "#4DF5A3"
          : relay.statusColor === "yellow"
          ? "#FFD166"
          : "#FF4D5A";

      ctx.save();
      ctx.translate(relay.x, relay.y);

      // Selected ring
      if (isSelected) {
        ctx.strokeStyle = "rgba(85, 223, 255, 0.7)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r + 11, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Resonance progress arc around outer edge
      if (relay.resonance > 0.01) {
        ctx.strokeStyle = relay.synchronized ? "#4DF5A3" : statusHex;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, r + 6, -Math.PI / 2, -Math.PI / 2 + relay.resonance * Math.PI * 2);
        ctx.stroke();
      }

      // Dial body
      const discGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
      discGrad.addColorStop(0, relay.blockedByUmbra ? "#180A14" : "#281D5E");
      discGrad.addColorStop(1, "#0B1030");
      ctx.fillStyle = discGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Status rim
      ctx.strokeStyle = statusHex;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      // Target Green Zone Arc at 12 o'clock
      const greenSpan = relay.greenTolerance * Math.PI * 2;
      ctx.strokeStyle = "rgba(77, 245, 163, 0.75)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, -Math.PI / 2 - greenSpan, -Math.PI / 2 + greenSpan);
      ctx.stroke();

      // Rotating rhythm pulse hand
      const pulseAngle = relay.pulsePhase * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = "rgba(244, 247, 255, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(pulseAngle) * (r * 0.68), Math.sin(pulseAngle) * (r * 0.68));
      ctx.stroke();

      // Draggable Timing Dial Needle (player rotates this toward 12 o'clock green zone)
      const dialAngle = relay.phaseError * Math.PI * 2 - Math.PI / 2;
      const hx = Math.cos(dialAngle) * (r - 2);
      const hy = Math.sin(dialAngle) * (r - 2);

      ctx.strokeStyle = "#FFD166";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      ctx.fillStyle = statusHex;
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(hx, hy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Center indicator
      ctx.fillStyle = statusHex;
      ctx.beginPath();
      ctx.arc(0, 0, 5 + relay.pulseFlash * 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Label below relay
      ctx.fillStyle = "#F4F7FF";
      ctx.font = "700 11px Consolas, monospace";
      ctx.textAlign = "center";
      const pctText = relay.synchronized
        ? `${relay.id} SYNC`
        : relay.blockedByUmbra
        ? `${relay.id} UMBRA`
        : `${relay.id} ${Math.round(relay.resonance * 100)}%`;
      ctx.fillText(pctText, 0, r + 22);

      ctx.restore();
    }
  }

  return {
    RelayManager
  };
})();
