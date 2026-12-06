/**
 * levels.js
 * Defines the EXACTLY TWO playable levels for Eclipse Chronograph (G1116).
 * All coordinates are normalized (0..1) relative to canvas dimensions.
 */

window.EclipseLevels = (() => {
  "use strict";

  const LEVELS = Object.freeze({
    1: {
      id: 1,
      code: "LEVEL 1",
      name: "The First Eclipse",
      fullTitle: "Level 1 – The First Eclipse",
      difficulty: "Medium – Beginner Introduction",
      chamberScale: "compact",
      parTimeSeconds: 55,
      masterClock: {
        nx: 0.5,
        ny: 0.21,
        beatDuration: 2.5 // seconds per master beat cycle
      },
      beam: {
        cx: 0.5,
        cy: 0.74,
        lengthRatio: 0.36,
        maxSafeAngleDeg: 24,
        criticalAngleDeg: 32,
        gravity: 215,
        controlTorque: 3.1,
        damping: 3.2,
        crystalMassTorque: 1.45,
        friction: 0.55,
        shadowGustStrength: 0.22,
        equilibriumAssist: 0.55
      },
      balconies: [
        { nx: 0.24, ny: 0.48, widthRatio: 0.2 },
        { nx: 0.76, ny: 0.48, widthRatio: 0.2 }
      ],
      relays: [
        {
          id: "R1",
          name: "West Relay",
          nx: 0.24,
          ny: 0.43,
          cadence: 1,
          initialDialOffset: 0.34,
          greenTolerance: 0.1,
          yellowTolerance: 0.22,
          chargeRate: 0.52,
          drainRate: 0.14
        },
        {
          id: "R2",
          name: "East Relay",
          nx: 0.76,
          ny: 0.43,
          cadence: 1,
          initialDialOffset: -0.38,
          greenTolerance: 0.1,
          yellowTolerance: 0.22,
          chargeRate: 0.52,
          drainRate: 0.14
        }
      ],
      // Mechanical pathways linking Relay 1 -> Relay 2 -> Master Clock
      connections: [
        { from: 0, to: "clock" },
        { from: 1, to: "clock" },
        { from: 0, to: 1 }
      ],
      shadow: {
        centerX: 0.5,
        centerY: 0.43,
        rx: 0.33,
        ry: 0.1,
        speed: 0.3,
        umbraRadiusRatio: 0.068,
        penumbraRadiusRatio: 0.16,
        figureEight: false,
        initialAngle: -Math.PI * 0.75,
        penumbraDriftRate: 0.045
      }
    },

    2: {
      id: 2,
      code: "LEVEL 2",
      name: "The Celestial Alignment",
      fullTitle: "Level 2 – The Celestial Alignment",
      difficulty: "Medium – Advanced Challenge",
      chamberScale: "grand",
      parTimeSeconds: 85,
      masterClock: {
        nx: 0.5,
        ny: 0.2,
        beatDuration: 2.05 // faster master chronograph cadence
      },
      beam: {
        cx: 0.5,
        cy: 0.75,
        lengthRatio: 0.45, // longer tilting beam
        maxSafeAngleDeg: 21,
        criticalAngleDeg: 28,
        gravity: 265,
        controlTorque: 3.45,
        damping: 2.75,
        crystalMassTorque: 1.8,
        friction: 0.42,
        shadowGustStrength: 0.38,
        equilibriumAssist: 0.42
      },
      balconies: [
        { nx: 0.19, ny: 0.48, widthRatio: 0.18 },
        { nx: 0.5, ny: 0.46, widthRatio: 0.19 },
        { nx: 0.81, ny: 0.48, widthRatio: 0.18 }
      ],
      relays: [
        {
          id: "R1",
          name: "Western Astrolabe",
          nx: 0.19,
          ny: 0.43,
          cadence: 1,
          initialDialOffset: 0.42,
          greenTolerance: 0.075,
          yellowTolerance: 0.17,
          chargeRate: 0.45,
          drainRate: 0.18
        },
        {
          id: "R2",
          name: "Zenith Meridian",
          nx: 0.5,
          ny: 0.41,
          cadence: 1.5, // staggered harmonic cadence
          initialDialOffset: -0.36,
          greenTolerance: 0.075,
          yellowTolerance: 0.17,
          chargeRate: 0.45,
          drainRate: 0.18
        },
        {
          id: "R3",
          name: "Eastern Conduit",
          nx: 0.81,
          ny: 0.43,
          cadence: 2, // double beat cadence
          initialDialOffset: 0.29,
          greenTolerance: 0.075,
          yellowTolerance: 0.17,
          chargeRate: 0.45,
          drainRate: 0.18
        }
      ],
      // Interconnected 3-balcony mechanical pathways
      connections: [
        { from: 0, to: 1 },
        { from: 1, to: 2 },
        { from: 0, to: "clock" },
        { from: 1, to: "clock" },
        { from: 2, to: "clock" }
      ],
      shadow: {
        centerX: 0.5,
        centerY: 0.43,
        rx: 0.37,
        ry: 0.14,
        speed: 0.52, // faster figure-8 shadow sweep
        umbraRadiusRatio: 0.075,
        penumbraRadiusRatio: 0.175,
        figureEight: true,
        initialAngle: -Math.PI * 0.4,
        penumbraDriftRate: 0.078
      }
    }
  });

  function getLevel(levelId) {
    return LEVELS[levelId === 2 ? 2 : 1];
  }

  function getTotalLevels() {
    return 2;
  }

  return {
    getLevel,
    getTotalLevels
  };
})();
