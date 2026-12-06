/**
 * ui.js
 * Manages UI screens, HUD telemetry, Level 1/2 unlocking, Score calculation,
 * and localStorage persistence for Eclipse Chronograph.
 */

window.EclipseUI = (() => {
  "use strict";

  const STORAGE_KEY = "eclipse_chronograph_g1116_v1";

  class UIManager {
    constructor() {
      this.screens = {
        menu: document.getElementById("screen-menu"),
        levelSelect: document.getElementById("screen-level-select"),
        instructions: document.getElementById("screen-instructions"),
        gameplay: document.getElementById("screen-gameplay"),
        pause: document.getElementById("screen-pause"),
        gameover: document.getElementById("screen-gameover"),
        victory: document.getElementById("screen-victory")
      };

      this.progress = this._loadProgress();
      this.relayCards = [];
    }

    _defaultProgress() {
      return {
        unlockedLevel: 1,
        completedLevels: [],
        bestScores: { 1: 0, 2: 0 },
        bestTimes: { 1: null, 2: null },
        soundEnabled: true
      };
    }

    _loadProgress() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return this._defaultProgress();
        const parsed = JSON.parse(raw);
        return {
          unlockedLevel: parsed.unlockedLevel === 2 ? 2 : 1,
          completedLevels: Array.isArray(parsed.completedLevels)
            ? parsed.completedLevels.filter((n) => n === 1 || n === 2)
            : [],
          bestScores: {
            1: Number(parsed.bestScores && parsed.bestScores[1]) || 0,
            2: Number(parsed.bestScores && parsed.bestScores[2]) || 0
          },
          bestTimes: {
            1: parsed.bestTimes && typeof parsed.bestTimes[1] === "number" ? parsed.bestTimes[1] : null,
            2: parsed.bestTimes && typeof parsed.bestTimes[2] === "number" ? parsed.bestTimes[2] : null
          },
          soundEnabled: typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true
        };
      } catch (err) {
        return this._defaultProgress();
      }
    }

    saveProgress() {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.progress));
      } catch (err) {
        // Ignore storage errors in restricted contexts
      }
    }

    showScreen(name) {
      Object.entries(this.screens).forEach(([key, el]) => {
        if (!el) return;
        el.classList.toggle("active", key === name);
      });
    }

    updateSoundButtons(enabled) {
      this.progress.soundEnabled = Boolean(enabled);
      this.saveProgress();

      const label = `Sound: ${enabled ? "On" : "Off"}`;
      ["btn-sound-toggle", "btn-hud-sound"].forEach((id) => {
        const btn = document.getElementById(id);
        if (btn) {
          btn.textContent = label;
          btn.setAttribute("aria-pressed", String(enabled));
        }
      });
    }

    refreshLevelSelection() {
      const l2Unlocked = this.progress.unlockedLevel >= 2 || this.progress.completedLevels.includes(1);

      const card2 = document.getElementById("level-card-2");
      const badge2 = document.getElementById("level-2-badge");
      const btn2 = document.getElementById("btn-start-level-2");

      if (card2 && badge2 && btn2) {
        card2.classList.toggle("unlocked", l2Unlocked);
        card2.classList.toggle("locked", !l2Unlocked);
        badge2.textContent = l2Unlocked ? "Unlocked" : "Locked";
        badge2.className = l2Unlocked ? "status-pill status-unlocked" : "status-pill status-locked";
        btn2.disabled = !l2Unlocked;
        btn2.textContent = l2Unlocked ? "Start Level 2" : "Locked — Complete Level 1";
      }

      [1, 2].forEach((lvl) => {
        const bestEl = document.getElementById(`level-${lvl}-best`);
        if (!bestEl) return;
        const score = this.progress.bestScores[lvl];
        const time = this.progress.bestTimes[lvl];
        bestEl.textContent =
          score > 0 && time !== null
            ? `Best Score: ${score} (${this.formatTime(time)})`
            : "Best Score: —";
      });
    }

    buildRelayPanel(relays, onSelect, onNudge) {
      const container = document.getElementById("hud-relay-list");
      if (!container) return;
      container.innerHTML = "";

      this.relayCards = relays.map((relay, index) => {
        const card = document.createElement("div");
        card.className = "relay-card status-red";
        card.innerHTML = `
          <div class="relay-card-head">
            <span><span class="relay-dot"></span><strong>${relay.id}</strong> &middot; ${relay.name}</span>
            <span class="relay-pct">0%</span>
          </div>
          <div class="relay-meta-row">
            <span class="relay-shadow-tag">Clear</span>
            <span class="relay-cadence">Cadence ${relay.cadence}x</span>
          </div>
        `;

        card.addEventListener("click", () => {
          if (typeof onSelect === "function") onSelect(index);
        });

        // Quick +/- fine-tune buttons for keyboard/mouse-button accessibility
        const btnRow = document.createElement("div");
        btnRow.className = "relay-meta-row";
        const btnLeft = document.createElement("button");
        btnLeft.type = "button";
        btnLeft.className = "btn btn-hud";
        btnLeft.textContent = "⟲ Dial";
        btnLeft.addEventListener("click", (e) => {
          e.stopPropagation();
          if (typeof onNudge === "function") onNudge(index, -0.04);
        });

        const btnRight = document.createElement("button");
        btnRight.type = "button";
        btnRight.className = "btn btn-hud";
        btnRight.textContent = "Dial ⟳";
        btnRight.addEventListener("click", (e) => {
          e.stopPropagation();
          if (typeof onNudge === "function") onNudge(index, 0.04);
        });

        btnRow.appendChild(btnLeft);
        btnRow.appendChild(btnRight);
        card.appendChild(btnRow);

        container.appendChild(card);
        return card;
      });
    }

    updateHUD(levelConfig, relayManager, physics, shadowSystem, elapsedTime, currentScore) {
      const levelEl = document.getElementById("hud-level");
      if (levelEl) levelEl.textContent = levelConfig.fullTitle;

      const timerEl = document.getElementById("hud-timer");
      if (timerEl) timerEl.textContent = this.formatTime(elapsedTime);

      const scoreEl = document.getElementById("hud-score");
      if (scoreEl) scoreEl.textContent = String(currentScore);

      // Master clock beat pulse
      const beatDot = document.getElementById("hud-beat-dot");
      const beatText = document.getElementById("hud-beat-status");
      if (beatDot) beatDot.classList.toggle("pulse", relayManager.beatPulse > 0.45);
      if (beatText) {
        const beatNum = String((relayManager.beatCount % 99) + 1).padStart(2, "0");
        beatText.textContent = `Beat ${beatNum} • ${Math.round(relayManager.masterPhase * 100)}%`;
      }

      // Sync progress
      const synced = relayManager.getSyncedCount();
      const total = relayManager.relays.length;
      const syncText = document.getElementById("hud-sync-progress");
      const syncBar = document.getElementById("hud-sync-bar");
      if (syncText) syncText.textContent = `${synced} / ${total}`;
      if (syncBar) syncBar.style.width = `${(synced / total) * 100}%`;

      // Crystal stability & beam tilt
      const stabEl = document.getElementById("hud-crystal-stability");
      const stabBar = document.getElementById("hud-crystal-bar");
      const warnBanner = document.getElementById("hud-crystal-warning");
      const tiltEl = document.getElementById("hud-beam-tilt");

      const stab = physics.stabilityPct;
      if (stabEl) {
        stabEl.textContent = `${stab}%`;
        stabEl.className =
          stab >= 60
            ? "stat-value stability-safe"
            : stab >= 30
            ? "stat-value stability-caution"
            : "stat-value stability-danger";
      }
      if (stabBar) stabBar.style.width = `${stab}%`;
      if (warnBanner) warnBanner.classList.toggle("hidden", !physics.inWarning || !physics.isAttached);
      if (tiltEl) tiltEl.textContent = `${physics.getAngleDegrees().toFixed(1)}°`;

      // Shadow field summary
      const shadowEl = document.getElementById("hud-shadow-info");
      if (shadowEl) {
        const hasUmbra = relayManager.relays.some((r) => r.shadowState === "umbra");
        const hasPenumbra = relayManager.relays.some((r) => r.shadowState === "penumbra");
        shadowEl.textContent = hasUmbra
          ? "Umbra Blocking"
          : hasPenumbra
          ? "Penumbra Drift"
          : "Clear";
      }

      // Final mechanism ready prompt
      const mechBtn = document.getElementById("btn-activate-mechanism");
      if (mechBtn) {
        mechBtn.classList.toggle(
          "hidden",
          !relayManager.mechanismReady || relayManager.mechanismActivated
        );
      }

      // Individual relay cards
      relayManager.relays.forEach((relay, idx) => {
        const card = this.relayCards[idx];
        if (!card) return;
        card.className = `relay-card status-${relay.statusColor}${
          idx === relayManager.selectedIndex ? " selected" : ""
        }`;

        const pctEl = card.querySelector(".relay-pct");
        if (pctEl) {
          pctEl.textContent = relay.synchronized
            ? "SYNC"
            : relay.blockedByUmbra
            ? "BLOCKED"
            : `${Math.round(relay.resonance * 100)}%`;
        }

        const shadowTag = card.querySelector(".relay-shadow-tag");
        if (shadowTag) {
          shadowTag.className = `relay-shadow-tag ${relay.shadowState}`;
          shadowTag.textContent =
            relay.shadowState === "umbra"
              ? "Umbra (Blocked)"
              : relay.shadowState === "penumbra"
              ? "Penumbra (Drift)"
              : "Clear";
        }
      });
    }

    calculateFinalScore(levelConfig, relayManager, physics, elapsedTime, failedAttempts) {
      const syncPoints = relayManager.getSyncedCount() * 250;
      const accuracyBonus = Math.round(relayManager.getSyncAccuracyPercent() * 2);
      const stabilityBonus = Math.round(physics.getAverageStability() * 4);
      const timeBonus = Math.max(
        0,
        Math.round((levelConfig.parTimeSeconds - elapsedTime) * 10)
      );
      const penalty = failedAttempts * 50;
      return Math.max(100, syncPoints + accuracyBonus + stabilityBonus + timeBonus - penalty);
    }

    recordLevelCompletion(levelId, score, elapsedTime) {
      if (!this.progress.completedLevels.includes(levelId)) {
        this.progress.completedLevels.push(levelId);
      }
      if (levelId === 1) {
        this.progress.unlockedLevel = 2;
      }
      if (score > (this.progress.bestScores[levelId] || 0)) {
        this.progress.bestScores[levelId] = score;
      }
      const prevTime = this.progress.bestTimes[levelId];
      if (prevTime === null || elapsedTime < prevTime) {
        this.progress.bestTimes[levelId] = elapsedTime;
      }
      this.saveProgress();
      this.refreshLevelSelection();
    }

    showGameOver(reason, elapsedTime, failedAttempts, synced, total) {
      const reasonEl = document.getElementById("gameover-reason");
      const timeEl = document.getElementById("gameover-time");
      const attemptsEl = document.getElementById("gameover-attempts");
      const syncedEl = document.getElementById("gameover-synced");

      if (reasonEl) reasonEl.textContent = reason;
      if (timeEl) timeEl.textContent = this.formatTime(elapsedTime);
      if (attemptsEl) attemptsEl.textContent = String(failedAttempts);
      if (syncedEl) syncedEl.textContent = `${synced} / ${total}`;

      this.showScreen("gameover");
    }

    showVictory(levelId, stats) {
      const heading = document.getElementById("victory-heading");
      const subtitle = document.getElementById("victory-subtitle");
      const eyebrow = document.getElementById("victory-eyebrow");
      const celebration = document.getElementById("victory-celebration");
      const nextBtn = document.getElementById("btn-next-level");
      const playAgainBtn = document.getElementById("btn-play-again");

      if (levelId === 1) {
        if (eyebrow) eyebrow.textContent = "LEVEL 1 MECHANISM ACTIVATED";
        if (heading) heading.textContent = "LEVEL 1 COMPLETED";
        if (subtitle) subtitle.textContent = "Both relays synchronized! Level 2: The Celestial Alignment is unlocked.";
        if (celebration) celebration.classList.add("hidden");
        if (nextBtn) nextBtn.classList.remove("hidden");
        if (playAgainBtn) playAgainBtn.classList.add("hidden");
      } else {
        if (eyebrow) eyebrow.textContent = "CELESTIAL ALIGNMENT MASTERED";
        if (heading) heading.textContent = "ALL LEVELS COMPLETED!";
        if (subtitle) subtitle.textContent = "You synchronized the observatory chronograph and preserved the crystal!";
        if (celebration) celebration.classList.remove("hidden");
        if (nextBtn) nextBtn.classList.add("hidden");
        if (playAgainBtn) playAgainBtn.classList.remove("hidden");
      }

      const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };

      set("victory-sync-success", "100% (All Relays)");
      set("victory-accuracy", `${stats.accuracy}%`);
      set("victory-stability", `${stats.stability}%`);
      set("victory-time", this.formatTime(stats.time));
      set("victory-attempts", String(stats.failedAttempts));
      set("victory-score", String(stats.score));

      this.showScreen("victory");
    }

    formatTime(seconds) {
      const s = Math.max(0, Math.floor(seconds));
      const mins = Math.floor(s / 60);
      const rem = s % 60;
      return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
    }
  }

  return {
    UIManager
  };
})();
