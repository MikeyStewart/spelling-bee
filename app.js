(() => {
  "use strict";

  // Roles: "solo" (the public page on its own), "screen" (the audience window
  // a presenter opened) and "preview" (the presenter's embedded copy).
  // Screen and preview follow the presenter over a BroadcastChannel.
  const params = new URLSearchParams(location.search);
  const ROLE = params.has("screen") ? "screen" : params.has("preview") ? "preview" : "solo";
  const FOLLOW = ROLE !== "solo";
  const channel = FOLLOW && "BroadcastChannel" in window ? new BroadcastChannel("spelling-bee") : null;
  if (FOLLOW) document.body.classList.add("follow", "role-" + ROLE);

  const HOT_SECONDS = 5;
  let TITLE, WORDS, SECONDS, TIMER_ON, slides, soundOn;

  function applyConfig(c) {
    TITLE = String(c.title || "Spelling Bee").trim();
    WORDS = (c.words || []).map((w) => String(w).trim()).filter(Boolean);
    SECONDS = Math.max(3, Number(c.secondsPerWord) || 30);
    TIMER_ON = c.timer !== false;
    soundOn = c.sound !== false;
    slides = [{ type: "title", text: TITLE }, ...WORDS.map((w) => ({ type: "word", text: w }))];
    document.title = TITLE;
  }
  applyConfig(window.SPELLING_BEE || {});
  const stage = document.getElementById("stage");
  const controls = document.getElementById("controls");
  const timerBtn = controls.querySelector('[data-action="timer"]');
  const soundBtn = controls.querySelector('[data-action="sound"]');
  const prevBtn = controls.querySelector('[data-action="prev"]');
  const nextBtn = controls.querySelector('[data-action="next"]');
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let index = FOLLOW ? 0 : clampIndex(parseInt(location.hash.slice(1), 10) || 0);
  let scene = null; // { el, sign, panel, bulbs[], mode, sweepStart, flashStart, ...dom refs }
  let timer = freshTimer();
  let busy = false;
  let titleRevealed = false; // the title sign stays dark until the host clicks
  let curtainsOpen = !FOLLOW && index > 0; // a deep link past the title skips the curtains
  let curtainEl = null;
  let pendingGoto = null;   // latest slide request that arrived mid-transition
  let pendingTimer = [];    // clock actions that arrived mid-transition
  const measure = document.createElement("canvas");

  function clampIndex(i) { return Math.min(Math.max(i, 0), slides.length - 1); }
  function freshTimer() { return { state: "idle", remaining: SECONDS * 1000, startedAt: 0, lastTick: null }; }

  // ── Sound (WebAudio, no files) ───────────────────────────
  let audio = null;
  function ctx() {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audio = new AC();
    }
    if (audio && audio.state === "suspended") audio.resume();
    return audio;
  }
  function tone(freq, dur, type, vol, when = 0) {
    const a = ctx();
    if (!a || !soundOn) return;
    const t = a.currentTime + when;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  // Followers can't rely on audio (nobody clicked their window), so they
  // hand sound effects to the presenter, which plays them.
  const sfx = (name, play) => () => (FOLLOW ? post({ type: "sfx", name }) : play());
  const tick = sfx("tick", () => tone(1250, 0.05, "square", 0.08));
  const buzzer = sfx("buzzer", () => { tone(138, 0.8, "sawtooth", 0.22); tone(146, 0.8, "sawtooth", 0.18); });
  const ding = sfx("ding", () => { tone(1568, 0.35, "sine", 0.12); tone(2093, 0.45, "sine", 0.08, 0.08); });

  // ── Building a scene ─────────────────────────────────────
  function splitTitle(text) {
    if (text.length <= 12 || !text.includes(" ")) return [text];
    const mid = text.length / 2;
    let best = -1;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
    }
    return [text.slice(0, best), text.slice(best + 1)];
  }

  function buildScene(i) {
    const slide = slides[i];
    const el = document.createElement("section");
    el.className = "scene";
    el.setAttribute("aria-label", slide.type === "title" ? slide.text : `Word ${i} of ${WORDS.length}`);

    const sign = document.createElement("div");
    sign.className = "sign off" + (slide.type === "word" ? " is-word" : "");
    const bulbs = document.createElement("div");
    bulbs.className = "bulbs";
    const panel = document.createElement("div");
    panel.className = "panel";

    const live = FOLLOW && slide.type === "word"; // letters arrive as the presenter types
    const lines = slide.type === "title" ? splitTitle(slide.text) : live ? [""] : [slide.text];
    const tiles = [];
    for (const text of lines) {
      const line = document.createElement("div");
      line.className = "line";
      for (const ch of text) {
        const t = document.createElement("span");
        t.className = "tile" + (ch === " " ? " space" : "");
        t.textContent = ch === " " ? "" : ch;
        line.appendChild(t);
        if (ch !== " ") {
          if (!reduceMotion.matches) t.style.opacity = "0";
          tiles.push(t);
        }
      }
      panel.appendChild(line);
    }
    sign.append(panel, bulbs);

    const floor = document.createElement("div");
    floor.className = "floor";
    let clock = null, hint = null;
    if (slide.type === "title") {
      floor.innerHTML =
        `<span class="count"><b>${WORDS.length}</b> words tonight</span>` +
        `<span class="hint"><span class="kbd-only">Press <kbd aria-label="right arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg></kbd> to begin</span><span class="touch-only">Tap next to begin</span></span>`;
    } else {
      floor.innerHTML =
        `<span class="count">Word <b>${i}</b> of ${WORDS.length}</span>` +
        `<span class="clock" role="timer" aria-live="off"></span>` +
        `<span class="hint"></span>`;
      clock = floor.querySelector(".clock");
      hint = floor.querySelector(".hint");
    }

    if (slide.type === "title" && !titleRevealed) floor.style.opacity = "0";
    el.append(sign, floor);
    const s = { el, sign, panel, bulbsEl: bulbs, bulbs: [], tiles, lines, slide, clock, hint, mode: "off", sweepStart: 0, flashStart: 0, last: [],
      live, target: slide.text, guess: "", verdict: null, line: panel.querySelector(".line") };
    return s;
  }

  function layout(s) {
    const w = s.sign.clientWidth, h = s.sign.clientHeight;
    const bulb = Math.round(Math.min(24, Math.max(9, Math.min(w, h) * 0.05)));
    s.sign.style.setProperty("--bulb-size", bulb + "px");

    // Bulbs, clockwise from top-left.
    const inset = bulb * 1.2;
    const W = w - inset * 2, H = h - inset * 2;
    const sp = bulb * 2.3;
    const nx = Math.max(4, Math.round(W / sp)), ny = Math.max(2, Math.round(H / sp));
    const pts = [];
    for (let k = 0; k < nx; k++) pts.push([inset + (k * W) / nx, inset]);
    for (let k = 0; k < ny; k++) pts.push([w - inset, inset + (k * H) / ny]);
    for (let k = 0; k < nx; k++) pts.push([w - inset - (k * W) / nx, h - inset]);
    for (let k = 0; k < ny; k++) pts.push([inset, h - inset - (k * H) / ny]);

    s.bulbsEl.textContent = "";
    s.bulbs = pts.map(([x, y]) => {
      const b = document.createElement("i");
      b.className = "bulb";
      b.style.left = x + "px";
      b.style.top = y + "px";
      s.bulbsEl.appendChild(b);
      return b;
    });
    s.last = [];

    // Letter tiles: fit the longest line inside the panel.
    if (s.live) {
      const shown = s.verdict === "wrong" ? s.target.length : Math.max(s.target.length, s.guess.length);
      s.lines = ["M".repeat(Math.max(shown, 1))];
      s.fitted = shown;
    }
    const pw = s.panel.clientWidth, ph = s.panel.clientHeight;
    const gap = 0.07;
    const units = Math.max(...s.lines.map((l) => [...l].reduce((n, c) => n + (c === " " ? 0.45 : 0.78), 0) + (l.length - 1) * gap));
    const rows = s.lines.length;
    const lineGap = 0.12;
    const tile = Math.floor(Math.min((pw * 0.9) / units, (ph * 0.84) / (rows * 1.12 + (rows - 1) * lineGap)));
    s.panel.style.setProperty("--tile", tile + "px");
    s.panel.style.setProperty("--tile-gap", tile * gap + "px");
    s.panel.style.setProperty("--line-gap", tile * lineGap + "px");
    const fs = tile * 0.92, boxH = tile * 1.12;
    const m = measure.getContext("2d");
    m.font = `${fs}px Bungee`;
    const mt = m.measureText("H");
    const fA = mt.fontBoundingBoxAscent ?? fs * 0.86, fD = mt.fontBoundingBoxDescent ?? fs * 0.24;
    const baseline = (boxH - fs) / 2 + (fs - (fA + fD)) / 2 + fA;
    const capTop = baseline - (mt.actualBoundingBoxAscent || fs * 0.7);
    const pad = Math.max(3, tile * 0.06);
    s.panel.style.setProperty("--rail-top", capTop - pad + "px");
    s.panel.style.setProperty("--rail-base", baseline + pad + "px");
  }

  // ── Bulb engine (one loop drives the live scene) ─────────
  function bulbStates(s, now) {
    const n = s.bulbs.length;
    const out = new Array(n);
    switch (s.mode) {
      case "off":
        out.fill("");
        break;
      case "sweep": {
        const p = Math.min(1, (now - s.sweepStart) / 420);
        for (let i = 0; i < n; i++) out[i] = i / n < p ? "on" : "";
        if (p >= 1) s.mode = "chase";
        break;
      }
      case "chase": {
        const phase = Math.floor(now / 130);
        for (let i = 0; i < n; i++) out[i] = (i + phase) % 3 === 0 ? "on dim" : "on";
        break;
      }
      case "timer": {
        const remaining = currentRemaining(now);
        const gone = Math.round(n * (1 - remaining / (SECONDS * 1000)));
        const hot = remaining <= HOT_SECONDS * 1000;
        const blinkOff = hot && timer.state === "running" && (remaining % 1000) < 220;
        const paused = timer.state === "paused";
        for (let i = 0; i < n; i++) {
          if (i < gone) out[i] = "";
          else out[i] = "on" + (hot ? " hot" : "") + (blinkOff || paused ? " dim" : "");
        }
        break;
      }
      case "win": {
        const t = now - s.flashStart;
        if (t < 1100) out.fill(Math.floor(t / 110) % 2 === 0 ? "on" : "");
        else if (t < 2600) { const ph = Math.floor(t / 70); for (let i = 0; i < n; i++) out[i] = (i + ph) % 4 < 2 ? "on" : "on dim"; }
        else { out.fill("on"); }
        break;
      }
      case "fail": {
        const t = now - s.flashStart;
        if (t < 950) {
          const seg = Math.floor(t / 55);
          const r = Math.abs(Math.sin(seg * 12.9898) * 43758.5453) % 1; // stable pseudo-random flicker
          out.fill(r > 0.25 + t / 1400 ? "on dim" : "");
        } else out.fill("");
        break;
      }
      case "lit": out.fill("on"); break;
      case "out": out.fill(""); break;
      case "done": {
        const t = now - s.flashStart;
        const flashing = t < 1800;
        const lit = !flashing || Math.floor(t / 150) % 2 === 0;
        out.fill(lit ? "on hot" + (flashing ? "" : " dim") : "");
        break;
      }
    }
    return out;
  }

  function paint(now) {
    const s = scene;
    if (s) {
      const states = bulbStates(s, now);
      for (let i = 0; i < states.length; i++) {
        if (s.last[i] !== states[i]) {
          s.bulbs[i].className = "bulb " + states[i];
          s.last[i] = states[i];
        }
      }
      if (s.slide.type === "word") updateClock(now);
    }
    requestAnimationFrame(paint);
  }

  // ── Timer ────────────────────────────────────────────────
  function currentRemaining(now) {
    if (timer.state !== "running") return timer.remaining;
    return Math.max(0, timer.remaining - (now - timer.startedAt));
  }

  function updateClock(now) {
    const s = scene;
    const rem = currentRemaining(now);
    if (timer.state === "running") {
      const sec = Math.ceil(rem / 1000);
      if (sec <= HOT_SECONDS && sec > 0 && timer.lastTick !== sec) { timer.lastTick = sec; tick(); }
      if (rem <= 0) finishTimer(now);
    }
    const label = s.verdict === "right" ? "Correct!" : s.verdict === "wrong" ? "Wrong!" : !TIMER_ON ? "" : timer.state === "done" ? "Time!" : String(Math.ceil(rem / 1000));
    if (s.clock.textContent !== label) s.clock.textContent = label;
    s.clock.classList.toggle("hot", timer.state !== "done" && rem <= HOT_SECONDS * 1000 && timer.state !== "idle");
    s.clock.classList.toggle("done", s.verdict === "wrong" || (!s.verdict && timer.state === "done"));
    s.clock.classList.toggle("win", s.verdict === "right");

    const hints = {
      idle: TIMER_ON
        ? '<span class="kbd-only"><kbd>Space</kbd> starts the clock</span><span class="touch-only">Tap play to start</span>'
        : '<span class="kbd-only"><kbd aria-label="right arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg></kbd> next word</span><span class="touch-only">Tap next for the next word</span>',
      running: '<span class="kbd-only"><kbd>Space</kbd> pauses</span><span class="touch-only">Tap to pause</span>',
      paused: '<span class="kbd-only">Paused &middot; <kbd>Space</kbd> resumes</span><span class="touch-only">Paused</span>',
      done: '<span class="kbd-only"><kbd>R</kbd> resets &middot; <kbd aria-label="right arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg></kbd> next word</span><span class="touch-only">Time&rsquo;s up</span>',
    };
    if (s.hint.dataset.state !== timer.state + TIMER_ON) {
      s.hint.dataset.state = timer.state + TIMER_ON;
      s.hint.innerHTML = hints[timer.state];
    }
  }

  function syncTimerButton() {
    const isWord = slides[index].type === "word";
    timerBtn.hidden = !TIMER_ON;
    timerBtn.disabled = !isWord;
    timerBtn.dataset.state = timer.state;
    timerBtn.setAttribute("aria-label",
      timer.state === "running" ? "Pause the clock" : timer.state === "done" ? "Reset the clock" : "Start the clock");
  }

  function toggleTimer() {
    if (busy) { pendingTimer.push(toggleTimer); return; }
    if (!TIMER_ON || !scene || scene.slide.type !== "word" || scene.verdict) return;
    const now = performance.now();
    if (timer.state === "idle" || timer.state === "paused") {
      if (timer.state === "idle") ding();
      timer.state = "running";
      timer.startedAt = now;
      scene.mode = "timer";
    } else if (timer.state === "running") {
      timer.remaining = currentRemaining(now);
      timer.state = "paused";
    } else if (timer.state === "done") {
      resetTimer();
    }
    syncTimerButton();
    sendStatus();
  }

  function resetTimer() {
    if (busy) { pendingTimer.push(resetTimer); return; }
    if (!scene || scene.slide.type !== "word" || scene.verdict) return;
    timer = freshTimer();
    scene.mode = "chase";
    scene.panel.getAnimations().forEach((a) => a.cancel());
    syncTimerButton();
    sendStatus();
  }

  function finishTimer(now) {
    timer.state = "done";
    timer.remaining = 0;
    if (scene.verdict) { syncTimerButton(); sendStatus(); return; }
    scene.mode = "done";
    scene.flashStart = now;
    buzzer();
    if (!reduceMotion.matches) {
      scene.panel.animate(
        [{ filter: "brightness(1)" }, { filter: "brightness(0.45)" }, { filter: "brightness(1.05)" }, { filter: "brightness(0.5)" }, { filter: "brightness(1)" }],
        { duration: 700, easing: "steps(5, end)" }
      );
      scene.sign.animate(
        [{ transform: "translateX(0)" }, { transform: "translateX(-1.2%)" }, { transform: "translateX(1%)" }, { transform: "translateX(-0.6%)" }, { transform: "translateX(0)" }],
        { duration: 420, easing: "ease-out" }
      );
    }
    syncTimerButton();
    sendStatus();
  }

  // ── Slide transitions ───────────────────────────────────
  function show(next, dir, force = false) {
    if (busy) { pendingGoto = { next, dir, force }; pendingTimer = []; return; }
    next = clampIndex(next);
    if (scene && next === index && !force) return;
    busy = true;
    index = next;
    if (!FOLLOW) history.replaceState(null, "", "#" + index);
    timer = freshTimer();
    syncTimerButton();
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === slides.length - 1;

    const old = scene;
    const fresh = buildScene(index);
    stage.appendChild(fresh.el);
    layout(fresh);
    scene = fresh;
    if (fresh.live) applyWordState(false);
    const reduced = reduceMotion.matches;

    if (old) {
      old.mode = "off";
      old.sign.classList.add("off");
      old.el.style.pointerEvents = "none";
      const out = reduced
        ? old.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" })
        : old.el.animate(
            [
              { transform: "none", filter: "blur(0)" },
              { transform: `translateX(${-dir * 125}vw) rotateY(${dir * 24}deg) scale(0.86)`, filter: "blur(6px)" },
            ],
            { duration: 560, delay: 60, easing: "cubic-bezier(0.55, 0, 0.75, 0.2)", fill: "forwards" }
          );
      if (!reduced) old.el.querySelector(".floor").animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" });
      out.finished.then(() => old.el.remove());
      // Bulbs of the outgoing sign show off for a beat before it leaves.
      paintOff(old);
    }

    const enterDelay = old ? (reduced ? 120 : 300) : 100;
    const enter = reduced
      ? fresh.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: enterDelay, fill: "backwards" })
      : fresh.el.animate(
          [
            { transform: `translateX(${dir * 125}vw) rotateY(${-dir * 24}deg) scale(0.86)`, filter: "blur(6px)" },
            { transform: "none", filter: "blur(0)" },
          ],
          { duration: 820, delay: enterDelay, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" }
        );
    if (!reduced) fresh.el.querySelector(".floor").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: enterDelay + 500, fill: "backwards" });

    enter.finished.then(() => powerOn(fresh, reduced));
    sendStatus();
  }

  function paintOff(s) {
    s.bulbs.forEach((b) => (b.className = "bulb"));
    s.last = s.bulbs.map(() => "");
  }

  function powerOn(s, reduced) {
    if (scene !== s) return;
    if (s.slide.type === "title" && !titleRevealed) {
      s.waitingReveal = true;
      s.reduced = reduced;
      releaseBusy();
      return;
    }
    ignite(s, reduced);
    releaseBusy();
  }

  // ── Curtains (pre-show) ─────────────────────────────────
  function buildCurtains() {
    if (curtainEl || curtainsOpen) return;
    curtainEl = document.createElement("div");
    curtainEl.className = "curtains";
    curtainEl.setAttribute("role", "img");
    curtainEl.setAttribute("aria-label", "Closed stage curtains. Game starting soon.");
    curtainEl.innerHTML =
      '<div class="curtain left"></div><div class="curtain right"></div><div class="valance"></div>' +
      '<p class="soon">Game starting<br>soon<span class="dots"><i>.</i><i>.</i><i>.</i></span></p>';
    document.body.appendChild(curtainEl);
    curtainEl.addEventListener("click", () => { if (!FOLLOW) { ctx(); openCurtains(); } });
  }

  function openCurtains(instant = false) {
    if (curtainsOpen) return;
    curtainsOpen = true;
    post({ type: "curtainsOpened" });
    const el = curtainEl;
    curtainEl = null;
    if (!el) return;
    if (instant || reduceMotion.matches) {
      const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: instant ? 0 : 500, fill: "forwards" });
      fade.finished.then(() => el.remove());
      if (!instant) setTimeout(revealTitle, 400);
      return;
    }
    el.classList.add("opening");
    const ease = "cubic-bezier(0.65, 0, 0.35, 1)";
    el.querySelector(".soon").animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.96)" }], { duration: 350, fill: "forwards" });
    el.querySelector(".left").animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0.14)" }], { duration: 1900, delay: 150, easing: ease, fill: "forwards" });
    const last = el.querySelector(".right").animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0.14)" }], { duration: 1900, delay: 150, easing: ease, fill: "forwards" });
    el.querySelector(".valance").animate([{ transform: "none" }, { transform: "translateY(-105%)" }], { duration: 900, delay: 1500, easing: ease, fill: "forwards" });
    // Gathered curtains slide offstage at the end.
    last.finished.then(() => {
      el.querySelectorAll(".curtain").forEach((c, k) => c.animate(
        [{ transform: "scaleX(0.14)" }, { transform: `scaleX(0.14) translateX(${k ? 110 : -110}%)` }],
        { duration: 700, easing: ease, fill: "forwards" }));
      setTimeout(() => el.remove(), 900);
    });
    setTimeout(revealTitle, 1500);
  }

  function closeCurtains() {
    curtainsOpen = false;
    buildCurtains();
  }

  function revealTitle() {
    if (titleRevealed) return;
    titleRevealed = true;
    const s = scene;
    if (s && s.slide.type === "title") {
      const floor = s.el.querySelector(".floor");
      if (floor) {
        floor.style.opacity = "";
        if (!reduceMotion.matches) floor.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 900, fill: "backwards" });
      }
      if (s.waitingReveal) { s.waitingReveal = false; ignite(s, s.reduced); }
    }
    post({ type: "revealed" });
  }

  function ignite(s, reduced) {
    s.sign.classList.remove("off");
    const settled = s.verdict === "right" ? "lit" : s.verdict === "wrong" ? "out" : null;
    s.mode = settled || (reduced ? "chase" : "sweep");
    s.sweepStart = performance.now();
    if (reduced) s.tiles.forEach((t) => (t.style.opacity = ""));
    if (!reduced) {
      s.panel.animate(
        [{ filter: "brightness(0.35)" }, { filter: "brightness(1)" }, { filter: "brightness(0.55)" }, { filter: "brightness(1)" }],
        { duration: 360, easing: "steps(4, end)" }
      );
      s.tiles.forEach((t, k) => {
        t.animate(
          [
            { transform: "translateY(-130%) rotate(-16deg)", opacity: 0 },
            { transform: "translateY(7%) rotate(5deg)", opacity: 1, offset: 0.55 },
            { transform: "translateY(-3%) rotate(-2deg)", offset: 0.78 },
            { transform: "none", opacity: 1 },
          ],
          { duration: 640, delay: 180 + k * Math.max(35, 380 / s.tiles.length), easing: "cubic-bezier(0.22, 0.8, 0.3, 1)", fill: "backwards" }
        );
        t.style.opacity = "";
      });
    }
  }

  function releaseBusy() {
    busy = false;
    if (pendingGoto) {
      const { next, dir, force } = pendingGoto;
      pendingGoto = null;
      show(next, dir, force);
    } else {
      const queued = pendingTimer;
      pendingTimer = [];
      queued.forEach((fn) => fn());
    }
  }

  // ── Live spelling (presenter types, board shows) ────────
  let wordStates = {};
  const DROP = [
    { transform: "translateY(-120%) rotate(-12deg)", opacity: 0 },
    { transform: "translateY(6%) rotate(4deg)", opacity: 1, offset: 0.6 },
    { transform: "none", opacity: 1 },
  ];

  function makeTile(ch) {
    const t = document.createElement("span");
    t.className = "tile";
    t.textContent = ch;
    return t;
  }

  function renderLetters(s, text) {
    s.line.querySelectorAll(".tile").forEach((t) => t.remove());
    for (const ch of text) s.line.appendChild(makeTile(ch));
  }

  // FLIP the centred line so letters slide instead of jumping when one is added.
  function flipLine(s, mutate) {
    const before = s.line.getBoundingClientRect().left;
    mutate();
    const dx = before - s.line.getBoundingClientRect().left;
    if (dx && !reduceMotion.matches) s.line.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 180, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }

  function setGuess(s, text, animate) {
    const old = s.guess;
    if (text === old) return;
    flipLine(s, () => {
      s.guess = text;
      if (Math.max(s.target.length, text.length) !== s.fitted) layout(s);
      const tiles = [...s.line.querySelectorAll(".tile")];
      if (animate && text.length === old.length + 1 && text.startsWith(old)) {
        const t = makeTile(text.at(-1));
        s.line.appendChild(t);
        if (!reduceMotion.matches) t.animate(DROP, { duration: 380, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" });
      } else if (animate && old.length === text.length + 1 && old.startsWith(text)) {
        const t = tiles.at(-1);
        t.remove();
      } else {
        renderLetters(s, text);
      }
    });
  }

  function settle(s, verdict) {
    s.verdict = verdict;
    s.sign.classList.toggle("is-right", verdict === "right");
    s.sign.classList.toggle("is-wrong", verdict === "wrong");
    if (timer.state === "running") { timer.remaining = currentRemaining(performance.now()); timer.state = "paused"; }
    syncTimerButton();
    sendStatus();
  }

  function judge(s, verdict) {
    settle(s, verdict);
    s.flashStart = performance.now();
    const reduced = reduceMotion.matches;
    const tiles = [...s.line.querySelectorAll(".tile")];
    if (verdict === "right") {
      s.mode = reduced ? "lit" : "win";
      if (!reduced) tiles.forEach((t, k) => t.animate(
        [{ transform: "none" }, { transform: "translateY(-22%) scale(1.06)" }, { transform: "none" }],
        { duration: 420, delay: k * 55, easing: "cubic-bezier(0.3, 0.7, 0.4, 1)", iterations: 2 }));
      return;
    }
    // Wrong: lights flicker out, letters go red and fall, then the right spelling drops in.
    s.mode = reduced ? "out" : "fail";
    tiles.forEach((t) => t.classList.add("wrong"));
    const ph = s.panel.clientHeight;
    const falls = reduced ? [] : tiles.map((t, k) => t.animate(
      [{ transform: "none", opacity: 1 },
       { transform: `translateY(${ph}px) rotate(${(k % 2 ? 1 : -1) * (18 + ((k * 37) % 30))}deg)`, opacity: 0 }],
      { duration: 700, delay: 650 + k * 45, easing: "cubic-bezier(0.5, 0, 0.9, 0.4)", fill: "forwards" }).finished);
    Promise.all(falls).then(() => {
      if (scene !== s || s.verdict !== "wrong") return;
      flipLine(s, () => {
        layout(s);
        renderLetters(s, s.target);
      });
      if (!reduced) [...s.line.querySelectorAll(".tile")].forEach((t, k) => t.animate(
        [{ transform: "translateY(-130%) rotate(-16deg)", opacity: 0 },
         { transform: "translateY(7%) rotate(5deg)", opacity: 1, offset: 0.55 },
         { transform: "translateY(-3%) rotate(-2deg)", offset: 0.78 },
         { transform: "none", opacity: 1 }],
        { duration: 640, delay: 150 + k * Math.max(40, 420 / s.target.length), easing: "cubic-bezier(0.22, 0.8, 0.3, 1)", fill: "backwards" }));
    });
  }

  function applyWordState(animate) {
    const s = scene;
    if (!s || !s.live) return;
    const st = wordStates[index] || { guess: "", verdict: null };
    const guess = st.guess || "";
    const retry = !!s.verdict && !st.verdict;
    if (!animate || retry) {
      // Draw the settled state with no theatrics (arriving on a slide, or a retry).
      s.verdict = null;
      s.sign.classList.remove("is-right", "is-wrong");
      s.guess = guess;
      if (st.verdict) settle(s, st.verdict);
      layout(s);
      renderLetters(s, st.verdict === "wrong" ? s.target : guess);
      if (st.verdict === "right") s.mode = "lit";
      else if (st.verdict === "wrong") s.mode = "out";
      else if (retry) { timer = freshTimer(); s.mode = "chase"; syncTimerButton(); sendStatus(); }
      return;
    }
    setGuess(s, guess, true);
    if (st.verdict && !s.verdict) judge(s, st.verdict);
  }

  // ── Presenter link (screen + preview roles) ─────────────
  let lastConfig = null;
  function post(msg) { if (channel) channel.postMessage({ ...msg, role: ROLE }); }

  function sendStatus() {
    if (!FOLLOW) return;
    post({
      type: "status",
      index,
      timer: { state: timer.state, remaining: Math.round(currentRemaining(performance.now())), total: SECONDS * 1000 },
    });
  }

  if (channel) {
    channel.onmessage = ({ data: m }) => {
      if (!m || m.role === "screen" || m.role === "preview") return; // ignore other followers
      if (m.type === "config") {
        const json = JSON.stringify(m.config);
        if (json !== lastConfig) {
          const first = lastConfig === null;
          lastConfig = json;
          applyConfig(m.config);
          wordStates = {};
          if (m.titleRevealed) titleRevealed = true;
          if (m.curtainsOpen) openCurtains(true);
          if (!first || (m.index ?? 0) !== index) { show(m.index ?? index, 1, true); return; }
          if (scene) show(index, 1, true);
          if (m.titleRevealed) revealTitle();
        } else if ((m.index ?? index) !== index) {
          show(m.index, m.index > index ? 1 : -1);
        }
      } else if (m.type === "goto") {
        show(m.index, m.dir || (m.index >= index ? 1 : -1));
      } else if (m.type === "reset") {
        wordStates = {};
        titleRevealed = false;
        closeCurtains();
        show(0, -1, true);
      } else if (m.type === "curtains") {
        openCurtains(!!m.instant);
      } else if (m.type === "reveal") {
        revealTitle();
      } else if (m.type === "wordstates") {
        wordStates = m.map || {};
        applyWordState(false);
      } else if (m.type === "word") {
        wordStates[m.index] = { guess: m.guess, verdict: m.verdict };
        if (m.index === index) applyWordState(true);
      } else if (m.type === "timer") {
        if (m.action === "toggle") toggleTimer();
        else if (m.action === "reset") resetTimer();
      }
    };
    post({ type: "hello" });
    setInterval(() => post({ type: "heartbeat" }), 1000);
    setInterval(() => timer.state === "running" && sendStatus(), 200);
    window.addEventListener("pagehide", () => post({ type: "bye" }));
  }

  // ── Input ───────────────────────────────────────────────
  const go = (d) => {
    ctx();
    if (d > 0 && index === 0 && !curtainsOpen) { openCurtains(); return; }
    if (d > 0 && index === 0 && !titleRevealed) { revealTitle(); return; }
    show(index + d, d);
  };
  stage.addEventListener("click", () => {
    if (!FOLLOW && index === 0 && curtainsOpen && !titleRevealed) { ctx(); revealTitle(); }
  });

  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (FOLLOW) {
      // The presenter is in charge: forward keys to it.
      if (k === "F11") return;
      e.preventDefault();
      post({ type: "remote", action: "key", key: k });
      return;
    }
    if (["ArrowRight", "PageDown", "Enter", "n", "N"].includes(k)) { e.preventDefault(); go(1); }
    else if (["ArrowLeft", "PageUp", "Backspace", "p", "P"].includes(k)) { e.preventDefault(); go(-1); }
    else if (k === " " || k === "k" || k === "K") {
      e.preventDefault();
      ctx();
      if (slides[index].type === "title") go(1); else toggleTimer();
    }
    else if (k === "r" || k === "R") resetTimer();
    else if (k === "Home") { e.preventDefault(); show(0, -1); }
    else if (k === "End") { e.preventDefault(); show(slides.length - 1, 1); }
    else if (k === "f" || k === "F") toggleFullscreen();
    else if (k === "m" || k === "M") toggleSound();
  });

  controls.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    ctx();
    const a = btn.dataset.action;
    if (a === "next") go(1);
    else if (a === "prev") go(-1);
    else if (a === "timer") toggleTimer();
    else if (a === "sound") toggleSound();
    else if (a === "fullscreen") toggleFullscreen();
    btn.blur();
  });

  function toggleSound() {
    soundOn = !soundOn;
    soundBtn.classList.toggle("muted", !soundOn);
    soundBtn.setAttribute("aria-label", soundOn ? "Mute sound" : "Turn sound on");
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  // Hide the cursor and controls when the mouse rests (projector-friendly).
  let idleTimer;
  const touchOnly = window.matchMedia("(hover: none)");
  function wake() {
    document.body.classList.remove("is-idle");
    if (touchOnly.matches) return; // keep controls visible on touch screens
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!controls.matches(":hover") && !controls.contains(document.activeElement)) document.body.classList.add("is-idle");
    }, 2600);
  }
  ["mousemove", "pointerdown", "touchstart"].forEach((ev) => document.addEventListener(ev, wake, { passive: true }));
  wake();

  if (ROLE === "screen") {
    document.addEventListener("dblclick", toggleFullscreen);
    const tip = document.createElement("div");
    tip.className = "screen-tip";
    tip.textContent = "Double-click for fullscreen";
    document.body.appendChild(tip);
    setTimeout(() => { tip.style.opacity = "0"; }, 5000);
    setTimeout(() => tip.remove(), 6000);
  }

  window.addEventListener("hashchange", () => {
    if (FOLLOW) return;
    openCurtains(true);
    const i = clampIndex(parseInt(location.hash.slice(1), 10) || 0);
    if (i !== index) show(i, i > index ? 1 : -1);
  });

  let resizeRaf;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => scene && layout(scene));
  });

  soundBtn.classList.toggle("muted", !soundOn);
  buildCurtains();
  document.fonts.ready.then(() => {
    show(index, 1);
    requestAnimationFrame(paint);
  });
})();
