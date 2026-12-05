/**
 * levels.js
 * Defines the exact two playable levels for Eclipse Chronograph.
 * Coordinates are normalized (0..1) relative to the canvas dimensions
 * so the observatory adapts cleanly to any screen size.
 */

window.EclipseLevels = (() => {
  const LEVELS = {
    1: {
      id: 1,
      code: "LEVEL 1",
      title: "LEVEL 1 – THE FIRST ECLIPSE",
      shortTitle: "The First Eclipse",
      difficulty: "Easy to Medium",
      masterBeatDuration: 3.4, // seconds per master clock cycle
      beamConfig: {
        interconnected: false,
        centerX: 0.5,
        centerY: 0.72,
        lengthRatio: 0.34,
        maxSafeAngleDeg: 32,
        criticalAngleDeg: 38,
        gravity: 230,
        controlTorque: 2.8,
        damping: 3.4,
        crystalMassTorque: 1.45, // torque (rad/s^2) at full edge offsetNorm = 1
        crystalFriction: 0.65,
        shadowGustStrength: 0.24
      },
      masterClock: {
        nx: 0.5,
        ny: 0.21
      },
      relays: [
        {
          id: "R1",
          label: "West Balcony",
          nx: 0.22,
          ny: 0.42,
          cadence: 1, // 1:1 with Master Clock
          initialOffset: 0.28,
          tolerance: 0.07
        },
        {
          id: "R2",
          label: "Zenith Arch",
          nx: 0.5,
          ny: 0.47,
          cadence: 1,
          initialOffset: -0.34,
          tolerance: 0.07
        },
        {
          id: "R3",
          label: "East Balcony",
          nx: 0.78,
          ny: 0.42,
          cadence: 1,
          initialOffset: 0.44,
          tolerance: 0.07
        }
      ],
      shadow: {
        // Smooth sweeping eclipse arc passing over the three balconies at moderate speed
        centerX: 0.5,
        centerY: 0.43,
        rx: 0.33,
        ry: 0.14,
        speed: 0.28, // radians per second
        umbraRadiusRatio: 0.068,
        penumbraRadiusRatio: 0.155,
        figureEight: false,
        initialAngle: -Math.PI * 0.75
      }
    },

    2: {
      id: 2,
      code: "LEVEL 2",
      title: "LEVEL 2 – THE FINAL ALIGNMENT",
      shortTitle: "The Final Alignment",
      difficulty: "Medium to Hard",
      masterBeatDuration: 2.8, // faster master clock cadence
      beamConfig: {
        interconnected: true, // Two interconnected balancing beams
        centerX: 0.5,
        centerY: 0.71,
        lowerCenterY: 0.82,
        lengthRatio: 0.35,
        lowerLengthRatio: 0.27,
        maxSafeAngleDeg: 28,
        criticalAngleDeg: 34,
        gravity: 275, // more sensitive crystal sliding
        controlTorque: 3.3,
        damping: 3.0,
        linkageStiffness: 11.0,
        linkageDamping: 3.2,
        crystalMassTorque: 1.75,
        crystalFriction: 0.48,
        shadowGustStrength: 0.36
      },
      masterClock: {
        nx: 0.5,
        ny: 0.2
      },
      relays: [
        {
          id: "R1",
          label: "Outer West",
          nx: 0.16,
          ny: 0.38,
          cadence: 1, // 1:1
          initialOffset: 0.36,
          tolerance: 0.062
        },
        {
          id: "R2",
          label: "Inner West",
          nx: 0.33,
          ny: 0.5,
          cadence: 2, // 2:1 (twice per master beat)
          initialOffset: -0.27,
          tolerance: 0.062
        },
        {
          id: "R3",
          label: "Apex Spire",
          nx: 0.5,
          ny: 0.41,
          cadence: 0.5, // 1:2 (every second master beat)
          initialOffset: 0.42,
          tolerance: 0.062
        },
        {
          id: "R4",
          label: "Inner East",
          nx: 0.67,
          ny: 0.5,
          cadence: 2, // 2:1
          initialOffset: 0.24,
          tolerance: 0.062
        },
        {
          id: "R5",
          label: "Outer East",
          nx: 0.84,
          ny: 0.38,
          cadence: 1, // 1:1
          initialOffset: -0.39,
          tolerance: 0.062
        }
      ],
      shadow: {
        // Faster figure-8 eclipse sweep across the 5-relay observatory
        centerX: 0.5,
        centerY: 0.44,
        rx: 0.38,
        ry: 0.17,
        speed: 0.44,
        umbraRadiusRatio: 0.072,
        penumbraRadiusRatio: 0.17,
        figureEight: true,
        initialAngle: -Math.PI * 0.4
      }
    }
  };

  function getLevel(levelId) {
    return LEVELS[levelId] || LEVELS[1];
  }

  function getTotalLevels() {
    return 2;
  }

  return {
    getLevel,
    getTotalLevels
  };
})();
