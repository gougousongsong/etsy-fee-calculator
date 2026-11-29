/* Stack Rush — 叠叠高 / Stack Rush
 * Standalone HTML5 canvas game. No dependencies, no external requests.
 * Owned by ABK / Xiaoxue. Portal-ready (CrazyGames + GameMonetize SDK hooks).
 */
(() => {
  "use strict";

  const W = 720, H = 1280;
  const BH = 58;                 // block height
  const FLOOR_Y = H - 260;       // screen y of the top block (base sits below)
  const BASE_W = 300;
  const PERFECT = 8;             // px tolerance for a perfect drop
  const PALETTE = [
    ["#4fb3ff", "#1f6bd6"], ["#7cf0c0", "#2bb98b"], ["#ffd166", "#e0a12a"],
    ["#ff8fa3", "#d64f68"], ["#b48cff", "#7a4fd6"], ["#69e0ff", "#2aa6c9"],
  ];

  const S = {
    screen: "menu",            // menu | playing | over
    blocks: [],                // {x, w, color}
    moving: null,              // {x, w, dir, speed}
    n: 0,
    score: 0, best: 0, combo: 0, perfects: 0,
    particles: [], shake: 0, falling: null,
    running: false, mute: false, adPaused: false,
    t: 0, bestScoreAt: 0,
  };

  const canvas = document.getElementById("c");
  const ctx = canvas.getContext("2d", { alpha: false });
  let scale = 1, ox = 0, oy = 0;

  // ---------- storage ----------
  function loadBest() {
    try { S.best = parseInt(localStorage.getItem("stackrush_best") || "0", 10) || 0; } catch (e) { S.best = 0; }
  }
  function saveBest() { try { localStorage.setItem("stackrush_best", String(S.best)); } catch (e) {} }

  // ---------- audio ----------
  let actx = null;
  function ac() {
    if (S.mute || S.mutedByAd) return null;
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    return actx;
  }
  function blip(freq, dur, type, vol) {
    const a = ac(); if (!a) return;
    try {
      const o = a.createOscillator(), g = a.createGain();
      o.type = type || "sine"; o.frequency.value = freq;
      g.gain.value = vol == null ? 0.06 : vol;
      o.connect(g); g.connect(a.destination);
      const now = a.currentTime;
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (dur || 0.1));
      o.start(now); o.stop(now + (dur || 0.1) + 0.02);
    } catch (e) {}
  }

  // ---------- portal SDK ----------
  const CG = {
    sdk: null,
    ready: false,
    init() {
      const host = location.hostname || "";
      const isCG = /(^|\.)crazygames\.com$/.test(host);
      const isGM = /gamemonetize/.test(host);
      if (isCG) {
        let tries = 0;
        const boot = () => {
          if (window.CrazyGames && window.CrazyGames.SDK) {
            try { window.CrazyGames.SDK.init().then(() => { CG.sdk = window.CrazyGames.SDK; CG.ready = true; CG.loadingStop(); }).catch(() => {}); } catch (e) {}
          } else if (tries++ < 25) setTimeout(boot, 160);
        };
        CG.loadingStart(); boot();
      } else if (isGM) {
        // GameMonetize: SDK_OPTIONS MUST exist before sdk.js loads, and the gameId
        // is the first path segment of the hosted URL (/<gameId>/...).
        const seg = (location.pathname || "").split("/").filter(Boolean);
        const gid = seg.length ? seg[0] : "";
        window.SDK_OPTIONS = {
          name: "Stack Rush",
          gameId: "2q9ddpxmte2p81t40qli0x122ky75v2u",
          onEvent: (a) => {
            const ev = (a && a.name) || a;
            if (ev === "SDK_READY") { CG.ready = true; try { window.sdk.showBanner && window.sdk.showBanner(); } catch (e) {} }
            else if (ev === "SDK_GAME_PAUSE") { S.adPaused = true; S.mutedByAd = true; S.running = false; }
            else if (ev === "SDK_GAME_START") { S.adPaused = false; S.mutedByAd = false; if (S.screen === "playing") S.running = true; }
          },
        };
        const s = document.createElement("script");
        s.src = "https://api.gamemonetize.com/sdk.js";
        s.async = true;
        s.onload = () => {
          try {
            CG.sdk = window.sdk || null;
            if (CG.sdk) { CG.ready = true; try { CG.sdk.showBanner && CG.sdk.showBanner(); } catch (e) {} }
          } catch (e) {}
        };
        document.head.appendChild(s);
      }
    },
    ad() { try { if (window.sdk && window.sdk.showBanner) window.sdk.showBanner(); } catch (e) {} },
    gameplayStart() { try { CG.sdk && CG.sdk.game && CG.sdk.game.gameplayStart(); } catch (e) {} },
    gameplayStop() { try { CG.sdk && CG.sdk.game && CG.sdk.game.gameplayStop(); } catch (e) {} },
    loadingStart() { try { CG.sdk && CG.sdk.game && CG.sdk.game.loadingStart(); } catch (e) {} },
    loadingStop() { try { CG.sdk && CG.sdk.game && CG.sdk.game.loadingStop(); } catch (e) {} },
  };

  // ---------- helpers ----------
  function palette(i) { return PALETTE[i % PALETTE.length]; }
  function burst(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 6;
      S.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.5, life: 1, col: col });
    }
  }

  function startGame() {
    S.screen = "playing";
    S.blocks = [{ x: (W - BASE_W) / 2, w: BASE_W }];
    S.n = 1;
    S.score = 0; S.combo = 0; S.perfects = 0;
    S.particles = []; S.shake = 0; S.falling = null;
    S.moving = newMoving();
    S.running = true;
    CG.gameplayStart();
  }

  function newMoving() {
    const prev = S.blocks[S.blocks.length - 1];
    const w = prev.w;
    const speed = Math.min(760, 250 + S.n * 16) / 60; // px per frame at 60fps
    return { x: Math.random() < 0.5 ? 8 : W - w - 8, w: w, dir: Math.random() < 0.5 ? 1 : -1, speed: speed };
  }

  function drop() {
    if (S.screen !== "playing" || !S.running || !S.moving) return;
    const prev = S.blocks[S.blocks.length - 1];
    const m = S.moving;
    const left = Math.max(prev.x, m.x);
    const right = Math.min(prev.x + prev.w, m.x + m.w);
    const overlap = right - left;
    const perfect = Math.abs(m.x - prev.x) <= PERFECT;

    if (overlap <= 2) { gameOver(m); return; }

    let nx = left, nw = overlap;
    if (perfect) { nx = prev.x; nw = prev.w; }

    S.blocks.push({ x: nx, w: nw });
    S.n += 1;

    if (perfect) {
      S.combo += 1;
      S.perfects += 1;
      S.score += 3 + Math.min(5, S.combo);
      S.shake = 6;
      burst(W / 2, FLOOR_Y - (S.n - 1) * BH, "#ffe066", 16);
      blip(880 + Math.min(6, S.combo) * 60, 0.09, "triangle", 0.05);
    } else {
      S.combo = 0;
      S.score += 1;
      blip(300, 0.07, "square", 0.04);
    }

    if (S.score > S.best) { S.best = S.score; saveBest(); }
    S.moving = newMoving();
  }

  function gameOver(m) {
    S.running = false;
    S.screen = "over";
    S.falling = { x: m.x, y: 0, vy: 0, w: m.w };
    S.shake = 14;
    blip(180, 0.3, "sawtooth", 0.05);
    CG.gameplayStop();
    CG.ad();
  }

  // ---------- update ----------
  function update(dt) {
    S.t += dt;
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 0.06);

    if (S.screen === "playing" && S.running && S.moving) {
      const m = S.moving;
      m.x += m.dir * m.speed * (dt * 60);
      if (m.x < 4) { m.x = 4; m.dir = 1; }
      if (m.x + m.w > W - 4) { m.x = W - 4 - m.w; m.dir = -1; }
    }

    if (S.falling) {
      S.falling.vy += dt * 2.2;
      S.falling.y += S.falling.vy;
    }

    for (let i = S.particles.length - 1; i >= 0; i--) {
      const p = S.particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.life -= dt * 1.6;
      if (p.life <= 0) S.particles.splice(i, 1);
    }
  }

  // ---------- draw ----------
  function camOffset() {
    const visible = 13;
    return Math.max(0, S.n - visible);
  }

  function drawBlock(x, y, w, col, glow) {
    const grd = ctx.createLinearGradient(x, y, x, y + BH);
    grd.addColorStop(0, col[0]); grd.addColorStop(1, col[1]);
    ctx.fillStyle = grd;
    const r = 10;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + BH - r);
    ctx.quadraticCurveTo(x + w, y + BH, x + w - r, y + BH);
    ctx.lineTo(x + r, y + BH);
    ctx.quadraticCurveTo(x, y + BH, x, y + BH - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    if (glow) {
      ctx.shadowColor = col[0]; ctx.shadowBlur = 26;
      ctx.fill(); ctx.shadowBlur = 0;
    }
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 2; ctx.stroke();
  }

  function render() {
    // background
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0a1524"); g.addColorStop(0.55, "#08101c"); g.addColorStop(1, "#05090f");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // grid
    ctx.strokeStyle = "rgba(120,180,255,.05)"; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    ctx.save();
    if (S.shake > 0) ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);

    const off = camOffset();

    // ground haze for depth
    const haze = ctx.createLinearGradient(0, H - 240, 0, H);
    haze.addColorStop(0, "rgba(80,160,255,0)");
    haze.addColorStop(1, "rgba(80,160,255,.10)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, H - 240, W, 240);

    // tower
    for (let i = 0; i < S.blocks.length; i++) {
      const b = S.blocks[i];
      const y = FLOOR_Y - (i - off) * BH;
      if (y < -BH || y > H + BH) continue;
      drawBlock(b.x, y, b.w, palette(i), i === S.blocks.length - 1);
    }

    // moving block
    if (S.screen === "playing" && S.moving && S.running) {
      const topY = FLOOR_Y - (S.n - 1 - off) * BH;
      const hoverY = topY - 150;
      // ghost preview at the landing row
      ctx.save();
      ctx.globalAlpha = 0.12;
      drawBlock(S.moving.x, topY, S.moving.w, palette(S.n), false);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,.42)";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.strokeRect(S.moving.x + 1, topY + 1, S.moving.w - 2, BH - 2);
      ctx.setLineDash([]);
      ctx.restore();
      // guide line from the incoming block down to the tower
      ctx.strokeStyle = "rgba(255,255,255,.10)";
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.moveTo(S.moving.x + S.moving.w / 2, hoverY + BH);
      ctx.lineTo(S.moving.x + S.moving.w / 2, topY);
      ctx.stroke();
      ctx.setLineDash([]);
      drawBlock(S.moving.x, hoverY, S.moving.w, palette(S.n), true);
    }

    // falling block
    if (S.falling) drawBlock(S.falling.x, FLOOR_Y - (S.n - off) * BH + S.falling.y, S.falling.w, ["#ff5a6e", "#a01f30"], false);

    // particles
    for (const p of S.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.col;
      ctx.fillRect(p.x, p.y, 5, 5);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // HUD (kept clear of phone notches / status bars)
    ctx.fillStyle = "#eaf3ff";
    ctx.font = "700 26px system-ui,-apple-system,Segoe UI,sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("HEIGHT", 40, 116);
    ctx.textAlign = "right";
    ctx.fillText("SCORE", W - 40, 116);
    ctx.font = "900 52px system-ui,-apple-system,Segoe UI,sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#7cf0c0";
    ctx.fillText(String(Math.max(0, S.n - 1)), 40, 172);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffe066";
    ctx.fillText(String(S.score), W - 40, 172);

    if (S.combo > 1) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffe066";
      ctx.font = "900 40px system-ui,sans-serif";
      ctx.fillText("PERFECT ×" + S.combo, W / 2, 236);
    }

    if (S.screen === "menu") drawMenu();
    if (S.screen === "over") drawOver();
  }

  function panel(title, lines, cta) {
    ctx.fillStyle = "rgba(4,8,14,.86)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#eaf3ff";
    ctx.font = "900 64px system-ui,sans-serif";
    ctx.fillText(title, W / 2, H / 2 - 120);
    ctx.font = "500 26px system-ui,sans-serif";
    ctx.fillStyle = "#9fb8d4";
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], W / 2, H / 2 - 50 + i * 42);
    const bw = 320, bh = 92, bx = (W - bw) / 2, by = H / 2 + 110;
    const grd = ctx.createLinearGradient(bx, by, bx, by + bh);
    grd.addColorStop(0, "#ffe066"); grd.addColorStop(1, "#e0a12a");
    ctx.fillStyle = grd;
    ctx.beginPath();
    const r = 18;
    ctx.moveTo(bx + r, by); ctx.lineTo(bx + bw - r, by); ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
    ctx.lineTo(bx + bw, by + bh - r); ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
    ctx.lineTo(bx + r, by + bh); ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
    ctx.lineTo(bx, by + r); ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#1a1206";
    ctx.font = "900 40px system-ui,sans-serif";
    ctx.fillText(cta, W / 2, by + 60);
  }

  function drawMenu() {
    panel("STACK RUSH", ["Tap when the block lines up.", "Stack higher, score faster.", "Best: " + S.best], "PLAY");
  }
  function drawOver() {
    panel("GAME OVER", ["Height " + (S.n - 1) + "  ·  Score " + S.score, "Best " + S.best, S.perfects + " perfect drops"], "PLAY AGAIN");
  }

  // ---------- loop ----------
  let last = 0;
  function frame(ts) {
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    if (S.adPaused) { requestAnimationFrame(frame); return; }
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // ---------- input ----------
  function inButton(px, py) {
    const bw = 320, bh = 92, bx = (W - bw) / 2, by = H / 2 + 110;
    return px >= bx && px <= bx + bw && py >= by && py <= by + bh;
  }
  function toLocal(ev) {
    const r = canvas.getBoundingClientRect();
    const cx = (ev.clientX - r.left) / r.width;
    const cy = (ev.clientY - r.top) / r.height;
    return { x: cx * W, y: cy * H };
  }
  function onTap(ev) {
    ev.preventDefault();
    const p = toLocal(ev);
    if (S.screen === "menu") { if (inButton(p.x, p.y) || true) startGame(); return; }
    if (S.screen === "over") { if (inButton(p.x, p.y) || true) startGame(); return; }
    drop();
  }
  canvas.addEventListener("pointerdown", onTap, { passive: false });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowDown" || e.code === "Enter") {
      e.preventDefault();
      if (S.screen === "playing") drop(); else startGame();
    }
    if (e.key === "m" || e.key === "M") S.mute = !S.mute;
  });

  // ---------- resize ----------
  function resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const s = Math.min(vw / W, vh / H);
    scale = s;
    canvas.style.width = Math.floor(W * s) + "px";
    canvas.style.height = Math.floor(H * s) + "px";
    ox = (vw - W * s) / 2; oy = (vh - H * s) / 2;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);

  // ---------- boot ----------
  loadBest();
  resize();
  CG.init();
  S.moving = null;
  requestAnimationFrame(frame);

  // debug hooks for QA automation
  window.__stack = S;
  window.__stackDebug = {
    start: startGame,
    drop: drop,
    align: (off) => { if (S.moving) S.moving.x = S.blocks[S.blocks.length - 1].x + (off || 0); },
    state: () => ({ screen: S.screen, n: S.n, score: S.score, best: S.best, w: S.moving ? S.moving.w : 0 }),
  };
})();
