/**
 * game.js
 * Stage 4: 2D HTML5 Canvas Rendering Engine for Eclipse Chronograph.
 *
 * Renders the ancient astronomical observatory environment, relay stations,
 * balancing beam(s), glowing crystal, umbra/penumbra solar shadows,
 * master clock, and ambient particles using requestAnimationFrame().
 *
 * Note: Full physics simulation and relay synchronization gameplay logic
 * are intentionally deferred to subsequent stages.
 */

window.EclipseGame = (() => {
  "use strict";

  // =========================================================================
  // 1. REUSABLE LEVEL RENDERING CONFIGURATIONS (EXACTLY TWO LEVELS)
  // =========================================================================

  const LEVEL_RENDER_CONFIGS = Object.freeze({
    1: {
      levelNumber: 1,
      name: "The First Eclipse",
      observatoryScale: "medium",
      pillarCount: 4,
      gearCount: 4,
      masterClock: { nx: 0.5, ny: 0.23, radiusRatio: 0.082 },
      beam: {
        interconnected: false,
        cx: 0.5,
        cy: 0.73,
        lengthRatio: 0.34,
        lowerCy: 0.82,
        lowerLengthRatio: 0.25,
        idleSwingAmp: 0.055,
        idleSwingSpeed: 0.9
      },
      relays: [
        { id: "R1", label: "West Balcony", nx: 0.22, ny: 0.44, radius: 28, ringSpeed: 0.65, status: "pending" },
        { id: "R2", label: "Zenith Arch", nx: 0.5, ny: 0.48, radius: 28, ringSpeed: -0.75, status: "pending" },
        { id: "R3", label: "East Balcony", nx: 0.78, ny: 0.44, radius: 28, ringSpeed: 0.65, status: "pending" }
      ],
      shadow: {
        centerX: 0.5,
        centerY: 0.44,
        rx: 0.33,
        ry: 0.13,
        speed: 0.32,
        figureEight: false,
        umbraRadiusRatio: 0.064,
        penumbraRadiusRatio: 0.155
      }
    },
    2: {
      levelNumber: 2,
      name: "The Final Alignment",
      observatoryScale: "grand",
      pillarCount: 6,
      gearCount: 8,
      masterClock: { nx: 0.5, ny: 0.22, radiusRatio: 0.088 },
      beam: {
        interconnected: true,
        cx: 0.5,
        cy: 0.69,
        lengthRatio: 0.36,
        lowerCy: 0.8,
        lowerLengthRatio: 0.27,
        idleSwingAmp: 0.075,
        idleSwingSpeed: 1.15
      },
      relays: [
        { id: "R1", label: "Outer West", nx: 0.15, ny: 0.4, radius: 26, ringSpeed: 0.85, status: "pending" },
        { id: "R2", label: "Inner West", nx: 0.325, ny: 0.51, radius: 26, ringSpeed: -0.95, status: "pending" },
        { id: "R3", label: "Apex Spire", nx: 0.5, ny: 0.42, radius: 27, ringSpeed: 1.05, status: "pending" },
        { id: "R4", label: "Inner East", nx: 0.675, ny: 0.51, radius: 26, ringSpeed: -0.95, status: "pending" },
        { id: "R5", label: "Outer East", nx: 0.85, ny: 0.4, radius: 26, ringSpeed: 0.85, status: "pending" }
      ],
      shadow: {
        centerX: 0.5,
        centerY: 0.44,
        rx: 0.38,
        ry: 0.16,
        speed: 0.54,
        figureEight: true,
        umbraRadiusRatio: 0.072,
        penumbraRadiusRatio: 0.175
      }
    }
  });

  // =========================================================================
  // 2. CANVAS & RENDERER STATE
  // =========================================================================

  let canvas = null;
  let ctx = null;
  let viewportWidth = 1280;
  let viewportHeight = 720;
  let dpr = 1;
  let resizeBound = false;

  let rafId = null;
  let isLoopActive = false;
  let isPaused = false;
  let lastTimestamp = 0;

  // Dynamic visual state (allows external control of beam angle, crystal position, shadows)
  const sceneState = {
    levelNumber: 1,
    config: LEVEL_RENDER_CONFIGS[1],
    elapsedVisualTime: 0,
    clockPhase: 0,
    beamAngle: 0,           // Primary beam tilt in radians (controllable externally)
    beamAngleManual: null,  // Optional manual override in radians
    secondaryBeamAngle: 0,  // Interconnected lower beam angle in Level 2
    crystalOffsetNorm: 0,   // Normalized position along beam (-0.85 .. 0.85)
    crystalPos: { x: 0, y: 0 },
    crystalPosOverride: null,
    selectedRelayIndex: 0,
    shadowPos: { x: 0, y: 0, umbraR: 50, penumbraR: 120 },
    relays: [],
    stars: [],
    gears: [],
    particles: [],
    particleSpawnAccum: 0
  };

  // =========================================================================
  // 3. CANVAS INITIALIZATION & RESPONSIVE RESIZING
  // =========================================================================

  function initCanvas() {
    canvas = document.getElementById("game-canvas") || document.getElementById("gameCanvas");
    if (!canvas) {
      console.warn("Canvas element (#game-canvas / #gameCanvas) not found.");
      return null;
    }

    ctx = canvas.getContext("2d");
    if (!ctx) {
      console.warn("Unable to acquire 2D rendering context.");
      return null;
    }

    if (sceneState.stars.length === 0) {
      seedStars();
    }

    resizeCanvas();

    if (!resizeBound) {
      window.addEventListener("resize", resizeCanvas);
      resizeBound = true;
    }

    return canvas;
  }

  function resizeCanvas() {
    if (!canvas || !ctx) return;

    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const parent = canvas.parentElement;
    const width = parent ? parent.clientWidth || window.innerWidth : window.innerWidth;
    const height = parent ? parent.clientHeight || window.innerHeight : window.innerHeight;

    viewportWidth = Math.max(320, width);
    viewportHeight = Math.max(240, height);

    canvas.width = Math.floor(viewportWidth * dpr);
    canvas.height = Math.floor(viewportHeight * dpr);
    canvas.style.width = `${viewportWidth}px`;
    canvas.style.height = `${viewportHeight}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    layoutSceneObjects();

    // Redraw static frame when resized while paused or on menu
    if (!isLoopActive) {
      if (sceneState.relays.length > 0) {
        renderGame();
      } else {
        drawMenuBackdrop();
      }
    }
  }

  // =========================================================================
  // 4. SCENE SETUP & LEVEL LOADING
  // =========================================================================

  function seedStars() {
    sceneState.stars = Array.from({ length: 140 }, () => ({
      nx: Math.random(),
      ny: Math.random() * 0.84,
      size: 0.7 + Math.random() * 1.9,
      twinkleSpeed: 0.9 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      tint: Math.random() > 0.82 ? "#FFD166" : Math.random() > 0.65 ? "#55DFFF" : "#FFFFFF"
    }));
  }

  function seedAmbientParticles(count = 26) {
    sceneState.particles = [];
    for (let i = 0; i < count; i += 1) {
      sceneState.particles.push({
        x: Math.random() * viewportWidth,
        y: Math.random() * viewportHeight * 0.85,
        vx: (Math.random() - 0.5) * 14,
        vy: -6 - Math.random() * 14,
        size: 1.2 + Math.random() * 2.2,
        life: Math.random() * 5,
        maxLife: 4 + Math.random() * 4,
        color: Math.random() > 0.45 ? "#FFD166" : "#55DFFF",
        kind: "ambient"
      });
    }
  }

  function buildObservatoryGears(config) {
    const isGrand = config.observatoryScale === "grand";
    const gears = [
      { nx: 0.1, ny: 0.24, r: 44, teeth: 14, speed: 0.25, angle: 0 },
      { nx: 0.155, ny: 0.295, r: 28, teeth: 10, speed: -0.39, angle: 0.3 },
      { nx: 0.9, ny: 0.24, r: 44, teeth: 14, speed: -0.25, angle: 0.2 },
      { nx: 0.845, ny: 0.295, r: 28, teeth: 10, speed: 0.39, angle: 0.5 }
    ];

    if (isGrand) {
      gears.push(
        { nx: 0.29, ny: 0.21, r: 34, teeth: 12, speed: 0.35, angle: 0.1 },
        { nx: 0.71, ny: 0.21, r: 34, teeth: 12, speed: -0.35, angle: 0.4 },
        { nx: 0.11, ny: 0.74, r: 38, teeth: 12, speed: 0.28, angle: 0.2 },
        { nx: 0.89, ny: 0.74, r: 38, teeth: 12, speed: -0.28, angle: 0.6 }
      );
    }

    sceneState.gears = gears;
  }

  function loadLevelScene(levelNumber) {
    const normalized = levelNumber === 2 ? 2 : 1;
    const config = LEVEL_RENDER_CONFIGS[normalized];

    sceneState.levelNumber = normalized;
    sceneState.config = config;
    sceneState.elapsedVisualTime = 0;
    sceneState.clockPhase = 0;
    sceneState.beamAngle = 0;
    sceneState.beamAngleManual = null;
    sceneState.secondaryBeamAngle = 0;
    sceneState.crystalOffsetNorm = 0;
    sceneState.crystalPosOverride = null;
    sceneState.selectedRelayIndex = 0;

    sceneState.relays = config.relays.map((r, index) => ({
      ...r,
      index,
      x: 0,
      y: 0,
      outerRingAngle: index * 0.7,
      innerRingAngle: -index * 0.45,
      pulsePhase: index * 0.9,
      selected: index === 0
    }));

    buildObservatoryGears(config);
    seedAmbientParticles(normalized === 2 ? 36 : 26);
    layoutSceneObjects();
    updateShadowPosition(0);
    updateCrystalAnchor();
  }

  function layoutSceneObjects() {
    const w = viewportWidth;
    const h = viewportHeight;
    const scale = Math.min(w / 1280, h / 720);

    sceneState.relays.forEach((relay) => {
      relay.x = relay.nx * w;
      relay.y = relay.ny * h;
      relay.drawRadius = Math.max(20, relay.radius * Math.max(0.76, scale));
    });

    updateCrystalAnchor();
  }

  // =========================================================================
  // 5. ANIMATION LOOP & UPDATE LOGIC
  // =========================================================================

  function startRendering(levelNumber = 1) {
    if (!canvas || !ctx) {
      initCanvas();
    }
    if (!canvas || !ctx) return;

    stopLoopOnly();
    loadLevelScene(levelNumber);

    isLoopActive = true;
    isPaused = false;
    lastTimestamp = performance.now();
    rafId = requestAnimationFrame(gameLoop);
  }

  function pauseRendering() {
    isPaused = true;
    stopLoopOnly();
    if (ctx && sceneState.relays.length > 0) {
      renderGame();
    }
  }

  function resumeRendering() {
    if (!canvas || !ctx) return;
    if (isLoopActive) return;

    isPaused = false;
    isLoopActive = true;
    lastTimestamp = performance.now();
    rafId = requestAnimationFrame(gameLoop);
  }

  function stopRendering() {
    isPaused = false;
    stopLoopOnly();
    if (ctx) {
      drawMenuBackdrop();
    }
  }

  function stopLoopOnly() {
    isLoopActive = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function gameLoop(timestamp) {
    if (!isLoopActive || isPaused) return;

    const rawDt = (timestamp - lastTimestamp) / 1000;
    lastTimestamp = timestamp;
    const dt = Math.min(0.05, Math.max(0, rawDt));

    updateGame(dt);
    renderGame();

    if (isLoopActive && !isPaused) {
      rafId = requestAnimationFrame(gameLoop);
    }
  }

  function updateShadowPosition(t) {
    const cfg = sceneState.config.shadow;
    const w = viewportWidth;
    const h = viewportHeight;
    const baseSize = Math.min(w, h);
    const angle = t * cfg.speed - Math.PI * 0.65;

    let nx;
    let ny;
    if (cfg.figureEight) {
      nx = cfg.centerX + Math.sin(angle) * cfg.rx;
      ny = cfg.centerY + Math.sin(angle * 2) * cfg.ry * 0.68;
    } else {
      nx = cfg.centerX + Math.cos(angle) * cfg.rx;
      ny = cfg.centerY + Math.sin(angle) * cfg.ry;
    }

    sceneState.shadowPos = {
      x: nx * w,
      y: ny * h,
      umbraR: Math.max(32, baseSize * cfg.umbraRadiusRatio),
      penumbraR: Math.max(76, baseSize * cfg.penumbraRadiusRatio)
    };
  }

  function updateCrystalAnchor() {
    if (sceneState.crystalPosOverride) {
      sceneState.crystalPos = { ...sceneState.crystalPosOverride };
      return;
    }

    const beamCfg = sceneState.config.beam;
    const cx = beamCfg.cx * viewportWidth;
    const cy = beamCfg.cy * viewportHeight;
    const halfLen = (beamCfg.lengthRatio * viewportWidth) * 0.5;
    const offsetPx = sceneState.crystalOffsetNorm * halfLen * 0.78;
    const angle = sceneState.beamAngle;

    // Place crystal cleanly above the tilted beam surface
    const hoverOffset = Math.sin(sceneState.elapsedVisualTime * 2.6) * 3.5;
    const normalDist = 30 + hoverOffset;

    sceneState.crystalPos = {
      x: cx + Math.cos(angle) * offsetPx + Math.sin(angle) * normalDist,
      y: cy + Math.sin(angle) * offsetPx - Math.cos(angle) * normalDist
    };
  }

  function updateGame(dt) {
    sceneState.elapsedVisualTime += dt;
    const t = sceneState.elapsedVisualTime;

    // Master clock continuous sweep
    sceneState.clockPhase = (t * (sceneState.levelNumber === 2 ? 0.36 : 0.28)) % 1;

    // Observatory mechanical gears
    sceneState.gears.forEach((gear) => {
      gear.angle += gear.speed * dt;
    });

    // Relay station ring animations
    sceneState.relays.forEach((relay, idx) => {
      relay.outerRingAngle += relay.ringSpeed * dt;
      relay.innerRingAngle -= relay.ringSpeed * 1.45 * dt;
      relay.pulsePhase += dt * 2.2;
      relay.selected = idx === sceneState.selectedRelayIndex;
    });

    // Balance beam angle (respects external variable override if set)
    const beamCfg = sceneState.config.beam;
    if (sceneState.beamAngleManual !== null) {
      sceneState.beamAngle = sceneState.beamAngleManual;
    } else {
      sceneState.beamAngle = Math.sin(t * beamCfg.idleSwingSpeed) * beamCfg.idleSwingAmp;
    }

    if (beamCfg.interconnected) {
      sceneState.secondaryBeamAngle = -sceneState.beamAngle * 0.78;
    } else {
      sceneState.secondaryBeamAngle = 0;
    }

    // Gentle crystal shift synced visually with beam tilt
    if (!sceneState.crystalPosOverride) {
      sceneState.crystalOffsetNorm = Math.sin(sceneState.beamAngle * 2.2) * 0.16;
    }
    updateCrystalAnchor();

    // Moving solar eclipse shadows
    updateShadowPosition(t);

    // Update particles & spawn crystal sparkles
    sceneState.particleSpawnAccum += dt;
    if (sceneState.particleSpawnAccum >= 0.14) {
      sceneState.particleSpawnAccum = 0;
      const cp = sceneState.crystalPos;
      sceneState.particles.push({
        x: cp.x + (Math.random() - 0.5) * 24,
        y: cp.y + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 18,
        vy: -18 - Math.random() * 24,
        size: 1.5 + Math.random() * 2.2,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.7,
        color: Math.random() > 0.25 ? "#55DFFF" : "#FFFFFF",
        kind: "crystal"
      });
    }

    for (let i = sceneState.particles.length - 1; i >= 0; i -= 1) {
      const p = sceneState.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life += dt;

      if (p.kind === "ambient") {
        if (p.y < -10) {
          p.y = viewportHeight * 0.88;
          p.x = Math.random() * viewportWidth;
        }
        if (p.life >= p.maxLife) {
          p.life = 0;
        }
      } else if (p.life >= p.maxLife) {
        sceneState.particles.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // 6. CORE RENDER PIPELINE
  // =========================================================================

  function renderGame() {
    if (!ctx) return;

    const w = viewportWidth;
    const h = viewportHeight;

    ctx.clearRect(0, 0, w, h);

    drawBackground(ctx, w, h);
    drawObservatory(ctx, w, h);
    drawMasterClock(ctx, w, h);

    // Shadows sweep softly across the observatory chamber
    drawPenumbra(ctx);
    drawUmbra(ctx);

    // Relay stations across observatory balconies
    sceneState.relays.forEach((relay) => {
      drawRelay(relay);
    });

    // Central balance beam(s) and crystal
    drawBalanceBeam(ctx, w, h);
    drawCrystal(ctx);
    drawParticles(ctx);
  }

  // Static atmospheric observatory frame shown on Main Menu when animation loop is stopped
  function drawMenuBackdrop() {
    if (!ctx) return;
    const w = viewportWidth;
    const h = viewportHeight;
    ctx.clearRect(0, 0, w, h);
    drawBackground(ctx, w, h);

    // Draw a subtle static eclipse silhouette behind the main menu panel
    const cx = w * 0.5;
    const cy = h * 0.42;
    const r = Math.min(w, h) * 0.16;

    ctx.save();
    const corona = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r * 2.3);
    corona.addColorStop(0, "rgba(255, 181, 46, 0.35)");
    corona.addColorStop(0.45, "rgba(81, 37, 138, 0.22)");
    corona.addColorStop(1, "rgba(8, 13, 43, 0)");
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#080D2B";
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 209, 102, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // 7. INDIVIDUAL DRAWING FUNCTIONS
  // =========================================================================

  function drawBackground(c = ctx, w = viewportWidth, h = viewportHeight) {
    if (!c) return;

    // Deep blue & midnight purple night sky gradient
    const skyGrad = c.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, "#06091E");
    skyGrad.addColorStop(0.45, "#080D2B");
    skyGrad.addColorStop(0.82, "#171039");
    skyGrad.addColorStop(1, "#1F1347");
    c.fillStyle = skyGrad;
    c.fillRect(0, 0, w, h);

    // Celestial nebula glow in upper sky
    const nebula = c.createRadialGradient(w * 0.5, h * 0.28, 20, w * 0.5, h * 0.3, Math.max(w, h) * 0.55);
    nebula.addColorStop(0, "rgba(81, 37, 138, 0.32)");
    nebula.addColorStop(0.5, "rgba(85, 223, 255, 0.06)");
    nebula.addColorStop(1, "rgba(8, 13, 43, 0)");
    c.fillStyle = nebula;
    c.fillRect(0, 0, w, h);

    // Twinkling stars
    const t = sceneState.elapsedVisualTime;
    for (const s of sceneState.stars) {
      const alpha = 0.35 + 0.55 * Math.sin(t * s.twinkleSpeed + s.phase);
      c.save();
      c.globalAlpha = Math.max(0.14, alpha);
      c.fillStyle = s.tint;
      c.beginPath();
      c.arc(s.nx * w, s.ny * h, s.size, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Distant glowing celestial planet / eclipse ring on upper left & right
    c.save();
    const moonX = w * 0.17;
    const moonY = h * 0.17;
    const moonGlow = c.createRadialGradient(moonX, moonY, 6, moonX, moonY, 44);
    moonGlow.addColorStop(0, "rgba(255, 209, 102, 0.26)");
    moonGlow.addColorStop(1, "rgba(255, 209, 102, 0)");
    c.fillStyle = moonGlow;
    c.beginPath();
    c.arc(moonX, moonY, 44, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "rgba(255, 209, 102, 0.28)";
    c.beginPath();
    c.arc(moonX, moonY, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#080D2B";
    c.beginPath();
    c.arc(moonX + 4, moonY - 2, 10, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // Distant mountain & ancient observatory ridge silhouettes
    c.save();
    c.fillStyle = "rgba(10, 12, 36, 0.85)";
    c.beginPath();
    c.moveTo(0, h * 0.82);
    c.lineTo(w * 0.09, h * 0.71);
    c.lineTo(w * 0.18, h * 0.77);
    c.lineTo(w * 0.31, h * 0.66);
    c.lineTo(w * 0.44, h * 0.76);
    c.lineTo(w * 0.58, h * 0.69);
    c.lineTo(w * 0.72, h * 0.75);
    c.lineTo(w * 0.86, h * 0.64);
    c.lineTo(w, h * 0.74);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath();
    c.fill();
    c.restore();
  }

  function drawGear(c, x, y, radius, teeth, angle, alpha = 0.28) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.globalAlpha = alpha;

    const innerR = radius * 0.78;
    const outerR = radius;
    const step = (Math.PI * 2) / teeth;

    c.fillStyle = "#FFB52E";
    c.strokeStyle = "#FFD166";
    c.lineWidth = 1.4;

    c.beginPath();
    for (let i = 0; i < teeth; i += 1) {
      const a0 = i * step;
      const a1 = a0 + step * 0.25;
      const a2 = a0 + step * 0.5;
      const a3 = a0 + step * 0.75;
      if (i === 0) {
        c.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      } else {
        c.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
      }
      c.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
      c.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
      c.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
    }
    c.closePath();
    c.fill();
    c.stroke();

    // Inner hub cutout ring
    c.fillStyle = "#171039";
    c.beginPath();
    c.arc(0, 0, radius * 0.44, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = "#FFD166";
    c.beginPath();
    c.arc(0, 0, radius * 0.44, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawObservatory(c = ctx, w = viewportWidth, h = viewportHeight) {
    if (!c) return;
    const cfg = sceneState.config;
    const isGrand = cfg.observatoryScale === "grand";

    c.save();

    // Great Observatory Dome Arches
    const domeCx = w * 0.5;
    const domeCy = h * 0.58;
    const domeR = Math.min(w * 0.47, h * 0.56);

    c.strokeStyle = "rgba(255, 209, 102, 0.22)";
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(domeCx, domeCy, domeR, Math.PI * 1.02, Math.PI * 1.98);
    c.stroke();

    c.strokeStyle = "rgba(81, 37, 138, 0.55)";
    c.lineWidth = 6;
    c.beginPath();
    c.arc(domeCx, domeCy, domeR * 0.87, Math.PI * 1.05, Math.PI * 1.95);
    c.stroke();

    if (isGrand) {
      c.strokeStyle = "rgba(255, 181, 46, 0.18)";
      c.lineWidth = 1.5;
      c.setLineDash([10, 12]);
      c.beginPath();
      c.arc(domeCx, domeCy, domeR * 0.72, Math.PI * 1.08, Math.PI * 1.92);
      c.stroke();
      c.setLineDash([]);
    }

    // Background Mechanical Gears
    sceneState.gears.forEach((gear) => {
      drawGear(c, gear.nx * w, gear.ny * h, gear.r, gear.teeth, gear.angle, isGrand ? 0.34 : 0.25);
    });

    // Ancient Stone Observatory Pillars
    const floorY = h * 0.87;
    const pillarPositions = isGrand
      ? [0.07, 0.22, 0.36, 0.64, 0.78, 0.93]
      : [0.09, 0.28, 0.72, 0.91];

    pillarPositions.forEach((pxNorm) => {
      const px = pxNorm * w;
      const topY = h * 0.24;
      const colW = isGrand ? 22 : 26;

      const colGrad = c.createLinearGradient(px - colW / 2, 0, px + colW / 2, 0);
      colGrad.addColorStop(0, "rgba(18, 22, 56, 0.88)");
      colGrad.addColorStop(0.5, "rgba(38, 34, 86, 0.92)");
      colGrad.addColorStop(1, "rgba(12, 15, 40, 0.9)");

      c.fillStyle = colGrad;
      c.fillRect(px - colW / 2, topY, colW, floorY - topY);

      // Golden pillar trim & capital
      c.fillStyle = "rgba(255, 209, 102, 0.38)";
      c.fillRect(px - colW * 0.72, topY - 6, colW * 1.44, 7);
      c.fillRect(px - colW * 0.75, floorY - 8, colW * 1.5, 8);
    });

    // Relay Stone Balconies & Supporting Brackets
    sceneState.relays.forEach((relay) => {
      const platW = relay.drawRadius * 3.1;
      const platH = 12;
      const platX = relay.x - platW / 2;
      const platY = relay.y + relay.drawRadius + 10;

      // Balcony stone body
      const balGrad = c.createLinearGradient(platX, platY, platX, platY + platH + 14);
      balGrad.addColorStop(0, "#2C2364");
      balGrad.addColorStop(1, "#0F1336");
      c.fillStyle = balGrad;

      c.beginPath();
      c.moveTo(platX, platY);
      c.lineTo(platX + platW, platY);
      c.lineTo(platX + platW - 14, platY + platH + 10);
      c.lineTo(platX + 14, platY + platH + 10);
      c.closePath();
      c.fill();

      // Golden balcony rim
      c.strokeStyle = "rgba(255, 209, 102, 0.6)";
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(platX, platY);
      c.lineTo(platX + platW, platY);
      c.stroke();
    });

    // Main Observatory Floor Terrace
    const floorGrad = c.createLinearGradient(0, floorY, 0, h);
    floorGrad.addColorStop(0, "#1E194D");
    floorGrad.addColorStop(0.25, "#10153A");
    floorGrad.addColorStop(1, "#06091E");
    c.fillStyle = floorGrad;
    c.fillRect(0, floorY, w, h - floorY);

    c.strokeStyle = "rgba(255, 209, 102, 0.5)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, floorY);
    c.lineTo(w, floorY);
    c.stroke();

    c.restore();
  }

  function drawMasterClock(c = ctx, w = viewportWidth, h = viewportHeight) {
    if (!c) return;
    const mc = sceneState.config.masterClock;
    const cx = mc.nx * w;
    const cy = mc.ny * h;
    const r = Math.max(42, Math.min(w, h) * mc.radiusRatio);
    const phase = sceneState.clockPhase;

    c.save();
    c.translate(cx, cy);

    // Outer celestial aura
    const aura = c.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.55);
    aura.addColorStop(0, "rgba(255, 209, 102, 0.25)");
    aura.addColorStop(0.6, "rgba(81, 37, 138, 0.16)");
    aura.addColorStop(1, "rgba(8, 13, 43, 0)");
    c.fillStyle = aura;
    c.beginPath();
    c.arc(0, 0, r * 1.55, 0, Math.PI * 2);
    c.fill();

    // Clock face disc
    const faceGrad = c.createRadialGradient(0, 0, 4, 0, 0, r);
    faceGrad.addColorStop(0, "#241654");
    faceGrad.addColorStop(0.75, "#11153B");
    faceGrad.addColorStop(1, "#080D2B");
    c.fillStyle = faceGrad;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();

    // Golden outer rings
    c.strokeStyle = "#FFD166";
    c.lineWidth = 2.6;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();

    c.strokeStyle = "rgba(255, 181, 46, 0.55)";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 0, r * 0.84, 0, Math.PI * 2);
    c.stroke();

    // Slowly rotating inner astrolabe ring
    c.save();
    c.rotate(sceneState.elapsedVisualTime * 0.25);
    c.strokeStyle = "rgba(85, 223, 255, 0.35)";
    c.lineWidth = 1.2;
    c.setLineDash([5, 6]);
    c.beginPath();
    c.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    // 12 decorative dial markings
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const r1 = i % 3 === 0 ? r * 0.7 : r * 0.77;
      const r2 = r * 0.91;
      c.strokeStyle = i === 0 ? "#55DFFF" : "#FFD166";
      c.lineWidth = i % 3 === 0 ? 2.4 : 1.3;
      c.beginPath();
      c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      c.stroke();
    }

    // Hour & Chronograph sweep hands
    const hourAngle = phase * Math.PI * 0.5 - Math.PI / 2;
    c.strokeStyle = "#FFB52E";
    c.lineWidth = 3;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(hourAngle) * r * 0.45, Math.sin(hourAngle) * r * 0.45);
    c.stroke();

    const sweepAngle = phase * Math.PI * 2 - Math.PI / 2;
    c.strokeStyle = "#55DFFF";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(sweepAngle) * r * 0.74, Math.sin(sweepAngle) * r * 0.74);
    c.stroke();

    // Glowing center jewel
    c.fillStyle = "#FFD166";
    c.shadowColor = "#FFD166";
    c.shadowBlur = 12;
    c.beginPath();
    c.arc(0, 0, 5.5, 0, Math.PI * 2);
    c.fill();

    c.restore();
  }

  function drawPenumbra(c = ctx) {
    if (!c) return;
    const { x, y, penumbraR } = sceneState.shadowPos;

    c.save();
    const grad = c.createRadialGradient(x, y, penumbraR * 0.25, x, y, penumbraR);
    grad.addColorStop(0, "rgba(23, 16, 57, 0.72)");
    grad.addColorStop(0.55, "rgba(81, 37, 138, 0.38)");
    grad.addColorStop(0.85, "rgba(8, 13, 43, 0.16)");
    grad.addColorStop(1, "rgba(8, 13, 43, 0)");

    c.fillStyle = grad;
    c.beginPath();
    c.arc(x, y, penumbraR, 0, Math.PI * 2);
    c.fill();

    // Faint outer penumbra boundary arc
    c.strokeStyle = "rgba(155, 109, 255, 0.28)";
    c.lineWidth = 1.4;
    c.setLineDash([6, 8]);
    c.beginPath();
    c.arc(x, y, penumbraR * 0.94, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawUmbra(c = ctx) {
    if (!c) return;
    const { x, y, umbraR } = sceneState.shadowPos;

    c.save();
    const grad = c.createRadialGradient(x, y, umbraR * 0.15, x, y, umbraR);
    grad.addColorStop(0, "rgba(2, 3, 10, 0.96)");
    grad.addColorStop(0.75, "rgba(8, 5, 22, 0.9)");
    grad.addColorStop(1, "rgba(23, 16, 57, 0.55)");

    c.fillStyle = grad;
    c.beginPath();
    c.arc(x, y, umbraR, 0, Math.PI * 2);
    c.fill();

    // Clearly visible crimson-gold eclipse boundary
    c.strokeStyle = "rgba(255, 69, 69, 0.72)";
    c.lineWidth = 2;
    c.shadowColor = "rgba(255, 69, 69, 0.6)";
    c.shadowBlur = 12;
    c.beginPath();
    c.arc(x, y, umbraR, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawRelay(relay) {
    if (!ctx || !relay) return;
    const c = ctx;
    const r = relay.drawRadius || 26;
    const pulse = 0.5 + 0.5 * Math.sin(relay.pulsePhase || 0);

    c.save();
    c.translate(relay.x, relay.y);

    // Selection halo
    if (relay.selected) {
      c.strokeStyle = "rgba(85, 223, 255, 0.72)";
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, r + 9 + pulse * 2, 0, Math.PI * 2);
      c.stroke();
    }

    // Support pedestal stem connecting relay to stone balcony
    c.fillStyle = "#3A286E";
    c.fillRect(-5, r * 0.65, 10, r * 0.62);
    c.fillStyle = "#FFB52E";
    c.fillRect(-9, r * 1.15, 18, 4);

    // Outer circular mechanical housing
    const bodyGrad = c.createRadialGradient(0, 0, 3, 0, 0, r);
    bodyGrad.addColorStop(0, "#2D1C66");
    bodyGrad.addColorStop(0.75, "#151744");
    bodyGrad.addColorStop(1, "#0B0F2E");
    c.fillStyle = bodyGrad;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();

    // Outer rotating golden segmented ring
    c.save();
    c.rotate(relay.outerRingAngle || 0);
    c.strokeStyle = "#FFD166";
    c.lineWidth = 2.6;
    for (let i = 0; i < 4; i += 1) {
      const start = i * (Math.PI / 2) + 0.14;
      const end = (i + 1) * (Math.PI / 2) - 0.14;
      c.beginPath();
      c.arc(0, 0, r, start, end);
      c.stroke();
    }
    c.restore();

    // Inner counter-rotating ring
    c.save();
    c.rotate(relay.innerRingAngle || 0);
    c.strokeStyle = "rgba(255, 181, 46, 0.72)";
    c.lineWidth = 1.6;
    c.setLineDash([6, 5]);
    c.beginPath();
    c.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    // Central glowing energy component
    const coreColor =
      relay.status === "synced"
        ? "#4DF5A3"
        : relay.status === "danger"
        ? "#FF4545"
        : "#55DFFF";
    const coreGrad = c.createRadialGradient(0, 0, 1, 0, 0, r * 0.42);
    coreGrad.addColorStop(0, "#FFFFFF");
    coreGrad.addColorStop(0.45, coreColor);
    coreGrad.addColorStop(1, "rgba(85, 223, 255, 0)");
    c.fillStyle = coreGrad;
    c.beginPath();
    c.arc(0, 0, r * 0.42 + pulse * 2, 0, Math.PI * 2);
    c.fill();

    // Status indicator gem at top rim
    const statusColor =
      relay.status === "synced"
        ? "#4DF5A3"
        : relay.status === "danger"
        ? "#FF4545"
        : "#FFD166";
    c.fillStyle = statusColor;
    c.shadowColor = statusColor;
    c.shadowBlur = 8;
    c.beginPath();
    c.arc(0, -r - 4, 4, 0, Math.PI * 2);
    c.fill();
    c.shadowBlur = 0;

    // Relay identifier label
    c.fillStyle = "#FFFFFF";
    c.font = "700 11px Consolas, monospace";
    c.textAlign = "center";
    c.fillText(relay.id, 0, r + 24);

    c.restore();
  }

  function drawSingleBeamBar(c, cx, cy, length, angle) {
    c.save();
    c.translate(cx, cy);
    c.rotate(angle);

    const half = length * 0.5;
    const beamH = 12;

    // Golden metallic beam gradient
    const beamGrad = c.createLinearGradient(0, -beamH / 2, 0, beamH / 2);
    beamGrad.addColorStop(0, "#FFE59E");
    beamGrad.addColorStop(0.45, "#FFD166");
    beamGrad.addColorStop(1, "#B8781A");

    c.fillStyle = beamGrad;
    c.strokeStyle = "#FFF0C2";
    c.lineWidth = 1.2;

    c.beginPath();
    c.moveTo(-half + 6, -beamH / 2);
    c.lineTo(half - 6, -beamH / 2);
    c.lineTo(half, 0);
    c.lineTo(half - 6, beamH / 2);
    c.lineTo(-half + 6, beamH / 2);
    c.lineTo(-half, 0);
    c.closePath();
    c.fill();
    c.stroke();

    // End stoppers & crystal cradle notch
    [-half + 8, half - 8].forEach((endX) => {
      c.fillStyle = "#51258A";
      c.strokeStyle = "#FFD166";
      c.beginPath();
      c.arc(endX, 0, 7.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    });

    c.fillStyle = "#55DFFF";
    c.fillRect(-18, -beamH / 2 - 2, 36, 3);

    c.restore();
  }

  function drawBalanceBeam(c = ctx, w = viewportWidth, h = viewportHeight) {
    if (!c) return;
    const beamCfg = sceneState.config.beam;
    const cx = beamCfg.cx * w;
    const cy = beamCfg.cy * h;
    const len = beamCfg.lengthRatio * w;
    const floorY = h * 0.87;

    c.save();

    // Decorative central observatory pedestal & fulcrum support
    const pedGrad = c.createLinearGradient(cx - 26, cy, cx + 26, floorY);
    pedGrad.addColorStop(0, "#3A2575");
    pedGrad.addColorStop(1, "#12163D");
    c.fillStyle = pedGrad;
    c.beginPath();
    c.moveTo(cx - 12, cy);
    c.lineTo(cx + 12, cy);
    c.lineTo(cx + 34, floorY);
    c.lineTo(cx - 34, floorY);
    c.closePath();
    c.fill();

    c.strokeStyle = "rgba(255, 209, 102, 0.55)";
    c.lineWidth = 1.8;
    c.stroke();

    // Level 2: Interconnected secondary lower beam & brass tie rods
    if (beamCfg.interconnected) {
      const lowerCy = beamCfg.lowerCy * h;
      const lowerLen = beamCfg.lowerLengthRatio * w;
      const upperHalf = len * 0.34;
      const lowerHalf = lowerLen * 0.42;

      const uLeftX = cx - Math.cos(sceneState.beamAngle) * upperHalf;
      const uLeftY = cy - Math.sin(sceneState.beamAngle) * upperHalf;
      const uRightX = cx + Math.cos(sceneState.beamAngle) * upperHalf;
      const uRightY = cy + Math.sin(sceneState.beamAngle) * upperHalf;

      const lLeftX = cx - Math.cos(sceneState.secondaryBeamAngle) * lowerHalf;
      const lLeftY = lowerCy - Math.sin(sceneState.secondaryBeamAngle) * lowerHalf;
      const lRightX = cx + Math.cos(sceneState.secondaryBeamAngle) * lowerHalf;
      const lRightY = lowerCy + Math.sin(sceneState.secondaryBeamAngle) * lowerHalf;

      c.strokeStyle = "#FFB52E";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(uLeftX, uLeftY);
      c.lineTo(lLeftX, lLeftY);
      c.moveTo(uRightX, uRightY);
      c.lineTo(lRightX, lRightY);
      c.stroke();

      drawSingleBeamBar(c, cx, lowerCy, lowerLen, sceneState.secondaryBeamAngle);

      // Lower pivot gear
      drawGear(c, cx, lowerCy, 15, 8, sceneState.secondaryBeamAngle * 2, 0.9);
    }

    // Primary golden balance beam
    drawSingleBeamBar(c, cx, cy, len, sceneState.beamAngle);

    // Central mechanical pivot wheel
    drawGear(c, cx, cy, 18, 10, sceneState.beamAngle * 2.5, 0.95);
    c.fillStyle = "#FFD166";
    c.beginPath();
    c.arc(cx, cy, 6, 0, Math.PI * 2);
    c.fill();

    c.restore();
  }

  function drawCrystal(c = ctx) {
    if (!c) return;
    const { x, y } = sceneState.crystalPos;
    const t = sceneState.elapsedVisualTime;
    const glowPulse = 0.5 + 0.5 * Math.sin(t * 3.4);

    c.save();
    c.translate(x, y);
    c.rotate(sceneState.beamAngle * 0.45);

    // Glowing outer crystal aura
    const aura = c.createRadialGradient(0, 0, 4, 0, 0, 38 + glowPulse * 6);
    aura.addColorStop(0, "rgba(85, 223, 255, 0.65)");
    aura.addColorStop(0.5, "rgba(85, 223, 255, 0.2)");
    aura.addColorStop(1, "rgba(85, 223, 255, 0)");
    c.fillStyle = aura;
    c.beginPath();
    c.arc(0, 0, 42, 0, Math.PI * 2);
    c.fill();

    // Multi-faceted diamond crystal geometry
    const top = { x: 0, y: -24 };
    const right = { x: 15, y: -2 };
    const bottom = { x: 0, y: 22 };
    const left = { x: -15, y: -2 };
    const center = { x: 0, y: -2 };

    // Top-left bright facet
    c.fillStyle = "#B8F4FF";
    c.beginPath();
    c.moveTo(top.x, top.y);
    c.lineTo(left.x, left.y);
    c.lineTo(center.x, center.y);
    c.closePath();
    c.fill();

    // Top-right vivid cyan facet
    c.fillStyle = "#55DFFF";
    c.beginPath();
    c.moveTo(top.x, top.y);
    c.lineTo(right.x, right.y);
    c.lineTo(center.x, center.y);
    c.closePath();
    c.fill();

    // Bottom-left deep sapphire facet
    c.fillStyle = "#229ED9";
    c.beginPath();
    c.moveTo(left.x, left.y);
    c.lineTo(bottom.x, bottom.y);
    c.lineTo(center.x, center.y);
    c.closePath();
    c.fill();

    // Bottom-right shaded facet
    c.fillStyle = "#1166A8";
    c.beginPath();
    c.moveTo(right.x, right.y);
    c.lineTo(bottom.x, bottom.y);
    c.lineTo(center.x, center.y);
    c.closePath();
    c.fill();

    // Crisp outer highlight outline
    c.strokeStyle = "#FFFFFF";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(top.x, top.y);
    c.lineTo(right.x, right.y);
    c.lineTo(bottom.x, bottom.y);
    c.lineTo(left.x, left.y);
    c.closePath();
    c.stroke();

    c.restore();
  }

  function drawParticles(c = ctx) {
    if (!c) return;
    c.save();
    for (const p of sceneState.particles) {
      const ratio = 1 - p.life / p.maxLife;
      const alpha = p.kind === "ambient" ? Math.sin((p.life / p.maxLife) * Math.PI) * 0.6 : Math.max(0, ratio);
      if (alpha <= 0.01) continue;

      c.globalAlpha = alpha;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // =========================================================================
  // 8. PUBLIC API FOR STAGE 3 INTEGRATION & FUTURE STAGES
  // =========================================================================

  return {
    LEVEL_RENDER_CONFIGS,
    sceneState,
    initCanvas,
    resizeCanvas,
    loadLevelScene,
    startRendering,
    pauseRendering,
    resumeRendering,
    stopRendering,
    gameLoop,
    updateGame,
    renderGame,
    drawBackground,
    drawObservatory,
    drawRelay,
    drawBalanceBeam,
    drawCrystal,
    drawUmbra,
    drawPenumbra,
    drawMasterClock,
    drawParticles,
    drawMenuBackdrop
  };
})();
