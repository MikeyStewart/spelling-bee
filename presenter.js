(() => {
  "use strict";

  const STORE_KEY = "spelling-bee-presenter";
  const defaults = () => {
    const c = window.SPELLING_BEE || {};
    return {
      title: String(c.title || "Spelling Bee"),
      secondsPerWord: Number(c.secondsPerWord) || 30,
      timer: c.timer !== false,
      sound: c.sound !== false,
      words: (c.words || []).map(String),
    };
  };
  const BUILT_IN = window.WORD_NOTES || {};

  // ── State (persisted in this browser) ────────────────────
  let state = load();
  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (_) {}
    return {
      config: saved?.config || defaults(),
      notes: saved?.notes || {},
      index: Number.isInteger(saved?.index) ? saved.index : 0,
      results: saved?.results || {}, // slide index -> { guess, verdict }
    };
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  const words = () => state.config.words.map((w) => w.trim()).filter(Boolean);
  const slideCount = () => words().length + 1;
  const clamp = (i) => Math.min(Math.max(i, 0), slideCount() - 1);
  state.index = clamp(state.index);

  const key = (w) => w.trim().toLowerCase();
  const notesFor = (w) => state.notes[key(w)] || BUILT_IN[key(w)] || null;
  const hasOverride = (w) => !!state.notes[key(w)];

  // ── DOM ──────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const notesEl = $("notes"), strip = $("strip"), nextUp = $("nextUp");
  const clockRead = $("clockRead"), timerToggle = $("timerToggle"), timerReset = $("timerReset");
  const linkStatus = $("linkStatus");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Bold the stressed (ALL CAPS) syllables of a respelling.
  function formatSay(say) {
    return esc(say).replace(/[A-Z]{2,}|\b[A-Z]\b/g, (m) => `<b>${m}</b>`);
  }

  // ── Channel to the audience screen + preview ─────────────
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("spelling-bee") : null;
  const post = (msg) => channel && channel.postMessage({ ...msg, role: "presenter" });
  const lastSeen = { screen: 0, preview: 0 };
  const status = { screen: null, preview: null };

  const screenLive = () => performance.now() - lastSeen.screen < 2600;
  const source = () => (screenLive() ? "screen" : "preview");

  // Not saved: every fresh run of the page starts with the curtains closed and the title sign dark.
  let titleRevealed = false;
  let curtainsOpen = false;
  function openCurtains(instant = false) {
    if (curtainsOpen) return;
    curtainsOpen = true;
    titleRevealed = true; // the sign lights itself as the curtains part
    post({ type: "curtains", instant });
    render();
  }
  function revealTitle() {
    if (titleRevealed) return;
    titleRevealed = true;
    post({ type: "reveal" });
    render();
  }
  // "Next" on a dark title lights it up first; the following press moves on.
  function advance() {
    if (state.index === 0 && !curtainsOpen) openCurtains();
    else if (state.index === 0 && !titleRevealed) revealTitle();
    else goto(state.index + 1);
  }

  // Reset: clear every guess, go back to the title, dark sign. Two clicks to confirm.
  const resetBtn = $("resetGame");
  let resetArmed = null;
  function disarmReset() {
    clearTimeout(resetArmed);
    resetArmed = null;
    resetBtn.classList.remove("confirming");
    resetBtn.querySelector("span").textContent = "Reset game";
  }
  resetBtn.addEventListener("click", () => {
    if (!resetArmed) {
      resetBtn.classList.add("confirming");
      resetBtn.querySelector("span").textContent = "Click again to reset";
      resetArmed = setTimeout(disarmReset, 4000);
      return;
    }
    disarmReset();
    state.results = {};
    state.index = 0;
    titleRevealed = false;
    curtainsOpen = false;
    save();
    post({ type: "reset" });
    render();
    toast("Game reset. All guesses cleared, and the curtains are closed again.");
  });

  function sendConfig() {
    post({ type: "config", config: state.config, index: state.index, titleRevealed, curtainsOpen });
    post({ type: "wordstates", map: state.results });
  }

  if (channel) {
    channel.onmessage = ({ data: m }) => {
      if (!m || (m.role !== "screen" && m.role !== "preview")) return;
      const now = performance.now();
      if (m.type === "bye") { lastSeen[m.role] = 0; status[m.role] = null; updateLink(); return; }
      lastSeen[m.role] = now;
      if (m.type === "hello") { sendConfig(); updateLink(); }
      else if (m.type === "status") { status[m.role] = { ...m, at: now }; }
      else if (m.type === "sfx" && m.role === source()) play(m.name);
      else if (m.type === "remote" && m.role === "screen" && m.action === "key") handleKey(m.key);
    };
  }

  function updateLink() {
    const on = screenLive();
    if (linkStatus.dataset.state !== (on ? "on" : "off")) {
      linkStatus.dataset.state = on ? "on" : "off";
      linkStatus.lastElementChild.textContent = on ? "Audience screen connected" : "Audience screen not open";
    }
  }

  let screenWin = null;
  $("openScreen").addEventListener("click", () => {
    unlockAudio();
    if (screenWin && !screenWin.closed) { screenWin.focus(); return; }
    screenWin = window.open("index.html?screen", "spelling-bee-screen", "popup,width=1280,height=760");
    if (!screenWin) toast("Your browser blocked the pop-up. Allow pop-ups for this site, then try again.");
    else toast("Drag the new window onto the TV, then double-click it for fullscreen.");
  });

  // ── Sound (played here, where the host has clicked) ──────
  let audio = null;
  function unlockAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!audio && AC) audio = new AC();
    if (audio && audio.state === "suspended") audio.resume();
  }
  function tone(freq, dur, type, vol, when = 0) {
    if (!audio || !state.config.sound) return;
    const t = audio.currentTime + when;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function play(name) {
    if (name === "tick") tone(1250, 0.05, "square", 0.08);
    else if (name === "buzzer") { tone(138, 0.8, "sawtooth", 0.22); tone(146, 0.8, "sawtooth", 0.18); }
    else if (name === "ding") { tone(1568, 0.35, "sine", 0.12); tone(2093, 0.45, "sine", 0.08, 0.08); }
    else if (name === "win") { [523, 659, 784, 1047].forEach((f, k) => tone(f, 0.32, "triangle", 0.16, k * 0.11)); tone(1568, 0.6, "sine", 0.08, 0.44); }
    else if (name === "lose") { tone(330, 0.38, "sawtooth", 0.12); tone(277, 0.7, "sawtooth", 0.12, 0.36); }
  }
  ["pointerdown", "keydown"].forEach((ev) => document.addEventListener(ev, unlockAudio, { passive: true }));

  // ── Navigation ───────────────────────────────────────────
  function goto(i) {
    i = clamp(i);
    if (i === state.index) return;
    if (!curtainsOpen) openCurtains(true);
    const dir = i > state.index ? 1 : -1;
    state.index = i;
    save();
    post({ type: "goto", index: i, dir });
    render();
  }

  // ── Live spelling ────────────────────────────────────────
  const guessEl = $("guess"), verdictEl = $("verdict"), spellCard = $("spellCard");
  const clean = (v) => v.toLowerCase().replace(/[^a-z'\-]/g, "");
  const result = () => state.results[state.index] || { guess: "", verdict: null };

  function setGuess(text) {
    if (state.index === 0 || result().verdict) return;
    text = clean(text);
    state.results[state.index] = { guess: text, verdict: null };
    if (guessEl.value !== text) guessEl.value = text;
    save();
    post({ type: "word", index: state.index, guess: text, verdict: null });
  }

  function submitGuess() {
    const r = result();
    if (state.index === 0 || r.verdict) return;
    if (!r.guess) { toast("Type the contestant's spelling first."); guessEl.focus(); return; }
    const word = words()[state.index - 1];
    const accepted = [word, ...(notesFor(word)?.alt || [])].map((w) => clean(w));
    const verdict = accepted.includes(r.guess) ? "right" : "wrong";
    state.results[state.index] = { guess: r.guess, verdict };
    save();
    post({ type: "word", index: state.index, guess: r.guess, verdict });
    play(verdict === "right" ? "win" : "lose");
    render();
  }

  function retry() {
    if (state.index === 0) return;
    delete state.results[state.index];
    save();
    post({ type: "word", index: state.index, guess: "", verdict: null });
    render();
    guessEl.focus();
  }

  guessEl.addEventListener("input", () => setGuess(guessEl.value));
  $("submitGuess").addEventListener("click", submitGuess);
  verdictEl.addEventListener("click", (e) => { if (e.target.closest("#retry")) retry(); });
  const timerOn = () => state.config.timer !== false;
  function timer(action) {
    if (state.index === 0) { if (action === "toggle") advance(); return; }
    if (!timerOn()) return;
    post({ type: "timer", action });
  }
  // One keyboard map for this page and for keys forwarded from the audience screen.
  function handleKey(k) {
    if (k === "ArrowRight" || k === "PageDown") advance();
    else if (k === "ArrowLeft" || k === "PageUp") goto(state.index - 1);
    else if (k === " ") timer("toggle");
    else if (k === "Home") goto(0);
    else if (k === "End") goto(slideCount() - 1);
    else if (k === "Enter") { if (state.index === 0) advance(); else submitGuess(); }
    else if (k === "Escape") setGuess("");
    else if (k === "Backspace") setGuess(result().guess.slice(0, -1));
    else if (k.length === 1 && /[a-z'\-]/i.test(k)) setGuess(result().guess + k);
    else return false;
    return true;
  }

  $("prev").addEventListener("click", () => goto(state.index - 1));
  $("next").addEventListener("click", advance);
  timerToggle.addEventListener("click", () => timer("toggle"));
  timerReset.addEventListener("click", () => timer("reset"));
  strip.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-i]");
    if (b) goto(Number(b.dataset.i));
  });

  document.addEventListener("keyup", (e) => {
    if (e.key === " " && e.target.closest("button") && !e.target.closest("dialog")) e.preventDefault();
  });
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector("dialog[open]")) return;
    const inGuess = e.target === guessEl;
    if (!inGuess && e.target.closest("input, textarea, select")) return;
    const k = e.key;
    // In the spelling box, let the browser handle typing/deleting (the input event syncs it).
    if (inGuess && (k.length === 1 && k !== " " || k === "Backspace" || k === "Delete")) return;
    if (!inGuess && e.target.closest("button") && k === "Enter") return;
    if (handleKey(k)) e.preventDefault();
  });

  // ── Rendering ────────────────────────────────────────────
  function render() {
    const ws = words();
    const i = state.index;
    $("gameTitle").textContent = state.config.title;
    document.title = `Presenter · ${state.config.title}`;
    $("prev").disabled = i === 0;
    $("next").disabled = i === ws.length;
    const nextLabel = i === 0 && !curtainsOpen ? "Open curtains" : i === 0 && !titleRevealed ? "Reveal" : "Next";
    $("next").firstChild.textContent = nextLabel + " ";
    $("next").setAttribute("aria-label", nextLabel === "Next" ? "Next slide" : nextLabel);
    timerToggle.disabled = timerReset.disabled = i === 0 || !!result().verdict;
    $("clockCard").hidden = !timerOn();
    document.querySelectorAll(".key-clock").forEach((el) => (el.hidden = !timerOn()));

    if (i === 0) renderTitle(ws);
    else renderWord(ws[i - 1], i, ws.length);
    renderSpell(ws[i - 1]);

    const next = ws[i];
    nextUp.innerHTML = next
      ? `<h3>Up next</h3><p>${esc(next)}${notesFor(next)?.say ? `<span>${formatSay(notesFor(next).say)}</span>` : ""}</p>`
      : `<h3>Up next</h3><p class="empty" style="font-family:var(--ui);font-size:20px">That's the last word.</p>`;

    renderStrip(ws);
  }

  function renderTitle(ws) {
    const secs = state.config.secondsPerWord;
    notesEl.innerHTML = `
      <div class="notes-top">
        <span class="slide-no">Title slide · ${!curtainsOpen ? "curtains closed" : titleRevealed ? "revealed" : "sign is dark"}</span>
        ${!curtainsOpen ? `<button type="button" class="btn btn-primary" id="curtainBtn">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18M5 4v16M19 4v16M5 4c0 6 3 9 5 16M19 4c0 6-3 9-5 16"/></svg>
          Open curtains</button>`
        : titleRevealed ? "" : `<button type="button" class="btn btn-primary" id="revealBtn">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>
          Reveal title</button>`}
      </div>
      <h2 class="word">${esc(state.config.title)}</h2>
      <div class="script">
        <p class="lead">Welcome to ${esc(state.config.title)}!</p>
        <p>Suggested host script:</p>
        <ol>
          <li>I'll say each word, then give a definition and use it in a sentence.</li>
          <li>You can ask me to repeat the word, define it, or use it in a sentence again.</li>
          ${timerOn() ? `<li>Once the clock starts you have ${secs} seconds to spell it out loud.</li>` : ""}
          <li>Once you've said a letter, you can't take it back.</li>
        </ol>
        <p>${titleRevealed
          ? `${ws.length} words tonight. Press <kbd>&rarr;</kbd> or <b>Next</b> to bring up the first word.`
          : !curtainsOpen
            ? `The audience sees closed curtains and “Game starting soon…”. Press <kbd>&rarr;</kbd> or <b>Open curtains</b> to raise them; the title lights up as they part.`
            : `The audience sees a dark sign. Press <kbd>&rarr;</kbd> or <b>Reveal</b> to light it up with the game name.`}</p>
      </div>`;
    $("revealBtn")?.addEventListener("click", revealTitle);
    $("curtainBtn")?.addEventListener("click", () => openCurtains());
  }

  function renderWord(word, n, total) {
    const info = notesFor(word) || {};
    const sounds = info.sounds || [];
    const alt = info.alt || [];
    const missing = !info.def && !info.sentence && !info.say;
    notesEl.innerHTML = `
      <div class="notes-top">
        <span class="slide-no">Word <b>${n}</b> of ${total}</span>
        <button type="button" class="btn btn-quiet edit-notes" id="editNotes">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>
          ${missing ? "Add notes" : "Edit notes"}
        </button>
      </div>
      <h2 class="word">${esc(word)}</h2>
      <p class="say">${info.say ? `<span class="say-label">Say</span>${formatSay(info.say)}` : `<span class="empty">No pronunciation yet</span>`}</p>
      ${sounds.length ? `
        <div class="alert" role="note">
          <h3><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>Sounds the same as</h3>
          <ul>${sounds.map((s) => `<li><b>${esc(s.w)}</b>${esc(s.gloss || "")}</li>`).join("")}</ul>
          <p>Read the definition and sentence so the speller knows which one you mean.</p>
        </div>` : ""}
      ${alt.length ? `<p class="alt">Also accept: <b>${alt.map(esc).join(", ")}</b></p>` : ""}
      <dl class="facts">
        <div class="fact"><dt>Definition${info.pos ? `<i>${esc(info.pos)}</i>` : ""}</dt><dd>${info.def ? esc(info.def) : `<span class="empty">No definition yet. Use Add notes to write one.</span>`}</dd></div>
        <div class="fact sentence"><dt>Use it in a sentence</dt><dd>${info.sentence ? `“${esc(info.sentence)}”` : `<span class="empty">No sentence yet.</span>`}</dd></div>
      </dl>`;
    $("editNotes").addEventListener("click", () => openNotes(word));
  }

  function renderSpell(word) {
    spellCard.hidden = state.index === 0;
    if (state.index === 0) return;
    const r = result();
    if (document.activeElement !== guessEl || guessEl.value !== r.guess) guessEl.value = r.guess;
    guessEl.readOnly = !!r.verdict;
    $("submitGuess").disabled = !!r.verdict;
    verdictEl.hidden = !r.verdict;
    verdictEl.className = "verdict " + (r.verdict || "");
    if (r.verdict === "right") {
      verdictEl.innerHTML = `<span>Correct!</span><button type="button" class="btn btn-quiet" id="retry">Undo</button>`;
    } else if (r.verdict === "wrong") {
      verdictEl.innerHTML = `<span>Incorrect<small>They spelled <b>${esc(r.guess.toUpperCase())}</b></small></span><button type="button" class="btn btn-quiet" id="retry">Try again</button>`;
    }
    if (!r.verdict && document.activeElement?.tagName !== "INPUT" && !document.querySelector("dialog[open]")) guessEl.focus({ preventScroll: true });
  }

  function renderStrip(ws) {
    const items = [`<li><button type="button" data-i="0" ${state.index === 0 ? 'aria-current="step"' : ""}>Title</button></li>`]
      .concat(ws.map((w, k) => {
        const i = k + 1;
        const homo = (notesFor(w)?.sounds || []).length ? " homo" : "";
        const v = state.results[i]?.verdict;
        const cls = (homo + (v ? " " + v : "")).trim();
        return `<li><button type="button" data-i="${i}" class="${cls}" ${state.index === i ? 'aria-current="step"' : ""} title="${esc(w)}"><span class="n">${i}</span>${esc(w)}</button></li>`;
      }));
    strip.innerHTML = items.join("");
    const cur = strip.querySelector('[aria-current="step"]');
    if (cur) strip.scrollLeft = cur.parentElement.offsetLeft - strip.clientWidth / 2 + cur.offsetWidth / 2; // horizontal only; never scroll the page
  }

  // Clock mirror: read from whichever window is the audience source.
  function paintClock() {
    updateLink();
    const s = status[source()];
    clockRead.className = "clock-read";
    let state_ = "idle";
    if (state.index === 0) {
      clockRead.classList.add("idle-title");
      clockRead.textContent = "Clock starts on word slides";
    } else if (result().verdict) {
      const v = result().verdict;
      state_ = "judged";
      clockRead.textContent = v === "right" ? "Correct!" : "Wrong!";
      clockRead.classList.add(v === "right" ? "win" : "done", "idle-title");
    } else if (!s || s.index !== state.index) {
      clockRead.textContent = String(state.config.secondsPerWord);
    } else {
      state_ = s.timer.state;
      let rem = s.timer.remaining;
      if (state_ === "running") rem = Math.max(0, rem - (performance.now() - s.at));
      const hot = state_ !== "idle" && rem <= 5000;
      clockRead.textContent = state_ === "done" ? "TIME!" : String(Math.ceil(rem / 1000));
      if (state_ === "done") clockRead.classList.add("done");
      else if (hot) clockRead.classList.add("hot");
    }
    timerToggle.dataset.state = state_;
    const label = state_ === "running" ? "Pause" : state_ === "paused" ? "Resume" : state_ === "done" ? "Restart clock" : "Start clock";
    const span = timerToggle.querySelector("span");
    if (span.textContent !== label) span.textContent = label;
    requestAnimationFrame(paintClock);
  }

  // Scale the 1280×720 preview iframe into its frame.
  const frame = $("previewFrame"), iframe = $("preview");
  new ResizeObserver(() => { iframe.style.transform = `scale(${frame.clientWidth / 1280})`; }).observe(frame);

  // ── Settings sheet ───────────────────────────────────────
  const settings = $("settings"), form = $("settingsForm");
  function fillSettings(c) {
    form.title.value = c.title;
    form.secondsPerWord.value = c.secondsPerWord;
    form.timer.checked = c.timer !== false;
    form.secondsPerWord.disabled = !form.timer.checked;
    form.sound.checked = c.sound;
    form.words.value = c.words.join("\n");
    countWords();
  }
  function countWords() {
    const ws = form.words.value.split("\n").map((w) => w.trim()).filter(Boolean);
    $("wordCount").textContent = `(${ws.length})`;
    const missing = ws.filter((w) => !notesFor(w));
    $("missingNotes").textContent = missing.length
      ? `No notes yet for: ${missing.join(", ")}. You can add them on each word's slide.`
      : "";
  }
  form.words.addEventListener("input", countWords);
  form.timer.addEventListener("change", () => { form.secondsPerWord.disabled = !form.timer.checked; });
  $("shuffleWords").addEventListener("click", () => {
    const ws = form.words.value.split("\n").map((w) => w.trim()).filter(Boolean);
    for (let i = ws.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ws[i], ws[j]] = [ws[j], ws[i]];
    }
    form.words.value = ws.join("\n");
    form.words.scrollTop = 0;
    countWords();
    toast("Shuffled. Press Save to use the new order.");
  });
  $("openSettings").addEventListener("click", () => { fillSettings(state.config); settings.showModal(); });

  form.addEventListener("submit", (e) => {
    if (e.submitter?.value !== "save") return;
    if (!form.reportValidity()) { e.preventDefault(); return; }
    const ws = form.words.value.split("\n").map((w) => w.trim()).filter(Boolean);
    if (!ws.length) { e.preventDefault(); toast("Add at least one word."); return; }
    const prevWord = words()[state.index - 1];
    state.config = {
      title: form.title.value.trim(),
      secondsPerWord: Math.max(3, Math.round(Number(form.secondsPerWord.value) || 30)),
      timer: form.timer.checked,
      sound: form.sound.checked,
      words: ws,
    };
    // Stay on the same word if it's still in the list.
    const keep = prevWord ? ws.findIndex((w) => key(w) === key(prevWord)) : -1;
    state.index = keep >= 0 ? keep + 1 : clamp(state.index);
    state.results = {};
    save();
    sendConfig();
    render();
    toast("Saved. The audience screen is updated.");
  });

  $("resetDefaults").addEventListener("click", () => {
    fillSettings(defaults());
    toast("Site defaults loaded into the form. Press Save to use them.");
  });

  $("copyConfig").addEventListener("click", async () => {
    const c = {
      title: form.title.value.trim(),
      secondsPerWord: Math.max(3, Math.round(Number(form.secondsPerWord.value) || 30)),
      timer: form.timer.checked,
      sound: form.sound.checked,
      words: form.words.value.split("\n").map((w) => w.trim()).filter(Boolean),
    };
    const text =
`/*
 * EDIT ME — this is the only file you need to change.
 * (Exported from the presenter page.)
 */
window.SPELLING_BEE = {
  title: ${JSON.stringify(c.title)},
  timer: ${c.timer},
  secondsPerWord: ${c.secondsPerWord},
  sound: ${c.sound},
  words: [
${c.words.map((w) => `    ${JSON.stringify(w)},`).join("\n")}
  ],
};
`;
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied. Paste it over config.js on GitHub to change the public page.");
    } catch (_) {
      toast("Couldn't copy automatically. Your browser blocked clipboard access.");
    }
  });

  // ── Notes editor ─────────────────────────────────────────
  const noteEditor = $("noteEditor"), noteForm = $("noteForm");
  let editing = null;
  function openNotes(word) {
    editing = word;
    const n = notesFor(word) || {};
    $("noteTitle").textContent = `Notes · ${word}`;
    noteForm.say.value = n.say || "";
    noteForm.pos.value = n.pos || "";
    noteForm.def.value = n.def || "";
    noteForm.sentence.value = n.sentence || "";
    noteForm.sounds.value = (n.sounds || []).map((s) => (s.gloss ? `${s.w} — ${s.gloss}` : s.w)).join("\n");
    noteForm.alt.value = (n.alt || []).join(", ");
    $("noteRevert").hidden = !(hasOverride(word) && BUILT_IN[key(word)]);
    noteEditor.showModal();
  }
  noteForm.addEventListener("submit", (e) => {
    if (e.submitter?.value !== "save" || !editing) return;
    const sounds = noteForm.sounds.value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const [w, ...rest] = l.split(/\s+[—–-]\s+/);
      return { w: w.trim(), gloss: rest.join(" — ").trim() };
    });
    state.notes[key(editing)] = {
      say: noteForm.say.value.trim(),
      pos: noteForm.pos.value.trim(),
      def: noteForm.def.value.trim(),
      sentence: noteForm.sentence.value.trim(),
      sounds,
      alt: noteForm.alt.value.split(",").map((s) => s.trim()).filter(Boolean),
    };
    save();
    render();
    toast("Notes saved in this browser.");
  });
  $("noteRevert").addEventListener("click", () => {
    if (!editing) return;
    delete state.notes[key(editing)];
    save();
    noteEditor.close();
    render();
    toast("Built-in notes restored.");
  });

  // ── Toast ────────────────────────────────────────────────
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 4200);
  }

  render();
  requestAnimationFrame(paintClock);
  // The preview may have loaded before this script; send it the current state.
  iframe.addEventListener("load", () => setTimeout(sendConfig, 50));
  sendConfig();
})();
