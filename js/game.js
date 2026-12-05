/**
 * game.js
 * Central game controller for Eclipse Chronograph.
 * Orchestrates the requestAnimationFrame loop, Canvas observatory environment,
 * particle effects, Web Audio synthesis, screen transitions, and player input.
 */

window.EclipseGame = (() => {
  // Ensure CanvasRenderingContext2D.prototype.roundRect exists on all browsers
  if (
    typeof CanvasRenderingContext2D !== "undefined" &&
    !CanvasRenderingContext2D.prototype.roundRect
  ) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const radius = Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2);
      this.beginPath();
      this.moveTo(x + radius, y);
      this.arcTo(x + w, y, x + w, y + h, radius);
      this.arcTo(x + w, y + h, x, y + h, radius);
      this.arcTo(x, y + h, x, y, radius);
      this.arcTo(x, y, x + w, y, radius);
      this.closePath();
      return this;
    };
  }

  /**
   * Lightweight procedural Web Audio synthesizer for clock beats and chimes.
   */
  class SoundEngine {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }

    _ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    playBeat() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.06);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    playSyncLock() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [587.33, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.07, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.3);
      });
    }

    playVictory() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.07, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.5);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.55);
      });
    }

    playShatter() {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [420, 290, 175].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now + idx * 0.04);
        osc.frequency.exponentialRampToValueAtTime(80, now + idx * 0.04 + 0.22);
        gain.gain.setValueAtTime(0.06, now + idx * 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.04);
        osc.stop(now + idx * 0.04 + 0.25);
      });
    }
  }

  class EclipseChronographGame {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");
      this.sound = new SoundEngine();

      // Screen elements
      this.screens = {
        menu: document.getElementById("screen-menu"),
        instructions: document.getElementById("screen-instructions"),
        playing: document.getElementById("screen-gameplay"),
        paused: document.getElementById("screen-pause"),
        levelComplete: document.getElementById("screen-level-complete"),
        gameOver: document.getElementById("screen-gameover"),
        finalVictory: document.getElementById("screen-final-victory")
      };

      // HUD elements
      this.hudLevelName = document.getElementById("hud-level-name");
      this.hudBeatDot = document.getElementById("hud-master-beat-dot");
      this.hudClockPhase = document.getElementById("hud-clock-phase");
      this.hudProgressFill = document.getElementById("hud-progress-fill");
      this.hudProgressText = document.getElementById("hud-progress-text");
      this.hudTimer = document.getElementById("hud-timer");
      this.hudRelayStrip = document.getElementById("hud-relay-strip");
      this.hudBalanceWarning = document.getElementById("hud-balance-warning");
      this.chronoBanner = document.getElementById("chrono-halted-banner");
      this.btnHudChrono = document.getElementById("btn-hud-chrono");
      this.btnSoundToggle = document.getElementById("btn-sound-toggle");

      // Game state
      this.state = "menu"; // 'menu' | 'instructions' | 'playing' | 'paused' | 'levelComplete' | 'gameOver' | 'finalVictory'
      this.currentLevelId = 1;
      this.levelConfig = null;
      this.chronographRunning = true;
      this.levelTimer = 0;
      this.climaxTimer = 0; // brief alignment celebration before completion modal
      this.failAnimationTimer = 0;

      // Campaign progression stats
      this.totalAttempts = 0;
      this.levelAttempts = { 1: 0, 2: 0 };
      this.levelTimes = { 1: 0, 2: 0 };
      this.completedLevels = { 1: false, 2: false };

      // Simulation subsystems
      this.balanceSystem = null;
      this.relayManager = null;
      this.shadowSystem = null;

      // Visual ambiance
      this.stars = [];
      this.particles = [];
      this.bgTime = 0;
      this.lastFrameTime = 0;
      this.rafId = null;

      // Input state
      this.keys = {
        a: false,
        d: false,
        arrowLeft: false,
        arrowRight: false
      };

      this._initStars();
      this._bindUI();
      this._bindInput();
      this.handleResize();
    }

    _initStars() {
      this.stars = [];
      for (let i = 0; i < 130; i++) {
        this.stars.push({
          nx: Math.random(),
          ny: Math.random() * 0.85,
          size: 0.7 + Math.random() * 1.9,
          twinkleSpeed: 0.8 + Math.random() * 2.2,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    _bindUI() {
      // Main Menu
      document.getElementById("btn-play").addEventListener("click", () => {
        this.resetCampaignStats();
        this.startLevel(1);
      });
      document.getElementById("btn-instructions").addEventListener("click", () => {
        this.showScreen("instructions");
      });
      document.getElementById("btn-select-level-1").addEventListener("click", () => {
        this.resetCampaignStats();
        this.startLevel(1);
      });
      document.getElementById("btn-select-level-2").addEventListener("click", () => {
        this.resetCampaignStats();
        this.startLevel(2);
      });

      // Instructions
      document.getElementById("btn-instructions-back").addEventListener("click", () => {
        this.showScreen("menu");
      });

      // Gameplay HUD buttons
      this.btnHudChrono.addEventListener("click", () => this.toggleChronograph());
      document.getElementById("btn-hud-restart").addEventListener("click", () => {
        this.restartCurrentLevel();
      });
      document.getElementById("btn-hud-pause").addEventListener("click", () => {
        this.pauseGame();
      });
      this.btnSoundToggle.addEventListener("click", () => {
        const on = this.sound.toggle();
        this.btnSoundToggle.textContent = `Sound: ${on ? "On" : "Off"}`;
      });

      // Pause Menu
      document.getElementById("btn-pause-resume").addEventListener("click", () => {
        this.resumeGame();
      });
      document.getElementById("btn-pause-restart").addEventListener("click", () => {
        this.restartCurrentLevel();
      });
      document.getElementById("btn-pause-menu").addEventListener("click", () => {
        this.showScreen("menu");
      });

      // Level Complete (Level 1)
      document.getElementById("btn-next-level").addEventListener("click", () => {
        this.startLevel(2);
      });
      document.getElementById("btn-complete-replay").addEventListener("click", () => {
        this.startLevel(1);
      });
      document.getElementById("btn-complete-menu").addEventListener("click", () => {
        this.showScreen("menu");
      });

      // Game Over
      document.getElementById("btn-retry").addEventListener("click", () => {
        this.restartCurrentLevel();
      });
      document.getElementById("btn-gameover-menu").addEventListener("click", () => {
        this.showScreen("menu");
      });

      // Final Victory
      document.getElementById("btn-play-again").addEventListener("click", () => {
        this.resetCampaignStats();
        this.startLevel(1);
      });
      document.getElementById("btn-victory-menu").addEventListener("click", () => {
        this.showScreen("menu");
      });
    }

    _bindInput() {
      window.addEventListener("resize", () => this.handleResize());

      window.addEventListener("keydown", (e) => {
        const key = e.key.toLowerCase();

        if (["arrowleft", "arrowright", " "].includes(key) || e.code === "Space") {
          if (this.state === "playing") {
            e.preventDefault();
          }
        }

        if (key === "a") this.keys.a = true;
        if (key === "d") this.keys.d = true;
        if (e.key === "ArrowLeft") this.keys.arrowLeft = true;
        if (e.key === "ArrowRight") this.keys.arrowRight = true;

        if (e.repeat) return;

        if (e.code === "Space" && this.state === "playing") {
          this.toggleChronograph();
        } else if (key === "r" && (this.state === "playing" || this.state === "paused" || this.state === "gameOver")) {
          this.restartCurrentLevel();
        } else if (e.key === "Escape") {
          if (this.state === "playing") {
            this.pauseGame();
          } else if (this.state === "paused") {
            this.resumeGame();
          } else if (this.state === "instructions") {
            this.showScreen("menu");
          }
        }
      });

      window.addEventListener("keyup", (e) => {
        const key = e.key.toLowerCase();
        if (key === "a") this.keys.a = false;
        if (key === "d") this.keys.d = false;
        if (e.key === "ArrowLeft") this.keys.arrowLeft = false;
        if (e.key === "ArrowRight") this.keys.arrowRight = false;
      });

      window.addEventListener("blur", () => {
        this.keys.a = false;
        this.keys.d = false;
        this.keys.arrowLeft = false;
        this.keys.arrowRight = false;
      });

      // Mouse Click on Canvas to select relays
      this.canvas.addEventListener("click", (e) => {
        if (this.state !== "playing" || !this.relayManager) return;
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const clicked = this.relayManager.handleCanvasClick(px, py);
        if (clicked !== -1) {
          this._refreshRelayStrip();
        }
      });

      // Hover cursor feedback over relays
      this.canvas.addEventListener("mousemove", (e) => {
        if (this.state !== "playing" || !this.relayManager) {
          this.canvas.style.cursor = "default";
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const hovering = this.relayManager.relays.some((r) => {
          const dx = px - r.x;
          const dy = py - r.y;
          return dx * dx + dy * dy <= (r.radius + 14) * (r.radius + 14);
        });
        this.canvas.style.cursor = hovering ? "pointer" : "default";
      });
    }

    handleResize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.width = w;
      this.height = h;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (this.balanceSystem) this.balanceSystem.resize(w, h);
      if (this.relayManager) this.relayManager.resize(w, h);
      if (this.shadowSystem) this.shadowSystem.resize(w, h);
    }

    resetCampaignStats() {
      this.totalAttempts = 0;
      this.levelAttempts = { 1: 0, 2: 0 };
      this.levelTimes = { 1: 0, 2: 0 };
      this.completedLevels = { 1: false, 2: false };
    }

    showScreen(screenName) {
      this.state = screenName;
      Object.entries(this.screens).forEach(([key, el]) => {
        if (!el) return;
        el.classList.toggle("active", key === screenName);
      });
      // Reset held keys whenever leaving active gameplay
      if (screenName !== "playing") {
        this.keys.a = false;
        this.keys.d = false;
        this.keys.arrowLeft = false;
        this.keys.arrowRight = false;
      }
    }

    startLevel(levelId) {
      this.currentLevelId = levelId;
      this.levelConfig = window.EclipseLevels.getLevel(levelId);

      this.totalAttempts += 1;
      this.levelAttempts[levelId] = (this.levelAttempts[levelId] || 0) + 1;

      this.levelTimer = 0;
      this.climaxTimer = 0;
      this.failAnimationTimer = 0;
      this.chronographRunning = true;
      this.particles = [];

      this.balanceSystem = new window.EclipsePhysics.BalanceSystem(
        this.levelConfig.beamConfig,
        this.width,
        this.height
      );
      this.relayManager = new window.EclipseRelays.RelayManager(
        this.levelConfig,
        this.width,
        this.height
      );
      this.shadowSystem = new window.EclipseShadows.ShadowSystem(
        this.levelConfig.shadow,
        this.width,
        this.height
      );

      this.hudLevelName.textContent = this.levelConfig.title;
      this.chronoBanner.classList.add("hidden");
      this.btnHudChrono.textContent = "Chrono: Run";
      this.hudBalanceWarning.classList.add("hidden");

      this._buildRelayStrip();
      this._updateHUD();
      this.showScreen("playing");
    }

    restartCurrentLevel() {
      this.startLevel(this.currentLevelId);
    }

    toggleChronograph() {
      if (this.state !== "playing") return;
      if (this.balanceSystem && this.balanceSystem.crystalDetached) return;

      this.chronographRunning = !this.chronographRunning;
      this.chronoBanner.classList.toggle("hidden", this.chronographRunning);
      this.btnHudChrono.textContent = this.chronographRunning
        ? "Chrono: Run"
        : "Chrono: Hold";
    }

    pauseGame() {
      if (this.state !== "playing") return;
      this.showScreen("paused");
    }

    resumeGame() {
      if (this.state !== "paused") return;
      this.showScreen("playing");
    }

    _buildRelayStrip() {
      this.hudRelayStrip.innerHTML = "";
      this.relayPills = this.relayManager.relays.map((relay, idx) => {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "relay-pill";
        const cadenceStr =
          relay.cadence === 1 ? "1:1" : relay.cadence === 2 ? "2:1" : "1:2";
        pill.innerHTML = `
          <span class="relay-dot"></span>
          <strong>${relay.id}</strong>
          <span class="relay-cadence">${cadenceStr}</span>
          <span class="relay-pct">0%</span>
        `;
        pill.addEventListener("click", () => {
          this.relayManager.selectRelay(idx);
          this._refreshRelayStrip();
        });
        this.hudRelayStrip.appendChild(pill);
        return pill;
      });
      this._refreshRelayStrip();
    }

    _refreshRelayStrip() {
      if (!this.relayPills || !this.relayManager) return;
      this.relayManager.relays.forEach((relay, idx) => {
        const pill = this.relayPills[idx];
        if (!pill) return;
        pill.classList.toggle("selected", idx === this.relayManager.selectedIndex);
        pill.classList.toggle("synced", relay.synchronized);
        pill.classList.toggle("aligned", relay.aligned && !relay.synchronized);
        pill.classList.toggle("umbra-hit", relay.shadowState === "umbra");
        const pctEl = pill.querySelector(".relay-pct");
        if (pctEl) {
          pctEl.textContent = relay.synchronized
            ? "SYNC"
            : `${Math.round(relay.resonance)}%`;
        }
      });
    }

    _updateHUD() {
      if (!this.relayManager || !this.balanceSystem) return;

      this.hudTimer.textContent = this._formatTime(this.levelTimer);

      const synced = this.relayManager.getSyncedCount();
      const total = this.relayManager.relays.length;
      this.hudProgressText.textContent = `${synced} / ${total}`;
      this.hudProgressFill.style.width = `${(synced / total) * 100}%`;

      const beatNum = String((this.relayManager.beatCount % 99) + 1).padStart(2, "0");
      const phasePct = Math.round(this.relayManager.masterPhase * 100);
      this.hudClockPhase.textContent = `BEAT ${beatNum} • ${phasePct}%`;
      this.hudBeatDot.classList.toggle("pulse", this.relayManager.beatPulse > 0.45);

      this.hudBalanceWarning.classList.toggle(
        "hidden",
        !this.balanceSystem.inWarning || this.balanceSystem.crystalDetached
      );

      this._refreshRelayStrip();
    }

    _formatTime(seconds) {
      const mins = Math.floor(seconds / 60);
      const secs = Math.floor(seconds % 60);
      const tenths = Math.floor((seconds * 10) % 10);
      return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
    }

    _spawnBurst(x, y, color, count = 18) {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const speed = 55 + Math.random() * 145;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          life: 0.55 + Math.random() * 0.45,
          maxLife: 1.0,
          size: 2 + Math.random() * 3,
          color
        });
      }
    }

    start() {
      this.lastFrameTime = performance.now();
      const loop = (now) => {
        const rawDt = (now - this.lastFrameTime) / 1000;
        this.lastFrameTime = now;
        const dt = Math.min(0.05, Math.max(0, rawDt));

        this._update(dt);
        this._render();

        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    _update(dt) {
      this.bgTime += dt;

      // Update particles even on completion/fail animations
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
        }
      }

      if (this.state !== "playing") return;

      // Handle crystal shatter fall animation before showing Game Over screen
      if (this.balanceSystem.crystalDetached) {
        this.balanceSystem.update(dt, 0, "clear");
        this.failAnimationTimer += dt;
        if (this.failAnimationTimer >= 0.75) {
          this._triggerGameOver();
        }
        return;
      }

      // Chronograph paused via Spacebar
      if (!this.chronographRunning) return;

      this.levelTimer += dt;

      // 1. Update moving Umbra & Penumbra shadows
      this.shadowSystem.update(dt);

      // 2. Handle Relay Timing Input (Left / Right Arrow)
      const tuneDir = (this.keys.arrowRight ? 1 : 0) - (this.keys.arrowLeft ? 1 : 0);
      if (tuneDir !== 0 && this.climaxTimer === 0) {
        this.relayManager.tuneSelected(tuneDir, dt);
      }

      // 3. Update Master Clock & Relays
      this.relayManager.update(dt, this.shadowSystem);

      if (this.relayManager.beatTriggeredThisFrame) {
        this.sound.playBeat();
      }
      for (const evt of this.relayManager.justSyncedEvents) {
        this.sound.playSyncLock();
        this._spawnBurst(evt.x, evt.y, "#5cf2a9", 22);
      }

      // 4. Update Balance Beam & Crystal Physics (A / D keys)
      const balanceDir = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      const crystalPos = this.balanceSystem.getCrystalWorldPos();
      const beamShadow = this.shadowSystem.getShadowInfluence(
        crystalPos.x,
        crystalPos.y
      );
      this.balanceSystem.update(dt, balanceDir, beamShadow);

      if (this.balanceSystem.crystalDetached) {
        this.sound.playShatter();
        this._spawnBurst(crystalPos.x, crystalPos.y, "#72e4ff", 28);
        this.failAnimationTimer = 0;
        this._updateHUD();
        return;
      }

      // 5. Check Win Condition: all relays synchronized while crystal stays balanced
      if (this.relayManager.areAllSynchronized()) {
        this.climaxTimer += dt;
        if (this.climaxTimer >= 0.85) {
          this._triggerLevelComplete();
        }
      } else {
        this.climaxTimer = 0;
      }

      this._updateHUD();
    }

    _triggerGameOver() {
      document.getElementById("gameover-reason").textContent =
        this.balanceSystem.failureReason || "The crystal lost balance!";
      document.getElementById("gameover-time").textContent = this._formatTime(
        this.levelTimer
      );
      const synced = this.relayManager.getSyncedCount();
      const total = this.relayManager.relays.length;
      document.getElementById("gameover-synced").textContent = `${synced} / ${total}`;
      this.showScreen("gameOver");
    }

    _triggerLevelComplete() {
      this.sound.playVictory();
      this.levelTimes[this.currentLevelId] = this.levelTimer;
      this.completedLevels[this.currentLevelId] = true;

      if (this.currentLevelId === 1) {
        document.getElementById("complete-heading").textContent =
          "LEVEL 1 COMPLETED – THE FIRST ECLIPSE";
        document.getElementById("complete-time").textContent = this._formatTime(
          this.levelTimer
        );
        document.getElementById("complete-attempts").textContent = String(
          this.levelAttempts[1] || 1
        );
        document.getElementById("complete-tilt").textContent = `${Math.round(
          this.balanceSystem.peakAngleDeg
        )}°`;
        this.showScreen("levelComplete");
      } else {
        const totalTime = (this.levelTimes[1] || 0) + (this.levelTimes[2] || 0);
        document.getElementById("victory-total-time").textContent =
          this._formatTime(totalTime);
        document.getElementById("victory-attempts").textContent = String(
          this.totalAttempts
        );
        const bothDone = this.completedLevels[1] && this.completedLevels[2];
        document.getElementById("victory-status").textContent = bothDone
          ? "2 / 2 Completed"
          : "Level 2 Completed";

        const l1El = document.getElementById("victory-l1-status");
        l1El.textContent = this.completedLevels[1] ? "COMPLETED" : "SKIPPED";
        l1El.className = this.completedLevels[1] ? "status-done" : "";

        document.getElementById("victory-l2-status").textContent = "COMPLETED";
        this.showScreen("finalVictory");
      }
    }

    _render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      // Sky gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, "#050712");
      bgGrad.addColorStop(0.55, "#0d122d");
      bgGrad.addColorStop(1, "#181232");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      this._renderObservatoryBackdrop(ctx, w, h);

      // On menu / instructions, render an animated showcase eclipse behind the panel
      if (this.state === "menu" || this.state === "instructions") {
        this._renderMenuEclipseBackdrop(ctx, w, h);
        return;
      }

      if (!this.relayManager || !this.shadowSystem || !this.balanceSystem) return;

      const isClimax = this.climaxTimer > 0;

      // 1. Moving Umbra & Penumbra shadows (drawn over background, subtly tinting relays)
      this.shadowSystem.render(ctx);

      // 2. Master Clock & Relay Stations
      this.relayManager.render(ctx, isClimax);

      // 3. Balance Beam(s) & Crystal
      this.balanceSystem.render(ctx, isClimax);

      // 4. Particles
      this._renderParticles(ctx);
    }

    _renderObservatoryBackdrop(ctx, w, h) {
      ctx.save();

      // Twinkling stars
      for (const s of this.stars) {
        const alpha = 0.35 + 0.55 * Math.sin(this.bgTime * s.twinkleSpeed + s.phase);
        ctx.fillStyle = `rgba(232, 238, 255, ${Math.max(0.1, alpha)})`;
        ctx.beginPath();
        ctx.arc(s.nx * w, s.ny * h, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Celestial observatory dome arches
      const cx = w * 0.5;
      const cy = h * 0.54;
      const domeR = Math.min(w, h) * 0.48;

      ctx.strokeStyle = "rgba(245, 196, 94, 0.1)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, domeR, Math.PI, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(155, 109, 255, 0.12)";
      ctx.beginPath();
      ctx.arc(cx, cy, domeR * 0.78, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();

      // Rotating faint astrolabe ring in deep background
      ctx.save();
      ctx.translate(cx, h * 0.42);
      ctx.rotate(this.bgTime * 0.05);
      ctx.strokeStyle = "rgba(245, 196, 94, 0.08)";
      ctx.lineWidth = 1;
      ctx.setLineDash([12, 16]);
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w, h) * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Observatory stone balcony floor silhouette
      const floorY = h * 0.88;
      const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
      floorGrad.addColorStop(0, "rgba(18, 21, 46, 0.85)");
      floorGrad.addColorStop(1, "rgba(7, 9, 20, 0.98)");
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, floorY, w, h - floorY);

      ctx.strokeStyle = "rgba(245, 196, 94, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.lineTo(w, floorY);
      ctx.stroke();

      ctx.restore();
    }

    _renderMenuEclipseBackdrop(ctx, w, h) {
      const cx = w * 0.5;
      const cy = h * 0.42;
      const r = Math.min(w, h) * 0.18;

      ctx.save();
      // Corona glow
      const corona = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 2.4);
      corona.addColorStop(0, "rgba(245, 196, 94, 0.42)");
      corona.addColorStop(0.45, "rgba(155, 109, 255, 0.2)");
      corona.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting rotating ring
      ctx.translate(cx, cy);
      ctx.rotate(this.bgTime * 0.18);
      ctx.strokeStyle = "rgba(245, 196, 94, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    _renderParticles(ctx) {
      ctx.save();
      for (const p of this.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  return {
    EclipseChronographGame
  };
})();
