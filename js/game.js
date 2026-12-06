/**
 * game.js
 * Core game orchestrator for Eclipse Chronograph (G1116).
 * Integrates Canvas 2D rendering, pointer/touch/keyboard controls,
 * and the modular physics, relay, shadow, audio, level, and UI systems.
 */

window.EclipseGame = (() => {
  "use strict";

  class EclipseChronographGame {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas ? this.canvas.getContext("2d") : null;

      this.ui = new window.EclipseUI.UIManager();
      this.audio = new window.EclipseAudio.SoundManager(this.ui.progress.soundEnabled);

      this.state = "menu"; // 'menu' | 'levelSelect' | 'instructions' | 'playing' | 'paused' | 'gameover' | 'victory'
      this.currentLevelId = 1;
      this.levelConfig = null;
      this.elapsedTime = 0;
      this.failedAttempts = { 1: 0, 2: 0 };

      // Subsystems
      this.shadowSystem = null;
      this.relayManager = null;
      this.physics = null;

      // Canvas geometry
      this.width = 960;
      this.height = 600;
      this.dpr = 1;

      // Input state
      this.keys = { left: false, right: false };
      this.buttonTilt = 0; // -1 | 0 | 1 from on-screen beam buttons
      this.dragState = null; // { mode: 'relay'|'beam', relayIndex?, pointerId }
      this.beamDragInput = 0;

      // Visual ambiance & loop
      this.stars = [];
      this.gears = [];
      this.particles = [];
      this.bgTime = 0;
      this.lastFrameTime = 0;
      this.rafId = null;
      this.failTimer = 0;
      this.victoryTimer = 0;

      this._initStars();
      this._bindUI();
      this._bindInput();
      this.ui.updateSoundButtons(this.audio.enabled);
      this.ui.refreshLevelSelection();
      this.handleResize();
    }

    _initStars() {
      this.stars = Array.from({ length: 120 }, () => ({
        nx: Math.random(),
        ny: Math.random() * 0.85,
        size: 0.7 + Math.random() * 1.8,
        speed: 0.8 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
        tint: Math.random() > 0.82 ? "#FFD166" : Math.random() > 0.65 ? "#55DFFF" : "#F4F7FF"
      }));
    }

    _buildGears(config) {
      const grand = config && config.chamberScale === "grand";
      this.gears = [
        { nx: 0.1, ny: 0.25, r: 40, teeth: 14, speed: 0.24, angle: 0 },
        { nx: 0.15, ny: 0.31, r: 26, teeth: 10, speed: -0.36, angle: 0.4 },
        { nx: 0.9, ny: 0.25, r: 40, teeth: 14, speed: -0.24, angle: 0.2 },
        { nx: 0.85, ny: 0.31, r: 26, teeth: 10, speed: 0.36, angle: 0.6 }
      ];
      if (grand) {
        this.gears.push(
          { nx: 0.33, ny: 0.2, r: 32, teeth: 12, speed: 0.32, angle: 0.1 },
          { nx: 0.67, ny: 0.2, r: 32, teeth: 12, speed: -0.32, angle: 0.5 }
        );
      }
    }

    _bindUI() {
      const bind = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener("click", fn);
      };

      // Main Menu
      bind("btn-play", () => {
        const startLvl = this.ui.progress.unlockedLevel >= 2 ? 1 : 1;
        this.startLevel(startLvl);
      });
      bind("btn-level-select", () => {
        this.ui.refreshLevelSelection();
        this.state = "levelSelect";
        this.ui.showScreen("levelSelect");
      });
      bind("btn-how-to-play", () => {
        this.state = "instructions";
        this.ui.showScreen("instructions");
      });

      const toggleSound = () => {
        const enabled = this.audio.toggle();
        this.ui.updateSoundButtons(enabled);
      };
      bind("btn-sound-toggle", toggleSound);
      bind("btn-hud-sound", toggleSound);

      // Level Selection
      bind("btn-start-level-1", () => this.startLevel(1));
      bind("btn-start-level-2", () => {
        if (this.ui.progress.unlockedLevel >= 2 || this.ui.progress.completedLevels.includes(1)) {
          this.startLevel(2);
        }
      });
      bind("btn-level-select-back", () => this.goToMenu());

      // Instructions
      bind("btn-instructions-back", () => this.goToMenu());

      // Gameplay HUD
      bind("btn-pause", () => this.pauseGame());
      bind("btn-restart", () => this.restartLevel());
      bind("btn-activate-mechanism", () => this.triggerFinalMechanism());

      // On-screen Beam Tilt Hold Buttons (Mouse + Touch)
      const bindHold = (id, dir) => {
        const el = document.getElementById(id);
        if (!el) return;
        const startHold = (e) => {
          e.preventDefault();
          this.buttonTilt = dir;
        };
        const endHold = () => {
          if (this.buttonTilt === dir) this.buttonTilt = 0;
        };
        el.addEventListener("pointerdown", startHold);
        el.addEventListener("pointerup", endHold);
        el.addEventListener("pointercancel", endHold);
        el.addEventListener("pointerleave", endHold);
      };
      bindHold("btn-tilt-left", -1);
      bindHold("btn-tilt-right", 1);

      // Pause Screen
      bind("btn-resume", () => this.resumeGame());
      bind("btn-pause-restart", () => this.restartLevel());
      bind("btn-pause-menu", () => this.goToMenu());

      // Game Over Screen
      bind("btn-try-again", () => this.restartLevel());
      bind("btn-gameover-menu", () => this.goToMenu());

      // Victory Screen
      bind("btn-next-level", () => this.startLevel(2));
      bind("btn-play-again", () => this.startLevel(1));
      bind("btn-victory-menu", () => this.goToMenu());
    }

    _bindInput() {
      window.addEventListener("resize", () => this.handleResize());

      // Keyboard Controls
      window.addEventListener("keydown", (e) => {
        const key = e.key.toLowerCase();

        if (["arrowleft", "arrowright", " "].includes(key) || e.code === "Space") {
          if (this.state === "playing") e.preventDefault();
        }

        if (e.key === "ArrowLeft" || key === "a") this.keys.left = true;
        if (e.key === "ArrowRight" || key === "d") this.keys.right = true;

        if (e.repeat) return;

        if (e.key === "Escape") {
          if (this.state === "playing") this.pauseGame();
          else if (this.state === "paused") this.resumeGame();
          else if (this.state === "instructions" || this.state === "levelSelect") this.goToMenu();
        } else if (key === "r") {
          if (this.state === "playing" || this.state === "paused" || this.state === "gameover") {
            this.restartLevel();
          }
        } else if (e.code === "Space" && this.state === "playing") {
          this.triggerFinalMechanism();
        }
      });

      window.addEventListener("keyup", (e) => {
        const key = e.key.toLowerCase();
        if (e.key === "ArrowLeft" || key === "a") this.keys.left = false;
        if (e.key === "ArrowRight" || key === "d") this.keys.right = false;
      });

      window.addEventListener("blur", () => {
        this.keys.left = false;
        this.keys.right = false;
        this.buttonTilt = 0;
        this.dragState = null;
        this.beamDragInput = 0;
      });

      // Mouse & Touch Canvas Pointer Interactions
      if (!this.canvas) return;

      const getCanvasPos = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        };
      };

      this.canvas.addEventListener("pointerdown", (e) => {
        if (this.state !== "playing" || !this.relayManager || !this.physics) return;
        const pos = getCanvasPos(e);

        // 1. Click Master Clock if mechanism is ready
        if (this.relayManager.mechanismReady && this.relayManager.hitTestMasterClock(pos.x, pos.y)) {
          this.triggerFinalMechanism();
          return;
        }

        // 2. Click & drag a Relay Station timing dial
        const relayIdx = this.relayManager.hitTestRelay(pos.x, pos.y);
        if (relayIdx !== -1) {
          this.relayManager.selectRelay(relayIdx);
          const relay = this.relayManager.relays[relayIdx];
          const angle = Math.atan2(pos.y - relay.y, pos.x - relay.x);
          if (this.relayManager.setRelayDialFromAngle(relayIdx, angle)) {
            this.audio.playRelayActivate();
          }
          this.dragState = { mode: "relay", relayIndex: relayIdx, pointerId: e.pointerId };
          this.canvas.setPointerCapture(e.pointerId);
          return;
        }

        // 3. Drag the Tilting Beam directly
        if (this.physics.hitTestBeam(pos.x, pos.y)) {
          this.dragState = { mode: "beam", pointerId: e.pointerId };
          this.beamDragInput = this._computeBeamDragInput(pos.x, pos.y);
          this.canvas.setPointerCapture(e.pointerId);
        }
      });

      this.canvas.addEventListener("pointermove", (e) => {
        if (this.state !== "playing" || !this.relayManager || !this.physics) return;
        const pos = getCanvasPos(e);

        if (this.dragState && this.dragState.pointerId === e.pointerId) {
          if (this.dragState.mode === "relay") {
            const relay = this.relayManager.relays[this.dragState.relayIndex];
            if (relay) {
              const angle = Math.atan2(pos.y - relay.y, pos.x - relay.x);
              this.relayManager.setRelayDialFromAngle(this.dragState.relayIndex, angle);
            }
          } else if (this.dragState.mode === "beam") {
            this.beamDragInput = this._computeBeamDragInput(pos.x, pos.y);
          }
          return;
        }

        // Hover cursor hint
        const overRelay = this.relayManager.hitTestRelay(pos.x, pos.y) !== -1;
        const overClock =
          this.relayManager.mechanismReady && this.relayManager.hitTestMasterClock(pos.x, pos.y);
        const overBeam = this.physics.hitTestBeam(pos.x, pos.y);
        this.canvas.style.cursor = overRelay || overClock || overBeam ? "pointer" : "default";
      });

      const endDrag = (e) => {
        if (this.dragState && this.dragState.pointerId === e.pointerId) {
          this.dragState = null;
          this.beamDragInput = 0;
        }
      };

      this.canvas.addEventListener("pointerup", endDrag);
      this.canvas.addEventListener("pointercancel", endDrag);
    }

    _computeBeamDragInput(px, py) {
      if (!this.physics) return 0;
      const dx = px - this.physics.cx;
      const dy = py - this.physics.cy;
      // Pushing down on right side tilts CW (+1), pushing down on left tilts CCW (-1)
      if (Math.abs(dx) < 15) return 0;
      const side = Math.sign(dx);
      const verticalPush = Math.max(-1, Math.min(1, dy / 40));
      return side * (verticalPush >= -0.2 ? 1 : -1) * 0.9;
    }

    handleResize() {
      if (!this.canvas || !this.ctx) return;
      const parent = this.canvas.parentElement;
      const w = parent ? parent.clientWidth || window.innerWidth : window.innerWidth;
      const h = parent ? parent.clientHeight || window.innerHeight : window.innerHeight;

      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(320, w);
      this.height = Math.max(240, h);

      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      if (this.shadowSystem) this.shadowSystem.resize(this.width, this.height);
      if (this.relayManager) this.relayManager.resize(this.width, this.height);
      if (this.physics) this.physics.resize(this.width, this.height);
    }

    startLevel(levelId) {
      const id = levelId === 2 ? 2 : 1;
      this.currentLevelId = id;
      this.levelConfig = window.EclipseLevels.getLevel(id);
      this.elapsedTime = 0;
      this.failTimer = 0;
      this.victoryTimer = 0;
      this.particles = [];
      this.keys.left = false;
      this.keys.right = false;
      this.buttonTilt = 0;
      this.dragState = null;
      this.beamDragInput = 0;

      this.state = "playing";
      this.ui.showScreen("gameplay");
      this.handleResize();

      this._buildGears(this.levelConfig);
      this.shadowSystem = new window.EclipseShadow.ShadowSystem(
        this.levelConfig.shadow,
        this.width,
        this.height
      );
      this.relayManager = new window.EclipseRelay.RelayManager(
        this.levelConfig,
        this.width,
        this.height
      );
      this.physics = new window.EclipsePhysics.BalancePhysics(
        this.levelConfig.beam,
        this.width,
        this.height
      );

      this.ui.buildRelayPanel(
        this.relayManager.relays,
        (idx) => this.relayManager.selectRelay(idx),
        (idx, delta) => {
          if (this.relayManager.nudgeRelayDial(idx, delta)) {
            this.audio.playRelayActivate();
          }
        }
      );

      this._updateLiveHUD();
      this._ensureLoop();
    }

    restartLevel() {
      this.startLevel(this.currentLevelId);
    }

    pauseGame() {
      if (this.state !== "playing") return;
      this.state = "paused";
      this.keys.left = false;
      this.keys.right = false;
      this.buttonTilt = 0;
      this.dragState = null;
      this.ui.showScreen("pause");
    }

    resumeGame() {
      if (this.state !== "paused") return;
      this.state = "playing";
      this.lastFrameTime = performance.now();
      this.ui.showScreen("gameplay");
      this.handleResize();
      this._ensureLoop();
    }

    goToMenu() {
      this.state = "menu";
      this.keys.left = false;
      this.keys.right = false;
      this.buttonTilt = 0;
      this.dragState = null;
      this.ui.refreshLevelSelection();
      this.ui.showScreen("menu");
    }

    triggerFinalMechanism() {
      if (
        this.state !== "playing" ||
        !this.relayManager ||
        !this.physics ||
        !this.physics.isAttached
      ) {
        return;
      }
      if (this.relayManager.activateFinalMechanism()) {
        this.audio.playLevelComplete();
        const mc = this.relayManager.masterClockPos;
        this._spawnBurst(mc.x, mc.y, "#FFD166", 36);
        this._spawnBurst(mc.x, mc.y, "#55DFFF", 24);
        this.victoryTimer = 0.01;
      }
    }

    _spawnBurst(x, y, color, count = 20) {
      for (let i = 0; i < count; i += 1) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const speed = 55 + Math.random() * 150;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          life: 0.65 + Math.random() * 0.45,
          maxLife: 1.1,
          size: 2 + Math.random() * 3,
          color
        });
      }
    }

    _ensureLoop() {
      if (this.rafId !== null) return;
      this.lastFrameTime = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastFrameTime) / 1000;
        this.lastFrameTime = now;
        const dt = Math.min(0.05, Math.max(0, rawDt));

        this._update(dt);
        this._render();

        if (this.state === "playing") {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = null;
        }
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _update(dt) {
      if (this.state !== "playing") return;

      this.bgTime += dt;

      // Update particles
      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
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

      // Final activation celebration sequence
      if (this.victoryTimer > 0) {
        this.victoryTimer += dt;
        if (this.victoryTimer >= 0.95) {
          this._finishLevelVictory();
        }
        return;
      }

      // Crystal falling animation before Game Over screen
      if (!this.physics.isAttached) {
        this.physics.update(dt, 0, 0, 0);
        this.failTimer += dt;
        if (this.failTimer >= 0.8) {
          this._triggerGameOver();
        }
        return;
      }

      this.elapsedTime += dt;

      // 1. Update observatory gears
      this.gears.forEach((g) => {
        g.angle += g.speed * dt;
      });

      // 2. Update moving Umbra & Penumbra
      this.shadowSystem.update(dt);

      // 3. Update Master Chronograph & Relays
      this.relayManager.update(dt, this.shadowSystem);
      if (this.relayManager.beatTriggeredThisFrame) {
        this.audio.playTick(this.relayManager.mechanismReady);
      }
      for (const evt of this.relayManager.justSyncedEvents) {
        this.audio.playSyncLock();
        this._spawnBurst(evt.x, evt.y, "#4DF5A3", 22);
      }

      // 4. Update Tilting Beam & Crystal Physics
      const keyInput = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
      const playerInput = Math.max(-1, Math.min(1, keyInput + this.buttonTilt + this.beamDragInput));
      const crystalPos = this.physics.getCrystalWorldPos();
      const shadowDisturbance = this.shadowSystem.getBeamDisturbance(crystalPos.x, crystalPos.y);
      const syncRatio =
        this.relayManager.getSyncedCount() / Math.max(1, this.relayManager.relays.length);

      this.physics.update(dt, playerInput, shadowDisturbance, syncRatio);

      if (!this.physics.isAttached) {
        this.audio.playCrystalFall();
        this._spawnBurst(crystalPos.x, crystalPos.y, "#55DFFF", 26);
        this.failTimer = 0.01;
      } else if (this.physics.inWarning) {
        this.audio.playCrystalWarning();
      }

      this._updateLiveHUD();
    }

    _updateLiveHUD() {
      if (!this.levelConfig || !this.relayManager || !this.physics) return;
      const liveScore = this.ui.calculateFinalScore(
        this.levelConfig,
        this.relayManager,
        this.physics,
        this.elapsedTime,
        this.failedAttempts[this.currentLevelId] || 0
      );
      this.ui.updateHUD(
        this.levelConfig,
        this.relayManager,
        this.physics,
        this.shadowSystem,
        this.elapsedTime,
        liveScore
      );
    }

    _triggerGameOver() {
      this.state = "gameover";
      this.failedAttempts[this.currentLevelId] =
        (this.failedAttempts[this.currentLevelId] || 0) + 1;

      const synced = this.relayManager ? this.relayManager.getSyncedCount() : 0;
      const total = this.relayManager ? this.relayManager.relays.length : 2;
      this.ui.showGameOver(
        this.physics.failureReason || "The fragile crystal fell from the tilting beam.",
        this.elapsedTime,
        this.failedAttempts[this.currentLevelId],
        synced,
        total
      );
    }

    _finishLevelVictory() {
      this.state = "victory";
      const attempts = this.failedAttempts[this.currentLevelId] || 0;
      const score = this.ui.calculateFinalScore(
        this.levelConfig,
        this.relayManager,
        this.physics,
        this.elapsedTime,
        attempts
      );
      const stability = this.physics.getAverageStability();
      const accuracy = this.relayManager.getSyncAccuracyPercent();

      this.ui.recordLevelCompletion(this.currentLevelId, score, this.elapsedTime);
      this.ui.showVictory(this.currentLevelId, {
        score,
        time: this.elapsedTime,
        failedAttempts: attempts,
        stability,
        accuracy
      });
    }

    _render() {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;

      // 1. Night Sky & Astronomical Background
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, "#040716");
      skyGrad.addColorStop(0.55, "#0A1132");
      skyGrad.addColorStop(1, "#1D1245");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      this._renderObservatoryEnvironment(ctx, w, h);

      // 2. Umbra & Penumbra Moving Shadows
      if (this.shadowSystem) this.shadowSystem.render(ctx);

      // 3. Mechanical Connections, Master Chronograph, Relay Stations
      if (this.relayManager) this.relayManager.render(ctx);

      // 4. Tilting Balance Beam & Crystal Payload
      if (this.physics) this.physics.render(ctx);

      // 5. Particles
      ctx.save();
      for (const p of this.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _renderObservatoryEnvironment(ctx, w, h) {
      ctx.save();

      // Twinkling stars
      for (const s of this.stars) {
        const alpha = 0.35 + 0.55 * Math.sin(this.bgTime * s.speed + s.phase);
        ctx.globalAlpha = Math.max(0.12, alpha);
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(s.nx * w, s.ny * h, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Distant glowing ringed planet
      const px = w * 0.14;
      const py = h * 0.15;
      ctx.fillStyle = "rgba(255, 209, 102, 0.22)";
      ctx.beginPath();
      ctx.arc(px, py, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(85, 223, 255, 0.32)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(px, py, 22, 6, -0.35, 0, Math.PI * 2);
      ctx.stroke();

      // Observatory Dome Arches
      const domeR = Math.min(w * 0.46, h * 0.56);
      ctx.strokeStyle = "rgba(255, 209, 102, 0.16)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.58, domeR, Math.PI * 1.03, Math.PI * 1.97);
      ctx.stroke();

      // Background mechanical gears
      this.gears.forEach((g) => this._drawGear(ctx, g.nx * w, g.ny * h, g.r, g.teeth, g.angle));

      // Balconies under relay stations
      if (this.levelConfig && this.levelConfig.balconies) {
        this.levelConfig.balconies.forEach((b) => {
          const bw = b.widthRatio * w;
          const bx = b.nx * w - bw * 0.5;
          const by = b.ny * h;
          const grad = ctx.createLinearGradient(bx, by, bx, by + 22);
          grad.addColorStop(0, "#2C2364");
          grad.addColorStop(1, "#0E1236");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + bw, by);
          ctx.lineTo(bx + bw - 14, by + 20);
          ctx.lineTo(bx + 14, by + 20);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = "rgba(255, 209, 102, 0.55)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + bw, by);
          ctx.stroke();
        });
      }

      // Terrace floor
      const floorY = h * 0.9;
      const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
      floorGrad.addColorStop(0, "#1D194C");
      floorGrad.addColorStop(1, "#05081B");
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, floorY, w, h - floorY);

      ctx.strokeStyle = "rgba(255, 209, 102, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.lineTo(w, floorY);
      ctx.stroke();

      ctx.restore();
    }

    _drawGear(ctx, x, y, r, teeth, angle) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = "#FFB52E";
      ctx.strokeStyle = "#FFD166";
      ctx.lineWidth = 1.2;

      const inner = r * 0.78;
      const step = (Math.PI * 2) / teeth;
      ctx.beginPath();
      for (let i = 0; i < teeth; i += 1) {
        const a0 = i * step;
        const a1 = a0 + step * 0.25;
        const a2 = a0 + step * 0.5;
        const a3 = a0 + step * 0.75;
        if (i === 0) ctx.moveTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
        else ctx.lineTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
        ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
        ctx.lineTo(Math.cos(a2) * r, Math.sin(a2) * r);
        ctx.lineTo(Math.cos(a3) * inner, Math.sin(a3) * inner);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#0A1132";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    start() {
      this.ui.showScreen("menu");
    }
  }

  return {
    EclipseChronographGame
  };
})();
