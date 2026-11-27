(() => {
  "use strict";

  const cfg = window.SPELLING_BEE || {};
  const TITLE = String(cfg.title || "Spelling Bee").trim();
  const WORDS = (cfg.words || []).map((w) => String(w).trim()).filter(Boolean);
  const SECONDS = Math.max(3, Number(cfg.secondsPerWord) || 30);
  const HOT_SECONDS = 5;

  document.title = TITLE;

  const slides = [{ type: "title", text: TITLE }, ...WORDS.map((w) => ({ type: "word", text: w }))];
  const stage = document.getElementById("stage");
  const controls = document.getElementById("controls");
  const timerBtn = controls.querySelector('[data-action="timer"]');
  const soundBtn = controls.querySelector('[data-action="sound"]');
  const prevBtn = controls.querySelector('[data-action="prev"]');
  const nextBtn = controls.querySelector('[data-action="next"]');
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let index = clampIndex(parseInt(location.hash.slice(1), 10) || 0);
  let scene = null; // { el, sign, panel, bulbs[], mode, sweepStart, flashStart, ...dom refs }
  let timer = freshTimer();
  let soundOn = cfg.sound !== false;
  let busy = false;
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
  const tick = () => tone(1250, 0.05, "square", 0.08);
  const buzzer = () => { tone(138, 0.8, "sawtooth", 0.22); tone(146, 0.8, "sawtooth", 0.18); };
  const ding = () => { tone(1568, 0.35, "sine", 0.12); tone(2093, 0.45, "sine", 0.08, 0.08); };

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

    const lines = slide.type === "title" ? splitTitle(slide.text) : [slide.text];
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

    el.append(sign, floor);
    return { el, sign, panel, bulbsEl: bulbs, bulbs: [], tiles, lines, slide, clock, hint, mode: "off", sweepStart: 0, flashStart: 0, last: [] };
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
    const label = timer.state === "done" ? "Time!" : String(Math.ceil(rem / 1000));
    if (s.clock.textContent !== label) s.clock.textContent = label;
    s.clock.classList.toggle("hot", timer.state !== "done" && rem <= HOT_SECONDS * 1000 && timer.state !== "idle");
    s.clock.classList.toggle("done", timer.state === "done");

    const hints = {
      idle: '<span class="kbd-only"><kbd>Space</kbd> starts the clock</span><span class="touch-only">Tap play to start</span>',
      running: '<span class="kbd-only"><kbd>Space</kbd> pauses</span><span class="touch-only">Tap to pause</span>',
      paused: '<span class="kbd-only">Paused &middot; <kbd>Space</kbd> resumes</span><span class="touch-only">Paused</span>',
      done: '<span class="kbd-only"><kbd>R</kbd> resets &middot; <kbd aria-label="right arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg></kbd> next word</span><span class="touch-only">Time&rsquo;s up</span>',
    };
    if (s.hint.dataset.state !== timer.state) {
      s.hint.dataset.state = timer.state;
      s.hint.innerHTML = hints[timer.state];
    }
  }

  function syncTimerButton() {
    const isWord = slides[index].type === "word";
    timerBtn.disabled = !isWord;
    timerBtn.dataset.state = timer.state;
    timerBtn.setAttribute("aria-label",
      timer.state === "running" ? "Pause the clock" : timer.state === "done" ? "Reset the clock" : "Start the clock");
  }

  function toggleTimer() {
    if (!scene || scene.slide.type !== "word" || busy) return;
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
  }

  function resetTimer() {
    if (!scene || scene.slide.type !== "word") return;
    timer = freshTimer();
    scene.mode = "chase";
    scene.panel.getAnimations().forEach((a) => a.cancel());
    syncTimerButton();
  }

  function finishTimer(now) {
    timer.state = "done";
    timer.remaining = 0;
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
  }

  // ── Slide transitions ───────────────────────────────────
  function show(next, dir) {
    next = clampIndex(next);
    if (busy || (scene && next === index)) return;
    busy = true;
    index = next;
    history.replaceState(null, "", "#" + index);
    timer = freshTimer();
    syncTimerButton();
    prevBtn.disabled = index === 0;
    nextBtn.disabled = index === slides.length - 1;

    const old = scene;
    const fresh = buildScene(index);
    stage.appendChild(fresh.el);
    layout(fresh);
    scene = fresh;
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
  }

  function paintOff(s) {
    s.bulbs.forEach((b) => (b.className = "bulb"));
    s.last = s.bulbs.map(() => "");
  }

  function powerOn(s, reduced) {
    if (scene !== s) return;
    s.sign.classList.remove("off");
    s.mode = reduced ? "chase" : "sweep";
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
    busy = false;
  }

  // ── Input ───────────────────────────────────────────────
  const go = (d) => { ctx(); show(index + d, d); };

  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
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

  window.addEventListener("hashchange", () => {
    const i = clampIndex(parseInt(location.hash.slice(1), 10) || 0);
    if (i !== index) show(i, i > index ? 1 : -1);
  });

  let resizeRaf;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => scene && layout(scene));
  });

  soundBtn.classList.toggle("muted", !soundOn);
  document.fonts.ready.then(() => {
    show(index, 1);
    requestAnimationFrame(paint);
  });
})();
