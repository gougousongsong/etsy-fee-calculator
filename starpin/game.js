/* Star Pin — 弹珠方块 / Star Pin: Brick Ballz
 * Standalone HTML5 canvas game. No dependencies, no external requests.
 * Owned by ABK / Xiaoxue. Built for portal submission (CrazyGames / Poki compatible SDK hooks).
 */
(() => {
  "use strict";

  // ---------- constants ----------
  const W = 720, H = 1280;            // logical board size
  const COLS = 7;
  const PAD = 18;
  const BOARD_TOP = 190;              // y of first row
  const CELL = (W - PAD * 2) / COLS;  // block size
  const DEATH_Y = H - 150;            // red line: blocks reaching here = game over
  const TOP_BOUND = BOARD_TOP - CELL * 0.6; // balls bounce here, never leave the board
  const BALL_R = 11;
  const BALL_SPEED = 15.2;
  const LAUNCHER_Y = H - 92;
  const MAX_BALLS = 12;
  const COMBO_WINDOW = 1500;          // ms
  const PALETTE = [
    ["#c9a349", "#8c6f22"], // ochre
    ["#c2705a", "#7d4132"], // terracotta
    ["#79a96b", "#436b38"], // moss
    ["#5b86b8", "#33567c"], // steel blue
    ["#a06ca8", "#5f3a66"], // plum
  ];

  // ---------- state ----------
  const S = {
    screen: "menu",     // menu | playing | paused | over
    score: 0, best: 0, bestRound: 0, adPaused: false,
    round: 1, combo: 0, comboAt: 0, mult: 1,
    blocks: [], balls: [], particles: [], floats: [],
    aim: null, aiming: false,
    shotsFired: 0, ballCount: 1,
    shake: 0, running: false, lang: "en",
    mute: false, gamesPlayed: 0, hitCount: 0,
  };

  const el = (id) => document.getElementById(id);
  const canvas = el("c");
  const ctx = canvas.getContext("2d", { alpha: false });
  let scale = 1, ox = 0, oy = 0;

  // ---------- i18n ----------
  const T = {
    en: {
      title: "STAR PIN", sub: "Brick Ballz",
      how: ["Drag to aim, release to fire every ball.",
            "Blocks creep down each round — hit the red line and it ends.",
            "From round 4 bombs appear: blast the 8 around them, chains included. Stars survive blasts.",
            "Score: 10 per damage · +50 per block · +100 per star · round bonus.",
            "Land hits within 1.5s to build combo, every 4 adds ×1 up to ×5."],
      play: "PLAY", resume: "RESUME", restart: "PLAY AGAIN",
      best: "Best score", bestRound: "Best round", round: "ROUND", score: "SCORE",
      over: "GAME OVER", paused: "PAUSED", tap: "Tap to aim", full: "Fullscreen",
      newBest: "NEW BEST!",
    },
    zh: {
      title: "弹珠方块", sub: "STAR PIN",
      how: ["拖动瞄准，松开发射全部弹珠。",
            "方块每轮下移，碰到底线就结束。",
            "第 4 轮起出现炸弹方块：击碎后爆破周围八格并可连锁；星星不会被炸毁。",
            "计分：每点伤害 10 分 · 击碎 +50 · 星星 +100 · 每轮额外奖励。",
            "1.5 秒内连续命中攒连击，每 4 连击倍率 +1，最高 ×5。"],
      play: "开始游戏", resume: "继续", restart: "再来一局",
      best: "最高分", bestRound: "最佳轮数", round: "轮次", score: "分数",
      over: "游戏结束", paused: "已暂停", tap: "拖动瞄准", full: "全屏",
      newBest: "新纪录！",
    },
  };
  const t = () => T[S.lang];

  // ---------- layout ----------
  function resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    scale = Math.min(vw / W, vh / H);
    const cssW = W * scale, cssH = H * scale;
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    ox = (vw - cssW) / 2;
    oy = (vh - cssH) / 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  }
  window.addEventListener("resize", resize);

  function toLogical(clientX, clientY) {
    return { x: (clientX - ox) / scale, y: (clientY - oy) / scale };
  }

  // ---------- audio ----------
  let actx = null;
  function blip(freq, dur = 0.05, type = "square", gain = 0.05) {
    if (S.mute) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.value = gain;
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + dur);
    } catch (e) { /* audio is optional */ }
  }

  // ---------- CrazyGames SDK (never required) ----------
  const CG = {
    sdk: null,
    muteBefore: null,
    async init() {
      try {
        // Only the CrazyGames build needs the SDK; elsewhere the game runs with zero external requests.
        const onCG = /(^|\.)crazygames\.com/.test(location.hostname || "") ||
                     /crazygames\.com/.test(document.referrer || "");
        if (onCG && !window.CrazyGames) {
          for (let i = 0; i < 40 && !(window.CrazyGames && window.CrazyGames.SDK); i++) {
            await new Promise((r) => setTimeout(r, 100));
          }
        }
        if (window.CrazyGames && window.CrazyGames.SDK) {
          await window.CrazyGames.SDK.init();
          this.sdk = window.CrazyGames.SDK;
        }
      } catch (e) { console.warn("CG SDK init failed", e); }
    },
    gameplayStart() { try { this.sdk && this.sdk.game.gameplayStart(); } catch (e) {} },
    gameplayStop() { try { this.sdk && this.sdk.game.gameplayStop(); } catch (e) {} },
    loadingStart() { try { this.sdk && this.sdk.game.loadingStart(); } catch (e) {} },
    loadingStop() { try { this.sdk && this.sdk.game.loadingStop(); } catch (e) {} },
    commercialBreak() {
      if (this.gmAd()) return;
      if (!this.sdk) return;
      const quiet = () => { if (this.muteBefore === null) this.muteBefore = S.mute; S.mute = true; };
      const resume = () => { if (this.muteBefore !== null) { S.mute = this.muteBefore; this.muteBefore = null; } };
      try {
        this.sdk.ad.requestAd("midgame", { adStarted: quiet, adFinished: resume, adError: resume });
      } catch (e) { resume(); }
    },
    happy() { try { this.sdk && this.sdk.game.happytime(); } catch (e) {} },

    // ---------- GameMonetize (optional; only active when their SDK is on the page) ----------
    gm: null,
    gmMuted: null,
    adMute(on) {
      if (on) { if (this.gmMuted === null) { this.gmMuted = S.mute; S.mute = true; } }
      else if (this.gmMuted !== null) { S.mute = this.gmMuted; this.gmMuted = null; }
    },
    initGM() {
      const attach = () => {
        this.gm = window.sdk || null;
        if (this.gm && typeof this.gm.showBanner === "function") { try { this.gm.showBanner(); } catch (e) {} }
      };
      window.addEventListener("gm-sdk", (e) => {
        const n = e.detail;
        if (n === "SDK_READY") attach();
        else if (n === "SDK_GAME_PAUSE") {
          this.adMute(true);
          S.adPaused = true;
          clearTimeout(this.gmWatch);
          // safety net: never stay frozen if the ad network forgets to send START
          this.gmWatch = setTimeout(() => { if (S.adPaused) { S.adPaused = false; this.adMute(false); } }, 45000);
        }
        else if (n === "SDK_GAME_START") { clearTimeout(this.gmWatch); S.adPaused = false; this.adMute(false); }
      });
      if (window.sdk) attach();
      // a tap anywhere also unfreezes: during a real ad the iframe is covered, so this only helps when no ad showed
      window.addEventListener("pointerdown", () => {
        if (S.adPaused) { S.adPaused = false; this.adMute(false); }
      });
      window.__cg = this;
    },
    gmAd() {
      const s = this.gm || window.sdk;
      if (!s) return false;
      try {
        if (typeof s.showAd === "function") { s.showAd("midgame"); return true; }
        if (typeof s.showBanner === "function") { s.showBanner(); return true; }
      } catch (e) {}
      return false;
    },
  };

  // ---------- persistence ----------
  function loadBest() {
    try {
      S.best = Number(localStorage.getItem("starpin_best") || 0);
      S.bestRound = Number(localStorage.getItem("starpin_best_round") || 0);
      const savedLang = localStorage.getItem("starpin_lang");
      S.lang = (savedLang === "zh" || savedLang === "en") ? savedLang : "en";
      S.mute = localStorage.getItem("starpin_mute") === "1";
    } catch (e) {}
  }
  function saveBest() {
    try {
      localStorage.setItem("starpin_best", String(S.best));
      localStorage.setItem("starpin_best_round", String(S.bestRound));
      localStorage.setItem("starpin_lang", S.lang);
      localStorage.setItem("starpin_mute", S.mute ? "1" : "0");
    } catch (e) {}
  }

  // ---------- blocks ----------
  let uid = 1;
  function makeBlock(col, row, kind, hp) {
    return {
      id: uid++, col, row, kind, hp, maxHp: hp,
      x: PAD + col * CELL, y: BOARD_TOP + row * CELL,
      flash: 0, dead: false, dx: 0, spawn: 1,
    };
  }
  function hpFor(round) { return 1 + Math.floor((round - 1) / 3); }

  function newBoard() {
    S.blocks = [];
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < COLS; c++) {
        const kind = Math.random() < 0.06 ? "star" : "block";
        S.blocks.push(makeBlock(c, r, kind, kind === "star" ? 1 : hpFor(S.round) + (r === 0 ? 1 : 0)));
      }
    }
  }

  function descend() {
    // shift every block down one row; insert a fresh row at the top
    for (const b of S.blocks) { b.row += 1; b.y += CELL; }
    for (let c = 0; c < COLS; c++) {
      const bomb = S.round >= 4 && Math.random() < 0.12;
      const star = !bomb && Math.random() < 0.07;
      const kind = bomb ? "bomb" : star ? "star" : "block";
      const b = makeBlock(c, 0, kind, kind === "star" ? 1 : hpFor(S.round));
      b.spawn = 0;
      S.blocks.push(b);
    }
    // game over check
    for (const b of S.blocks) {
      if (b.y + CELL > DEATH_Y) { gameOver(); return; }
    }
  }

  // ---------- game flow ----------
  function startGame() {
    Object.assign(S, {
      screen: "playing", score: 0, round: 1, combo: 0, comboAt: 0, mult: 1,
      balls: [], particles: [], floats: [], aim: null, aiming: false,
      shotsFired: 0, ballCount: 1, hitCount: 0, shake: 0,
    });
    newBoard();
    S.running = true;
    CG.gameplayStart();
    UI.sync();
  }

  function nextRound() {
    S.round += 1;
    S.ballCount = Math.min(MAX_BALLS, 1 + Math.floor(S.round / 2));
    S.combo = 0; S.mult = 1;
    descend();
    if (S.screen === "playing") {
      addFloat(W / 2, BOARD_TOP - 40, (S.lang === "zh" ? "第 " : "ROUND ") + S.round + (S.lang === "zh" ? " 轮" : ""), "#ffd166");
    }
  }

  function gameOver() {
    S.running = false;
    S.screen = "over";
    S.gamesPlayed++;
    const isBest = S.score > S.best;
    if (isBest) { S.best = S.score; }
    if (S.round > S.bestRound) S.bestRound = S.round;
    saveBest();
    S.newBest = isBest;
    CG.gameplayStop();
    UI.sync();
    if (S.gamesPlayed % 2 === 0) CG.commercialBreak();
    else CG.happy();
  }

  function addScore(n, x, y) {
    const gained = Math.round(n * S.mult);
    S.score += gained;
    if (x != null) addFloat(x, y, "+" + gained, n >= 50 ? "#ffe066" : "#cfe8ff");
    return gained;
  }

  function registerHit() {
    const now = performance.now();
    if (now - S.comboAt < COMBO_WINDOW) S.combo++; else S.combo = 1;
    S.comboAt = now;
    S.mult = Math.min(5, 1 + Math.floor(S.combo / 4));
    S.hitCount++;
  }

  // ---------- fps helpers ----------
  function addFloat(x, y, text, color) { S.floats.push({ x, y, text, color, life: 1 }); }
  function burst(x, y, color, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 4;
      S.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color });
    }
  }

  // ---------- physics ----------
  function fire(angle) {
    if (S.balls.length) return;
    if (!Number.isFinite(angle)) angle = Number.isFinite(S.aim) ? S.aim : -Math.PI / 2;
    const n = S.ballCount;
    const spread = 0.045;
    for (let i = 0; i < n; i++) {
      const a = angle + (i - (n - 1) / 2) * spread;
      S.balls.push({
        x: W / 2, y: LAUNCHER_Y, vx: Math.cos(a) * BALL_SPEED, vy: Math.sin(a) * BALL_SPEED,
        alive: true, life: 0,
      });
    }
    S.shotsFired++;
    blip(320, 0.06, "triangle", 0.05);
  }

  function stepBalls(dt) {
    const SUB = 3; // sub-steps for stable collisions
    for (let s = 0; s < SUB; s++) {
      for (const ball of S.balls) {
        if (!ball.alive) continue;
        if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y)) { ball.alive = false; continue; }
        ball.x += ball.vx / SUB;
        ball.y += ball.vy / SUB;

        // walls
        const left = PAD, right = W - PAD;
        if (ball.x - BALL_R < left) { ball.x = left + BALL_R; ball.vx = Math.abs(ball.vx); ball.bounces = (ball.bounces || 0) + 1; blip(660, 0.02, "sine", 0.02); }
        if (ball.x + BALL_R > right) { ball.x = right - BALL_R; ball.vx = -Math.abs(ball.vx); ball.bounces = (ball.bounces || 0) + 1; blip(660, 0.02, "sine", 0.02); }
        if (ball.y - BALL_R < TOP_BOUND) { ball.y = TOP_BOUND + BALL_R; ball.vy = Math.abs(ball.vy); ball.bounces = (ball.bounces || 0) + 1; blip(600, 0.02, "sine", 0.02); }
        if ((ball.bounces || 0) > 44) { ball.alive = false; }
        ball.life = (ball.life || 0) + 1 / SUB;
        // a ball that comes back down to the launcher line has "returned" and is collected
        if (ball.vy > 0 && ball.y > LAUNCHER_Y - 26) { ball.alive = false; }
        if (ball.life > 60 * 12) ball.alive = false; // safety valve: 12s of flight
        if (ball.y - BALL_R > H + 40) { ball.alive = false; }  // in case it slips out

        // blocks
        for (const b of S.blocks) {
          if (b.dead) continue;
          const cx = b.x + CELL / 2, cy = b.y + CELL / 2;
          const hw = CELL / 2, hh = CELL / 2;
          const nx = Math.max(b.x, Math.min(ball.x, b.x + CELL));
          const ny = Math.max(b.y, Math.min(ball.y, b.y + CELL));
          const dx = ball.x - nx, dy = ball.y - ny;
          if (dx * dx + dy * dy > BALL_R * BALL_R) continue;
          if (b.cd > 0) continue; // one overlap = one hit, not one per physics substep

          // reflect on the shallower axis
          const relX = (ball.x - cx) / hw, relY = (ball.y - cy) / hh;
          if (Math.abs(relX) > Math.abs(relY)) ball.vx = Math.sign(relX || 1) * Math.abs(ball.vx);
          else ball.vy = Math.sign(relY || 1) * Math.abs(ball.vy);
          ball.x += ball.vx * 0.6; ball.y += ball.vy * 0.6;

          ball.bounces = (ball.bounces || 0) + 1;
          hurtBlock(b, ball.x, ball.y);
        }
      }
    }
    S.balls = S.balls.filter((b) => b.alive);
  }

  function hurtBlock(b, hx, hy) {
    if (b.dead) return;
    b.cd = 0.12;
    b.flash = 1;
    b.hp -= 1;
    registerHit();
    addScore(10, hx, hy);
    blip(440 + Math.min(6, S.combo) * 40, 0.03, "square", 0.035);
    if (b.hp <= 0) killBlock(b, true);
  }

  function killBlock(b, direct) {
    if (b.dead) return;
    b.dead = true;
    const col = b.kind === "star" ? "#ffe066" : b.kind === "bomb" ? "#ff7b6b" : PALETTE[(b.col + b.row) % PALETTE.length][0];
    burst(b.x + CELL / 2, b.y + CELL / 2, col, b.kind === "star" ? 16 : 10);
    addScore(b.kind === "star" ? 100 : 50, b.x + CELL / 2, b.y + CELL / 2);
    S.shake = Math.min(10, S.shake + (b.kind === "bomb" ? 7 : 2));

    if (b.kind === "bomb") {
      blip(120, 0.22, "sawtooth", 0.07);
      explode(b);
    } else {
      blip(720, 0.06, "triangle", 0.04);
    }
    if (!S.blocks.some((x) => !x.dead)) { /* board cleared */ }
  }

  function explode(bomb) {
    const bx = bomb.x + CELL / 2, by = bomb.y + CELL / 2;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, sp = 2 + Math.random() * 5;
      S.particles.push({ x: bx, y: by, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color: "#ff9f68" });
    }
    for (const other of S.blocks.slice()) {
      if (other.dead || other === bomb) continue;
      if (Math.abs(other.col - bomb.col) <= 1 && Math.abs(other.row - bomb.row) <= 1) {
        if (other.kind === "star") continue;          // stars survive blasts
        other.hp -= 2;
        other.flash = 1;
        if (other.hp <= 0) killBlock(other, false);   // chains
        else registerHit();
      }
    }
  }

  function ballsAtRest() {
    return S.balls.length === 0;
  }

  // ---------- input ----------
  function aimAngle(p) {
    const dx = p.x - W / 2, dy = p.y - LAUNCHER_Y;
    let a = Math.atan2(dy, dx);
    // clamp between -170deg and -10deg (always upward)
    const min = -Math.PI + 0.18, max = -0.18;
    return Math.max(min, Math.min(max, a));
  }

  function pointerDown(p) {
    if (S.screen !== "playing" || S.balls.length) return;
    S.aiming = true;
    S.aim = aimAngle(p);
  }
  function pointerMove(p) {
    if (!S.aiming) return;
    S.aim = aimAngle(p);
  }
  function pointerUp() {
    if (!S.aiming) return;
    S.aiming = false;
    if (S.aim != null) fire(S.aim);
    S.aim = null;
  }

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointerDown(toLogical(e.clientX, e.clientY));
  });
  canvas.addEventListener("pointermove", (e) => pointerMove(toLogical(e.clientX, e.clientY)));
  canvas.addEventListener("pointerup", () => pointerUp());
  canvas.addEventListener("pointercancel", () => pointerUp());

  const keys = new Set();
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { togglePause(); return; }
    if (e.key === " " && S.screen === "playing" && !S.balls.length) {
      e.preventDefault();
      fire(S.aim != null ? S.aim : -Math.PI / 2);
      return;
    }
    keys.add(e.key);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key));

  function togglePause() {
    if (S.screen === "playing") { S.screen = "paused"; S.running = false; CG.gameplayStop(); }
    else if (S.screen === "paused") { S.screen = "playing"; S.running = true; CG.gameplayStart(); }
    UI.sync();
  }

  // ---------- render ----------
  // deterministic starfield for the backdrop
  const STARS = Array.from({ length: 90 }, (_, i) => {
    const r = (n) => { const x = Math.sin(i * 928371 + n * 12123) * 43758.5453; return x - Math.floor(x); };
    return { x: r(1) * W, y: r(2) * H, s: 0.6 + r(3) * 1.6, p: r(4) * Math.PI * 2 };
  });

  function drawBoard(now) {
    // background
    ctx.fillStyle = "#050a12";
    ctx.fillRect(0, 0, W, H);

    // atmospheric glow
    const glow = ctx.createRadialGradient(W / 2, 120, 40, W / 2, 320, W);
    glow.addColorStop(0, "rgba(58,120,190,0.20)");
    glow.addColorStop(0.55, "rgba(30,60,110,0.10)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H * 0.8);

    // stars
    for (const s of STARS) {
      const tw = 0.35 + 0.35 * Math.sin((now || 0) / 900 + s.p);
      ctx.globalAlpha = tw * 0.5;
      ctx.fillStyle = "#9fc4ef";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    // playfield
    const top = TOP_BOUND - CELL;
    const g = ctx.createLinearGradient(0, top, 0, H);
    g.addColorStop(0, "#0b1828");
    g.addColorStop(0.6, "#081321");
    g.addColorStop(1, "#050a12");
    ctx.fillStyle = g;
    ctx.fillRect(PAD, top, W - PAD * 2, H - top);

    // danger band below the red line
    const dg = ctx.createLinearGradient(0, DEATH_Y, 0, H);
    dg.addColorStop(0, "rgba(255,70,70,0.16)");
    dg.addColorStop(1, "rgba(255,70,70,0)");
    ctx.fillStyle = dg;
    ctx.fillRect(PAD, DEATH_Y, W - PAD * 2, H - DEATH_Y);

    ctx.strokeStyle = "rgba(120,180,255,0.055)";
    ctx.lineWidth = 1;
    for (let x = PAD; x <= W - PAD + 0.5; x += CELL) {
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = top; y <= H; y += CELL) {
      ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
    }

    // side rails
    ctx.strokeStyle = "rgba(140,200,255,0.16)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(PAD, top); ctx.lineTo(PAD, H); ctx.moveTo(W - PAD, top); ctx.lineTo(W - PAD, H); ctx.stroke();

    // death line
    ctx.setLineDash([14, 10]);
    ctx.strokeStyle = "rgba(255,90,90,0.8)";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(PAD, DEATH_Y); ctx.lineTo(W - PAD, DEATH_Y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(255,120,120,0.55)";
    ctx.font = "700 12px system-ui,sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(S.lang === "zh" ? "底线" : "DEATH LINE", W - PAD - 6, DEATH_Y - 9);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBlocks(dt) {
    for (const b of S.blocks) {
      if (b.cd > 0) b.cd = Math.max(0, b.cd - dt);
      if (b.dead) continue;
      if (b.spawn < 1) b.spawn = Math.min(1, b.spawn + dt * 4);
      const s = 0.82 + 0.18 * b.spawn;
      const size = CELL - 6;
      const cx = b.x + CELL / 2, cy = b.y + CELL / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(s, s);
      ctx.translate(-CELL / 2, -CELL / 2);

      const isStar = b.kind === "star", isBomb = b.kind === "bomb";
      const base = isStar ? ["#ffd75e", "#a97c12"] : isBomb ? ["#ff8a74", "#8f2f22"] : PALETTE[(b.col + b.row) % PALETTE.length];

      const grd = ctx.createLinearGradient(3, 3, size, size);
      grd.addColorStop(0, base[0]);
      grd.addColorStop(1, base[1]);
      roundRect(3, 3, size, size, 12);
      ctx.fillStyle = grd;
      ctx.fill();
      if (b.flash > 0) {
        ctx.globalAlpha = b.flash * 0.85;
        roundRect(3, 3, size, size, 12);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.globalAlpha = 1;
        b.flash = Math.max(0, b.flash - dt * 4);
      }
      roundRect(3, 3, size, size, 12);
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "rgba(10,12,18,0.86)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (isStar) {
        ctx.font = "700 34px system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
        ctx.fillText("★", CELL / 2, CELL / 2 + 2);
      } else if (isBomb) {
        ctx.font = "700 30px system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
        ctx.fillText("✹", CELL / 2, CELL / 2 + 2);
      } else {
        ctx.font = "800 26px system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
        ctx.fillText(String(b.hp), CELL / 2, CELL / 2 + 2);
      }
      // hp bar
      if (!isStar && !isBomb && b.hp < b.maxHp) {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        const w = (size - 14) * (b.hp / b.maxHp);
        ctx.fillRect(7, size - 6, w, 3);
      }
      ctx.restore();
    }
  }

  function drawAim() {
    if (S.aim == null || S.balls.length) return;
    const a = S.aim;
    ctx.save();
    ctx.setLineDash([16, 14]);
    ctx.strokeStyle = "rgba(255,214,102,0.9)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(W / 2, LAUNCHER_Y);
    const len = 1500;
    ctx.lineTo(W / 2 + Math.cos(a) * len, LAUNCHER_Y + Math.sin(a) * len);
    ctx.stroke();
    ctx.restore();
  }

  function drawBalls() {
    for (const b of S.balls) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R + 6, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,235,150,0.13)";
      ctx.fill();
      const g = ctx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, BALL_R);
      g.addColorStop(0, "#fffdf2");
      g.addColorStop(1, "#e8b73c");
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }
    // launcher
    roundRect(W / 2 - 34, LAUNCHER_Y + 8, 68, 22, 11);
    ctx.fillStyle = "rgba(255,214,102,0.22)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,214,102,0.6)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.font = "700 15px system-ui,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("×" + S.ballCount + (S.lang === "zh" ? " 颗" : " BALLS"), W / 2, LAUNCHER_Y + 24);

    // coaching hint while the player has not fired yet
    if (S.screen === "playing" && !S.balls.length && !S.aiming) {
      const pulse = 0.45 + 0.35 * Math.sin(performance.now() / 420);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "#9fc4ef";
      ctx.font = "700 16px system-ui,sans-serif";
      ctx.fillText(S.lang === "zh" ? "拖动瞄准 · 松开发射" : "DRAG TO AIM · RELEASE TO FIRE", W / 2, LAUNCHER_Y + 62);
      ctx.globalAlpha = 1;
    }
  }

  function drawParticles(dt) {
    for (const p of S.particles) {
      p.x += p.vx; p.y += p.vy;
      p.vy += 0.09; p.life -= dt * 1.6;
      if (p.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
    S.particles = S.particles.filter((p) => p.life > 0);
  }

  function drawFloats(dt) {
    for (const f of S.floats) {
      f.y -= 46 * dt; f.life -= dt * 1.1;
      if (f.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.fillStyle = f.color;
      ctx.font = "800 26px system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    S.floats = S.floats.filter((f) => f.life > 0);
  }

  function drawHud() {
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(255,255,255,0.62)";
    ctx.font = "700 17px system-ui,sans-serif";
    ctx.fillText(t().round.toUpperCase(), PAD + 6, 84);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 44px system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
    ctx.fillText(String(S.round).padStart(2, "0"), PAD + 2, 130);

    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.62)";
    ctx.font = "700 17px system-ui,sans-serif";
    ctx.fillText(t().score.toUpperCase(), W - PAD - 6, 84);
    ctx.fillStyle = "#ffe066";
    ctx.font = "800 44px system-ui,-apple-system,Segoe UI,Roboto,sans-serif";
    ctx.fillText(S.score.toLocaleString("en-US"), W - PAD - 2, 130);

    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = "800 15px system-ui,sans-serif";
    ctx.fillText("STAR PIN", W / 2, 74);

    if (S.mult > 1 && S.screen === "playing") {
      ctx.fillStyle = "#ff9f68";
      ctx.font = "800 30px system-ui,sans-serif";
      ctx.fillText("×" + S.mult + " COMBO", W / 2, 150);
    }
  }

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    if (S.adPaused) { last = now; requestAnimationFrame(frame); return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ctx.save();
    if (S.shake > 0) {
      ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
      S.shake = Math.max(0, S.shake - dt * 40);
    }
    drawBoard(now);
    if (S.screen === "menu") {
      drawBlocks(dt);
      drawBalls();
    } else {
      if (S.screen === "playing") {
        // keyboard fine aim
        if (keys.has("ArrowLeft")) S.aim = Math.max(-Math.PI + 0.18, (S.aim ?? -Math.PI / 2) - 0.035);
        if (keys.has("ArrowRight")) S.aim = Math.min(-0.18, (S.aim ?? -Math.PI / 2) + 0.035);
        stepBalls(dt);
        const cleared = !S.blocks.some((b) => !b.dead);
        if (S.shotsFired > 0 && (cleared || ballsAtRest())) {
          // board wiped: collect the balls right away instead of waiting for them to drift back
          if (cleared) S.balls = [];
          S.shotsFired = 0;
          nextRound();
        }
      }
      drawBlocks(dt);
      drawAim();
      drawBalls();
    }
    drawParticles(dt);
    drawFloats(dt);
    if (S.screen === "playing" || S.screen === "paused") drawHud();
    ctx.restore();
    requestAnimationFrame(frame);
  }

  // ---------- overlay UI (DOM) ----------
  const UI = {
    root: null,
    sync() {
      const r = this.root;
      r.dataset.screen = S.screen;
      el("ov-title").textContent = S.screen === "over" ? t().over : S.screen === "paused" ? t().paused : t().title;
      el("ov-sub").textContent = t().sub;
      el("ov-play").textContent = S.screen === "over" ? t().restart : S.screen === "paused" ? t().resume : t().play;
      el("ov-best").textContent = t().best + " " + S.best.toLocaleString("en-US");
      el("ov-bestround").textContent = t().bestRound + " " + S.bestRound;
      const rb = el("rail-best"), rbr = el("rail-bestround");
      if (rb) rb.textContent = S.best.toLocaleString("en-US");
      if (rbr) rbr.textContent = S.bestRound;
      el("ov-newbest").style.display = S.screen === "over" && S.newBest ? "block" : "none";
      el("ov-newbest").textContent = t().newBest;
      el("ov-how").innerHTML = (S.screen === "over" ? [] : t().how).map((x) => "<li>" + x + "</li>").join("");
      el("ov-score").textContent = S.screen === "over" ? t().score + " " + S.score.toLocaleString("en-US") : "";
      el("lang").textContent = S.lang === "en" ? "中文" : "EN";
      el("snd-on").style.display = S.mute ? "none" : "";
      el("snd-off").style.display = S.mute ? "" : "none";
      el("full").title = t().full;
    },
    bind() {
      this.root = el("overlay");
      el("ov-play").addEventListener("click", () => {
        if (S.screen === "paused") togglePause();
        else startGame();
        this.sync();
      });
      el("lang").addEventListener("click", () => { S.lang = S.lang === "en" ? "zh" : "en"; saveBest(); this.sync(); });
      el("mute").addEventListener("click", () => { S.mute = !S.mute; saveBest(); this.sync(); });
      el("full").addEventListener("click", () => {
        const d = document.documentElement;
        if (!document.fullscreenElement) (d.requestFullscreen || d.webkitRequestFullscreen || (() => {})).call(d);
        else document.exitFullscreen && document.exitFullscreen();
      });
    },
  };

  // ---------- boot ----------
  window.__starpin = S; // debug/QA hook: read-only view of game state
  window.__starpinDebug = { fire, stepBalls, newBoard, startGame, nextRound, descend };
  async function boot() {
    loadBest();
    resize();
    UI.bind();
    UI.sync();
    CG.initGM();
    await CG.init();
    CG.loadingStart();
    // menu backdrop: a sample board so the screen is never empty
    newBoard();
    requestAnimationFrame(frame);
    setTimeout(() => CG.loadingStop(), 400);
  }

  boot();
})();
