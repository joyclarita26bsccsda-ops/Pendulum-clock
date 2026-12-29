(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const context = canvas.getContext("2d");

  const SCREEN = Object.freeze({ width: 960, height: 540 });
  const CONTROL_KEYS = Object.freeze([
    "ArrowLeft",
    "ArrowRight",
    "KeyA",
    "KeyD",
    "KeyP",
    "KeyR",
  ]);

  const gameState = {
    paused: false,
    elapsedTime: 0,
    resetCount: 0,
    input: {
      left: false,
      right: false,
    },
  };

  const scene = {
    background: "#020617",
    pivot: { x: SCREEN.width / 2, y: 120 },
    pendulumLength: 250,
  };

  function createGameEngine() {
    let lastFrameTime = performance.now();

    function frame(now) {
      const deltaTime = Math.min((now - lastFrameTime) / 1000, 0.1);
      lastFrameTime = now;

      if (!gameState.paused) {
        gameState.elapsedTime += deltaTime;
        update(deltaTime);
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
    if (direction !== 0) {
      scene.pivot.x = Math.max(
        100,
        Math.min(SCREEN.width - 100, scene.pivot.x + direction * 180 * deltaTime),
      );
    }
  }

  function render() {
    context.clearRect(0, 0, SCREEN.width, SCREEN.height);
    context.fillStyle = scene.background;
    context.fillRect(0, 0, SCREEN.width, SCREEN.height);

    context.strokeStyle = "#334155";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(80, 420);
    context.lineTo(SCREEN.width - 80, 420);
    context.stroke();

    context.fillStyle = "#94a3b8";
    context.beginPath();
    context.arc(scene.pivot.x, scene.pivot.y, 10, 0, Math.PI * 2);
    context.fill();

    context.strokeStyle = "#38bdf8";
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(scene.pivot.x, scene.pivot.y);
    context.lineTo(scene.pivot.x, scene.pivot.y + scene.pendulumLength);
    context.stroke();

    context.fillStyle = "#f8fafc";
    context.beginPath();
    context.arc(
      scene.pivot.x,
      scene.pivot.y + scene.pendulumLength,
      18,
      0,
      Math.PI * 2,
    );
    context.fill();

    context.fillStyle = "#cbd5e1";
    context.font = "16px system-ui";
    context.fillText(
      `Time: ${gameState.elapsedTime.toFixed(1)}s`,
      24,
      30,
    );
    context.fillText(`Resets: ${gameState.resetCount}`, 24, 56);
    context.fillText(gameState.paused ? "PAUSED" : "RUNNING", 24, 82);
  }

  function setKeyState(code, pressed) {
    if (code === "ArrowLeft" || code === "KeyA") {
      gameState.input.left = pressed;
    } else if (code === "ArrowRight" || code === "KeyD") {
      gameState.input.right = pressed;
    }
  }

  function resetGame() {
    gameState.elapsedTime = 0;
    gameState.paused = false;
    gameState.resetCount += 1;
    gameState.input.left = false;
    gameState.input.right = false;
    scene.pivot.x = SCREEN.width / 2;
  }

  function configureKeyboardControls() {
    window.addEventListener("keydown", (event) => {
      if (CONTROL_KEYS.includes(event.code)) {
        event.preventDefault();
      }

      setKeyState(event.code, true);
      if (event.code === "KeyP" && !event.repeat) {
        gameState.paused = !gameState.paused;
      } else if (event.code === "KeyR" && !event.repeat) {
        resetGame();
      }
    });

    window.addEventListener("keyup", (event) => {
      setKeyState(event.code, false);
    });

    window.addEventListener("blur", () => {
      gameState.input.left = false;
      gameState.input.right = false;
    });
  }

  function initialize() {
    canvas.width = SCREEN.width;
    canvas.height = SCREEN.height;
    context.imageSmoothingEnabled = true;
    configureKeyboardControls();
    createGameEngine().start();
  }

  initialize();
})();