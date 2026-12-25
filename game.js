/* Hold the Angle — Game Loop, Dusk Sky Fort Renderer, Audio & Screens */
(function () {
  'use strict';

  const STORAGE_PREFIX = 'hold-the-angle:';
  const GATE_LABELS = ['A', 'B', 'C', 'D', 'E'];
  const TAG_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const COUNTDOWN_MS = 3000;
  const RESULT_IDLE_MS = 25000;
  const BOARD_POLL_MS = 2000;
  const RESULT_GUARD_MS = 700;
  const PACE_LENGTH = Math.floor(Logic.ROUND_MS / 1000) + 1; // 46 values: index 0..45

  // DOM refs
  const appEl = document.getElementById('app');
  const canvas = document.getElementById('arena');
  const ctx = canvas.getContext('2d', { alpha: false });

  const hudEl = document.getElementById('hud');
  const hudTimeEl = document.getElementById('hud-time');
  const hudTimeWrapEl = hudTimeEl.closest('.hud-time');
  const hudScoreEl = document.getElementById('hud-score');
  const hudStreakEl = document.getElementById('hud-streak');
  const hudMultEl = document.getElementById('hud-mult');
  const hudVsWrapEl = document.getElementById('hud-vs-wrap');
  const hudVsEl = document.getElementById('hud-vs');

  const muteBtn = document.getElementById('mute-btn');

  const screenAttract = document.getElementById('screen-attract');
  const attractDayEl = document.getElementById('attract-day');
  const attractListEl = document.getElementById('attract-list');
  const attractEmptyEl = document.getElementById('attract-empty');
  const playBtn = document.getElementById('play-btn');

  const screenCountdown = document.getElementById('screen-countdown');
  const countdownNumEl = document.getElementById('countdown-num');

  const screenResult = document.getElementById('screen-result');
  const resultTitleEl = document.getElementById('result-title');
  const resultScoreEl = document.getElementById('result-score');
  const resultRankEl = document.getElementById('result-rank');
  const statReactionEl = document.getElementById('stat-reaction');
  const statPreaimEl = document.getElementById('stat-preaim');
  const statDisciplineEl = document.getElementById('stat-discipline');
  const statClearedEl = document.getElementById('stat-cleared');

  const tagEntryEl = document.getElementById('tag-entry');
  const tagInputs = [
    document.getElementById('tag-char-0'),
    document.getElementById('tag-char-1'),
    document.getElementById('tag-char-2'),
  ];
  const tagStepBtns = Array.from(document.querySelectorAll('.tag-step'));
  const saveTagBtn = document.getElementById('save-tag-btn');
  const tagErrorEl = document.getElementById('tag-error');
  const tagSavedMsgEl = document.getElementById('tag-saved-msg');

  const playAgainBtn = document.getElementById('play-again-btn');
  const doneBtn = document.getElementById('done-btn');

  const screenBoard = document.getElementById('screen-board');
  const boardDayEl = document.getElementById('board-day');
  const boardListEl = document.getElementById('board-list');
  const boardEmptyEl = document.getElementById('board-empty');

  // Reduced motion media query
  const reducedMotionMQ = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };
  const isReducedMotion = () => Boolean(reducedMotionMQ.matches);

  // Viewport state (CSS pixels)
  let viewW = 1280;
  let viewH = 720;
  let dpr = 1;
  let gateRects = [];
  let fortScene = null;

  // Game & screen state
  let screen = 'attract';
  let currentDay = Logic.dayKey(new Date());
  let memoryBoards = Object.create(null);
  let storageFailed = false;

  // Round state
  let countdownStart = 0;
  let lastCountdownNum = 0;
  let roundStart = 0;
  let roundMs = 0;
  let score = 0;
  let combo = 0;
  let schedule = [];
  let leader = null;
  let pace = new Array(PACE_LENGTH).fill(0);
  let lastRecordedSec = 0;
  let stats = emptyStats();
  let resultLastInput = 0;
  let pendingEntry = null;
  let tagSaved = false;
  let lastHUDTime = '';
  let lastHUDScore = -1;
  let lastHUDStreak = -1;
  let lastHUDVsText = '';
  let lastBoardSignature = '';

  // Pointer & crosshair state (CSS pixels)
  let pointerX = 640;
  let pointerY = 360;
  let pointerActive = false;
  let recoil = 0;

  // Feedback state (bounded, cleared each round)
  let particles = [];
  let floatingTexts = [];
  let shakeTime = 0;
  let shakeIntensity = 0;
  let flashTime = 0;
  let flashColor = 'rgba(255, 70, 80, 0.32)';
  let gatePulses = [0, 0, 0, 0, 0];

  // Ambient scene data (generated deterministically once)
  const stars = buildStars(52);
  const cloudsFar = buildCloudBand(7, 0.14, 0.34, 6, 0.85, 11);
  const cloudsMid = buildCloudBand(8, 0.42, 0.62, 11, 1.0, 29);
  const cloudsLow = buildCloudBand(9, 0.72, 0.96, 16, 1.15, 53);

  // Audio (single AudioContext, created on first press)
  let audioCtx = null;
  let muted = false;
  let noiseBuffer = null;

  // Gate pitch frequencies (neutral across foe & friend — only subtle spatial pitch per gate)
  const GATE_CALL_FREQS = [392.0, 440.0, 493.88, 554.37, 659.25];

  function emptyStats() {
    return {
      hits: 0,
      foes: 0,
      friends: 0,
      friendsHit: 0,
      preaimed: 0,
      reactionTotal: 0,
    };
  }

  // Deterministic PRNG for decorative sky elements (separate from Logic)
  function sceneRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildStars(count) {
    const rng = sceneRng(1337);
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push({
        x: rng(),
        y: rng() * 0.44,
        r: 0.7 + rng() * 1.45,
        phase: rng() * Math.PI * 2,
        speed: 0.6 + rng() * 1.4,
        alpha: 0.25 + rng() * 0.55,
      });
    }
    return out;
  }

  function buildCloudBand(count, minY, maxY, speedBase, scaleBase, seed) {
    const rng = sceneRng(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
      const puffs = [];
      const puffCount = 3 + Math.floor(rng() * 3);
      for (let p = 0; p < puffCount; p++) {
        const px = (p / (puffCount - 1) - 0.5) * 1.1 + (rng() - 0.5) * 0.16;
        const pr = 0.28 + (1 - Math.abs(px)) * 0.24 + rng() * 0.08;
        puffs.push({ x: px, y: (rng() - 0.5) * 0.12, r: pr });
      }
      out.push({
        x: i / count + (rng() - 0.5) * 0.08,
        y: minY + rng() * (maxY - minY),
        w: (0.16 + rng() * 0.18) * scaleBase,
        h: (0.055 + rng() * 0.055) * scaleBase,
        speed: (speedBase * (0.65 + rng() * 0.7)) / 1000,
        puffs,
      });
    }
    return out;
  }

  // -------------------- Storage helpers --------------------
  function storageKey(day) {
    return STORAGE_PREFIX + day;
  }

  function readBoard(day) {
    const d = day || Logic.dayKey(new Date());
    // After a failed write, storage is behind memory, so memory wins.
    if (storageFailed) return (memoryBoards[d] || []).slice();
    try {
      const raw = window.localStorage.getItem(storageKey(d));
      const parsed = raw === null ? [] : Logic.parseBoard(raw);
      memoryBoards[d] = parsed;
      return parsed;
    } catch {
      return memoryBoards[d] ? memoryBoards[d].slice() : [];
    }
  }

  function writeBoardEntry(day, entry) {
    // Re-read right before writing as required by SPEC.md
    const latest = readBoard(day);
    const updated = Logic.addEntry(latest, entry);
    memoryBoards[day] = updated;
    try {
      window.localStorage.setItem(storageKey(day), JSON.stringify(updated));
    } catch {
      storageFailed = true;
    }
    return updated;
  }

  function clearBoard(day) {
    memoryBoards[day] = [];
    try {
      window.localStorage.removeItem(storageKey(day));
    } catch {
      // Ignore storage errors
    }
  }

  function rankOfEntry(board, entry) {
    for (let i = 0; i < board.length; i++) {
      if (board[i].at === entry.at && board[i].tag === entry.tag && board[i].score === entry.score) {
        return i + 1;
      }
    }
    return null;
  }

  function previewRank(board, s) {
    if (s <= 0) return null;
    let rank = 1;
    for (let i = 0; i < board.length; i++) {
      if (board[i].score >= s) rank++;
    }
    return rank <= Logic.BOARD_SIZE ? rank : null;
  }

  function qualifiesTop10(board, s) {
    if (s <= 0) return false;
    return board.length < Logic.BOARD_SIZE || s > board[board.length - 1].score;
  }

  // -------------------- Audio helpers --------------------
  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      audioCtx = new AC();
      // Short filtered noise buffer for crisp percussion/pops
      const sr = audioCtx.sampleRate;
      const len = Math.floor(sr * 0.12);
      noiseBuffer = audioCtx.createBuffer(1, len, sr);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.035));
      }
    } catch {
      audioCtx = null;
    }
  }

  function playTone(freq, duration, type, gainPeak, endFreq, delay) {
    if (muted || !audioCtx || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime + (delay || 0);
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playNoiseBurst(duration, gainPeak, filterFreq) {
    if (muted || !audioCtx || !noiseBuffer || audioCtx.state !== 'running') return;
    const now = audioCtx.currentTime;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq || 1600, now);
    filter.Q.setValueAtTime(1.1, now);
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  function sfxCall(gateIndex) {
    const f = GATE_CALL_FREQS[gateIndex % GATE_CALL_FREQS.length];
    playTone(f, 0.14, 'sine', 0.12, f * 1.03);
    playTone(f * 2, 0.08, 'triangle', 0.045, f * 2);
  }

  function sfxHitFoe(mult) {
    const boost = 1 + (mult - 1) * 0.16;
    playNoiseBurst(0.06, 0.14, 2200 * boost);
    playTone(540 * boost, 0.09, 'triangle', 0.14, 980 * boost);
    playTone(810 * boost, 0.12, 'sine', 0.07, 1220 * boost, 0.025);
  }

  function sfxHitFriend() {
    playTone(170, 0.28, 'sawtooth', 0.14, 92);
    playTone(158, 0.28, 'square', 0.08, 86);
  }

  function sfxMiss() {
    playNoiseBurst(0.05, 0.07, 520);
    playTone(190, 0.08, 'triangle', 0.07, 110);
  }

  function sfxCountdown(num) {
    playTone(num === 1 ? 587.33 : 440, 0.12, 'triangle', 0.11);
  }

  function sfxRoundStart() {
    playTone(523.25, 0.16, 'triangle', 0.11);
    playTone(659.25, 0.2, 'triangle', 0.11, 659.25, 0.05);
    playTone(783.99, 0.28, 'sine', 0.1, 783.99, 0.1);
  }

  function sfxRoundEnd() {
    playTone(783.99, 0.16, 'triangle', 0.1, 783.99, 0);
    playTone(659.25, 0.16, 'triangle', 0.1, 659.25, 0.1);
    playTone(523.25, 0.22, 'triangle', 0.1, 523.25, 0.2);
    playTone(1046.5, 0.42, 'sine', 0.09, 1046.5, 0.3);
  }

  function setMute(nextMuted) {
    muted = Boolean(nextMuted);
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  // -------------------- Layout & Geometry --------------------
  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function computeLayout() {
    dpr = clamp(window.devicePixelRatio || 1, 1, 3);
    viewW = Math.max(320, window.innerWidth);
    viewH = Math.max(320, window.innerHeight);

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isNarrow = viewW < 640;
    const usableTop = isNarrow ? 76 : clamp(viewH * 0.14, 82, 145); // room for the HUD
    const usableBottom = viewH * 0.87;
    const usableH = Math.max(200, usableBottom - usableTop);

    let specs;
    let baseW;
    if (isNarrow) {
      // Staggered W-shape layout keeps all 5 gates large and non-overlapping at 390px wide
      baseW = clamp(Math.min(viewW * 0.21, usableH * 0.24), 56, 110);
      specs = [
        { cx: 0.17, cy: usableTop + usableH * 0.26, depth: 0.90 },
        { cx: 0.34, cy: usableTop + usableH * 0.72, depth: 1.00 },
        { cx: 0.50, cy: usableTop + usableH * 0.18, depth: 0.84 },
        { cx: 0.66, cy: usableTop + usableH * 0.72, depth: 1.00 },
        { cx: 0.83, cy: usableTop + usableH * 0.26, depth: 0.90 },
      ];
    } else {
      // Sweeping sky-fort skyline across landscape screens (1024x600 up to 4K)
      baseW = clamp(Math.min(viewW * 0.112, usableH * 0.30), 66, 360);
      specs = [
        { cx: 0.14, cy: usableTop + usableH * 0.48, depth: 0.92 },
        { cx: 0.32, cy: usableTop + usableH * 0.26, depth: 0.80 },
        { cx: 0.50, cy: usableTop + usableH * 0.52, depth: 1.08 },
        { cx: 0.68, cy: usableTop + usableH * 0.28, depth: 0.82 },
        { cx: 0.86, cy: usableTop + usableH * 0.49, depth: 0.94 },
      ];
    }

    gateRects = specs.map((sp) => {
      const w = Math.round(baseW * sp.depth);
      const h = Math.round(w * 1.28);
      const x = Math.round(sp.cx * viewW - w / 2);
      const y = Math.round(sp.cy - h / 2);
      return {
        x,
        y,
        width: w,
        height: h,
        left: x,
        top: y,
        right: x + w,
        bottom: y + h,
        cx: x + w / 2,
        cy: y + h / 2,
        depth: sp.depth,
      };
    });

    // Precompute decorative fort masonry towers around each gate
    fortScene = gateRects.map((g, idx) => {
      const padX = Math.round(g.width * 0.48);
      const padTop = Math.round(g.height * 0.42);
      const towerH = Math.round(g.height * 2.25 + (idx === 2 ? g.height * 0.45 : 0));
      const tx = g.x - padX;
      const ty = g.y - padTop;
      const tw = g.width + padX * 2;
      const th = towerH;
      // Compute brick seam offsets once for crisp zero-GC drawing
      const bricks = [];
      const rowH = Math.max(12, Math.round(g.width * 0.17));
      const rows = Math.min(18, Math.ceil(th / rowH));
      const rng = sceneRng(700 + idx * 97);
      for (let r = 0; r < rows; r++) {
        const y = ty + r * rowH;
        const offset = (r % 2) * (rowH * 0.9);
        for (let bx = tx + offset; bx < tx + tw; bx += rowH * 1.9) {
          if (rng() > 0.32) {
            bricks.push({ x: bx, y, w: Math.min(rowH * 1.65, tx + tw - bx), h: rowH - 2, shade: rng() });
          }
        }
      }
      return { tx, ty, tw, th, rowH, bricks, hasFlag: idx === 1 || idx === 2 || idx === 3 };
    });
  }

  function isPointInRect(px, py, r) {
    return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
  }

  function getGateAt(px, py) {
    for (let i = 0; i < gateRects.length; i++) {
      if (isPointInRect(px, py, gateRects[i])) return i;
    }
    return -1;
  }

  function copyGateRect(i) {
    if (i < 0 || i >= gateRects.length) return null;
    const r = gateRects[i];
    return {
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
    };
  }

  // -------------------- Screens & UI rendering --------------------
  function showScreen(next) {
    screen = next;
    appEl.setAttribute('data-screen', next);

    screenAttract.hidden = next !== 'attract';
    screenCountdown.hidden = next !== 'countdown';
    screenResult.hidden = next !== 'result';
    screenBoard.hidden = next !== 'board';
    hudEl.hidden = next !== 'play';
    muteBtn.hidden = next === 'board';

    if (next === 'attract') {
      renderAttractBoard();
    } else if (next === 'board') {
      lastBoardSignature = '';
      renderFullBoard(true);
    }
  }

  function appendScoreCells(li, rank, row) {
    const cells = [
      ['score-rank', '#' + rank],
      ['score-tag', row.tag],
      ['score-val', row.score.toLocaleString()],
    ];
    for (const [className, text] of cells) {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = text;
      li.appendChild(span);
    }
  }

  function renderAttractBoard() {
    currentDay = Logic.dayKey(new Date());
    attractDayEl.textContent = currentDay;
    const board = readBoard(currentDay);
    const top5 = board.slice(0, 5);

    attractListEl.textContent = '';
    if (top5.length === 0) {
      attractEmptyEl.hidden = false;
      return;
    }
    attractEmptyEl.hidden = true;
    for (let i = 0; i < top5.length; i++) {
      const row = top5[i];
      const li = document.createElement('li');
      li.className = 'score-row' + (i === 0 ? ' is-first' : '');
      appendScoreCells(li, i + 1, row);
      attractListEl.appendChild(li);
    }
  }

  function renderFullBoard(force) {
    const day = Logic.dayKey(new Date());
    currentDay = day;
    const board = readBoard(day);
    const sig = day + '|' + board.map((r) => r.tag + ':' + r.score + ':' + r.at).join(',');
    if (!force && sig === lastBoardSignature) return;
    lastBoardSignature = sig;

    boardDayEl.textContent = day;
    boardListEl.textContent = '';
    if (board.length === 0) {
      boardEmptyEl.hidden = false;
      return;
    }
    boardEmptyEl.hidden = true;

    for (let i = 0; i < board.length; i++) {
      const row = board[i];
      const li = document.createElement('li');
      let cls = 'full-score-row';
      if (i === 0) cls += ' is-podium-1';
      else if (i === 1) cls += ' is-podium-2';
      else if (i === 2) cls += ' is-podium-3';
      li.className = cls;
      appendScoreCells(li, i + 1, row);
      boardListEl.appendChild(li);
    }
  }

  function updateHUD(ms) {
    const leftSec = Math.max(0, (Logic.ROUND_MS - ms) / 1000);
    const timeStr = leftSec.toFixed(1);
    if (timeStr !== lastHUDTime) {
      lastHUDTime = timeStr;
      hudTimeEl.textContent = timeStr;
      hudTimeWrapEl.classList.toggle('is-low', leftSec <= 5);
    }

    if (score !== lastHUDScore) {
      lastHUDScore = score;
      hudScoreEl.textContent = score.toLocaleString();
    }

    if (combo !== lastHUDStreak) {
      lastHUDStreak = combo;
      hudStreakEl.textContent = String(combo);
      hudMultEl.textContent = '\u00d7' + Logic.multiplier(combo);
    }

    if (leader) {
      const targetPace = Logic.paceAt(leader.pace, ms);
      if (targetPace !== null) {
        const diff = score - targetPace;
        const label = diff > 0 ? '+' + diff : String(diff);
        if (label !== lastHUDVsText) {
          lastHUDVsText = label;
          hudVsEl.textContent = label;
          hudVsWrapEl.classList.toggle('is-ahead', diff > 0);
          hudVsWrapEl.classList.toggle('is-behind', diff < 0);
        }
        hudVsWrapEl.hidden = false;
      } else {
        hudVsWrapEl.hidden = true;
      }
    } else {
      hudVsWrapEl.hidden = true;
    }
  }

  // -------------------- Round lifecycle --------------------
  function startCountdown() {
    ensureAudio();
    currentDay = Logic.dayKey(new Date());
    const board = readBoard(currentDay);
    leader = board.length > 0 ? board[0] : null;

    countdownStart = performance.now();
    lastCountdownNum = 3;
    countdownNumEl.textContent = '3';
    particles.length = 0;
    floatingTexts.length = 0;
    shakeTime = 0;
    flashTime = 0;
    gatePulses.fill(0);
    recoil = 0;

    showScreen('countdown');
    sfxCountdown(3);
  }

  function startPlay(exactStartTime) {
    roundStart = exactStartTime;
    roundMs = 0;
    score = 0;
    combo = 0;
    pace = new Array(PACE_LENGTH).fill(0);
    pace[0] = 0;
    lastRecordedSec = 0;
    stats = emptyStats();
    particles.length = 0;
    floatingTexts.length = 0;
    gatePulses.fill(0);
    shakeTime = 0;
    flashTime = 0;
    recoil = 0;

    lastHUDTime = '';
    lastHUDScore = -1;
    lastHUDStreak = -1;
    lastHUDVsText = '';

    const rawEvents = Logic.buildSchedule(currentDay);
    schedule = rawEvents.map((ev) => {
      if (ev.kind === 'foe') stats.foes++;
      else stats.friends++;
      return {
        id: ev.id,
        gate: ev.gate,
        kind: ev.kind,
        callAt: ev.callAt,
        showAt: ev.showAt,
        hideAt: ev.hideAt,
        state: 'waiting',
        preaimed: null,
        soundPlayed: false,
      };
    });

    if (!pointerActive) {
      pointerX = viewW / 2;
      pointerY = viewH / 2;
    }

    updateHUD(0);
    showScreen('play');
    sfxRoundStart();
  }

  function recordPaceUpTo(ms) {
    const targetSec = Math.min(PACE_LENGTH - 1, Math.floor(Math.max(0, ms) / 1000));
    while (lastRecordedSec < targetSec) {
      lastRecordedSec++;
      pace[lastRecordedSec] = score;
    }
  }

  function advanceEvents(ms) {
    for (let i = 0; i < schedule.length; i++) {
      const ev = schedule[i];
      if (ev.state === 'hit' || ev.state === 'gone') continue;

      if (ms < ev.callAt) continue;

      if (ev.state === 'waiting' && ms >= ev.callAt) {
        ev.state = 'called';
        if (!ev.soundPlayed) {
          ev.soundPlayed = true;
          if (ms < ev.showAt) sfxCall(ev.gate);
        }
      }

      if (ev.state === 'called' && ms >= ev.showAt) {
        ev.state = 'visible';
        if (ev.preaimed === null) {
          ev.preaimed = pointerActive && isPointInRect(pointerX, pointerY, gateRects[ev.gate]);
        }
      }

      if (ev.state === 'visible' && ms >= ev.hideAt) {
        ev.state = 'gone';
        const gr = gateRects[ev.gate];
        const oldCombo = combo;
        if (ev.kind === 'foe') {
          combo = 0;
          gatePulses[ev.gate] = 0.5;
          spawnFloatingText(gr.cx, gr.top - 44, oldCombo >= 3 ? 'STREAK LOST' : 'ESCAPED', '#ff9da6');
          playTone(170, 0.12, 'sine', 0.035, 130);
        } else {
          spawnFloatingText(gr.cx, gr.top - 44, 'GOOD HOLD', '#9ae0ff');
          playTone(740, 0.12, 'sine', 0.035, 880);
        }
      }
    }
  }

  function finishRound() {
    advanceEvents(Logic.ROUND_MS);
    recordPaceUpTo(Logic.ROUND_MS);
    while (lastRecordedSec < PACE_LENGTH - 1) {
      lastRecordedSec++;
      pace[lastRecordedSec] = score;
    }

    sfxRoundEnd();

    const summary = Logic.summarize(stats);
    const board = readBoard(currentDay);
    const entersTop10 = qualifiesTop10(board, score);
    const estRank = previewRank(board, score);

    resultTitleEl.textContent = summary.title;
    resultScoreEl.textContent = score.toLocaleString();
    resultRankEl.textContent = estRank ? '#' + estRank + ' TODAY' : (score > 0 ? 'OUTSIDE TOP 10' : 'NO SCORE');

    statReactionEl.textContent = summary.reaction !== null ? summary.reaction + ' ms' : '\u2014';
    statPreaimEl.textContent = summary.preaim + '%';
    statDisciplineEl.textContent = summary.discipline + '%';
    statClearedEl.textContent = summary.cleared + '%';

    tagSaved = false;
    tagSavedMsgEl.hidden = true;
    tagErrorEl.hidden = true;

    if (entersTop10) {
      pendingEntry = { score, pace: pace.slice() };
      tagEntryEl.hidden = false;
      tagInputs[0].value = 'A';
      tagInputs[1].value = 'A';
      tagInputs[2].value = 'A';
      updateTagValidity();
    } else {
      pendingEntry = null;
      tagEntryEl.hidden = true;
    }

    resultLastInput = performance.now();
    showScreen('result');

    // Players are still clicking when time runs out. Without this pause the
    // last shots land on SAVE or PLAY AGAIN.
    screenResult.inert = true;
    window.setTimeout(() => {
      screenResult.inert = false;
      if (screen !== 'result') return;
      if (pendingEntry) {
        tagInputs[0].focus();
        tagInputs[0].select();
      } else {
        playAgainBtn.focus();
      }
    }, RESULT_GUARD_MS);
  }

  function cancelToAttract() {
    pendingEntry = null;
    tagSaved = false;
    schedule = [];
    particles.length = 0;
    floatingTexts.length = 0;
    shakeTime = 0;
    flashTime = 0;
    showScreen('attract');
  }

  // -------------------- Tag Entry --------------------
  function getTagString() {
    return tagInputs.map((el) => (el.value || '').toUpperCase()).join('');
  }

  function updateTagValidity() {
    const tag = getTagString();
    const ok = Logic.isTag(tag);
    saveTagBtn.disabled = !ok;
    if (tag.length === 3 && !ok) {
      tagErrorEl.textContent = 'Please choose a different 3-character tag.';
      tagErrorEl.hidden = false;
    } else {
      tagErrorEl.hidden = true;
    }
    return ok;
  }

  function stepTagChar(slotIndex, delta) {
    const input = tagInputs[slotIndex];
    const cur = (input.value || 'A').toUpperCase();
    let idx = TAG_CHARS.indexOf(cur);
    if (idx < 0) idx = 0;
    idx = (idx + delta + TAG_CHARS.length) % TAG_CHARS.length;
    input.value = TAG_CHARS[idx];
    updateTagValidity();
  }

  function savePendingTag() {
    if (!pendingEntry || tagSaved) return;
    const tag = getTagString();
    if (!Logic.isTag(tag)) {
      updateTagValidity();
      return;
    }
    const entry = {
      tag,
      score: pendingEntry.score,
      at: Date.now(),
      pace: pendingEntry.pace,
    };
    const updatedBoard = writeBoardEntry(currentDay, entry);
    const savedRank = rankOfEntry(updatedBoard, entry);

    tagSaved = true;
    pendingEntry = null;
    tagEntryEl.hidden = true;
    tagSavedMsgEl.textContent = savedRank
      ? 'SAVED AS ' + tag + ' \u00b7 #' + savedRank + ' TODAY'
      : 'SAVED AS ' + tag;
    tagSavedMsgEl.hidden = false;
    resultRankEl.textContent = savedRank ? '#' + savedRank + ' TODAY' : resultRankEl.textContent;
    playAgainBtn.focus();
  }

  function markResultInput() {
    if (screen === 'result') {
      resultLastInput = performance.now();
    }
  }

  // -------------------- Feedback Effects --------------------
  function spawnBurst(x, y, color, count, speedScale) {
    const reduced = isReducedMotion();
    const n = reduced ? Math.min(4, count) : count;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
      const spd = (reduced ? 35 : 130 + Math.random() * 210) * (speedScale || 1);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: reduced ? 3.5 : 3 + Math.random() * 4.5,
        life: 0,
        maxLife: reduced ? 0.22 : 0.36 + Math.random() * 0.2,
        color,
      });
    }
    // Shock ring
    particles.push({
      x,
      y,
      ring: true,
      r: 8,
      maxR: reduced ? 38 : 66,
      life: 0,
      maxLife: 0.26,
      color,
    });
  }

  function spawnFloatingText(x, y, text, color, subText) {
    floatingTexts.push({
      x,
      y,
      text,
      subText: subText || '',
      color,
      life: 0,
      maxLife: 0.78,
    });
  }

  function triggerShakeAndFlash(color) {
    if (isReducedMotion()) return;
    shakeTime = 0.28;
    shakeIntensity = 11;
    flashTime = 0.24;
    flashColor = color;
  }

  // -------------------- Input Handling --------------------
  function eventTimeToRoundMs(e) {
    const nowPerf = performance.now();
    // Use event.timeStamp on the same monotonic clock origin as performance.now()
    const ts =
      typeof e.timeStamp === 'number' && Math.abs(nowPerf - e.timeStamp) < 60000
        ? e.timeStamp
        : nowPerf;
    return ts - roundStart;
  }

  function onPointerMove(e) {
    if (e.isPrimary === false) return;
    const rect = canvas.getBoundingClientRect();
    pointerX = e.clientX - rect.left;
    pointerY = e.clientY - rect.top;
    pointerActive = true;
  }

  function onCanvasPointerDown(e) {
    ensureAudio();
    if (e.isPrimary === false) return;
    // Primary button only
    if (e.button !== 0) return;

    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    if (screen !== 'play') {
      pointerX = px;
      pointerY = py;
      pointerActive = true;
      return;
    }

    const evMs = eventTimeToRoundMs(e);
    if (evMs < 0 || evMs >= Logic.ROUND_MS) {
      pointerX = px;
      pointerY = py;
      pointerActive = true;
      return;
    }

    // Advance events using pointer position BEFORE this press so preaimed stays truthful
    recordPaceUpTo(evMs);
    advanceEvents(Math.max(roundMs, evMs));

    pointerX = px;
    pointerY = py;
    pointerActive = true;

    if (!isReducedMotion()) recoil = 1.0;

    const hitGate = getGateAt(px, py);

    // Check if there is a visible target in this gate
    let visibleEv = null;
    let calledEv = null;
    if (hitGate >= 0) {
      for (let i = 0; i < schedule.length; i++) {
        const ev = schedule[i];
        if (ev.gate !== hitGate) continue;
        if (ev.state === 'visible' && evMs >= ev.showAt && evMs < ev.hideAt) {
          visibleEv = ev;
          break;
        }
        if (ev.state === 'called' && evMs >= ev.callAt && evMs < ev.showAt) {
          calledEv = ev;
        }
      }
    }

    if (visibleEv) {
      const reactionMs = Math.max(0, evMs - visibleEv.showAt);
      const wasPreaimed = Boolean(visibleEv.preaimed);
      const oldMult = Logic.multiplier(combo);
      const res = Logic.scoreHit({
        kind: visibleEv.kind,
        reactionMs,
        preaimed: wasPreaimed,
        combo,
      });

      visibleEv.state = 'hit';
      score = Math.max(0, score + res.points);
      combo = res.combo;

      const gr = gateRects[visibleEv.gate];
      if (visibleEv.kind === 'foe') {
        const mult = Logic.multiplier(combo);
        stats.hits++;
        stats.reactionTotal += reactionMs;
        if (wasPreaimed) stats.preaimed++;
        sfxHitFoe(Logic.multiplier(combo));
        spawnBurst(gr.cx, gr.cy, '#ffd166', 14, 1.05);
        spawnBurst(gr.cx, gr.cy, '#ff4d5e', 10, 0.85);
        spawnFloatingText(
          gr.cx,
          gr.top + gr.height * 0.25,
          '+' + res.points,
          '#ffe08a',
          wasPreaimed ? 'PRE-AIM' : Math.round(reactionMs) + ' ms'
        );
        if (mult > oldMult) {
          spawnFloatingText(gr.cx, gr.top - 44, '\u00d7' + mult + ' STREAK', '#ffe08a');
          if (!isReducedMotion()) spawnBurst(gr.cx, gr.top - 44, '#ffe08a', 6, 0.55);
        }
      } else {
        stats.friendsHit++;
        sfxHitFriend();
        spawnBurst(gr.cx, gr.cy, '#5cc8ff', 14, 1.15);
        spawnBurst(gr.cx, gr.cy, '#ff5f6d', 12, 1.0);
        spawnFloatingText(gr.cx, gr.top + gr.height * 0.25, String(res.points), '#ff9da6', 'FRIENDLY FIRE');
        triggerShakeAndFlash('rgba(255, 58, 72, 0.34)');
      }
      updateHUD(Math.max(roundMs, evMs));
      return;
    }

    // Touch on a glowing (called) gate only moves the aim — no miss penalty
    if (e.pointerType === 'touch' && calledEv) {
      return;
    }

    // Otherwise: miss penalty
    score = Math.max(0, score + Logic.MISS_POINTS);
    combo = 0;
    sfxMiss();
    spawnBurst(px, py, 'rgba(220, 210, 240, 0.85)', 6, 0.55);
    spawnFloatingText(px, py - 14, String(Logic.MISS_POINTS), '#d7c7e8');
    updateHUD(Math.max(roundMs, evMs));
  }

  function onGlobalKeyDown(e) {
    if (screen === 'result') {
      markResultInput();
    }

    const active = document.activeElement;
    const typingInTag = active && active.classList && active.classList.contains('tag-input');

    // Ctrl+Shift+Delete on attract clears today's board after confirm
    if (screen === 'attract' && e.ctrlKey && e.shiftKey && (e.key === 'Delete' || e.code === 'Delete')) {
      e.preventDefault();
      const day = Logic.dayKey(new Date());
      if (window.confirm("Clear today's leaderboard (" + day + ')?')) {
        clearBoard(day);
        renderAttractBoard();
      }
      return;
    }

    // M toggles mute (except when typing a tag character)
    if (!typingInTag && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'm' || e.key === 'M')) {
      setMute(!muted);
    }
  }

  function onVisibilityChange() {
    if (document.hidden && (screen === 'countdown' || screen === 'play')) {
      cancelToAttract();
    }
  }

  function onStorageEvent(e) {
    const day = Logic.dayKey(new Date());
    if (!e.key || e.key === storageKey(day)) {
      if (screen === 'attract') renderAttractBoard();
      else if (screen === 'board') renderFullBoard(true);
    }
  }

  function onHashChange() {
    if (window.location.hash === '#board') {
      showScreen('board');
    } else if (screen === 'board') {
      showScreen('attract');
    }
  }

  // -------------------- Bind listeners once --------------------
  function bindEvents() {
    window.addEventListener('resize', computeLayout);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('keydown', onGlobalKeyDown);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', onStorageEvent);
    window.addEventListener('hashchange', onHashChange);

    // Reset result idle timer on interaction
    screenResult.addEventListener('pointerdown', markResultInput, { passive: true });
    screenResult.addEventListener('input', markResultInput, { passive: true });

    muteBtn.addEventListener('click', (e) => {
      ensureAudio();
      setMute(!muted);
      e.currentTarget.blur();
    });

    playBtn.addEventListener('click', (e) => {
      if (e.clientX || e.clientY) {
        const rect = canvas.getBoundingClientRect();
        pointerX = e.clientX - rect.left;
        pointerY = e.clientY - rect.top;
        pointerActive = true;
      }
      startCountdown();
    });

    playAgainBtn.addEventListener('click', () => {
      startCountdown();
    });

    doneBtn.addEventListener('click', () => {
      cancelToAttract();
    });

    saveTagBtn.addEventListener('click', () => {
      markResultInput();
      ensureAudio();
      savePendingTag();
    });

    tagStepBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        markResultInput();
        ensureAudio();
        const slot = Number(btn.getAttribute('data-slot'));
        const dir = Number(btn.getAttribute('data-dir'));
        stepTagChar(slot, dir);
      });
    });

    tagInputs.forEach((input, idx) => {
      input.addEventListener('focus', () => {
        markResultInput();
        input.select();
      });

      input.addEventListener('input', () => {
        markResultInput();
        const cleaned = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (cleaned.length > 0) {
          input.value = cleaned.slice(-1);
          if (idx < tagInputs.length - 1) {
            tagInputs[idx + 1].focus();
            tagInputs[idx + 1].select();
          }
        } else {
          input.value = '';
        }
        updateTagValidity();
      });

      input.addEventListener('keydown', (e) => {
        markResultInput();
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          stepTagChar(idx, 1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          stepTagChar(idx, -1);
        } else if (e.key === 'Backspace' && !input.value && idx > 0) {
          tagInputs[idx - 1].focus();
          tagInputs[idx - 1].select();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          savePendingTag();
        }
      });
    });
  }

  // -------------------- Rendering: Dusk Sky Fort --------------------
  function drawSkyAndStars(tSec) {
    const grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0.0, '#101230');
    grad.addColorStop(0.28, '#261e4b');
    grad.addColorStop(0.54, '#562d5d');
    grad.addColorStop(0.75, '#a84d5e');
    grad.addColorStop(0.9, '#e07f57');
    grad.addColorStop(1.0, '#f3b36d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Warm dusk sun halo sinking behind horizon clouds
    const sunX = viewW * 0.5;
    const sunY = viewH * 0.88;
    const sunR = Math.max(viewW, viewH) * 0.36;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, sunR);
    sunGrad.addColorStop(0, 'rgba(255, 228, 158, 0.55)');
    sunGrad.addColorStop(0.32, 'rgba(255, 162, 102, 0.25)');
    sunGrad.addColorStop(1, 'rgba(255, 162, 102, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Stars high in zenith
    const twinkleMult = isReducedMotion() ? 0 : 1;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const tw = 0.65 + 0.35 * Math.sin(tSec * s.speed * twinkleMult + s.phase);
      ctx.fillStyle = 'rgba(255, 246, 226, ' + (s.alpha * tw).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(s.x * viewW, s.y * viewH, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle crescent moon (true vector crescent, blends cleanly with sky gradient)
    const mx = viewW * 0.16;
    const my = viewH * 0.18;
    const mr = clamp(Math.min(viewW, viewH) * 0.032, 14, 34);
    ctx.save();
    ctx.shadowColor = 'rgba(255, 243, 212, 0.45)';
    ctx.shadowBlur = mr * 0.9;
    ctx.fillStyle = 'rgba(255, 243, 212, 0.9)';
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0.55, Math.PI * 2 - 0.55, false);
    ctx.quadraticCurveTo(mx - mr * 0.15, my, mx + Math.cos(0.55) * mr, my + Math.sin(0.55) * mr);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCloudLayer(clouds, tSec, topColor, rimColor, driftScale) {
    const motion = isReducedMotion() ? 0.0 : 1.0;
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      const xNorm = (c.x + tSec * c.speed * motion * driftScale) % 1.4 - 0.2;
      const cx = xNorm * viewW;
      const cy = c.y * viewH;
      const w = c.w * viewW;
      const h = c.h * viewH;

      // Warm underside rim glow
      ctx.fillStyle = rimColor;
      ctx.beginPath();
      for (let p = 0; p < c.puffs.length; p++) {
        const pf = c.puffs[p];
        const px = cx + pf.x * w;
        const py = cy + pf.y * h + h * 0.16;
        const prx = pf.r * w * 0.56;
        const pry = pf.r * h * 1.15;
        ctx.moveTo(px + prx, py);
        ctx.ellipse(px, py, prx, pry, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      // Main cloud body
      ctx.fillStyle = topColor;
      ctx.beginPath();
      for (let p = 0; p < c.puffs.length; p++) {
        const pf = c.puffs[p];
        const px = cx + pf.x * w;
        const py = cy + pf.y * h;
        const prx = pf.r * w * 0.58;
        const pry = pf.r * h * 1.15;
        ctx.moveTo(px + prx, py);
        ctx.ellipse(px, py, prx, pry, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  function drawBridgesAndCurtainWall() {
    if (gateRects.length < 5) return;
    // Lower curtain wall connecting fort towers so it reads as one sky citadel
    ctx.save();
    for (let i = 0; i < gateRects.length - 1; i++) {
      const a = gateRects[i];
      const b = gateRects[i + 1];
      const x1 = a.cx;
      const x2 = b.cx;
      const yTop = Math.max(a.bottom, b.bottom) + Math.min(a.height, b.height) * 0.08;
      const yMid = (a.bottom + b.bottom) * 0.5 - Math.min(a.height, b.height) * 0.06;
      const h = viewH * 0.34;

      ctx.fillStyle = '#25213d';
      ctx.beginPath();
      ctx.moveTo(x1, yMid);
      ctx.lineTo(x2, yMid);
      ctx.lineTo(x2, yTop + h);
      ctx.lineTo(x1, yTop + h);
      ctx.closePath();
      ctx.fill();

      // Sunset rim highlight on top edge of connecting rampart
      ctx.strokeStyle = 'rgba(229, 152, 114, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, yMid + 1);
      ctx.lineTo(x2, yMid + 1);
      ctx.stroke();

      // Arched underpass cutout
      const mx = (x1 + x2) * 0.5;
      const span = Math.abs(x2 - x1) * 0.36;
      ctx.fillStyle = 'rgba(130, 68, 92, 0.32)';
      ctx.beginPath();
      ctx.arc(mx, yMid + span * 0.85, span * 0.55, Math.PI, 0);
      ctx.lineTo(mx + span * 0.55, yTop + h);
      ctx.lineTo(mx - span * 0.55, yTop + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawArchPath(x, y, w, h) {
    const r = w / 2;
    const archCenterY = y + r;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, archCenterY);
    ctx.arc(x + r, archCenterY, r, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  }

  function drawTower(i, tSec) {
    const g = gateRects[i];
    const f = fortScene[i];
    const isCenter = i === 2;
    const isBack = i === 1 || i === 3;

    // Tower shadow-to-highlight masonry gradient
    const wallGrad = ctx.createLinearGradient(f.tx, f.ty, f.tx + f.tw, f.ty + f.th * 0.5);
    if (isBack) {
      wallGrad.addColorStop(0, '#3a3254');
      wallGrad.addColorStop(0.65, '#4b3b5d');
      wallGrad.addColorStop(1, '#5d435f');
    } else if (isCenter) {
      wallGrad.addColorStop(0, '#2c2745');
      wallGrad.addColorStop(0.5, '#42395b');
      wallGrad.addColorStop(1, '#614764');
    } else {
      wallGrad.addColorStop(0, '#282440');
      wallGrad.addColorStop(0.6, '#3d3454');
      wallGrad.addColorStop(1, '#59425e');
    }

    ctx.fillStyle = wallGrad;
    ctx.fillRect(f.tx, f.ty, f.tw, f.th);

    // Subtle procedural stone bricks
    for (let b = 0; b < f.bricks.length; b++) {
      const br = f.bricks[b];
      ctx.fillStyle = br.shade > 0.5 ? 'rgba(255, 214, 180, 0.055)' : 'rgba(12, 9, 26, 0.14)';
      ctx.fillRect(br.x, br.y, br.w, br.h);
    }

    // Battlements / merlons across tower crown
    const merlonCount = 5;
    const slotW = f.tw / (merlonCount * 2 - 1);
    const merlonH = Math.max(10, Math.round(g.width * 0.18));
    for (let m = 0; m < merlonCount; m++) {
      const mx = f.tx + m * slotW * 2;
      ctx.fillStyle = isBack ? '#4c3d60' : '#40375a';
      ctx.fillRect(mx, f.ty - merlonH, slotW, merlonH + 2);
      // Warm dusk edge highlight on top of each merlon
      ctx.fillStyle = 'rgba(244, 179, 126, 0.55)';
      ctx.fillRect(mx, f.ty - merlonH, slotW, 2.5);
    }

    // Right sun-facing rim highlight and left cool shadow edge
    ctx.fillStyle = 'rgba(245, 176, 124, 0.28)';
    ctx.fillRect(f.tx + f.tw - 3, f.ty, 3, f.th);
    ctx.fillStyle = 'rgba(14, 11, 30, 0.42)';
    ctx.fillRect(f.tx, f.ty, 4, f.th);

    // Pennant flag waving on select towers
    if (f.hasFlag) {
      const poleX = g.cx;
      const poleBottom = f.ty - merlonH;
      const poleH = Math.max(22, g.width * 0.34);
      const wave = isReducedMotion() ? 0 : Math.sin(tSec * 2.4 + i * 1.3) * 4;

      ctx.strokeStyle = '#d4b39c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(poleX, poleBottom);
      ctx.lineTo(poleX, poleBottom - poleH);
      ctx.stroke();

      ctx.fillStyle = isCenter ? '#d9694c' : '#8b4e7c';
      ctx.beginPath();
      ctx.moveTo(poleX, poleBottom - poleH);
      ctx.quadraticCurveTo(
        poleX + poleH * 0.45,
        poleBottom - poleH + wave,
        poleX + poleH * 0.85,
        poleBottom - poleH * 0.82 - wave * 0.5
      );
      ctx.lineTo(poleX, poleBottom - poleH * 0.58);
      ctx.closePath();
      ctx.fill();
    }

    // Stone ledge sill beneath gate
    const sillPad = Math.max(6, Math.round(g.width * 0.14));
    const sillH = Math.max(8, Math.round(g.height * 0.085));
    ctx.fillStyle = '#5c4b69';
    ctx.fillRect(g.x - sillPad, g.bottom, g.width + sillPad * 2, sillH);
    ctx.fillStyle = 'rgba(255, 200, 146, 0.48)';
    ctx.fillRect(g.x - sillPad, g.bottom, g.width + sillPad * 2, 2);

    // Flanking warm wall lanterns
    const sconceOffset = g.width * 0.24;
    const sconceY = g.y + g.height * 0.52;
    const flicker = isReducedMotion() ? 1 : 0.88 + 0.12 * Math.sin(tSec * 9.5 + i * 2.1);
    for (const dir of [-1, 1]) {
      const lx = dir < 0 ? g.left - sconceOffset : g.right + sconceOffset;
      const lr = Math.max(8, g.width * 0.18) * flicker;
      const lg = ctx.createRadialGradient(lx, sconceY, 1, lx, sconceY, lr);
      lg.addColorStop(0, 'rgba(255, 224, 138, 0.65)');
      lg.addColorStop(0.5, 'rgba(255, 148, 72, 0.24)');
      lg.addColorStop(1, 'rgba(255, 148, 72, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, sconceY, lr, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffe59c';
      ctx.beginPath();
      ctx.arc(lx, sconceY, Math.max(2, g.width * 0.026), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function findActiveEventForGate(gateIdx) {
    for (let i = 0; i < schedule.length; i++) {
      const ev = schedule[i];
      if (ev.gate === gateIdx && (ev.state === 'called' || ev.state === 'visible')) {
        return ev;
      }
    }
    return null;
  }

  function drawGate(i, tSec) {
    const g = gateRects[i];
    const ev = screen === 'play' ? findActiveEventForGate(i) : null;
    const isCalled = ev && ev.state === 'called';
    const isVisible = ev && ev.state === 'visible';
    const hovered = screen === 'play' && pointerActive && isPointInRect(pointerX, pointerY, g);

    // Outer stone arch frame
    const framePad = Math.max(7, Math.round(g.width * 0.11));
    ctx.save();
    drawArchPath(g.x - framePad, g.y - framePad, g.width + framePad * 2, g.height + framePad);
    ctx.fillStyle = isCalled ? '#7a5a4e' : '#534768';
    ctx.fill();
    ctx.strokeStyle = isCalled ? '#ffcf70' : 'rgba(244, 185, 142, 0.42)';
    ctx.lineWidth = isCalled ? 2.5 : 1.5;
    ctx.stroke();

    // Recessed dark doorway interior
    drawArchPath(g.x, g.y, g.width, g.height);
    const innerGrad = ctx.createLinearGradient(g.x, g.y, g.x, g.bottom);
    if (isCalled) {
      // Neutral warm amber glow — MUST NOT reveal foe vs friend
      const p = ev.showAt > ev.callAt ? clamp((roundMs - ev.callAt) / (ev.showAt - ev.callAt), 0, 1) : 0.5;
      const pulse = isReducedMotion() ? 0.85 : 0.72 + 0.28 * Math.sin(tSec * (11 + p * 8));
      innerGrad.addColorStop(0, 'rgba(255, 204, 102, ' + (0.62 * pulse).toFixed(3) + ')');
      innerGrad.addColorStop(0.55, 'rgba(218, 128, 38, ' + (0.46 * pulse).toFixed(3) + ')');
      innerGrad.addColorStop(1, 'rgba(42, 22, 32, 0.94)');
    } else if (isVisible) {
      // Neutral crisp lit doorway backdrop so both red drone & blue courier pop equally
      innerGrad.addColorStop(0, '#363254');
      innerGrad.addColorStop(0.6, '#231f3a');
      innerGrad.addColorStop(1, '#151226');
    } else {
      innerGrad.addColorStop(0, '#121024');
      innerGrad.addColorStop(0.7, '#1a162f');
      innerGrad.addColorStop(1, '#0d0b1a');
    }
    ctx.fillStyle = innerGrad;
    ctx.fill();

    // Subtle miss/leave decay pulse
    if (gatePulses[i] > 0.01) {
      ctx.fillStyle = 'rgba(255, 107, 107, ' + (gatePulses[i] * 0.28).toFixed(3) + ')';
      ctx.fill();
    }

    // Callout outer halo & pulsing focus ring (strictly neutral amber)
    if (isCalled) {
      const p = ev.showAt > ev.callAt ? clamp((roundMs - ev.callAt) / (ev.showAt - ev.callAt), 0, 1) : 0.5;
      const glow = isReducedMotion() ? 0.85 : 0.7 + 0.3 * Math.sin(tSec * 14);
      ctx.save();
      ctx.shadowColor = '#ffbe4a';
      ctx.shadowBlur = isReducedMotion() ? 14 : 26 * glow;
      ctx.strokeStyle = '#ffd982';
      ctx.lineWidth = Math.max(3, g.width * 0.045);
      drawArchPath(g.x, g.y, g.width, g.height);
      ctx.stroke();
      ctx.restore();

      // Contracting timing ring inside the gate (purely timing cue, neutral amber)
      const ringR = g.width * (0.44 - p * 0.24);
      ctx.strokeStyle = 'rgba(255, 232, 168, ' + (0.45 + 0.45 * p).toFixed(3) + ')';
      ctx.lineWidth = Math.max(2, g.width * 0.028);
      ctx.beginPath();
      ctx.arc(g.cx, g.cy + g.height * 0.05, Math.max(4, ringR), 0, Math.PI * 2);
      ctx.stroke();
    } else if (isVisible) {
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.75)';
      ctx.lineWidth = Math.max(2, g.width * 0.026);
      drawArchPath(g.x, g.y, g.width, g.height);
      ctx.stroke();
    } else if (hovered) {
      ctx.strokeStyle = 'rgba(255, 217, 130, 0.45)';
      ctx.lineWidth = 2;
      drawArchPath(g.x, g.y, g.width, g.height);
      ctx.stroke();
    }

    // Draw target inside gate when visible
    if (isVisible) {
      if (ev.kind === 'foe') {
        drawFoeDrone(g, tSec, ev);
      } else {
        drawFriendCourier(g, tSec, ev);
      }
    }

    // Subtle stone doorway rim shadow inside top
    ctx.restore();

    // Letter plaque (A-E) perched above gate arch keystone
    const badgeW = Math.max(24, Math.round(g.width * 0.34));
    const badgeH = Math.max(22, Math.round(badgeW * 0.86));
    const by = g.y - framePad - badgeH * 0.62;
    const pulseScale = isCalled && !isReducedMotion() ? 1.12 + 0.1 * Math.sin(tSec * 16) : 1;

    ctx.save();
    ctx.translate(g.cx, by + badgeH / 2);
    ctx.scale(pulseScale, pulseScale);

    ctx.fillStyle = isCalled ? '#ffbe4a' : '#231f3b';
    ctx.strokeStyle = isCalled ? '#fff0c4' : 'rgba(255, 214, 152, 0.58)';
    ctx.lineWidth = isCalled ? 2.5 : 1.5;

    roundRectPath(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isCalled ? '#1a1120' : '#fbf6ee';
    ctx.font = '900 ' + Math.round(badgeH * 0.68) + 'px ui-sans-serif, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(GATE_LABELS[i], 0, 1);
    ctx.restore();
  }

  function roundRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // Foe: sharp red triangle-shaped drone with one prominent eye
  function drawFoeDrone(g, tSec, ev) {
    const age = clamp((roundMs - ev.showAt) / 90, 0, 1);
    const pop = isReducedMotion() ? 1 : 0.7 + 0.3 * age;
    const bob = isReducedMotion() ? 0 : Math.sin(tSec * 9 + ev.id) * g.height * 0.025;
    const size = Math.min(g.width * 0.78, g.height * 0.58) * pop;
    const cx = g.cx;
    const cy = g.cy + g.height * 0.06 + bob;

    ctx.save();
    ctx.translate(cx, cy);

    // Thruster glow under triangle
    const thGrad = ctx.createRadialGradient(0, size * 0.44, 1, 0, size * 0.44, size * 0.35);
    thGrad.addColorStop(0, 'rgba(255, 118, 84, 0.85)');
    thGrad.addColorStop(1, 'rgba(255, 70, 84, 0)');
    ctx.fillStyle = thGrad;
    ctx.beginPath();
    ctx.arc(0, size * 0.44, size * 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Outer sharp delta triangle
    const topY = -size * 0.56;
    const botY = size * 0.42;
    const halfW = size * 0.56;

    const bodyGrad = ctx.createLinearGradient(0, topY, 0, botY);
    bodyGrad.addColorStop(0, '#ff5964');
    bodyGrad.addColorStop(0.55, '#db2439');
    bodyGrad.addColorStop(1, '#8f1325');

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#ffd6da';
    ctx.lineWidth = Math.max(2, size * 0.045);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, topY);
    ctx.lineTo(halfW, botY);
    ctx.lineTo(0, botY - size * 0.1);
    ctx.lineTo(-halfW, botY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner armored bevel triangle
    ctx.fillStyle = 'rgba(72, 8, 20, 0.42)';
    ctx.beginPath();
    ctx.moveTo(0, topY + size * 0.2);
    ctx.lineTo(halfW * 0.62, botY - size * 0.16);
    ctx.lineTo(-halfW * 0.62, botY - size * 0.16);
    ctx.closePath();
    ctx.fill();

    // Single cyclops eye
    const eyeY = size * 0.06;
    const eyeR = size * 0.2;
    ctx.fillStyle = '#1b070e';
    ctx.strokeStyle = '#ff9aa3';
    ctx.lineWidth = Math.max(1.2, size * 0.025);
    ctx.beginPath();
    ctx.arc(0, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe082';
    ctx.beginPath();
    ctx.arc(0, eyeY, eyeR * 0.58, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1b070e';
    ctx.beginPath();
    ctx.arc(0, eyeY, eyeR * 0.26, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Friend: smooth blue round courier with a crisp white ring
  function drawFriendCourier(g, tSec, ev) {
    const age = clamp((roundMs - ev.showAt) / 90, 0, 1);
    const pop = isReducedMotion() ? 1 : 0.72 + 0.28 * age;
    const bob = isReducedMotion() ? 0 : Math.sin(tSec * 4.5 + ev.id) * g.height * 0.022;
    const r = Math.min(g.width * 0.34, g.height * 0.26) * pop;
    const cx = g.cx;
    const cy = g.cy + g.height * 0.05 + bob;

    ctx.save();
    ctx.translate(cx, cy);

    // Soft calm aura
    const aura = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.55);
    aura.addColorStop(0, 'rgba(92, 198, 255, 0.38)');
    aura.addColorStop(1, 'rgba(92, 198, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
    ctx.fill();

    // Back half of white ring
    ctx.save();
    ctx.rotate(-0.28);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = Math.max(2.5, r * 0.2);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.32, r * 0.44, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Round blue courier sphere
    const sphGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.36, r * 0.1, 0, 0, r);
    sphGrad.addColorStop(0, '#9ae0ff');
    sphGrad.addColorStop(0.42, '#2998f2');
    sphGrad.addColorStop(1, '#0e4c9c');
    ctx.fillStyle = sphGrad;
    ctx.strokeStyle = '#cbeeff';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp specular shine
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.24, r * 0.14, -0.65, 0, Math.PI * 2);
    ctx.fill();

    // Front half of crisp white ring
    ctx.save();
    ctx.rotate(-0.28);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(3, r * 0.22);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.32, r * 0.44, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawParticlesAndText() {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const u = clamp(p.life / p.maxLife, 0, 1);
      const alpha = 1 - u;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 5 * alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + (p.maxR - p.r) * (1 - Math.pow(1 - u, 2)), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (let i = 0; i < floatingTexts.length; i++) {
      const ft = floatingTexts[i];
      const u = clamp(ft.life / ft.maxLife, 0, 1);
      const alpha = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
      const y = ft.y - u * 44;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontSize = Math.round(clamp(viewW * 0.024, 18, 34));
      ctx.font = '900 ' + fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(12, 10, 24, 0.9)';
      ctx.strokeText(ft.text, ft.x, y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, y);

      if (ft.subText) {
        const subSize = Math.round(fontSize * 0.5);
        ctx.font = '800 ' + subSize + 'px ui-sans-serif, system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(ft.subText, ft.x, y + fontSize * 0.72);
        ctx.fillStyle = '#fbf6ee';
        ctx.fillText(ft.subText, ft.x, y + fontSize * 0.72);
      }
      ctx.restore();
    }
  }

  function drawCrosshair() {
    if (screen !== 'play' || !pointerActive) return;
    const x = pointerX;
    const y = pointerY;
    const r = 11 + recoil * 6;
    const arm = 9;
    const insideGate = getGateAt(x, y) >= 0;
    const mainColor = insideGate ? '#ffe18a' : '#fbf6ee';

    ctx.save();
    ctx.translate(x, y);

    // Dark outer outline for instant readability against bright or dark areas
    ctx.strokeStyle = 'rgba(12, 10, 24, 0.92)';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-(r + arm), 0);
    ctx.lineTo(-r, 0);
    ctx.moveTo(r, 0);
    ctx.lineTo(r + arm, 0);
    ctx.moveTo(0, -(r + arm));
    ctx.lineTo(0, -r);
    ctx.moveTo(0, r);
    ctx.lineTo(0, r + arm);
    ctx.stroke();

    // Bright inner crosshair ticks
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 2.2;
    ctx.stroke(); // same path as the outline

    // Center dot
    ctx.fillStyle = 'rgba(12, 10, 24, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mainColor;
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function renderArena(tSec) {
    ctx.save();

    if (shakeTime > 0 && !isReducedMotion()) {
      const mag = shakeIntensity * (shakeTime / 0.28);
      ctx.translate((Math.random() * 2 - 1) * mag, (Math.random() * 2 - 1) * mag);
    }

    drawSkyAndStars(tSec);
    drawCloudLayer(cloudsFar, tSec, 'rgba(116, 62, 102, 0.65)', 'rgba(248, 178, 128, 0.36)', 0.9);
    drawCloudLayer(cloudsMid, tSec, 'rgba(72, 42, 86, 0.72)', 'rgba(232, 134, 102, 0.34)', 1.25);

    // Low sea of dusk clouds tucked behind gates so no gate is obscured at any screen size
    drawBridgesAndCurtainWall();
    drawCloudLayer(cloudsLow, tSec, 'rgba(34, 22, 54, 0.62)', 'rgba(196, 102, 98, 0.24)', 1.5);

    const order = [1, 3, 0, 4, 2];
    for (let k = 0; k < order.length; k++) {
      const idx = order[k];
      drawTower(idx, tSec);
      drawGate(idx, tSec);
    }

    drawParticlesAndText();

    // Friendly fire screen flash (suppressed under prefers-reduced-motion)
    if (flashTime > 0 && !isReducedMotion()) {
      ctx.save();
      ctx.globalAlpha = clamp(flashTime / 0.24, 0, 1);
      ctx.fillStyle = flashColor;
      ctx.fillRect(-30, -30, viewW + 60, viewH + 60);
      ctx.restore();
    }

    ctx.restore();

    drawCrosshair();
  }

  // -------------------- Single Animation Loop --------------------
  let lastFrameNow = performance.now();

  function tick(now) {
    const dt = Math.min(0.1, Math.max(0, (now - lastFrameNow) / 1000));
    lastFrameNow = now;
    const tSec = now / 1000;

    // Update ephemeral visual effects
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (flashTime > 0) flashTime = Math.max(0, flashTime - dt);
    if (recoil > 0) recoil = Math.max(0, recoil - dt * 8);

    for (let i = 0; i < gatePulses.length; i++) {
      if (gatePulses[i] > 0) gatePulses[i] = Math.max(0, gatePulses[i] - dt * 2.2);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
      } else if (!p.ring) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      floatingTexts[i].life += dt;
      if (floatingTexts[i].life >= floatingTexts[i].maxLife) {
        floatingTexts.splice(i, 1);
      }
    }

    // Screen-specific clock logic
    if (screen === 'countdown') {
      const elapsed = now - countdownStart;
      if (elapsed >= COUNTDOWN_MS) {
        startPlay(countdownStart + COUNTDOWN_MS);
      } else {
        const num = Math.max(1, 3 - Math.floor(elapsed / 1000));
        if (num !== lastCountdownNum) {
          lastCountdownNum = num;
          countdownNumEl.textContent = String(num);
          sfxCountdown(num);
        }
      }
    } else if (screen === 'play') {
      roundMs = Math.max(0, now - roundStart);
      if (roundMs >= Logic.ROUND_MS) {
        roundMs = Logic.ROUND_MS;
        finishRound();
      } else {
        recordPaceUpTo(roundMs);
        advanceEvents(roundMs);
        updateHUD(roundMs);
      }
    } else if (screen === 'result') {
      if (now - resultLastInput >= RESULT_IDLE_MS) {
        // Auto-return to attract after 25s without input; save nothing if tag still pending
        cancelToAttract();
      }
    }

    renderArena(tSec);
    window.requestAnimationFrame(tick);
  }

  // -------------------- Test Hook (read-only getters) --------------------
  const gameHook = {};
  Object.defineProperties(gameHook, {
    screen: {
      enumerable: true,
      get: () => screen,
    },
    score: {
      enumerable: true,
      get: () => score,
    },
    ms: {
      enumerable: true,
      get: () => roundMs,
    },
    events: {
      enumerable: true,
      get: () =>
        schedule.map((ev) => ({
          id: ev.id,
          gate: ev.gate,
          kind: ev.kind,
          callAt: ev.callAt,
          showAt: ev.showAt,
          hideAt: ev.hideAt,
          state: ev.state,
          preaimed: ev.preaimed,
        })),
    },
    gateRect: {
      enumerable: true,
      value: (i) => copyGateRect(i),
    },
  });
  Object.freeze(gameHook);
  Object.defineProperty(window, '__game', {
    value: gameHook,
    writable: false,
    configurable: false,
    enumerable: true,
  });

  // -------------------- Init --------------------
  computeLayout();
  bindEvents();

  // Single 2-second poll for live board updates on second monitor
  window.setInterval(() => {
    if (screen === 'board') {
      renderFullBoard(false);
    } else if (screen === 'attract') {
      const today = Logic.dayKey(new Date());
      if (today !== currentDay) renderAttractBoard();
    }
  }, BOARD_POLL_MS);

  showScreen(window.location.hash === '#board' ? 'board' : 'attract');
  window.requestAnimationFrame(tick);
})();
