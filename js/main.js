/**
 * main.js
 * Stage 3: UI Interactions, Screen Navigation, Level Selection,
 * Game State Management, Timer, and LocalStorage Persistence
 * for Eclipse Chronograph.
 *
 * Note: Physics, moving shadows, and live relay synchronization
 * are intentionally deferred to later development stages.
 */

(() => {
  "use strict";

  // =========================================================================
  // 1. CONSTANTS & LEVEL CONFIGURATIONS (EXACTLY TWO LEVELS)
  // =========================================================================

  const STORAGE_KEY = "eclipse_chronograph_save_v1";

  const LEVEL_CONFIGS = Object.freeze({
    1: Object.freeze({
      number: 1,
      name: "The First Eclipse",
      displayTitle: "LEVEL 1 – THE FIRST ECLIPSE",
      difficulty: "Easy / Medium",
      relayCount: 3,
      beamCount: 1,
      interconnectedBeams: false,
      crystalCount: 1,
      shadowSpeed: "moderate",
      relays: [
        { id: "R1", label: "West Balcony", cadence: "1:1" },
        { id: "R2", label: "Zenith Arch", cadence: "1:1" },
        { id: "R3", label: "East Balcony", cadence: "1:1" }
      ]
    }),
    2: Object.freeze({
      number: 2,
      name: "The Final Alignment",
      displayTitle: "LEVEL 2 – THE FINAL ALIGNMENT",
      difficulty: "Medium / Hard",
      relayCount: 5,
      beamCount: 2,
      interconnectedBeams: true,
      crystalCount: 1,
      shadowSpeed: "increased",
      relays: [
        { id: "R1", label: "Outer West", cadence: "1:1" },
        { id: "R2", label: "Inner West", cadence: "2:1" },
        { id: "R3", label: "Apex Spire", cadence: "1:2" },
        { id: "R4", label: "Inner East", cadence: "2:1" },
        { id: "R5", label: "Outer East", cadence: "1:1" }
      ]
    })
  });

  // Maps logical screen names and HTML section IDs to existing DOM IDs
  const SCREEN_MAP = Object.freeze({
    "main-menu": "screen-menu",
    menu: "screen-menu",
    "screen-menu": "screen-menu",
    "level-selection": "screen-menu",
    "how-to-play": "screen-instructions",
    instructions: "screen-instructions",
    "screen-instructions": "screen-instructions",
    gameplay: "screen-gameplay",
    playing: "screen-gameplay",
    "screen-gameplay": "screen-gameplay",
    pause: "screen-pause",
    paused: "screen-pause",
    "screen-pause": "screen-pause",
    "level-complete": "screen-level-complete",
    levelComplete: "screen-level-complete",
    "screen-level-complete": "screen-level-complete",
    "game-over": "screen-gameover",
    gameOver: "screen-gameover",
    "screen-gameover": "screen-gameover",
    "final-victory": "screen-final-victory",
    finalVictory: "screen-final-victory",
    victory: "screen-final-victory",
    "screen-final-victory": "screen-final-victory"
  });

  // =========================================================================
  // 2. CENTRALIZED GAME STATE & PREFERENCES
  // =========================================================================

  const gameState = {
    currentScreen: "screen-menu",
    currentLevel: 1,
    levelConfig: LEVEL_CONFIGS[1],
    isRunning: false,
    isPaused: false,
    isGameOver: false,
    isCompleted: false,
    chronographRunning: true,
    elapsedTime: 0,
    attempts: 0,
    totalAttempts: 0,
    levelAttempts: { 1: 0, 2: 0 },
    levelTimes: { 1: 0, 2: 0 },
    completedLevels: [],
    bestTimes: { 1: null, 2: null },
    selectedRelayIndex: 0,
    syncedRelays: 0,
    soundEnabled: true,
    musicEnabled: true
  };

  let timerIntervalId = null;
  let listenersBound = false;
  let backdropRafId = null;

  // =========================================================================
  // 3. DOM HELPERS (SAFE ELEMENT LOOKUP)
  // =========================================================================

  function getEl(id) {
    return document.getElementById(id);
  }

  function setText(id, text) {
    const el = getEl(id);
    if (el) {
      el.textContent = text;
    }
  }

  function formatTime(totalSeconds) {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(safeSeconds / 60);
    const secs = safeSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function isInteractiveInput(target) {
    if (!target || !(target instanceof Element)) return false;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return true;
    }
    return target.hasAttribute("contenteditable") && target.getAttribute("contenteditable") !== "false";
  }

  // =========================================================================
  // 4. LOCAL STORAGE PERSISTENCE
  // =========================================================================

  function saveStateToStorage() {
    try {
      const payload = {
        completedLevels: [...new Set(gameState.completedLevels)].filter((n) => n === 1 || n === 2),
        bestTimes: { ...gameState.bestTimes },
        soundEnabled: Boolean(gameState.soundEnabled),
        musicEnabled: Boolean(gameState.musicEnabled)
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      // Fail gracefully if storage is unavailable or restricted
      console.warn("Unable to save progress to localStorage:", err);
    }
  }

  function loadStateFromStorage() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.completedLevels)) {
        gameState.completedLevels = parsed.completedLevels.filter((n) => n === 1 || n === 2);
      }
      if (parsed.bestTimes && typeof parsed.bestTimes === "object") {
        gameState.bestTimes[1] = typeof parsed.bestTimes[1] === "number" ? parsed.bestTimes[1] : null;
        gameState.bestTimes[2] = typeof parsed.bestTimes[2] === "number" ? parsed.bestTimes[2] : null;
      }
      if (typeof parsed.soundEnabled === "boolean") {
        gameState.soundEnabled = parsed.soundEnabled;
      }
      if (typeof parsed.musicEnabled === "boolean") {
        gameState.musicEnabled = parsed.musicEnabled;
      }
    } catch (err) {
      console.warn("Unable to load saved progress from localStorage:", err);
    }
  }

  function resetSavedProgress() {
    gameState.completedLevels = [];
    gameState.bestTimes = { 1: null, 2: null };
    gameState.levelAttempts = { 1: 0, 2: 0 };
    gameState.levelTimes = { 1: 0, 2: 0 };
    gameState.totalAttempts = 0;

    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      console.warn("Unable to clear localStorage:", err);
    }

    saveStateToStorage();
    updateAudioButtonsUI();
    updateLevelCardsUI();
  }

  // =========================================================================
  // 5. SCREEN NAVIGATION
  // =========================================================================

  /**
   * Displays exactly one screen at a time and hides all others.
   * Accepts either exact HTML IDs ("screen-menu") or logical names ("main-menu").
   */
  function showScreen(screenId) {
    const resolvedId = SCREEN_MAP[screenId] || screenId;
    const targetScreen = getEl(resolvedId);

    if (!targetScreen) {
      console.warn(`Screen not found for identifier: "${screenId}"`);
      return false;
    }

    const allScreens = document.querySelectorAll(".screen");
    allScreens.forEach((screenEl) => {
      screenEl.classList.toggle("active", screenEl === targetScreen);
    });

    gameState.currentScreen = resolvedId;

    // If navigating to level selection inside the menu, focus the Level 1 card
    if (screenId === "level-selection") {
      focusLevelSelection();
    }

    return true;
  }

  function focusLevelSelection() {
    const levelBlock = document.querySelector(".level-select-block");
    const level1Btn = getEl("btn-select-level-1");
    if (levelBlock && typeof levelBlock.scrollIntoView === "function") {
      levelBlock.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    if (level1Btn) {
      level1Btn.focus();
    }
  }

  // =========================================================================
  // 6. TIMER MANAGEMENT (SINGLE setInterval INSTANCE)
  // =========================================================================

  function stopTimer() {
    if (timerIntervalId !== null) {
      clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
  }

  function updateTimerDisplay() {
    setText("hud-timer", formatTime(gameState.elapsedTime));
  }

  function startTimer() {
    stopTimer();
    updateTimerDisplay();

    timerIntervalId = setInterval(() => {
      if (!gameState.isRunning || gameState.isPaused || !gameState.chronographRunning) {
        return;
      }
      gameState.elapsedTime += 1;
      updateTimerDisplay();
    }, 1000);
  }

  // =========================================================================
  // 7. HUD & UI STATE SYNCHRONIZATION
  // =========================================================================

  function updateAudioButtonsUI() {
    const soundBtn = getEl("btn-sound-toggle") || getEl("btn-toggle-sound");
    if (soundBtn) {
      soundBtn.textContent = `Sound: ${gameState.soundEnabled ? "On" : "Off"}`;
      soundBtn.setAttribute("aria-pressed", String(gameState.soundEnabled));
    }

    const musicBtn = getEl("btn-music-toggle") || getEl("btn-toggle-music");
    if (musicBtn) {
      musicBtn.textContent = `Music: ${gameState.musicEnabled ? "On" : "Off"}`;
      musicBtn.setAttribute("aria-pressed", String(gameState.musicEnabled));
    }
  }

  function updateLevelCardsUI() {
    [1, 2].forEach((lvl) => {
      const card = getEl(`btn-select-level-${lvl}`);
      if (!card) return;
      const isDone = gameState.completedLevels.includes(lvl);
      card.dataset.completed = String(isDone);
    });
  }

  function renderRelayStrip(config) {
    const strip = getEl("hud-relay-strip");
    if (!strip || !config) return;

    strip.innerHTML = "";
    config.relays.forEach((relay, index) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = index === gameState.selectedRelayIndex ? "relay-pill selected" : "relay-pill";
      pill.dataset.relayIndex = String(index);
      pill.title = `${relay.id}: ${relay.label}`;
      pill.innerHTML = `
        <span class="relay-dot"></span>
        <strong>${relay.id}</strong>
        <span class="relay-cadence">${relay.cadence}</span>
        <span class="relay-pct">0%</span>
      `;

      pill.addEventListener("click", () => {
        selectRelay(index);
      });

      strip.appendChild(pill);
    });
  }

  function selectRelay(index) {
    const config = gameState.levelConfig;
    if (!config || index < 0 || index >= config.relays.length) return;
    gameState.selectedRelayIndex = index;

    const pills = document.querySelectorAll("#hud-relay-strip .relay-pill");
    pills.forEach((pill, idx) => {
      pill.classList.toggle("selected", idx === index);
    });
  }

  function resetGameplayHUD(config) {
    setText("hud-level-name", config.displayTitle);
    setText("hud-clock-phase", "BEAT 01 • 0%");
    setText("hud-progress-text", `0 / ${config.relayCount}`);

    const progressFill = getEl("hud-progress-fill");
    if (progressFill) {
      progressFill.style.width = "0%";
    }

    const chronoBanner = getEl("chrono-halted-banner");
    if (chronoBanner) {
      chronoBanner.classList.add("hidden");
    }

    const balanceWarning = getEl("hud-balance-warning");
    if (balanceWarning) {
      balanceWarning.classList.add("hidden");
    }

    const chronoBtn = getEl("btn-hud-chrono");
    if (chronoBtn) {
      chronoBtn.textContent = "Chrono: Run";
    }

    updateTimerDisplay();
    renderRelayStrip(config);
  }

  // =========================================================================
  // 8. CORE GAMEPLAY FLOW (START, PAUSE, RESUME, RESTART, COMPLETE, GAME OVER)
  // =========================================================================

  /**
   * Initializes and launches Level 1 or Level 2.
   * Prepared for future physics, shadow, and relay synchronization hooks.
   */
  function startLevel(levelNumber, options = {}) {
    const normalizedLevel = levelNumber === 2 ? 2 : 1;
    const config = LEVEL_CONFIGS[normalizedLevel];
    const isRetry = Boolean(options.isRetry);

    stopTimer();

    gameState.currentLevel = normalizedLevel;
    gameState.levelConfig = config;
    gameState.elapsedTime = 0;
    gameState.syncedRelays = 0;
    gameState.selectedRelayIndex = 0;
    gameState.isRunning = true;
    gameState.isPaused = false;
    gameState.isGameOver = false;
    gameState.isCompleted = false;
    gameState.chronographRunning = true;

    if (isRetry) {
      gameState.attempts += 1;
      gameState.levelAttempts[normalizedLevel] = (gameState.levelAttempts[normalizedLevel] || 0) + 1;
      gameState.totalAttempts += 1;
    } else {
      gameState.attempts = 1;
      gameState.levelAttempts[normalizedLevel] = 1;
      gameState.totalAttempts =
        (gameState.levelAttempts[1] || 0) + (gameState.levelAttempts[2] || 0);
    }

    resetGameplayHUD(config);
    showScreen("screen-gameplay");
    startTimer();
  }

  function pauseGame() {
    if (gameState.currentScreen !== "screen-gameplay" || !gameState.isRunning || gameState.isPaused) {
      return;
    }
    gameState.isPaused = true;
    gameState.isRunning = false;
    stopTimer();
    showScreen("screen-pause");
  }

  function resumeGame() {
    if (gameState.currentScreen !== "screen-pause" || !gameState.isPaused) {
      return;
    }
    gameState.isPaused = false;
    gameState.isRunning = true;
    showScreen("screen-gameplay");
    startTimer();
  }

  function restartLevel() {
    startLevel(gameState.currentLevel, { isRetry: true });
  }

  function toggleChronograph() {
    if (gameState.currentScreen !== "screen-gameplay" || !gameState.isRunning || gameState.isPaused) {
      return;
    }

    gameState.chronographRunning = !gameState.chronographRunning;

    const chronoBanner = getEl("chrono-halted-banner");
    if (chronoBanner) {
      chronoBanner.classList.toggle("hidden", gameState.chronographRunning);
    }

    const chronoBtn = getEl("btn-hud-chrono");
    if (chronoBtn) {
      chronoBtn.textContent = gameState.chronographRunning ? "Chrono: Run" : "Chrono: Hold";
    }
  }

  function returnToMainMenu() {
    stopTimer();
    gameState.isRunning = false;
    gameState.isPaused = false;
    gameState.isGameOver = false;
    gameState.isCompleted = false;
    showScreen("screen-menu");
  }

  /**
   * Handles completion of the active level (Level 1 -> Level Complete, Level 2 -> Final Victory).
   */
  function completeLevel() {
    if (gameState.isCompleted || gameState.isGameOver) return;

    stopTimer();
    const level = gameState.currentLevel;
    const config = LEVEL_CONFIGS[level];

    gameState.isRunning = false;
    gameState.isPaused = false;
    gameState.isCompleted = true;
    gameState.syncedRelays = config.relayCount;
    gameState.levelTimes[level] = gameState.elapsedTime;

    if (!gameState.completedLevels.includes(level)) {
      gameState.completedLevels.push(level);
    }

    const prevBest = gameState.bestTimes[level];
    if (prevBest === null || gameState.elapsedTime < prevBest) {
      gameState.bestTimes[level] = gameState.elapsedTime;
    }

    saveStateToStorage();
    updateLevelCardsUI();

    if (level === 1) {
      setText("complete-heading", "LEVEL 1 COMPLETED – THE FIRST ECLIPSE");
      setText("complete-time", formatTime(gameState.elapsedTime));
      setText("complete-attempts", String(gameState.levelAttempts[1] || gameState.attempts || 1));
      setText("complete-tilt", "0°");

      const nextBtn = getEl("btn-next-level");
      if (nextBtn) {
        nextBtn.disabled = false;
      }

      showScreen("screen-level-complete");
    } else {
      const totalSeconds = (gameState.levelTimes[1] || 0) + (gameState.levelTimes[2] || 0);
      const totalAttempts =
        gameState.totalAttempts ||
        (gameState.levelAttempts[1] || 0) + (gameState.levelAttempts[2] || 0) ||
        1;
      const bothCompleted =
        gameState.completedLevels.includes(1) && gameState.completedLevels.includes(2);

      setText("victory-total-time", formatTime(totalSeconds));
      setText("victory-attempts", String(totalAttempts));
      setText("victory-status", bothCompleted ? "2 / 2 Completed" : "2 / 2 Completed");

      const l1Status = getEl("victory-l1-status");
      if (l1Status) {
        l1Status.textContent = gameState.completedLevels.includes(1) ? "COMPLETED" : "COMPLETED";
        l1Status.className = "status-done";
      }

      const l2Status = getEl("victory-l2-status");
      if (l2Status) {
        l2Status.textContent = "COMPLETED";
        l2Status.className = "status-done";
      }

      showScreen("screen-final-victory");
    }
  }

  /**
   * Handles level failure and presents the Game Over screen with retry option.
   */
  function gameOver(reason = "Crystal Fell — The crystal slid off the balance beam.") {
    if (gameState.isGameOver || gameState.isCompleted) return;

    stopTimer();
    const config = gameState.levelConfig || LEVEL_CONFIGS[gameState.currentLevel];

    gameState.isRunning = false;
    gameState.isPaused = false;
    gameState.isGameOver = true;

    setText("gameover-reason", reason);
    setText("gameover-time", formatTime(gameState.elapsedTime));
    setText("gameover-synced", `${gameState.syncedRelays} / ${config.relayCount}`);

    showScreen("screen-gameover");
  }

  // =========================================================================
  // 9. AUDIO TOGGLES
  // =========================================================================

  function toggleSound() {
    gameState.soundEnabled = !gameState.soundEnabled;
    updateAudioButtonsUI();
    saveStateToStorage();
    return gameState.soundEnabled;
  }

  function toggleMusic() {
    gameState.musicEnabled = !gameState.musicEnabled;
    updateAudioButtonsUI();
    saveStateToStorage();
    return gameState.musicEnabled;
  }

  // =========================================================================
  // 10. EVENT LISTENERS (UI BUTTONS & KEYBOARD SHORTCUTS)
  // =========================================================================

  function bindClick(id, handler) {
    const el = getEl(id);
    if (!el) return;
    el.addEventListener("click", (event) => {
      // Blur button after click so Spacebar shortcut won't re-trigger focused HUD buttons
      if (event.currentTarget instanceof HTMLElement) {
        event.currentTarget.blur();
      }
      handler(event);
    });
  }

  function bindUIEvents() {
    if (listenersBound) return;
    listenersBound = true;

    // Main Menu & Level Selection
    bindClick("btn-play", () => {
      if (getEl("screen-level-selection")) {
        showScreen("screen-level-selection");
      } else {
        showScreen("screen-menu");
        focusLevelSelection();
      }
    });
    bindClick("btn-instructions", () => showScreen("screen-instructions"));
    bindClick("btn-level-selection", () => showScreen("level-selection"));
    bindClick("btn-select-level-1", () => startLevel(1));
    bindClick("btn-select-level-2", () => startLevel(2));

    // Instructions Screen
    bindClick("btn-instructions-back", returnToMainMenu);
    bindClick("btn-instructions-got-it", returnToMainMenu);

    // Sound & Music Toggles (supports current & alternate IDs safely)
    bindClick("btn-sound-toggle", toggleSound);
    bindClick("btn-toggle-sound", toggleSound);
    bindClick("btn-music-toggle", toggleMusic);
    bindClick("btn-toggle-music", toggleMusic);

    // Gameplay HUD Controls
    bindClick("btn-hud-chrono", toggleChronograph);
    bindClick("btn-hud-restart", restartLevel);
    bindClick("btn-hud-pause", pauseGame);

    // Pause Menu
    bindClick("btn-pause-resume", resumeGame);
    bindClick("btn-pause-restart", restartLevel);
    bindClick("btn-pause-menu", returnToMainMenu);

    // Level Completion (Level 1)
    bindClick("btn-next-level", () => startLevel(2));
    bindClick("btn-complete-replay", () => startLevel(1, { isRetry: true }));
    bindClick("btn-complete-menu", returnToMainMenu);

    // Game Over
    bindClick("btn-retry", restartLevel);
    bindClick("btn-gameover-menu", returnToMainMenu);

    // Final Victory
    bindClick("btn-play-again", () => {
      gameState.levelAttempts = { 1: 0, 2: 0 };
      gameState.levelTimes = { 1: 0, 2: 0 };
      gameState.totalAttempts = 0;
      showScreen("screen-menu");
      focusLevelSelection();
    });
    bindClick("btn-victory-menu", returnToMainMenu);

    // Keyboard Shortcuts
    window.addEventListener("keydown", (event) => {
      if (event.repeat || isInteractiveInput(event.target)) {
        return;
      }

      const key = event.key.toLowerCase();

      if (event.key === "Escape") {
        if (gameState.currentScreen === "screen-gameplay") {
          event.preventDefault();
          pauseGame();
        } else if (gameState.currentScreen === "screen-pause") {
          event.preventDefault();
          resumeGame();
        } else if (gameState.currentScreen === "screen-instructions") {
          event.preventDefault();
          returnToMainMenu();
        }
        return;
      }

      if (key === "r") {
        if (
          gameState.currentScreen === "screen-gameplay" ||
          gameState.currentScreen === "screen-pause" ||
          gameState.currentScreen === "screen-gameover"
        ) {
          event.preventDefault();
          restartLevel();
        }
        return;
      }

      if (event.code === "Space") {
        const activeEl = document.activeElement;
        const onOtherButton =
          activeEl instanceof HTMLButtonElement && !activeEl.classList.contains("relay-pill");
        if (onOtherButton) {
          return;
        }

        if (gameState.currentScreen === "screen-gameplay") {
          event.preventDefault();
          toggleChronograph();
        } else if (gameState.currentScreen === "screen-pause") {
          event.preventDefault();
          resumeGame();
        }
      }
    });
  }

  // =========================================================================
  // 11. LIGHTWEIGHT OBSERVATORY CANVAS BACKDROP (NO PHYSICS YET)
  // =========================================================================

  function initCanvasBackdrop() {
    const canvas = getEl("game-canvas") || getEl("gameCanvas");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const stars = Array.from({ length: 110 }, () => ({
      nx: Math.random(),
      ny: Math.random() * 0.88,
      size: 0.7 + Math.random() * 1.7,
      speed: 0.8 + Math.random() * 2.0,
      phase: Math.random() * Math.PI * 2
    }));

    function resizeCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    let time = 0;
    let lastNow = performance.now();

    function renderFrame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      if (!gameState.isPaused) {
        time += dt;
      }

      const w = window.innerWidth;
      const h = window.innerHeight;

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#050712");
      grad.addColorStop(0.55, "#0d122d");
      grad.addColorStop(1, "#181232");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (const star of stars) {
        const alpha = 0.35 + 0.5 * Math.sin(time * star.speed + star.phase);
        ctx.fillStyle = `rgba(232, 238, 255, ${Math.max(0.12, alpha)})`;
        ctx.beginPath();
        ctx.arc(star.nx * w, star.ny * h, star.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle observatory dome arch and eclipse silhouette
      const cx = w * 0.5;
      const cy = h * 0.44;
      const r = Math.min(w, h) * 0.16;

      ctx.save();
      ctx.strokeStyle = "rgba(255, 209, 102, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, h * 0.54, Math.min(w, h) * 0.46, Math.PI, Math.PI * 2);
      ctx.stroke();

      const corona = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r * 2.2);
      corona.addColorStop(0, "rgba(255, 181, 46, 0.34)");
      corona.addColorStop(0.5, "rgba(81, 37, 138, 0.18)");
      corona.addColorStop(1, "rgba(8, 13, 43, 0)");
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#080D2B";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      backdropRafId = requestAnimationFrame(renderFrame);
    }

    if (backdropRafId !== null) {
      cancelAnimationFrame(backdropRafId);
    }
    backdropRafId = requestAnimationFrame(renderFrame);
  }

  // =========================================================================
  // 12. INITIALIZATION & PUBLIC MODULE API
  // =========================================================================

  function init() {
    loadStateFromStorage();
    updateAudioButtonsUI();
    updateLevelCardsUI();
    bindUIEvents();
    showScreen("screen-menu");
    initCanvasBackdrop();
  }

  // Expose structured API for future modules (physics, relays, shadows) and testing
  const publicAPI = {
    gameState,
    LEVEL_CONFIGS,
    showScreen,
    startLevel,
    pauseGame,
    resumeGame,
    restartLevel,
    toggleChronograph,
    completeLevel,
    gameOver,
    toggleSound,
    toggleMusic,
    resetSavedProgress
  };

  window.EclipseChronograph = publicAPI;
  window.showScreen = showScreen;
  window.startLevel = startLevel;
  window.completeLevel = completeLevel;
  window.gameOver = gameOver;

  window.addEventListener("DOMContentLoaded", init);
})();
