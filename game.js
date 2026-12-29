(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const context = canvas.getContext("2d");
  const hudElements = {
    level: document.getElementById("levelValue"),
    score: document.getElementById("scoreValue"),
    timer: document.getElementById("timerValue"),
    progress: document.getElementById("progressValue"),
    progressBar: document.getElementById("progressBar"),
    progressTrack: document.querySelector(".progress-track"),
    restart: document.getElementById("restartButton"),
    sound: document.getElementById("soundButton"),
  };

  const SCREEN = Object.freeze({ width: 960, height: 540 });
  const SPRITE_DIMENSIONS = Object.freeze({
    pendulumPivot: { width: 22, height: 22 },
    pendulumArm: { width: 8, height: 250 },
    pendulumBob: { width: 36, height: 36 },
    gear: { width: 88, height: 88 },
    lever: { width: 64, height: 64 },
    obstacle: { width: 64, height: 40 },
  });
  const CONTROL_KEYS = Object.freeze([
    "ArrowLeft",
    "ArrowRight",
    "KeyA",
    "KeyD",
    "KeyW",
    "KeyS",
    "KeyQ",
    "KeyE",
    "KeyP",
    "KeyR",
    "KeyN",
    "KeyM",
    "KeyX",
    "KeyV",
    "Enter",
  ]);

  const gameState = {
    paused: false,
    elapsedTime: 0,
    countdown: 90,
    level: 1,
    score: 0,
    mechanismProgress: 0,
    resetCount: 0,
    input: {
      left: false,
      right: false,
      faster: false,
      slower: false,
    },
    leverActive: false,
    activeObject: null,
    collisionActive: false,
    timingAdjustment: 1,
    feedback: "",
    feedbackUntil: 0,
    synchronizationTolerance: 0.22,
    synchronized: false,
    synchronizationAttempts: 0,
    unsuccessfulAttempts: 0,
    timingWindowActive: false,
    timingWindowStart: 0,
    timingWindowDuration: 0,
    timingInterval: 0,
    lastTimingWindowDuration: 0,
    timingAccuracy: 0,
    timingHits: 0,
    timingMisses: 0,
    timingPoints: 0,
    timingQuality: 0,
    cumulativeScore: 0,
    synchronizationPoints: 0,
    accuracyBonus: 0,
    activationPoints: 0,
    collisionPenalty: 0,
    mechanismActive: false,
    mechanismAnimation: 0,
    pathwayUnlocked: false,
    targetActivated: false,
    hazardContact: null,
    collisionCooldown: 0,
    collisionCount: 0,
    lastPivotX: 480,
    levelComplete: false,
    levelStep: 1,
    dualTargetIndex: 0,
    dualTargetTimer: 0,
    dualTargetHits: 0,
    movingHazardDirection: 1,
    coordinationHits: 0,
    coordinationWindowEnd: 0,
    thirdPendulumAlignment: false,
    sequenceStage: 1,
    timedBarrierOpen: false,
    finalTargetHits: 0,
    finalWindowEnd: 0,
    fourthPendulumAlignment: false,
    loseState: false,
    winState: false,
    failureReason: "",
    levelStartScore: 0,
    completedLevels: [],
    soundEnabled: true,
    trail: [],
    effects: [],
    victoryParticles: [],
    pendulumDirection: 1,
  };

  const LEVEL_DURATIONS = Object.freeze({
    1: 90,
    2: 75,
    3: 60,
    4: 50,
    5: 45,
  });

  let audioContext = null;
  let musicTimer = null;
  let musicStep = 0;

  function ensureAudio() {
    if (!audioContext) {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      audioContext = new AudioContextClass();
    }
    if (audioContext.state === "suspended") {
      audioContext.resume();
    }
    return audioContext;
  }

  function playTone(frequency, duration, volume = 0.05, type = "sine") {
    if (!gameState.soundEnabled) return;
    const audio = ensureAudio();
    if (!audio) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  function playSound(name) {
    if (name === "swing") playTone(220, 0.08, 0.018, "sine");
    else if (name === "sync") {
      playTone(523.25, 0.18, 0.06);
      playTone(659.25, 0.22, 0.05);
    } else if (name === "activate") {
      playTone(392, 0.26, 0.07, "triangle");
      playTone(784, 0.35, 0.05, "triangle");
    } else if (name === "collision") {
      playTone(95, 0.16, 0.08, "square");
    } else if (name === "victory") {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) =>
        window.setTimeout(
          () => playTone(frequency, 0.38, 0.06, "triangle"),
          index * 120,
        ),
      );
    }
  }

  function startBackgroundMusic() {
    if (musicTimer || !gameState.soundEnabled) return;
    ensureAudio();
    const notes = [130.81, 164.81, 196, 164.81];
    musicTimer = window.setInterval(() => {
      if (gameState.paused || !gameState.soundEnabled) return;
      playTone(notes[musicStep % notes.length], 0.7, 0.012, "sine");
      musicStep += 1;
    }, 900);
  }

  function toggleSound() {
    gameState.soundEnabled = !gameState.soundEnabled;
    hudElements.sound.textContent = gameState.soundEnabled
      ? "Sound: On"
      : "Sound: Off";
    hudElements.sound.setAttribute(
      "aria-pressed",
      String(gameState.soundEnabled),
    );
    if (gameState.soundEnabled) startBackgroundMusic();
  }

  const scene = {
    background: "#140f17",
    pivot: { x: SCREEN.width / 2, y: 112 },
    pendulumLength: 250,
    pendulumAngle: -0.35,
    pendulumAngularVelocity: 0.65,
    pendulumGravity: 9.81,
    pendulumDamping: 0.035,
    referencePendulum: {
      x: 480,
      y: 112,
      length: 250,
      angle: 0.35,
      angularVelocity: -0.65,
    },
    thirdPendulum: {
      x: 620,
      y: 112,
      length: 215,
      angle: -0.26,
      angularVelocity: 0.82,
    },
    fourthPendulum: {
      x: 760,
      y: 112,
      length: 190,
      angle: 0.22,
      angularVelocity: -1.05,
    },
    gearAngle: 0,
    gateOffset: 0,
    targetPulse: 0,
    rotatingPlatformAngle: 0,
    timedBarrier: { x: 570, y: 286, width: 18, height: 132 },
    target: { x: 786, y: 404, width: 76, height: 96 },
    movingHazard: {
      x: 480,
      y: 378,
      width: 52,
      height: 40,
      minX: 430,
      maxX: 530,
      speed: 85,
    },
    movingHazardTwo: {
      x: 720,
      y: 378,
      width: 52,
      height: 40,
      minX: 670,
      maxX: 770,
      speed: 110,
    },
    platforms: [
      { x: 72, y: 418, width: 220, height: 24 },
      { x: 370, y: 418, width: 220, height: 24 },
      { x: 668, y: 418, width: 220, height: 24 },
      { x: 182, y: 310, width: 150, height: 18 },
      { x: 628, y: 310, width: 150, height: 18 },
    ],
    mechanisms: [
      { x: 96, y: 174, radius: 44 },
      { x: 864, y: 174, radius: 44 },
    ],
    lever: { x: 184, y: 404 },
    portal: { x: 786, y: 404 },
    obstacles: [
      { x: 338, y: 378, width: SPRITE_DIMENSIONS.obstacle.width, height: SPRITE_DIMENSIONS.obstacle.height },
      { x: 602, y: 378, width: SPRITE_DIMENSIONS.obstacle.width, height: SPRITE_DIMENSIONS.obstacle.height },
    ],
  };

  function createGameEngine() {
    let lastFrameTime = performance.now();

    function frame(now) {
      const elapsedSeconds = Math.max(0, (now - lastFrameTime) / 1000);
      const deltaTime = Math.min(elapsedSeconds, 0.1);
      lastFrameTime = now;

      if (!gameState.paused) {
        gameState.elapsedTime += deltaTime;
        gameState.countdown = Math.max(
          0,
          gameState.countdown - elapsedSeconds,
        );
        update(deltaTime);
        updateHud();

        if (gameState.countdown <= 0) {
          gameState.countdown = 0;
          gameState.paused = true;
          gameState.loseState = true;
          gameState.winState = false;
          gameState.failureReason = "Timer expired";
          showFeedback("Time expired - press R to retry");
        }
      }

      render();
      requestAnimationFrame(frame);
    }

    return {
      start() {
        requestAnimationFrame(frame);
      },
    };
  }

  function update(deltaTime) {
    const direction =
      Number(gameState.input.right) - Number(gameState.input.left);
    gameState.lastPivotX = scene.pivot.x;
    if (direction !== 0) {
      const nextPivotX = Math.max(
        100,
        Math.min(SCREEN.width - 100, scene.pivot.x + direction * 180 * deltaTime),
      );
      scene.pivot.x = getValidPivotPosition(nextPivotX);
    }

    gameState.collisionCooldown = Math.max(
      0,
      gameState.collisionCooldown - deltaTime,
    );

    scene.gearAngle +=
      deltaTime * (gameState.mechanismActive ? 2.2 : 0.24);
    updateMovingHazard(deltaTime);
    updateLevelFourSystems(deltaTime);
    scene.targetPulse += deltaTime * 3;
    if (gameState.mechanismActive) {
      gameState.mechanismAnimation = Math.min(
        1,
        gameState.mechanismAnimation + deltaTime * 0.45,
      );
      scene.gateOffset = gameState.mechanismAnimation * 70;
    }
    updateTimingAdjustment(deltaTime);
    updatePendulumMotion(deltaTime);
    updateReferencePendulum(deltaTime);
    updateThirdPendulum(deltaTime);
    updateFourthPendulum(deltaTime);
    updateSynchronization();
    if (
      gameState.level === 2 &&
      gameState.dualTargetHits === 1 &&
      gameState.dualTargetTimer > 0 &&
      gameState.elapsedTime > gameState.dualTargetTimer
    ) {
      gameState.dualTargetHits = 0;
      gameState.dualTargetIndex = 0;
      gameState.dualTargetTimer = 0;
      gameState.unsuccessfulAttempts += 1;
      resetPendulumTiming();
      showFeedback("Precision window expired - targets reset");
    }
    if (
      gameState.level === 3 &&
      gameState.coordinationHits > 0 &&
      gameState.coordinationHits < 3 &&
      gameState.elapsedTime > gameState.coordinationWindowEnd
    ) {
      gameState.coordinationHits = 0;
      gameState.coordinationWindowEnd = 0;
      gameState.unsuccessfulAttempts += 1;
      resetPendulumTiming();
      showFeedback("Coordination window expired - rhythm reset");
    }
    if (
      gameState.level === 4 &&
      gameState.sequenceStage > 1 &&
      gameState.sequenceStage < 4 &&
      gameState.elapsedTime > gameState.coordinationWindowEnd
    ) {
      gameState.sequenceStage = 1;
      gameState.coordinationHits = 0;
      resetPendulumTiming();
      showFeedback("Sequential alignment expired - stage reset");
    }
    if (
      gameState.level === 5 &&
      gameState.finalTargetHits > 0 &&
      gameState.finalTargetHits < 3 &&
      gameState.elapsedTime > gameState.finalWindowEnd
    ) {
      gameState.finalTargetHits = 0;
      gameState.finalWindowEnd = 0;
      gameState.unsuccessfulAttempts += 1;
      resetPendulumTiming();
      showFeedback("Final timing window expired - coordination reset");
    }

    const bob = getPendulumBobBounds();
    gameState.trail.push({
      x: bob.centerX,
      y: bob.centerY,
      life: 0.55,
    });
    if (gameState.trail.length > 18) gameState.trail.shift();
    const contactedObstacle = scene.obstacles.find((obstacle) =>
      circlesIntersectRect(bob, getObstacleBounds(obstacle)),
    );
    gameState.collisionActive = Boolean(contactedObstacle);
    if (gameState.level === 2) {
      const movingBounds = getObstacleBounds(scene.movingHazard);
      if (circlesIntersectRect(bob, movingBounds)) {
        gameState.collisionActive = true;
        handleObstacleCollision(scene.movingHazard);
      }
    }
    if (gameState.level === 3) {
      const thirdHazardHit = circlesIntersectRect(
        bob,
        getObstacleBounds(scene.movingHazardTwo),
      );
      if (thirdHazardHit) {
        gameState.collisionActive = true;
        handleObstacleCollision(scene.movingHazardTwo);
      }
    }
    if (gameState.level === 5) {
      const dynamicHazardHit =
        circlesIntersectRect(
          bob,
          getObstacleBounds(scene.movingHazard),
        ) ||
        circlesIntersectRect(
          bob,
          getObstacleBounds(scene.movingHazardTwo),
        );
      if (dynamicHazardHit) {
        gameState.collisionActive = true;
        handleObstacleCollision(scene.movingHazard);
      }
    }
    if (gameState.level === 4) {
      const barrierHit =
        !gameState.timedBarrierOpen &&
        rectanglesIntersect(
          getPendulumBobBounds(),
          scene.timedBarrier,
        );
      if (barrierHit) {
        gameState.collisionActive = true;
        handleObstacleCollision(scene.timedBarrier);
      }
    }
    if (contactedObstacle) {
      handleObstacleCollision(contactedObstacle);
    } else if (gameState.level === 2) {
      gameState.hazardContact = null;
    }

    const leverDistance = Math.abs(scene.pivot.x - scene.lever.x);
    gameState.activeObject =
      leverDistance < 58 ? "lever" : Math.abs(scene.pivot.x - scene.portal.x) < 58
        ? "portal"
        : null;

    const portalAligned =
      gameState.activeObject === "portal" && gameState.pathwayUnlocked;
    gameState.mechanismProgress = Math.round(
      (gameState.mechanismActive ? 70 : 0) +
        (portalAligned ? 30 : 0),
    );

    if (portalAligned && !gameState.levelComplete) {
      gameState.levelComplete = true;
      gameState.paused = true;
      gameState.winState = true;
      gameState.loseState = false;
      gameState.failureReason = "";
      if (!gameState.completedLevels.includes(gameState.level)) {
        gameState.completedLevels.push(gameState.level);
      }
      playSound("victory");
      createVictoryParticles();
      showFeedback(`Level ${gameState.level} complete!`);
    }
    gameState.score =
      gameState.cumulativeScore +
      gameState.mechanismProgress * 100 +
      Math.max(0, Math.floor(gameState.countdown));

    updateVisualEffects(deltaTime);

    if (gameState.feedbackUntil > 0 && gameState.elapsedTime >= gameState.feedbackUntil) {
      gameState.feedback = "";
      gameState.feedbackUntil = 0;
      gameState.trail = [];
      gameState.effects = [];
      gameState.victoryParticles = [];
    }

    function getObstacleBounds(obstacle) {
      return {
        x: obstacle.x + 6,
        y: obstacle.y + 8,
        width: obstacle.width - 12,
        height: obstacle.height - 8,
      };
    }

    function getValidPivotPosition(nextPivotX) {
      const pivotBounds = {
        x: nextPivotX - SPRITE_DIMENSIONS.pendulumPivot.width / 2,
        y: scene.pivot.y - SPRITE_DIMENSIONS.pendulumPivot.height / 2,
        width: SPRITE_DIMENSIONS.pendulumPivot.width,
        height: SPRITE_DIMENSIONS.pendulumPivot.height,
      };

      const blocked = scene.obstacles.some((obstacle) =>
        rectanglesIntersect(pivotBounds, getObstacleBounds(obstacle)),
      );
      if (blocked) {
        gameState.collisionCount += 1;
        showFeedback("Blocked by ancient obstacle");
        return gameState.lastPivotX;
      }
      return nextPivotX;
    }

    function handleObstacleCollision(obstacle) {
      if (gameState.collisionCooldown > 0) return;
      gameState.hazardContact = obstacle;
      gameState.collisionCount += 1;
      gameState.collisionCooldown = 0.8;
      applyCollisionPenalty(75);
      createCollisionEffect(
        getPendulumBobBounds().centerX,
        getPendulumBobBounds().centerY,
      );
      playSound("collision");
      gameState.synchronized = false;
      gameState.timingQuality = 0;
      gameState.activationPoints = 0;
      gameState.mechanismProgress = Math.max(
        0,
        gameState.mechanismProgress - 10,
      );
      showFeedback("Hazard contact - timing disrupted");
    }

    function applyCollisionPenalty(points) {
      gameState.collisionPenalty += points;
      gameState.cumulativeScore = Math.max(
        0,
        gameState.cumulativeScore - points,
      );
    }

    function rectanglesIntersect(first, second) {
      return (
        first.x < second.x + second.width &&
        first.x + first.width > second.x &&
        first.y < second.y + second.height &&
        first.y + first.height > second.y
      );
    }
  }

  function updateTimingAdjustment(deltaTime) {
    if (gameState.input.faster) {
      gameState.timingAdjustment = Math.min(
        1.8,
        gameState.timingAdjustment + deltaTime * 0.7,
      );
    }

    if (gameState.input.slower) {
      gameState.timingAdjustment = Math.max(
        0.5,
        gameState.timingAdjustment - deltaTime * 0.7,
      );
    }
  }

  function updateMovingHazard(deltaTime) {
    if (
      gameState.level !== 2 &&
      gameState.level !== 3 &&
      gameState.level !== 4 &&
      gameState.level !== 5
    ) return;
    const hazard = scene.movingHazard;
    hazard.x += hazard.speed * gameState.movingHazardDirection * deltaTime;
    if (hazard.x <= hazard.minX) {
      hazard.x = hazard.minX;
      gameState.movingHazardDirection = 1;
    } else if (hazard.x >= hazard.maxX) {
      hazard.x = hazard.maxX;
      gameState.movingHazardDirection = -1;
    }

    if (gameState.level >= 3) {
      const secondHazard = scene.movingHazardTwo;
      secondHazard.x -=
        secondHazard.speed * gameState.movingHazardDirection * deltaTime;
      if (secondHazard.x <= secondHazard.minX) {
        secondHazard.x = secondHazard.minX;
      } else if (secondHazard.x >= secondHazard.maxX) {
        secondHazard.x = secondHazard.maxX;
      }
    }

  }

  function updateLevelFourSystems(deltaTime) {
    if (gameState.level !== 4 && gameState.level !== 5) return;
    scene.rotatingPlatformAngle += deltaTime * 0.65;
    const barrierCycle = gameState.elapsedTime % 4;
    gameState.timedBarrierOpen = barrierCycle < 2.2;
  }

  function updatePendulumMotion(deltaTime) {
    const effectiveGravity =
      scene.pendulumGravity * gameState.timingAdjustment;
    const angularAcceleration =
      -(effectiveGravity / scene.pendulumLength) *
      Math.sin(scene.pendulumAngle);
    scene.pendulumAngularVelocity +=
      (angularAcceleration -
        scene.pendulumDamping * scene.pendulumAngularVelocity) *
      deltaTime;
    scene.pendulumAngle += scene.pendulumAngularVelocity * deltaTime;
    const nextDirection = scene.pendulumAngularVelocity >= 0 ? 1 : -1;
    if (
      nextDirection !== gameState.pendulumDirection &&
      Math.abs(scene.pendulumAngle) > 0.08
    ) {
      playSound("swing");
    }
    gameState.pendulumDirection = nextDirection;
    constrainPendulumMotion(deltaTime);
  }

  function updateReferencePendulum(deltaTime) {
    const reference = scene.referencePendulum;
    const angularAcceleration =
      -(scene.pendulumGravity / reference.length) * Math.sin(reference.angle);
    reference.angularVelocity +=
      (angularAcceleration -
        scene.pendulumDamping * reference.angularVelocity) *
      deltaTime;
    reference.angle += reference.angularVelocity * deltaTime;

    const maximumAngle = Math.PI * 0.48;
    if (reference.angle > maximumAngle) {
      reference.angle = maximumAngle;
      reference.angularVelocity *= -0.72;
    } else if (reference.angle < -maximumAngle) {
      reference.angle = -maximumAngle;
      reference.angularVelocity *= -0.72;
    }

  }

  function updateThirdPendulum(deltaTime) {
    if (
      gameState.level !== 3 &&
      gameState.level !== 4 &&
      gameState.level !== 5
    ) return;
    const pendulum = scene.thirdPendulum;
    const angularAcceleration =
      -(scene.pendulumGravity / pendulum.length) * Math.sin(pendulum.angle);
    pendulum.angularVelocity +=
      (angularAcceleration -
        scene.pendulumDamping * pendulum.angularVelocity) *
      deltaTime *
      1.35;
    pendulum.angle += pendulum.angularVelocity * deltaTime;
    const maximumAngle = Math.PI * 0.48;
    if (pendulum.angle > maximumAngle) {
      pendulum.angle = maximumAngle;
      pendulum.angularVelocity *= -0.72;
    } else if (pendulum.angle < -maximumAngle) {
      pendulum.angle = -maximumAngle;
      pendulum.angularVelocity *= -0.72;
    }

  }

  function updateFourthPendulum(deltaTime) {
    if (gameState.level !== 5) return;
    const pendulum = scene.fourthPendulum;
    const angularAcceleration =
      -(scene.pendulumGravity / pendulum.length) * Math.sin(pendulum.angle);
    pendulum.angularVelocity +=
      (angularAcceleration -
        scene.pendulumDamping * pendulum.angularVelocity) *
      deltaTime *
      1.55;
    pendulum.angle += pendulum.angularVelocity * deltaTime;
    const maximumAngle = Math.PI * 0.48;
    if (pendulum.angle > maximumAngle) {
      pendulum.angle = maximumAngle;
      pendulum.angularVelocity *= -0.72;
    } else if (pendulum.angle < -maximumAngle) {
      pendulum.angle = -maximumAngle;
      pendulum.angularVelocity *= -0.72;
    }
  }

  function constrainPendulumMotion() {
    const maximumAngle = Math.PI * 0.48;
    if (scene.pendulumAngle > maximumAngle) {
      scene.pendulumAngle = maximumAngle;
      scene.pendulumAngularVelocity *= -0.72;
    } else if (scene.pendulumAngle < -maximumAngle) {
      scene.pendulumAngle = -maximumAngle;
      scene.pendulumAngularVelocity *= -0.72;
    }
  }

  function getPendulumPosition(pivotX, pivotY, length, angle) {
    return {
      x: pivotX + Math.sin(angle) * length,
      y: pivotY + Math.cos(angle) * length,
    };
  }

  function updateSynchronization() {
    const reference = scene.referencePendulum;
    const primaryPosition = getPendulumPosition(
      scene.pivot.x,
      scene.pivot.y,
      scene.pendulumLength,
      scene.pendulumAngle,
    );
    const referencePosition = getPendulumPosition(
      reference.x,
      reference.y,
      reference.length,
      reference.angle,
    );
    const positionTolerance = 32;
    const angleAligned =
      Math.abs(scene.pendulumAngle - reference.angle) <=
      gameState.synchronizationTolerance;
    const positionAligned =
      Math.hypot(
        primaryPosition.x - referencePosition.x,
        primaryPosition.y - referencePosition.y,
      ) <= positionTolerance;

    const wasSynchronized = gameState.synchronized;
    const angleError = Math.abs(scene.pendulumAngle - reference.angle);
    const targetAngle =
      gameState.level === 2 &&
      gameState.dualTargetIndex === 1
        ? -0.35
        : reference.angle;
    const targetAngleAligned =
      gameState.level === 2
        ? Math.abs(scene.pendulumAngle - targetAngle) <=
          gameState.synchronizationTolerance * 0.8
        : angleAligned;

    const thirdAngleAligned =
      (gameState.level === 3 || gameState.level === 5) &&
      Math.abs(
        scene.pendulumAngle - scene.thirdPendulum.angle,
      ) <= gameState.synchronizationTolerance * 0.75;
    const fourthAngleAligned =
      gameState.level === 5 &&
      Math.abs(
        scene.pendulumAngle - scene.fourthPendulum.angle,
      ) <= gameState.synchronizationTolerance * 0.65;
    gameState.thirdPendulumAlignment =
      gameState.level === 3 || gameState.level === 5
        ? thirdAngleAligned
        : false;
    gameState.fourthPendulumAlignment = fourthAngleAligned;

    gameState.synchronized =
      gameState.level === 5
        ? thirdAngleAligned &&
          fourthAngleAligned &&
          angleAligned &&
          positionAligned
        : gameState.level === 3
        ? thirdAngleAligned &&
          angleAligned &&
          positionAligned
        : gameState.level === 2
          ? targetAngleAligned && positionAligned
          : angleAligned && positionAligned;

    if (gameState.synchronized) {
      gameState.timingQuality = Math.max(
        0,
        1 - angleError / gameState.synchronizationTolerance,
      );
      gameState.timingAccuracy = gameState.timingQuality * 100;
    } else {
      gameState.timingQuality = 0;
    }

    if (!wasSynchronized && gameState.synchronized) {
      gameState.timingWindowActive = true;
      gameState.timingWindowStart = gameState.elapsedTime;
      playSound("sync");
      gameState.timingInterval =
        gameState.lastTimingWindowDuration > 0
          ? gameState.elapsedTime -
            (gameState.timingWindowStart - gameState.lastTimingWindowDuration)
          : 0;
    } else if (
      wasSynchronized &&
      !gameState.synchronized &&
      gameState.timingWindowActive
    ) {
      finishTimingWindow(false);
    }
  }

  function finishTimingWindow(successful) {
    if (!gameState.timingWindowActive) return;
    gameState.timingWindowDuration =
      gameState.elapsedTime - gameState.timingWindowStart;
    gameState.lastTimingWindowDuration = gameState.timingWindowDuration;
    gameState.timingWindowActive = false;

    if (successful) {
      gameState.timingHits += 1;
      const synchronizationReward = 250 * gameState.level;
      const precisionReward = Math.round(500 * gameState.timingQuality);
      gameState.synchronizationPoints += synchronizationReward;
      gameState.accuracyBonus += precisionReward;
      gameState.timingPoints +=
        synchronizationReward + precisionReward;
      gameState.cumulativeScore +=
        synchronizationReward + precisionReward;
      showFeedback(
        `Sync +${synchronizationReward} | Accuracy +${precisionReward}`,
      );
    } else {
      gameState.timingMisses += 1;
      gameState.unsuccessfulAttempts += 1;
      gameState.leverActive = false;
      resetPendulumTiming();
      showFeedback("Timing window missed - attempt reset");
    }
  }

  function resetPendulumTiming() {
    scene.pendulumAngle = -0.35;
    scene.pendulumAngularVelocity = 0.65;
    scene.referencePendulum.angle = 0.35;
    scene.referencePendulum.angularVelocity = -0.65;
    scene.thirdPendulum.angle = -0.26;
    scene.thirdPendulum.angularVelocity = 0.82;
    scene.fourthPendulum.angle = 0.22;
    scene.fourthPendulum.angularVelocity = -1.05;
    gameState.timingAdjustment = 1;
  }

  function render() {
    context.clearRect(0, 0, SCREEN.width, SCREEN.height);
    drawBackground();
    drawAncientArchitecture();
    drawPlatforms();
    drawObstacles();
    drawMovingHazard();
    drawMovingHazardTwo();
    drawLevelFourSystems();
    drawMechanisms();
    drawPendulumTrail();
    drawPendulumStructure();
    drawReferencePendulum();
    drawThirdPendulum();
    drawFourthPendulum();
    drawInteractiveObjects();
    drawMechanicalTarget();
    drawTimingIndicator();
    drawLevelInstructions();
    drawProgressIndicator();
    drawCompletionFeedback();
    drawLoseState();
    updateInteractionPrompt();
    drawControlFeedback();
    drawEffects();
  }

  function drawPendulumTrail() {
    gameState.trail.forEach((point, index) => {
      context.fillStyle = `rgba(103, 232, 249, ${index / gameState.trail.length * 0.22})`;
      context.beginPath();
      context.arc(point.x, point.y, 3 + index * 0.15, 0, Math.PI * 2);
      context.fill();
    });
  }

  function updateVisualEffects(deltaTime) {
    gameState.trail.forEach((point) => {
      point.life -= deltaTime;
    });
    gameState.trail = gameState.trail.filter((point) => point.life > 0);
    gameState.effects.forEach((effect) => {
      effect.life -= deltaTime;
      effect.radius += deltaTime * 80;
    });
    gameState.effects = gameState.effects.filter(
      (effect) => effect.life > 0,
    );
    gameState.victoryParticles.forEach((particle) => {
      particle.x += particle.vx * deltaTime;
      particle.y += particle.vy * deltaTime;
      particle.life -= deltaTime;
    });
    gameState.victoryParticles = gameState.victoryParticles.filter(
      (particle) => particle.life > 0,
    );
  }

  function createCollisionEffect(x, y) {
    gameState.effects.push({
      x,
      y,
      radius: 8,
      life: 0.45,
      color: "#ef7d6d",
    });
  }

  function createVictoryParticles() {
    gameState.victoryParticles = Array.from({ length: 42 }, (_, index) => ({
      x: 480,
      y: 270,
      vx: Math.cos((index / 42) * Math.PI * 2) * (70 + (index % 5) * 18),
      vy: Math.sin((index / 42) * Math.PI * 2) * (70 + (index % 5) * 18),
      life: 1.6 + (index % 4) * 0.15,
      color: index % 2 === 0 ? "#67e8f9" : "#f4c58b",
    }));
  }

  function drawEffects() {
    gameState.effects.forEach((effect) => {
      context.save();
      context.globalAlpha = Math.max(0, effect.life / 0.45);
      context.strokeStyle = effect.color;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(effect.x, effect.y, effect.radius, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    });

    gameState.victoryParticles.forEach((particle) => {
      context.save();
      context.globalAlpha = Math.max(0, particle.life / 1.8);
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(particle.x, particle.y, 4, 0, Math.PI * 2);
      context.fill();
      context.restore();
    });
  }

  function drawBackground() {
    const gradient = context.createLinearGradient(0, 0, 0, SCREEN.height);
    gradient.addColorStop(0, "#24191e");
    gradient.addColorStop(0.55, scene.background);
    gradient.addColorStop(1, "#09090d");
    context.fillStyle = gradient;
    context.fillRect(0, 0, SCREEN.width, SCREEN.height);

    context.fillStyle = "rgba(206, 143, 67, 0.06)";
    for (let y = 38; y < SCREEN.height; y += 64) {
      context.fillRect(0, y, SCREEN.width, 2);
    }

    context.strokeStyle = "rgba(180, 115, 54, 0.16)";
    context.lineWidth = 1;
    for (let x = 24; x < SCREEN.width; x += 48) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x - 80, SCREEN.height);
      context.stroke();
    }

    context.fillStyle = "rgba(244, 196, 108, 0.08)";
    context.beginPath();
    context.arc(SCREEN.width / 2, 210, 190, 0, Math.PI * 2);
    context.fill();
  }

  function drawAncientArchitecture() {
    context.fillStyle = "#30262b";
    context.strokeStyle = "#806044";
    context.lineWidth = 3;

    const pillars = [28, 104, 856, 932];
    pillars.forEach((x) => {
      context.fillRect(x, 72, 24, 346);
      context.strokeRect(x, 72, 24, 346);
      context.fillRect(x - 10, 54, 44, 18);
      context.strokeRect(x - 10, 54, 44, 18);
    });

    context.beginPath();
    context.moveTo(40, 72);
    context.bezierCurveTo(80, 18, 880, 18, 920, 72);
    context.lineWidth = 12;
    context.stroke();

    context.strokeStyle = "#4f3a31";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(52, 96);
    context.bezierCurveTo(160, 58, 800, 58, 908, 96);
    context.stroke();

    context.fillStyle = "#1d171b";
    context.fillRect(420, 64, 120, 26);
    context.strokeStyle = "#806044";
    context.strokeRect(420, 64, 120, 26);
  }

  function drawPlatforms() {
    scene.platforms.forEach((platform) => {
      context.fillStyle = "#59463a";
      context.fillRect(platform.x, platform.y, platform.width, platform.height);
      context.strokeStyle = "#a37a50";
      context.lineWidth = 3;
      context.strokeRect(platform.x, platform.y, platform.width, platform.height);

      context.strokeStyle = "#33282b";
      context.lineWidth = 2;
      for (let x = platform.x + 18; x < platform.x + platform.width; x += 36) {
        context.beginPath();
        context.moveTo(x, platform.y);
        context.lineTo(x - 8, platform.y + platform.height);
        context.stroke();
      }

      context.fillStyle = "#8b6543";
      context.fillRect(platform.x + 12, platform.y + platform.height, 12, 8);
      context.fillRect(
        platform.x + platform.width - 24,
        platform.y + platform.height,
        12,
        8,
      );
    });

    context.strokeStyle = "#70583f";
    context.lineWidth = 4;
    context.setLineDash([12, 10]);
    context.beginPath();
    context.moveTo(292, 418);
    context.lineTo(370, 418);
    context.moveTo(590, 418);
    context.lineTo(668, 418);
    context.stroke();
    context.setLineDash([]);
  }

  function drawObstacles() {
    scene.obstacles.forEach((obstacle) => {
      context.save();
      context.translate(obstacle.x, obstacle.y);

      context.fillStyle = gameState.collisionActive ? "#9f443f" : "#5a4038";
      context.strokeStyle = "#b27a51";
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(0, obstacle.height);
      context.lineTo(obstacle.width * 0.18, obstacle.height * 0.18);
      context.lineTo(obstacle.width * 0.36, obstacle.height);
      context.lineTo(obstacle.width * 0.54, obstacle.height * 0.08);
      context.lineTo(obstacle.width * 0.72, obstacle.height);
      context.lineTo(obstacle.width * 0.9, obstacle.height * 0.22);
      context.lineTo(obstacle.width, obstacle.height);
      context.closePath();
      context.fill();
      context.stroke();

      context.fillStyle = "#33282b";
      context.fillRect(10, obstacle.height - 8, obstacle.width - 20, 8);
      context.restore();
    });
  }

  function drawMovingHazard() {
    if (
      gameState.level !== 2 &&
      gameState.level !== 3 &&
      gameState.level !== 4 &&
      gameState.level !== 5
    ) return;
    const hazard = scene.movingHazard;
    context.save();
    context.translate(hazard.x, hazard.y);
    context.fillStyle = "#7f3636";
    context.strokeStyle = "#ef7d6d";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, hazard.height);
    context.lineTo(hazard.width / 2, 0);
    context.lineTo(hazard.width, hazard.height);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#ef7d6d";
    context.font = "11px system-ui";
    context.textAlign = "center";
    context.fillText("HAZARD", hazard.width / 2, hazard.height - 8);
    context.restore();
  }

  function drawMovingHazardTwo() {
    if (
      gameState.level !== 3 &&
      gameState.level !== 4 &&
      gameState.level !== 5
    ) return;
    const hazard = scene.movingHazardTwo;
    context.save();
    context.translate(hazard.x, hazard.y);
    context.fillStyle = "#633c56";
    context.strokeStyle = "#d9a5e6";
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(hazard.width / 2, 0);
    context.lineTo(hazard.width, hazard.height);
    context.lineTo(0, hazard.height);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }

  function drawLevelFourSystems() {
    if (gameState.level !== 4 && gameState.level !== 5) return;
    context.save();
    context.translate(480, 330);
    context.rotate(scene.rotatingPlatformAngle);
    context.fillStyle = "#59463a";
    context.strokeStyle = "#d6a46b";
    context.lineWidth = 3;
    context.fillRect(-72, -9, 144, 18);
    context.strokeRect(-72, -9, 144, 18);
    context.restore();

    context.save();
    context.fillStyle = gameState.timedBarrierOpen
      ? "rgba(103, 232, 249, 0.22)"
      : "#7f3636";
    context.strokeStyle = gameState.timedBarrierOpen
      ? "#67e8f9"
      : "#ef7d6d";
    context.lineWidth = 3;
    context.fillRect(
      scene.timedBarrier.x,
      scene.timedBarrier.y,
      scene.timedBarrier.width,
      gameState.timedBarrierOpen ? 18 : scene.timedBarrier.height,
    );
    context.strokeRect(
      scene.timedBarrier.x,
      scene.timedBarrier.y,
      scene.timedBarrier.width,
      gameState.timedBarrierOpen ? 18 : scene.timedBarrier.height,
    );
    context.restore();
  }

  function drawThirdPendulum() {
    if (gameState.level !== 3) return;
    const pendulum = scene.thirdPendulum;
    context.save();
    context.strokeStyle = gameState.thirdPendulumAlignment
      ? "#67e8f9"
      : "#806044";
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(pendulum.x, pendulum.y);
    context.lineTo(
      pendulum.x + Math.sin(pendulum.angle) * pendulum.length,
      pendulum.y + Math.cos(pendulum.angle) * pendulum.length,
    );
    context.stroke();
    drawPivotPoint(pendulum.x, pendulum.y, 9);
    context.fillStyle = gameState.thirdPendulumAlignment
      ? "#67e8f9"
      : "#9f7a58";
    context.beginPath();
    context.arc(
      pendulum.x + Math.sin(pendulum.angle) * pendulum.length,
      pendulum.y + Math.cos(pendulum.angle) * pendulum.length,
      14,
      0,
      Math.PI * 2,
    );
    context.fill();
    context.restore();
  }

  function drawFourthPendulum() {
    if (gameState.level !== 5) return;
    const pendulum = scene.fourthPendulum;
    context.save();
    context.strokeStyle = gameState.fourthPendulumAlignment
      ? "#67e8f9"
      : "#806044";
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(pendulum.x, pendulum.y);
    context.lineTo(
      pendulum.x + Math.sin(pendulum.angle) * pendulum.length,
      pendulum.y + Math.cos(pendulum.angle) * pendulum.length,
    );
    context.stroke();
    drawPivotPoint(pendulum.x, pendulum.y, 9);
    context.fillStyle = gameState.fourthPendulumAlignment
      ? "#67e8f9"
      : "#9f7a58";
    context.beginPath();
    context.arc(
      pendulum.x + Math.sin(pendulum.angle) * pendulum.length,
      pendulum.y + Math.cos(pendulum.angle) * pendulum.length,
      14,
      0,
      Math.PI * 2,
    );
    context.fill();
    context.restore();
  }

  function drawMechanisms() {
    scene.mechanisms.forEach((mechanism) => {
      drawGear(mechanism.x, mechanism.y, mechanism.radius);
      drawPivotPoint(mechanism.x, mechanism.y, 8);
      context.strokeStyle = "#795d45";
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(mechanism.x, mechanism.y + mechanism.radius);
      context.lineTo(mechanism.x, 418);
      context.stroke();
    });

    context.strokeStyle = "#5f4b42";
    context.lineWidth = 7;
    context.beginPath();
    context.moveTo(96, 418);
    context.lineTo(96, 218);
    context.moveTo(864, 418);
    context.lineTo(864, 218);
    context.stroke();
  }

  function drawGear(x, y, radius) {
    context.save();
    if (gameState.mechanismActive) {
      context.shadowColor = "#67e8f9";
      context.shadowBlur = 18;
    }
    context.translate(x, y);
    context.rotate(scene.gearAngle);
    context.strokeStyle = "#bd8748";
    context.fillStyle = "#4b382f";
    context.lineWidth = 5;
    context.beginPath();
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * Math.PI * 2;
      const toothRadius = i % 2 === 0 ? radius : radius - 9;
      const px = Math.cos(angle) * toothRadius;
      const py = Math.sin(angle) * toothRadius;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = "#bd8748";
    context.beginPath();
    context.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawPivotPoint(x, y, radius = 11) {
    context.save();
    context.fillStyle = "#d9b36c";
    context.strokeStyle = "#49362e";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#49362e";
    context.beginPath();
    context.arc(x, y, radius * 0.34, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawPendulumStructure() {
    context.strokeStyle = "#806044";
    context.lineWidth = 10;
    context.beginPath();
    context.moveTo(scene.pivot.x - 58, scene.pivot.y - 28);
    context.lineTo(scene.pivot.x + 58, scene.pivot.y - 28);
    context.stroke();

    context.strokeStyle = "#c2955a";
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(scene.pivot.x - 44, scene.pivot.y - 28);
    context.lineTo(scene.pivot.x - 44, scene.pivot.y - 48);
    context.moveTo(scene.pivot.x + 44, scene.pivot.y - 28);
    context.lineTo(scene.pivot.x + 44, scene.pivot.y - 48);
    context.stroke();

    drawPivotPoint(scene.pivot.x, scene.pivot.y);

    const bob = getPendulumBobBounds();
    context.strokeStyle = "#d8a65f";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(scene.pivot.x, scene.pivot.y);
    context.lineTo(bob.centerX, bob.centerY);
    context.stroke();

    context.save();
    context.translate(bob.centerX, bob.centerY);
    context.rotate(scene.pendulumAngle);
    context.fillStyle = gameState.collisionActive ? "#ef7d6d" : "#f1d49b";
    context.strokeStyle = "#7a5032";
    context.lineWidth = 4;
    context.beginPath();
    context.arc(0, 0, SPRITE_DIMENSIONS.pendulumBob.width / 2, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = "#7a5032";
    context.beginPath();
    context.arc(0, 0, 5, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawReferencePendulum() {
    const reference = scene.referencePendulum;
    context.save();
    context.strokeStyle = gameState.synchronized ? "#67e8f9" : "#806044";
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(reference.x, reference.y);
    context.lineTo(
      reference.x + Math.sin(reference.angle) * reference.length,
      reference.y + Math.cos(reference.angle) * reference.length,
    );
    context.stroke();

    drawPivotPoint(reference.x, reference.y, 9);
    context.fillStyle = gameState.synchronized ? "#67e8f9" : "#9f7a58";
    context.strokeStyle = "#49362e";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(
      reference.x + Math.sin(reference.angle) * reference.length,
      reference.y + Math.cos(reference.angle) * reference.length,
      14,
      0,
      Math.PI * 2,
    );
    context.fill();
    context.stroke();
    context.restore();
  }

  function drawTimingIndicator() {
    const centerX = 480;
    const centerY = 72;
    const radius = 27;
    const quality = gameState.timingQuality;

    context.save();
    context.strokeStyle = "rgba(128, 96, 68, 0.8)";
    context.lineWidth = 6;
    context.beginPath();
    context.arc(centerX, centerY, radius, -Math.PI / 2, Math.PI * 1.5);
    context.stroke();

    context.strokeStyle = gameState.synchronized ? "#67e8f9" : "#d6a46b";
    context.lineWidth = 6;
    context.beginPath();
    context.arc(
      centerX,
      centerY,
      radius,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * quality,
    );
    context.stroke();

    context.fillStyle = gameState.synchronized ? "#67e8f9" : "#ead6b1";
    context.font = "12px system-ui";
    context.textAlign = "center";
    context.fillText(
      gameState.synchronized
        ? `${Math.round(gameState.timingAccuracy)}%`
        : "TIMING",
      centerX,
      centerY + 4,
    );
    context.textAlign = "left";
    context.restore();
  }

  function drawLevelInstructions() {
    if (gameState.elapsedTime > 8 || gameState.levelComplete) return;
    context.save();
    context.fillStyle = "rgba(15, 10, 14, 0.92)";
    context.strokeStyle = "#806044";
    context.lineWidth = 2;
    context.fillRect(255, 112, 450, 90);
    context.strokeRect(255, 112, 450, 90);
    context.fillStyle = "#ead6b1";
    context.font = "bold 18px system-ui";
    context.textAlign = "center";
    context.fillText(
      gameState.level === 1
        ? "LEVEL 1 - TWO-STEP SYNCHRONIZATION"
        : gameState.level === 2
          ? "LEVEL 2 - DUAL PRECISION TARGETS"
          : gameState.level === 3
            ? "LEVEL 3 - THREE-RHYTHM COORDINATION"
            : gameState.level === 4
              ? "LEVEL 4 - SEQUENTIAL COMPLEX MECHANISMS"
              : "LEVEL 5 - FINAL SIMULTANEOUS COORDINATION",
      480,
      138,
    );
    context.font = "14px system-ui";
    if (gameState.level === 1) {
      context.fillText(
        "1. Align both pendulums  2. Move to the lever and press E",
        480,
        164,
      );
      context.fillText(
        "Then reach the glowing portal to unlock the pathway.",
        480,
        186,
      );
    } else if (gameState.level === 2) {
      context.fillText(
        "Hit both alternating targets with E before the precision window closes.",
        480,
        164,
      );
      context.fillText(
        "Avoid the moving hazard and unlock the advanced mechanism.",
        480,
        186,
      );
    } else if (gameState.level === 3) {
      context.fillText(
        "Align all three rhythms. Press E for three timed coordination hits.",
        480,
        164,
      );
      context.fillText(
        "Avoid both moving obstacles to unlock interconnected mechanisms.",
        480,
        186,
      );
    } else if (gameState.level === 4) {
      context.fillText(
        "Align the rhythms through three sequential stages.",
        480,
        164,
      );
      context.fillText(
        "Use moving platforms and timed barriers to reach the complex mechanism.",
        480,
        186,
      );
    } else {
      context.fillText(
        "Align four rhythms and hit three targets within 0.9 seconds.",
        480,
        164,
      );
      context.fillText(
        "Avoid dynamic hazards to activate the final mechanism.",
        480,
        186,
      );
    }
    context.textAlign = "left";
    context.restore();
  }

  function drawProgressIndicator() {
    const completed = gameState.completedLevels.length;
    context.save();
    context.fillStyle = "rgba(15, 10, 14, 0.82)";
    context.fillRect(704, 96, 220, 32);
    context.strokeStyle = "#806044";
    context.strokeRect(704, 96, 220, 32);
    context.fillStyle = "#ead6b1";
    context.font = "13px system-ui";
    context.textAlign = "center";
    context.fillText(
      `STAGES: ${completed}/5`,
      814,
      117,
    );
    context.textAlign = "left";
    context.restore();
  }

  function drawCompletionFeedback() {
    if (!gameState.levelComplete || !gameState.winState) return;
    context.save();
    context.fillStyle = "rgba(15, 10, 14, 0.88)";
    context.strokeStyle = "#67e8f9";
    context.lineWidth = 3;
    context.fillRect(285, 198, 390, 192);
    context.strokeRect(285, 198, 390, 192);
    context.fillStyle = "#67e8f9";
    context.font = "bold 28px system-ui";
    context.textAlign = "center";
    context.fillText(
      gameState.level === 1
        ? "LEVEL 1 COMPLETE"
        : gameState.level === 2
          ? "LEVEL 2 COMPLETE"
          : gameState.level === 3
            ? "LEVEL 3 COMPLETE"
            : gameState.level === 4
              ? "LEVEL 4 COMPLETE"
              : "LEVEL 5 COMPLETE",
      480,
      242,
    );
    context.fillStyle = "#ead6b1";
    context.font = "16px system-ui";
    context.fillText("Both pendulums synchronized", 480, 272);
    context.fillText("Mechanism activated successfully", 480, 298);
    context.fillText(
      `Final score: ${gameState.score} | Accuracy: ${Math.round(gameState.timingAccuracy)}%`,
      480,
      344,
    );
    context.fillText(
      gameState.level === 5
        ? "All mechanisms synchronized"
        : "Press Enter for the next level",
      480,
      368,
    );
    context.fillText(
      gameState.level === 1
        ? "Press N for Level 2"
        : gameState.level === 2
          ? "Press M for Level 3"
          : gameState.level === 3
            ? "Press X for Level 4"
            : gameState.level === 4
              ? "Press V for Level 5"
              : "Press R to restart",
      480,
      392,
    );
    context.textAlign = "left";
    context.restore();
  }

  function drawLoseState() {
    if (!gameState.loseState) return;
    context.save();
    context.fillStyle = "rgba(15, 10, 14, 0.9)";
    context.strokeStyle = "#ef7d6d";
    context.lineWidth = 3;
    context.fillRect(285, 198, 390, 176);
    context.strokeRect(285, 198, 390, 176);
    context.fillStyle = "#ef7d6d";
    context.font = "bold 28px system-ui";
    context.textAlign = "center";
    context.fillText("TIME EXPIRED", 480, 242);
    context.fillStyle = "#ead6b1";
    context.font = "16px system-ui";
    context.fillText(`Level ${gameState.level} failed`, 480, 272);
    context.fillText(`Score: ${gameState.score}`, 480, 298);
    context.fillText(
      gameState.failureReason || "Objective incomplete",
      480,
      322,
    );
    context.fillText("Press R to retry", 480, 346);
    context.textAlign = "left";
    context.restore();
  }

  function getPendulumBobBounds() {
    const centerX =
      scene.pivot.x + Math.sin(scene.pendulumAngle) * scene.pendulumLength;
    const centerY =
      scene.pivot.y + Math.cos(scene.pendulumAngle) * scene.pendulumLength;
    const radius = SPRITE_DIMENSIONS.pendulumBob.width / 2;
    return {
      centerX,
      centerY,
      radius,
      x: centerX - radius,
      y: centerY - radius,
      width: SPRITE_DIMENSIONS.pendulumBob.width,
      height: SPRITE_DIMENSIONS.pendulumBob.height,
    };
  }

  function circlesIntersectRect(circle, rectangle) {
    const nearestX = Math.max(rectangle.x, Math.min(circle.centerX, rectangle.x + rectangle.width));
    const nearestY = Math.max(rectangle.y, Math.min(circle.centerY, rectangle.y + rectangle.height));
    const dx = circle.centerX - nearestX;
    const dy = circle.centerY - nearestY;
    return dx * dx + dy * dy <= circle.radius * circle.radius;
  }

  function getSpriteBounds(sprite, dimensions) {
    return {
      x: sprite.x - dimensions.width / 2,
      y: sprite.y - dimensions.height / 2,
      width: dimensions.width,
      height: dimensions.height,
    };
  }

  function drawInteractiveObjects() {
    const leverColor = gameState.leverActive ? "#6ee7b7" : "#d6a46b";
    context.strokeStyle = "#806044";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(scene.lever.x, scene.lever.y);
    context.lineTo(scene.lever.x, scene.lever.y - 34);
    context.stroke();
    context.strokeStyle = leverColor;
    context.lineWidth = 8;
    context.beginPath();
    context.moveTo(scene.lever.x, scene.lever.y - 34);
    context.lineTo(scene.lever.x + (gameState.leverActive ? 26 : -26), scene.lever.y - 48);
    context.stroke();
    context.fillStyle = "#33282b";
    context.beginPath();
    context.arc(scene.lever.x, scene.lever.y - 34, 7, 0, Math.PI * 2);
    context.fill();

    const portalGlow = context.createRadialGradient(
      scene.portal.x,
      scene.portal.y - 40,
      4,
      scene.portal.x,
      scene.portal.y - 40,
      42,
    );
    portalGlow.addColorStop(0, gameState.leverActive ? "#67e8f9" : "#5b3d43");
    portalGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = portalGlow;
    context.fillRect(scene.portal.x - 45, scene.portal.y - 85, 90, 90);
    context.strokeStyle = gameState.leverActive ? "#67e8f9" : "#8d6b5d";
    context.lineWidth = 4;
    context.beginPath();
    context.arc(scene.portal.x, scene.portal.y - 40, 34, Math.PI, 0);
    context.lineTo(scene.portal.x + 34, scene.portal.y);
    context.lineTo(scene.portal.x - 34, scene.portal.y);
    context.closePath();
    context.stroke();
  }

  function drawMechanicalTarget() {
    const target = scene.target;
    const pulse = 0.5 + Math.sin(scene.targetPulse) * 0.5;
    context.save();
    context.translate(target.x, target.y);

    context.fillStyle = gameState.targetActivated
      ? "rgba(103, 232, 249, 0.18)"
      : "rgba(214, 164, 107, 0.12)";
    context.strokeStyle = gameState.targetActivated ? "#67e8f9" : "#d6a46b";
    context.lineWidth = gameState.targetActivated ? 4 : 2;
    context.beginPath();
    context.arc(0, -42, 34 + pulse * 5, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    context.strokeStyle = "#806044";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(-38, 0);
    context.lineTo(-38, -scene.gateOffset);
    context.moveTo(38, 0);
    context.lineTo(38, -scene.gateOffset);
    context.stroke();

    context.fillStyle = gameState.targetActivated ? "#67e8f9" : "#d6a46b";
    context.font = "12px system-ui";
    context.textAlign = "center";
    context.fillText(
      gameState.targetActivated ? "TARGET ACTIVE" : "SYNC TARGET",
      0,
      18,
    );
    context.textAlign = "left";
    context.restore();
  }

  function updateHud() {
    const minutes = Math.floor(gameState.countdown / 60);
    const seconds = Math.floor(gameState.countdown % 60);
    const progress = gameState.mechanismProgress;

    hudElements.level.textContent = String(gameState.level);
    hudElements.score.textContent = String(gameState.score).padStart(4, "0");
    hudElements.timer.textContent =
      `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    hudElements.progress.textContent = `${progress}%`;
    hudElements.progressBar.style.width = `${progress}%`;
    hudElements.progressTrack.setAttribute("aria-valuenow", String(progress));
  }

  function updateInteractionPrompt() {
    if (!gameState.activeObject) return;
    const label =
      gameState.activeObject === "lever"
        ? "E - operate mechanism"
        : "Ancient synchronization gate";
    context.fillStyle = "#f5e3c1";
    context.font = "16px system-ui";
    context.fillText(label, SCREEN.width / 2 - 90, 498);

    if (gameState.synchronized) {
      context.fillStyle = "#67e8f9";
      context.fillText("ALIGNMENT LOCKED", SCREEN.width / 2 - 76, 474);
    }
  }

  function drawControlFeedback() {
    if (!gameState.feedback) return;
    context.fillStyle = "rgba(15, 10, 14, 0.88)";
    context.strokeStyle = "#d6a46b";
    context.lineWidth = 2;
    context.fillRect(SCREEN.width / 2 - 150, 452, 300, 34);
    context.strokeRect(SCREEN.width / 2 - 150, 452, 300, 34);
    context.fillStyle = "#f5e3c1";
    context.font = "15px system-ui";
    context.textAlign = "center";
    context.fillText(gameState.feedback, SCREEN.width / 2, 474);
    context.textAlign = "left";
  }

  function showFeedback(message) {
    gameState.feedback = message;
    gameState.feedbackUntil = gameState.elapsedTime + 1.25;
  }

  function awardActivation(points) {
    gameState.activationPoints += points;
    gameState.cumulativeScore += points;
  }

  function setKeyState(code, pressed) {
    if (code === "ArrowLeft" || code === "KeyA") {
      gameState.input.left = pressed;
    } else if (code === "ArrowRight" || code === "KeyD") {
      gameState.input.right = pressed;
    } else if (code === "KeyW") {
      gameState.input.faster = pressed;
    } else if (code === "KeyS") {
      gameState.input.slower = pressed;
    }
  }

  function resetGame() {
    gameState.elapsedTime = 0;
    gameState.countdown = LEVEL_DURATIONS[1];
    gameState.level = 1;
    gameState.score = 0;
    gameState.mechanismProgress = 0;
    gameState.paused = false;
    gameState.resetCount += 1;
    gameState.collisionActive = false;
    gameState.leverActive = false;
    gameState.activeObject = null;
    gameState.input.left = false;
    gameState.input.right = false;
    gameState.input.faster = false;
    gameState.input.slower = false;
    gameState.timingAdjustment = 1;
    gameState.feedback = "";
    gameState.feedbackUntil = 0;
    gameState.synchronized = false;
    gameState.synchronizationAttempts = 0;
    gameState.unsuccessfulAttempts = 0;
    gameState.timingWindowActive = false;
    gameState.timingWindowStart = 0;
    gameState.timingWindowDuration = 0;
    gameState.timingInterval = 0;
    gameState.lastTimingWindowDuration = 0;
    gameState.timingAccuracy = 0;
    gameState.timingHits = 0;
    gameState.timingMisses = 0;
    gameState.timingPoints = 0;
    gameState.timingQuality = 0;
    gameState.cumulativeScore = 0;
    gameState.synchronizationPoints = 0;
    gameState.accuracyBonus = 0;
    gameState.activationPoints = 0;
    gameState.loseState = false;
    gameState.completedLevels = [];
    gameState.collisionPenalty = 0;
    gameState.mechanismActive = false;
    gameState.mechanismAnimation = 0;
    gameState.pathwayUnlocked = false;
    gameState.targetActivated = false;
    gameState.hazardContact = null;
    gameState.collisionCooldown = 0;
    gameState.collisionCount = 0;
    gameState.lastPivotX = 480;
    gameState.levelComplete = false;
    gameState.levelStep = 1;
    gameState.dualTargetIndex = 0;
    gameState.dualTargetTimer = 0;
    gameState.dualTargetHits = 0;
    gameState.movingHazardDirection = 1;
    gameState.coordinationHits = 0;
    gameState.coordinationWindowEnd = 0;
    gameState.thirdPendulumAlignment = false;
    gameState.sequenceStage = 1;
    gameState.timedBarrierOpen = false;
    gameState.synchronizationTolerance = 0.12;
    gameState.sequenceStage = 1;
    gameState.timedBarrierOpen = false;
    gameState.finalTargetHits = 0;
    gameState.finalWindowEnd = 0;
    gameState.fourthPendulumAlignment = false;
    gameState.activationPoints = 0;
    scene.pivot.x = SCREEN.width / 2;
    scene.gateOffset = 0;
    scene.pendulumAngle = -0.35;
    scene.pendulumAngularVelocity = 0.65;
    scene.referencePendulum.angle = 0.35;
    scene.referencePendulum.angularVelocity = -0.65;
    scene.movingHazard.x = 480;
    scene.movingHazardTwo.x = 720;
    scene.rotatingPlatformAngle = 0;
    scene.fourthPendulum.angle = 0.22;
    scene.fourthPendulum.angularVelocity = -1.05;
    updateHud();
  }

  function startLevelTwo() {
    if (
      gameState.level !== 1 ||
      !gameState.completedLevels.includes(1)
    ) return;
    gameState.level = 2;
    gameState.winState = false;
    gameState.loseState = false;
    gameState.levelStartScore = gameState.cumulativeScore;
    gameState.levelComplete = false;
    gameState.levelStep = 1;
    gameState.mechanismProgress = 0;
    gameState.mechanismActive = false;
    gameState.pathwayUnlocked = false;
    gameState.targetActivated = false;
    gameState.leverActive = false;
    gameState.paused = false;
    gameState.countdown = LEVEL_DURATIONS[2];
    gameState.loseState = false;
    gameState.synchronizationTolerance = 0.07;
    gameState.dualTargetIndex = 0;
    gameState.dualTargetTimer = 0;
    gameState.dualTargetHits = 0;
    scene.pivot.x = 480;
    scene.pendulumAngle = -0.35;
    scene.pendulumAngularVelocity = 0.65;
    scene.referencePendulum.angle = 0.35;
    scene.referencePendulum.angularVelocity = -0.98;
    scene.movingHazard.x = 480;
    gameState.movingHazardDirection = 1;
    showFeedback("Level 2 - dual precision targets");
    updateHud();
  }

  function startLevelThree() {
    if (
      gameState.level !== 2 ||
      !gameState.completedLevels.includes(2)
    ) return;
    gameState.level = 3;
    gameState.winState = false;
    gameState.loseState = false;
    gameState.levelStartScore = gameState.cumulativeScore;
    gameState.levelComplete = false;
    gameState.levelStep = 1;
    gameState.mechanismProgress = 0;
    gameState.mechanismActive = false;
    gameState.pathwayUnlocked = false;
    gameState.targetActivated = false;
    gameState.leverActive = false;
    gameState.paused = false;
    gameState.countdown = LEVEL_DURATIONS[3];
    gameState.loseState = false;
    gameState.synchronizationTolerance = 0.05;
    gameState.coordinationHits = 0;
    gameState.coordinationWindowEnd = 0;
    gameState.thirdPendulumAlignment = false;
    scene.pivot.x = 480;
    scene.pendulumAngle = -0.35;
    scene.pendulumAngularVelocity = 0.65;
    scene.referencePendulum.angle = 0.35;
    scene.referencePendulum.angularVelocity = -1.18;
    scene.thirdPendulum.angle = -0.26;
    scene.thirdPendulum.angularVelocity = 0.82;
    scene.movingHazard.x = 480;
    scene.movingHazardTwo.x = 720;
    showFeedback("Level 3 - three-rhythm coordination");
    updateHud();
  }

  function startLevelFour() {
    if (
      gameState.level !== 3 ||
      !gameState.completedLevels.includes(3)
    ) return;
    gameState.level = 4;
    gameState.winState = false;
    gameState.loseState = false;
    gameState.levelStartScore = gameState.cumulativeScore;
    gameState.levelComplete = false;
    gameState.levelStep = 1;
    gameState.sequenceStage = 1;
    gameState.mechanismProgress = 0;
    gameState.mechanismActive = false;
    gameState.pathwayUnlocked = false;
    gameState.targetActivated = false;
    gameState.leverActive = false;
    gameState.paused = false;
    gameState.countdown = LEVEL_DURATIONS[4];
    gameState.loseState = false;
    gameState.synchronizationTolerance = 0.04;
    gameState.timedBarrierOpen = false;
    scene.pivot.x = 480;
    scene.pendulumAngle = -0.35;
    scene.pendulumAngularVelocity = 0.65;
    scene.referencePendulum.angle = 0.35;
    scene.referencePendulum.angularVelocity = -1.35;
    scene.thirdPendulum.angle = -0.26;
    scene.thirdPendulum.angularVelocity = 1.05;
    scene.movingHazard.x = 480;
    scene.movingHazardTwo.x = 720;
    scene.rotatingPlatformAngle = 0;
    showFeedback("Level 4 - sequential complex mechanisms");
    updateHud();
  }

  function startLevelFive() {
    if (
      gameState.level !== 4 ||
      !gameState.completedLevels.includes(4)
    ) return;
    gameState.level = 5;
    gameState.winState = false;
    gameState.loseState = false;
    gameState.levelStartScore = gameState.cumulativeScore;
    gameState.levelComplete = false;
    gameState.levelStep = 1;
    gameState.mechanismProgress = 0;
    gameState.mechanismActive = false;
    gameState.pathwayUnlocked = false;
    gameState.targetActivated = false;
    gameState.leverActive = false;
    gameState.paused = false;
    gameState.countdown = LEVEL_DURATIONS[5];
    gameState.loseState = false;
    gameState.synchronizationTolerance = 0.035;
    gameState.finalTargetHits = 0;
    gameState.finalWindowEnd = 0;
    gameState.fourthPendulumAlignment = false;
    scene.pivot.x = 480;
    scene.pendulumAngle = -0.35;
    scene.pendulumAngularVelocity = 0.65;
    scene.referencePendulum.angle = 0.35;
    scene.referencePendulum.angularVelocity = -1.5;
    scene.thirdPendulum.angle = -0.26;
    scene.thirdPendulum.angularVelocity = 1.18;
    scene.fourthPendulum.angle = 0.22;
    scene.fourthPendulum.angularVelocity = -1.05;
    scene.movingHazard.x = 430;
    scene.movingHazardTwo.x = 770;
    showFeedback("Level 5 - final simultaneous coordination");
    updateHud();
  }

  function retryCurrentLevel() {
    const level = gameState.level;
    const duration = LEVEL_DURATIONS[level];
    gameState.elapsedTime = 0;
    gameState.countdown = duration;
    gameState.score = gameState.levelStartScore;
    gameState.cumulativeScore = gameState.levelStartScore;
    gameState.mechanismProgress = 0;
    gameState.paused = false;
    gameState.loseState = false;
    gameState.winState = false;
    gameState.levelComplete = false;
    gameState.failureReason = "";
    gameState.leverActive = false;
    gameState.mechanismActive = false;
    gameState.pathwayUnlocked = false;
    gameState.targetActivated = false;
    gameState.mechanismAnimation = 0;
    gameState.timingPoints = 0;
    gameState.synchronizationPoints = 0;
    gameState.accuracyBonus = 0;
    gameState.activationPoints = 0;
    gameState.collisionPenalty = 0;
    gameState.timingAccuracy = 0;
    gameState.timingQuality = 0;
    gameState.synchronized = false;
    gameState.collisionActive = false;
    gameState.collisionCooldown = 0;
    gameState.finalTargetHits = 0;
    gameState.dualTargetHits = 0;
    gameState.coordinationHits = 0;
    gameState.sequenceStage = 1;
    gameState.timedBarrierOpen = false;
    gameState.thirdPendulumAlignment = false;
    gameState.fourthPendulumAlignment = false;
    gameState.timingWindowActive = false;
    gameState.trail = [];
    gameState.effects = [];
    gameState.victoryParticles = [];
    gameState.completedLevels = gameState.completedLevels.filter(
      (completedLevel) => completedLevel !== level,
    );
    scene.pivot.x = 480;
    scene.gateOffset = 0;
    scene.pendulumAngle = -0.35;
    scene.pendulumAngularVelocity = 0.65;
    scene.referencePendulum.angle = 0.35;
    scene.referencePendulum.angularVelocity =
      level === 1 ? -0.65 : level === 2 ? -0.98 : level === 3 ? -1.18 : level === 4 ? -1.35 : -1.5;
    scene.thirdPendulum.angle = -0.26;
    scene.thirdPendulum.angularVelocity = level === 4 ? 1.05 : 0.82;
    scene.fourthPendulum.angle = 0.22;
    scene.fourthPendulum.angularVelocity = -1.05;
    scene.movingHazard.x = level === 5 ? 430 : 480;
    scene.movingHazardTwo.x = level === 5 ? 770 : 720;
    scene.rotatingPlatformAngle = 0;
    showFeedback(`Level ${level} restored`);
    updateHud();
  }

  function advanceToNextLevel() {
    if (!gameState.winState) return;
    if (gameState.level === 1) startLevelTwo();
    else if (gameState.level === 2) startLevelThree();
    else if (gameState.level === 3) startLevelFour();
    else if (gameState.level === 4) startLevelFive();
    else showFeedback("All five levels complete!");
  }

  function configureKeyboardControls() {
    window.addEventListener("keydown", (event) => {
      if (CONTROL_KEYS.includes(event.code)) {
        event.preventDefault();
      }

      setKeyState(event.code, true);
      if (event.code === "Enter" && !event.repeat) {
        advanceToNextLevel();
      } else if (event.code === "KeyP" && !event.repeat) {
        if (gameState.countdown === 0 || gameState.loseState) {
          showFeedback("Restart to begin a new attempt");
          return;
        }
        gameState.paused = !gameState.paused;
        showFeedback(gameState.paused ? "Paused" : "Resumed");
      } else if (event.code === "KeyR" && !event.repeat) {
        retryCurrentLevel();
      } else if (event.code === "KeyN" && !event.repeat) {
        startLevelTwo();
      } else if (event.code === "KeyM" && !event.repeat) {
        startLevelThree();
      } else if (event.code === "KeyX" && !event.repeat) {
        startLevelFour();
      } else if (event.code === "KeyV" && !event.repeat) {
        startLevelFive();
      } else if (event.code === "KeyQ" && !event.repeat) {
        if (gameState.paused) {
          showFeedback("Resume before reversing swing");
        } else {
          scene.pendulumAngularVelocity *= -1;
          showFeedback("Swing direction reversed");
        }
      } else if (event.code === "KeyE" && !event.repeat) {
        if (gameState.paused) {
          showFeedback("Resume before using mechanisms");
        } else if (gameState.activeObject === "lever") {
          gameState.synchronizationAttempts += 1;
          if (gameState.synchronized) {
            if (gameState.level === 5) {
              gameState.finalTargetHits += 1;
              gameState.finalWindowEnd = gameState.elapsedTime + 0.9;
              if (gameState.finalTargetHits >= 3) {
                gameState.leverActive = true;
                gameState.mechanismActive = true;
                gameState.targetActivated = true;
                gameState.pathwayUnlocked = true;
                playSound("activate");
                awardActivation(750);
                gameState.levelStep = 2;
                finishTimingWindow(true);
                showFeedback("Final mechanism activated");
              } else {
                showFeedback(
                  `Final target ${gameState.finalTargetHits}/3 synchronized`,
                );
              }
            } else if (gameState.level === 4) {
              gameState.sequenceStage += 1;
              gameState.coordinationHits += 1;
              if (gameState.sequenceStage > 3) {
                gameState.leverActive = true;
                gameState.mechanismActive = true;
                gameState.targetActivated = true;
                gameState.pathwayUnlocked = true;
                playSound("activate");
                awardActivation(600);
                gameState.levelStep = 2;
                finishTimingWindow(true);
                showFeedback("Complex mechanism activated");
              } else {
                gameState.coordinationWindowEnd =
                  gameState.elapsedTime + 1.1;
                showFeedback(
                  `Stage ${gameState.sequenceStage - 1}/3 synchronized`,
                );
              }
            } else if (gameState.level === 3) {
              gameState.coordinationHits += 1;
              gameState.coordinationWindowEnd =
                gameState.elapsedTime + 1.25;
              if (gameState.coordinationHits >= 3) {
                gameState.leverActive = true;
                gameState.mechanismActive = true;
                gameState.targetActivated = true;
                gameState.pathwayUnlocked = true;
                playSound("activate");
                awardActivation(450);
                gameState.levelStep = 2;
                finishTimingWindow(true);
                showFeedback("Interconnected mechanisms unlocked");
              } else {
                showFeedback(
                  `Coordination ${gameState.coordinationHits}/3 locked`,
                );
              }
            } else if (gameState.level === 2) {
              gameState.dualTargetHits += 1;
              gameState.dualTargetIndex =
                gameState.dualTargetHits % 2;
              if (gameState.dualTargetHits >= 2) {
                gameState.leverActive = true;
                gameState.mechanismActive = true;
                gameState.targetActivated = true;
                gameState.pathwayUnlocked = true;
                playSound("activate");
                awardActivation(300);
                gameState.levelStep = 2;
                finishTimingWindow(true);
                showFeedback("Advanced mechanism unlocked");
              } else {
                gameState.dualTargetTimer = gameState.elapsedTime + 1.8;
                showFeedback("Target 1 locked - hit target 2");
              }
            } else {
              gameState.leverActive = true;
              gameState.mechanismActive = true;
              gameState.targetActivated = true;
              gameState.pathwayUnlocked = true;
              playSound("activate");
              awardActivation(150);
              gameState.levelStep = 2;
              finishTimingWindow(true);
              showFeedback("Mechanism activated - pathway unlocked");
            }
          } else {
            gameState.unsuccessfulAttempts += 1;
            gameState.leverActive = false;
            gameState.mechanismActive = false;
            gameState.targetActivated = false;
            gameState.pathwayUnlocked = false;
            gameState.mechanismAnimation = 0;
            scene.gateOffset = 0;
            resetPendulumTiming();
            showFeedback("Timing missed - attempt reset");
          }
        } else {
          showFeedback("Move closer to the lever");
        }
      }
    });

    window.addEventListener("keyup", (event) => {
      setKeyState(event.code, false);
    });

    window.addEventListener("blur", () => {
      gameState.input.left = false;
      gameState.input.right = false;
      gameState.input.faster = false;
      gameState.input.slower = false;
    });

    hudElements.restart.addEventListener("click", retryCurrentLevel);
    hudElements.sound.addEventListener("click", toggleSound);
  }

  function initialize() {
    canvas.width = SCREEN.width;
    canvas.height = SCREEN.height;
    context.imageSmoothingEnabled = true;
    configureKeyboardControls();
    startBackgroundMusic();
    updateHud();
    createGameEngine().start();
  }

  initialize();
})();