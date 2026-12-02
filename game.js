/* =========================================================
   《月夜拾星・墨影行》 — Moonlit Lantern & Firefly Arcade Game
   Responsive HiDPI Canvas + Multi-Touch Mobile & Desktop Controls
   ========================================================= */

(function () {
  const LOGICAL_H = 460;
  const WATER_Y = 398;
  const BEST_SCORE_KEY = "tsukiyo_game_best_v1";

  class PentatonicAudio {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.scale = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66, 1318.51]; // D5 pentatonic
    }

    ensure() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone(freq, duration = 0.18, type = "sine", volume = 0.08, slideTo = null) {
      const ctx = this.ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playCatch(combo) {
      const note = this.scale[Math.min(combo, this.scale.length - 1)];
      this.playTone(note, 0.22, "sine", 0.075);
      this.playTone(note * 1.5, 0.16, "triangle", 0.03);
    }

    playSakura() {
      this.playTone(880, 0.18, "sine", 0.07);
      setTimeout(() => this.playTone(1174.66, 0.24, "sine", 0.075), 65);
    }

    playMoonPearl() {
      [587.33, 880, 1174.66, 1567.98].forEach((f, idx) => {
        setTimeout(() => this.playTone(f, 0.28, "triangle", 0.065), idx * 55);
      });
    }

    playDash() {
      this.playTone(320, 0.18, "triangle", 0.07, 740);
    }

    playShatter() {
      this.playTone(680, 0.14, "sine", 0.08, 1280);
    }

    playHit() {
      this.playTone(180, 0.28, "sawtooth", 0.075, 72);
    }
  }

  function vibrate(ms) {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch {}
    }
  }

  class TsukiyoGame {
    constructor(onBestScoreChange) {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");
      this.onBestScoreChange = onBestScoreChange;
      this.audio = new PentatonicAudio();

      // Dynamic logical width matched to canvas aspect ratio (prevents mobile stretching!)
      this.logicalW = 840;
      this.logicalH = LOGICAL_H;

      // DOM HUD & Controls
      this.hudScore = document.getElementById("hud-score");
      this.hudCombo = document.getElementById("hud-combo");
      this.hudLives = document.getElementById("hud-lives");
      this.hudDashFill = document.getElementById("hud-dash-fill");
      this.hudBest = document.getElementById("hud-best");

      this.overlay = document.getElementById("game-overlay");
      this.cardStart = document.getElementById("overlay-start");
      this.cardPause = document.getElementById("overlay-pause");
      this.cardOver = document.getElementById("overlay-gameover");

      this.finalRank = document.getElementById("final-rank");
      this.finalScore = document.getElementById("final-score");
      this.finalCombo = document.getElementById("final-combo");
      this.finalBest = document.getElementById("final-best");
      this.finalComment = document.getElementById("final-comment");

      this.btnStart = document.getElementById("start-game-btn");
      this.btnResume = document.getElementById("resume-game-btn");
      this.btnPlayAgain = document.getElementById("play-again-btn");
      this.btnPause = document.getElementById("game-pause-btn");
      this.btnRestart = document.getElementById("game-restart-btn");
      this.btnSfx = document.getElementById("game-sfx-btn");

      // Dedicated Touch Control Pad DOM
      this.touchDpad = document.getElementById("touch-dpad");
      this.touchLeftBtn = document.getElementById("touch-left-btn");
      this.touchRightBtn = document.getElementById("touch-right-btn");
      this.touchDashBtn = document.getElementById("touch-dash-btn");
      this.touchDashLabel = document.getElementById("touch-dash-label");

      // Persistent best score
      this.bestScore = Number(localStorage.getItem(BEST_SCORE_KEY) || 0);
      this.hudBest.textContent = String(this.bestScore);
      if (this.onBestScoreChange) this.onBestScoreChange(this.bestScore);

      // Game State
      this.state = "idle"; // idle | running | paused | gameover
      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.lives = 3;
      this.elapsed = 0;
      this.shakeTime = 0;
      this.magnetTimer = 0;

      // Player Lantern Boat
      this.player = {
        x: this.logicalW / 2,
        y: WATER_Y - 12,
        vx: 0,
        radius: 28,
        dashTimer: 0,
        dashCooldown: 0,
        dashMaxCooldown: 3.0,
        invulnTimer: 0
      };

      // Input state (keyboard, virtual D-pad, mouse hover, relative touch drag)
      this.keys = { left: false, right: false };
      this.touchDir = 0; // -1 | 0 | 1 from virtual D-pad
      this.dpadPointerId = null;
      this.mouseX = null;

      // Relative canvas touch drag state (thumb never blocks the boat!)
      this.dragState = {
        active: false,
        pointerId: null,
        startClientX: 0,
        startPlayerX: 0,
        targetX: null
      };

      // Entities
      this.items = [];
      this.particles = [];
      this.popups = [];
      this.ripples = [];
      this.spawnTimer = 0;
      this.inkSpawnTimer = 0;
      this.moonSpawnTimer = 11;
      this.shootingStars = [];
      this.bgStars = [];

      this.setupCanvasDPR();
      this.initBgStars();
      this.player.x = this.logicalW / 2;

      this.bindEvents();
      this.updateHUD();
      this.lastFrame = performance.now();
      this.render(0);
      requestAnimationFrame((t) => this.loop(t));
    }

    initBgStars() {
      this.bgStars = Array.from({ length: 64 }, () => ({
        x: Math.random() * this.logicalW,
        y: Math.random() * (WATER_Y - 40),
        r: Math.random() * 1.6 + 0.5,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 1.6 + 0.8
      }));
    }

    setupCanvasDPR() {
      const rect = this.canvas.getBoundingClientRect();
      const prevW = this.logicalW || 840;
      if (rect.width > 0 && rect.height > 0) {
        const aspect = rect.width / rect.height;
        this.logicalW = Math.max(440, Math.min(920, Math.round(LOGICAL_H * aspect)));
      } else {
        this.logicalW = 840;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.logicalW * dpr);
      this.canvas.height = Math.round(this.logicalH * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Keep player proportionally positioned if orientation/width changed
      if (this.player && prevW > 0) {
        this.player.x = Math.max(38, Math.min(this.logicalW - 38, (this.player.x / prevW) * this.logicalW));
      }
      if (this.bgStars.length > 0 && Math.abs(prevW - this.logicalW) > 30) {
        this.initBgStars();
      }
    }

    setTouchDir(dir) {
      this.touchDir = dir;
      if (this.touchLeftBtn) this.touchLeftBtn.classList.toggle("pressed", dir === -1);
      if (this.touchRightBtn) this.touchRightBtn.classList.toggle("pressed", dir === 1);
      if (dir !== 0) {
        this.mouseX = null;
        this.dragState.targetX = null;
      }
    }

    bindEvents() {
      window.addEventListener("resize", () => this.setupCanvasDPR());

      // Main buttons
      this.btnStart.addEventListener("click", () => this.startNewGame());
      this.btnPlayAgain.addEventListener("click", () => this.startNewGame());
      this.btnRestart.addEventListener("click", () => this.startNewGame());
      this.btnPause.addEventListener("click", () => this.togglePause());
      this.btnResume.addEventListener("click", () => this.togglePause());

      this.btnSfx.addEventListener("click", () => {
        this.audio.enabled = !this.audio.enabled;
        this.btnSfx.setAttribute("aria-pressed", String(this.audio.enabled));
        this.btnSfx.textContent = this.audio.enabled ? "🔔 遊戲音效：開" : "🔕 遊戲音效：關";
      });

      // Keyboard
      window.addEventListener("keydown", (e) => {
        const tag = document.activeElement?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;

        if (e.code === "ArrowLeft" || e.code === "KeyA") {
          this.keys.left = true;
          this.mouseX = null;
          this.dragState.targetX = null;
        }
        if (e.code === "ArrowRight" || e.code === "KeyD") {
          this.keys.right = true;
          this.mouseX = null;
          this.dragState.targetX = null;
        }
        if ((e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") && this.state === "running") {
          e.preventDefault();
          this.triggerDash();
        }
        if (e.code === "KeyP" && (this.state === "running" || this.state === "paused")) {
          e.preventDefault();
          this.togglePause();
        }
      });

      window.addEventListener("keyup", (e) => {
        if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = false;
        if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = false;
      });

      // ---- Canvas Pointer Controls ----
      // Mouse: smooth follow + click to Dash
      // Touch/Pen: relative 1.25x horizontal drag anywhere on canvas (no accidental Dash, thumb never blocks boat!)
      const mapClientX = (clientX) => {
        const rect = this.canvas.getBoundingClientRect();
        return ((clientX - rect.left) / rect.width) * this.logicalW;
      };

      this.canvas.addEventListener("pointerdown", (e) => {
        if (this.state !== "running") return;

        if (e.pointerType === "mouse") {
          this.mouseX = Math.max(36, Math.min(this.logicalW - 36, mapClientX(e.clientX)));
          this.triggerDash();
          return;
        }

        // Touch / Pen relative drag
        e.preventDefault();
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
        this.mouseX = null;
        this.dragState.active = true;
        this.dragState.pointerId = e.pointerId;
        this.dragState.startClientX = e.clientX;
        this.dragState.startPlayerX = this.player.x;
        this.dragState.targetX = this.player.x;
      });

      this.canvas.addEventListener("pointermove", (e) => {
        if (this.state !== "running") return;

        if (e.pointerType === "mouse") {
          this.mouseX = Math.max(36, Math.min(this.logicalW - 36, mapClientX(e.clientX)));
          return;
        }

        if (this.dragState.active && e.pointerId === this.dragState.pointerId) {
          e.preventDefault();
          const rect = this.canvas.getBoundingClientRect();
          const scale = this.logicalW / Math.max(1, rect.width);
          const deltaLogical = (e.clientX - this.dragState.startClientX) * scale * 1.25;
          this.dragState.targetX = Math.max(
            36,
            Math.min(this.logicalW - 36, this.dragState.startPlayerX + deltaLogical)
          );
        }
      });

      const endCanvasDrag = (e) => {
        if (this.dragState.active && e.pointerId === this.dragState.pointerId) {
          this.dragState.active = false;
          this.dragState.pointerId = null;
          this.dragState.targetX = null;
          try {
            this.canvas.releasePointerCapture(e.pointerId);
          } catch {}
        }
      };

      this.canvas.addEventListener("pointerup", endCanvasDrag);
      this.canvas.addEventListener("pointercancel", endCanvasDrag);

      // ---- Dedicated Virtual Touch D-Pad (supports sliding thumb smoothly between Left & Right!) ----
      if (this.touchDpad) {
        const resolveDpadDir = (clientX) => {
          const rect = this.touchDpad.getBoundingClientRect();
          const midX = rect.left + rect.width / 2;
          return clientX < midX ? -1 : 1;
        };

        this.touchDpad.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          this.dpadPointerId = e.pointerId;
          try {
            this.touchDpad.setPointerCapture(e.pointerId);
          } catch {}
          this.setTouchDir(resolveDpadDir(e.clientX));
        });

        this.touchDpad.addEventListener("pointermove", (e) => {
          if (this.dpadPointerId !== e.pointerId) return;
          e.preventDefault();
          this.setTouchDir(resolveDpadDir(e.clientX));
        });

        const releaseDpad = (e) => {
          if (this.dpadPointerId !== e.pointerId) return;
          this.dpadPointerId = null;
          this.setTouchDir(0);
          try {
            this.touchDpad.releasePointerCapture(e.pointerId);
          } catch {}
        };

        this.touchDpad.addEventListener("pointerup", releaseDpad);
        this.touchDpad.addEventListener("pointercancel", releaseDpad);
      }

      // ---- Dedicated Multi-Touch Dash Button ----
      if (this.touchDashBtn) {
        this.touchDashBtn.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          this.touchDashBtn.classList.add("pressed");
          if (this.state === "running") {
            this.triggerDash();
          } else if (this.state === "idle" || this.state === "gameover") {
            this.startNewGame();
          }
        });
        const releaseDashBtn = () => this.touchDashBtn.classList.remove("pressed");
        this.touchDashBtn.addEventListener("pointerup", releaseDashBtn);
        this.touchDashBtn.addEventListener("pointercancel", releaseDashBtn);
        this.touchDashBtn.addEventListener("pointerleave", releaseDashBtn);
      }

      // Prevent long-press context menu on game area
      this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    }

    startNewGame() {
      this.setupCanvasDPR();
      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.lives = 3;
      this.elapsed = 0;
      this.shakeTime = 0;
      this.magnetTimer = 0;
      this.items = [];
      this.particles = [];
      this.popups = [];
      this.ripples = [];
      this.spawnTimer = 0.2;
      this.inkSpawnTimer = 1.5;
      this.moonSpawnTimer = 11.5;

      this.player.x = this.logicalW / 2;
      this.player.vx = 0;
      this.player.dashTimer = 0;
      this.player.dashCooldown = 0;
      this.player.invulnTimer = 0;
      this.mouseX = null;
      this.dragState.active = false;
      this.dragState.targetX = null;
      this.setTouchDir(0);

      this.state = "running";
      this.overlay.classList.add("hidden");
      this.cardStart.classList.add("hidden");
      this.cardPause.classList.add("hidden");
      this.cardOver.classList.add("hidden");
      this.btnPause.disabled = false;
      this.btnPause.textContent = "暫停";
      this.updateHUD();
      this.audio.playTone(587.33, 0.2, "sine", 0.06);
    }

    togglePause() {
      if (this.state === "running") {
        this.state = "paused";
        this.setTouchDir(0);
        this.dragState.active = false;
        this.overlay.classList.remove("hidden");
        this.cardPause.classList.remove("hidden");
        this.cardStart.classList.add("hidden");
        this.cardOver.classList.add("hidden");
        this.btnPause.textContent = "繼續";
      } else if (this.state === "paused") {
        this.state = "running";
        this.overlay.classList.add("hidden");
        this.cardPause.classList.add("hidden");
        this.btnPause.textContent = "暫停";
        this.lastFrame = performance.now();
      }
    }

    triggerDash() {
      if (this.player.dashCooldown > 0 || this.player.dashTimer > 0) return;
      this.player.dashTimer = 0.54;
      this.player.dashCooldown = this.player.dashMaxCooldown;
      this.audio.playDash();
      vibrate(14);

      this.ripples.push({ x: this.player.x, y: this.player.y, r: 16, maxR: 96, alpha: 0.9, color: "#7dd3fc" });
      this.burstParticles(this.player.x, this.player.y, "#7dd3fc", 16, 170);
      this.addPopup(this.player.x, this.player.y - 34, "月光衝刺！", "#7dd3fc");
    }

    getMultiplier() {
      if (this.combo >= 20) return 5;
      if (this.combo >= 12) return 4;
      if (this.combo >= 6) return 3;
      if (this.combo >= 3) return 2;
      return 1;
    }

    getRankInfo(score) {
      if (score >= 1400) {
        return {
          title: "深夜星語者",
          comment: "「銀河彷彿要以它澄澈的光芒，將整片夜空擁入懷中。」—— 你與星夜合而為一！"
        };
      }
      if (score >= 800) {
        return {
          title: "人間詞客",
          comment: "「今晚的月色真美。」—— 優雅地穿梭在星光與墨雨之間，令人讚嘆！"
        };
      }
      if (score >= 400) {
        return {
          title: "雪國行者",
          comment: "「穿過長長的隧道，便是滿天星光。」—— 節奏掌握得相當俐落！"
        };
      }
      if (score >= 150) {
        return {
          title: "夏目之月",
          comment: "「只要稍稍退後一步，便能看見夜空的餘白。」—— 漸入佳境！"
        };
      }
      return {
        title: "初見微光",
        comment: "「即使身處黑夜，抬頭仍能望見微光。」—— 試著善用月光衝刺震碎墨滴吧！"
      };
    }

    endGame() {
      this.state = "gameover";
      this.setTouchDir(0);
      this.dragState.active = false;
      this.btnPause.disabled = true;

      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
        this.hudBest.textContent = String(this.bestScore);
        if (this.onBestScoreChange) this.onBestScoreChange(this.bestScore);
      }

      const rank = this.getRankInfo(this.score);
      this.finalRank.textContent = rank.title;
      this.finalScore.textContent = String(this.score);
      this.finalCombo.textContent = `${this.maxCombo} 連擊`;
      this.finalBest.textContent = String(this.bestScore);
      this.finalComment.textContent = rank.comment;

      this.overlay.classList.remove("hidden");
      this.cardOver.classList.remove("hidden");
      this.cardStart.classList.add("hidden");
      this.cardPause.classList.add("hidden");
    }

    updateHUD() {
      this.hudScore.textContent = String(this.score);
      const mult = this.getMultiplier();
      const buffText = this.magnetTimer > 0 ? " ×2" : "";
      this.hudCombo.textContent = `x${mult}${buffText} (${this.combo})`;
      this.hudLives.textContent = "♥ ".repeat(Math.max(0, this.lives)).trim() || "—";

      const readyPct = Math.max(0, Math.min(1, 1 - this.player.dashCooldown / this.player.dashMaxCooldown));
      this.hudDashFill.style.width = `${Math.round(readyPct * 100)}%`;

      if (this.touchDashBtn && this.touchDashLabel) {
        const isReady = this.player.dashCooldown <= 0;
        this.touchDashBtn.classList.toggle("ready", isReady);
        this.touchDashBtn.classList.toggle("cooling", !isReady);
        this.touchDashLabel.textContent = isReady
          ? "月光衝刺"
          : `冷卻 ${this.player.dashCooldown.toFixed(1)}s`;
      }
    }

    addPopup(x, y, text, color) {
      this.popups.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
    }

    burstParticles(x, y, color, count = 12, speed = 130) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = speed * (0.45 + Math.random() * 0.7);
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 20,
          r: Math.random() * 3.2 + 1.4,
          color,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8
        });
      }
    }

    spawnCollectible() {
      const difficulty = 1 + Math.min(this.elapsed / 55, 1.35);
      const isSakura = Math.random() < 0.16;
      this.items.push({
        type: isSakura ? "sakura" : "star",
        x: 42 + Math.random() * (this.logicalW - 84),
        y: -20,
        vx: (Math.random() - 0.5) * 32,
        vy: (isSakura ? 160 : 124) * difficulty + Math.random() * 28,
        r: isSakura ? 15 : 13,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 3
      });
    }

    spawnInk() {
      const difficulty = 1 + Math.min(this.elapsed / 48, 1.55);
      this.items.push({
        type: "ink",
        x: 38 + Math.random() * (this.logicalW - 76),
        y: -24,
        vx: (Math.random() - 0.5) * 26,
        vy: (150 + Math.random() * 52) * difficulty,
        r: 15,
        rot: 0,
        rotSpeed: 0
      });
    }

    spawnMoonPearl() {
      this.items.push({
        type: "moon",
        x: 56 + Math.random() * (this.logicalW - 112),
        y: -24,
        vx: 0,
        vy: 110,
        r: 16,
        rot: 0,
        rotSpeed: 1.5
      });
    }

    update(dt) {
      if (Math.random() < dt * 0.35) {
        this.shootingStars.push({
          x: Math.random() * this.logicalW * 0.8 + 100,
          y: Math.random() * 140 + 18,
          vx: -380 - Math.random() * 160,
          vy: 120 + Math.random() * 70,
          life: 0.55
        });
      }
      for (let i = this.shootingStars.length - 1; i >= 0; i--) {
        const s = this.shootingStars[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0) this.shootingStars.splice(i, 1);
      }

      if (this.state !== "running") return;

      this.elapsed += dt;
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
      if (this.player.dashTimer > 0) this.player.dashTimer = Math.max(0, this.player.dashTimer - dt);
      if (this.player.dashCooldown > 0) this.player.dashCooldown = Math.max(0, this.player.dashCooldown - dt);
      if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);

      // Player movement priority: Touch Drag -> Virtual D-Pad / Keyboard -> Mouse Hover
      const dashBoost = this.player.dashTimer > 0 ? 1.6 : 1.0;
      const maxSpeed = 480 * dashBoost;

      if (this.dragState.active && this.dragState.targetX !== null) {
        const diff = this.dragState.targetX - this.player.x;
        this.player.vx = Math.max(-maxSpeed * 1.4, Math.min(maxSpeed * 1.4, diff * 18));
      } else if (this.touchDir !== 0 || this.keys.left || this.keys.right) {
        let dir = this.touchDir;
        if (this.keys.left) dir -= 1;
        if (this.keys.right) dir += 1;
        dir = Math.max(-1, Math.min(1, dir));
        const targetVx = dir * maxSpeed;
        this.player.vx += (targetVx - this.player.vx) * Math.min(1, dt * 16);
      } else if (this.mouseX !== null) {
        const diff = this.mouseX - this.player.x;
        this.player.vx = Math.max(-maxSpeed, Math.min(maxSpeed, diff * 11));
      } else {
        this.player.vx += (0 - this.player.vx) * Math.min(1, dt * 14);
      }

      this.player.x += this.player.vx * dt;
      this.player.x = Math.max(38, Math.min(this.logicalW - 38, this.player.x));

      // Wake ripple
      if (Math.abs(this.player.vx) > 75 && Math.random() < dt * 10) {
        this.ripples.push({
          x: this.player.x,
          y: WATER_Y + 6,
          r: 8,
          maxR: 40,
          alpha: 0.42,
          color: this.player.dashTimer > 0 ? "#7dd3fc" : "#e8c888"
        });
      }

      // Spawners (scaled gently to field width so mobile doesn't get overcrowded)
      const widthFactor = this.logicalW / 840;
      const pace = 1 + Math.min(this.elapsed / 60, 1.2);
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnCollectible();
        this.spawnTimer = Math.max(0.35, (0.76 - Math.random() * 0.16) / (pace * Math.max(0.78, widthFactor)));
      }

      this.inkSpawnTimer -= dt;
      if (this.inkSpawnTimer <= 0) {
        this.spawnInk();
        this.inkSpawnTimer = Math.max(0.62, (1.46 - Math.random() * 0.25) / (pace * Math.max(0.75, widthFactor)));
      }

      this.moonSpawnTimer -= dt;
      if (this.moonSpawnTimer <= 0) {
        this.spawnMoonPearl();
        this.moonSpawnTimer = 14 + Math.random() * 6;
      }

      // Update items & collisions
      for (let i = this.items.length - 1; i >= 0; i--) {
        const it = this.items[i];

        if (this.magnetTimer > 0 && it.type !== "ink") {
          const dx = this.player.x - it.x;
          const dy = this.player.y - it.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < 260) {
            it.vx += (dx / dist) * 920 * dt;
            it.vy += (dy / dist) * 580 * dt;
          }
        }

        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.rot += it.rotSpeed * dt;

        if (it.x < 24) {
          it.x = 24;
          it.vx = Math.abs(it.vx);
        } else if (it.x > this.logicalW - 24) {
          it.x = this.logicalW - 24;
          it.vx = -Math.abs(it.vx);
        }

        // Generous pickup hitbox for stars/moon; fair tight hitbox for ink drops
        const dist = Math.hypot(it.x - this.player.x, it.y - this.player.y);
        const bonusPad = it.type === "ink"
          ? (this.player.dashTimer > 0 ? 14 : -2)
          : (this.player.dashTimer > 0 ? 14 : 9);
        const hitDist = this.player.radius + it.r + bonusPad;

        if (dist < hitDist) {
          if (it.type === "star" || it.type === "sakura") {
            this.combo += 1;
            if (this.combo > this.maxCombo) this.maxCombo = this.combo;
            const base = it.type === "sakura" ? 30 : 10;
            const mult = this.getMultiplier() * (this.magnetTimer > 0 ? 2 : 1);
            const pts = base * mult;
            this.score += pts;

            if (it.type === "sakura") {
              this.audio.playSakura();
              this.burstParticles(it.x, it.y, "#f4a9b8", 16, 150);
              this.addPopup(it.x, it.y - 12, `❀ +${pts}`, "#f9a8d4");
            } else {
              this.audio.playCatch(this.combo);
              this.burstParticles(it.x, it.y, "#fde68a", 10, 120);
              this.addPopup(it.x, it.y - 10, `+${pts}`, "#fde68a");
            }
          } else if (it.type === "moon") {
            this.magnetTimer = 5.5;
            this.score += 50;
            this.audio.playMoonPearl();
            vibrate(20);
            this.burstParticles(it.x, it.y, "#7dd3fc", 22, 180);
            this.ripples.push({ x: it.x, y: it.y, r: 10, maxR: 110, alpha: 0.9, color: "#7dd3fc" });
            this.addPopup(it.x, it.y - 16, "☾ 滿月加護 ×2！", "#7dd3fc");
          } else if (it.type === "ink") {
            if (this.player.dashTimer > 0) {
              this.combo += 1;
              if (this.combo > this.maxCombo) this.maxCombo = this.combo;
              const pts = 25 * (this.magnetTimer > 0 ? 2 : 1);
              this.score += pts;
              this.audio.playShatter();
              vibrate(18);
              this.burstParticles(it.x, it.y, "#c084fc", 18, 175);
              this.addPopup(it.x, it.y - 14, `震碎墨滴 +${pts}`, "#d8b4fe");
            } else if (this.player.invulnTimer <= 0) {
              this.lives -= 1;
              this.combo = 0;
              this.player.invulnTimer = 1.25;
              this.shakeTime = 0.28;
              this.audio.playHit();
              vibrate([30, 30, 30]);
              this.burstParticles(it.x, it.y, "#e06c75", 18, 160);
              this.addPopup(this.player.x, this.player.y - 24, "受墨滴衝擊 -1 ♥", "#f87171");
              if (this.lives <= 0) {
                this.items.splice(i, 1);
                this.updateHUD();
                this.endGame();
                return;
              }
            }
          }
          this.items.splice(i, 1);
          continue;
        }

        if (it.y > WATER_Y + 26) {
          if (it.type === "star" && this.combo > 0) {
            this.combo = 0;
          }
          this.items.splice(i, 1);
        }
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 210 * dt;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      // Popups
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.y -= 42 * dt;
        pop.life -= dt;
        if (pop.life <= 0) this.popups.splice(i, 1);
      }

      // Ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 6);
        rp.alpha -= dt * 1.15;
        if (rp.alpha <= 0) this.ripples.splice(i, 1);
      }

      this.updateHUD();
    }

    render(timeSec) {
      const ctx = this.ctx;
      const W = this.logicalW;
      const H = this.logicalH;
      ctx.save();

      if (this.shakeTime > 0) {
        const mag = this.shakeTime * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // 1. Night Sky Gradient
      const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
      sky.addColorStop(0, "#050914");
      sky.addColorStop(0.55, "#0d1730");
      sky.addColorStop(1, "#172544");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, WATER_Y);

      // 2. Twinkling Stars
      for (const s of this.bgStars) {
        const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * s.speed + s.phase));
        ctx.fillStyle = `rgba(240, 236, 220, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Shooting Stars
      for (const st of this.shootingStars) {
        const grad = ctx.createLinearGradient(st.x, st.y, st.x - st.vx * 0.14, st.y - st.vy * 0.14);
        grad.addColorStop(0, `rgba(255, 244, 214, ${Math.min(1, st.life * 2)})`);
        grad.addColorStop(1, "rgba(255, 244, 214, 0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(st.x - st.vx * 0.14, st.y - st.vy * 0.14);
        ctx.stroke();
      }

      // 4. Crescent Moon & Halo
      const moonX = W - Math.min(115, W * 0.16);
      const moonY = 80;
      const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 92);
      halo.addColorStop(0, "rgba(244, 218, 152, 0.34)");
      halo.addColorStop(0.5, "rgba(244, 218, 152, 0.08)");
      halo.addColorStop(1, "rgba(244, 218, 152, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 92, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f7e3ad";
      ctx.beginPath();
      ctx.arc(moonX, moonY, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0a1226";
      ctx.beginPath();
      ctx.arc(moonX + 10, moonY - 6, 23, 0, Math.PI * 2);
      ctx.fill();

      // 5. Distant Mountain Silhouette
      ctx.fillStyle = "rgba(9, 15, 30, 0.85)";
      ctx.beginPath();
      ctx.moveTo(0, WATER_Y);
      ctx.quadraticCurveTo(W * 0.18, WATER_Y - 68, W * 0.35, WATER_Y - 22);
      ctx.quadraticCurveTo(W * 0.56, WATER_Y - 82, W * 0.78, WATER_Y - 26);
      ctx.quadraticCurveTo(W * 0.9, WATER_Y - 56, W, WATER_Y - 12);
      ctx.lineTo(W, WATER_Y);
      ctx.closePath();
      ctx.fill();

      // 6. Night River Surface & Moon Reflection
      const waterGrad = ctx.createLinearGradient(0, WATER_Y, 0, H);
      waterGrad.addColorStop(0, "#101d38");
      waterGrad.addColorStop(1, "#060b16");
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, WATER_Y, W, H - WATER_Y);

      ctx.strokeStyle = "rgba(232, 200, 136, 0.25)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, WATER_Y);
      ctx.lineTo(W, WATER_Y);
      ctx.stroke();

      for (let i = 0; i < 6; i++) {
        const y = WATER_Y + 9 + i * 8;
        const w = 42 - i * 5 + Math.sin(timeSec * 2.5 + i) * 6;
        ctx.strokeStyle = `rgba(247, 227, 173, ${(0.28 - i * 0.035).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(moonX - w, y);
        ctx.lineTo(moonX + w, y);
        ctx.stroke();
      }

      // 7. Ripples
      for (const rp of this.ripples) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rp.alpha);
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Falling Items
      for (const it of this.items) {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(it.rot);

        if (it.type === "star") {
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
          glow.addColorStop(0, "rgba(254, 240, 138, 0.95)");
          glow.addColorStop(0.5, "rgba(234, 179, 8, 0.35)");
          glow.addColorStop(1, "rgba(234, 179, 8, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 20, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#fef08a";
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const rad = k % 2 === 0 ? 12 : 4.5;
            const ang = (k * Math.PI) / 4;
            if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
            else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          }
          ctx.closePath();
          ctx.fill();
        } else if (it.type === "sakura") {
          const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 23);
          glow.addColorStop(0, "rgba(249, 168, 212, 0.95)");
          glow.addColorStop(1, "rgba(249, 168, 212, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 23, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#fbcfe8";
          for (let p = 0; p < 5; p++) {
            ctx.save();
            ctx.rotate((p * Math.PI * 2) / 5);
            ctx.beginPath();
            ctx.ellipse(0, -7.5, 4.5, 7.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = "#fde68a";
          ctx.beginPath();
          ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (it.type === "moon") {
          const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 27);
          glow.addColorStop(0, "rgba(125, 211, 252, 0.95)");
          glow.addColorStop(0.6, "rgba(56, 189, 248, 0.35)");
          glow.addColorStop(1, "rgba(56, 189, 248, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 27, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#e0f2fe";
          ctx.beginPath();
          ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#0ea5e9";
          ctx.beginPath();
          ctx.arc(4, -2, 8.8, 0, Math.PI * 2);
          ctx.fill();
        } else if (it.type === "ink") {
          const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 22);
          glow.addColorStop(0, "rgba(168, 85, 247, 0.44)");
          glow.addColorStop(1, "rgba(168, 85, 247, 0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "#161026";
          ctx.strokeStyle = "#c084fc";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -16);
          ctx.bezierCurveTo(13, -3, 14, 13, 0, 14);
          ctx.bezierCurveTo(-14, 13, -13, -3, 0, -16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = "rgba(216, 180, 254, 0.65)";
          ctx.beginPath();
          ctx.arc(-4, 2, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 9. Player Lantern Boat
      this.drawPlayer(ctx, timeSec);

      // 10. Particles
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 11. Floating Score Popups
      for (const pop of this.popups) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
        ctx.font = "700 15px 'Noto Sans TC', sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      // 12. Magnet Buff Indicator Bar
      if (this.magnetTimer > 0 && this.state === "running") {
        const pct = this.magnetTimer / 5.5;
        const barW = Math.min(240, W - 40);
        ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
        ctx.fillRect(W / 2 - barW / 2, 14, barW, 22);
        ctx.fillStyle = "rgba(125, 211, 252, 0.85)";
        ctx.fillRect(W / 2 - barW / 2 + 2, 16, (barW - 4) * pct, 18);
        ctx.fillStyle = "#08121f";
        ctx.font = "700 12px 'Noto Sans TC', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`☾ 滿月加護・磁吸 ×2 (${this.magnetTimer.toFixed(1)}s)`, W / 2, 29);
      }

      ctx.restore();
    }

    drawPlayer(ctx, timeSec) {
      const p = this.player;
      const blink = p.invulnTimer > 0 && Math.floor(timeSec * 16) % 2 === 0;
      if (blink) return;

      ctx.save();
      ctx.translate(p.x, p.y);
      const tilt = Math.max(-0.22, Math.min(0.22, p.vx / 1400));
      ctx.rotate(tilt);

      if (this.magnetTimer > 0) {
        ctx.strokeStyle = `rgba(125, 211, 252, ${(0.35 + 0.25 * Math.sin(timeSec * 8)).toFixed(2)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 50, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (p.dashTimer > 0) {
        const shieldGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, 46);
        shieldGrad.addColorStop(0, "rgba(125, 211, 252, 0.45)");
        shieldGrad.addColorStop(1, "rgba(232, 200, 136, 0)");
        ctx.fillStyle = shieldGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 46, 0, Math.PI * 2);
        ctx.fill();
      }

      const glow = ctx.createRadialGradient(0, -10, 4, 0, -10, 48);
      glow.addColorStop(0, "rgba(255, 230, 155, 0.6)");
      glow.addColorStop(1, "rgba(255, 210, 120, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -10, 48, 0, Math.PI * 2);
      ctx.fill();

      // Paper Boat Hull
      ctx.fillStyle = p.dashTimer > 0 ? "#bae6fd" : "#f6ead2";
      ctx.strokeStyle = "#d4a759";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-36, 4);
      ctx.lineTo(-23, 18);
      ctx.lineTo(23, 18);
      ctx.lineTo(36, 4);
      ctx.quadraticCurveTo(0, 10, -36, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing Japanese Lantern
      ctx.fillStyle = "#fde68a";
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-11, -19, 22, 23, 7);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "rgba(180, 83, 9, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-10, -12);
      ctx.lineTo(10, -12);
      ctx.moveTo(-10, -4);
      ctx.lineTo(10, -4);
      ctx.stroke();

      ctx.fillStyle = "#7c2d12";
      ctx.fillRect(-8, -22, 16, 3);
      ctx.fillRect(-8, 4, 16, 3);

      ctx.restore();
    }

    loop(now) {
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.update(dt);
      this.render(now / 1000);
      requestAnimationFrame((t) => this.loop(t));
    }
  }

  window.TsukiyoGame = TsukiyoGame;
})();
