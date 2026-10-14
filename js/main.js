// Hush - landing page script
// Every block checks that its elements exist, so you can delete a section
// from index.html without breaking the rest of the page.

const $ = (sel, parent = document) => parent.querySelector(sel);
const $$ = (sel, parent = document) => [...parent.querySelectorAll(sel)];

/* ------------------------------------------------------------------
   Helpers
------------------------------------------------------------------ */
// localStorage that never throws (private windows, blocked storage...)
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
};

// builds an element without innerHTML, so typed text can never become markup
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (v === true) node.setAttribute(k, "");
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  kids.forEach(kid => node.append(kid));
  return node;
}

const ICON = {
  play: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};
function icon(name) {
  const span = el("span", { class: "ico", "aria-hidden": "true" });
  span.innerHTML = ICON[name];   // fixed strings above, never user text
  return span;
}

const pad2 = n => String(n).padStart(2, "0");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/* ------------------------------------------------------------------
   Toast
------------------------------------------------------------------ */
let toastTimer;
function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

/* ------------------------------------------------------------------
   Mobile menu
------------------------------------------------------------------ */
function initMenu() {
  const btn = $("#menuBtn");
  const links = $("#links");
  if (!btn || !links) return;

  const close = () => { links.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", () => {
    const open = links.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
  });
  links.addEventListener("click", e => { if (e.target.closest("a")) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
}

/* ------------------------------------------------------------------
   Focus timer (the real thing)
   - Edit time (hours / minutes / seconds) per mode, saved in the browser
   - Full-screen alert + sound when the time is up
   The end time is stored, so the countdown stays correct even if the
   browser slows down a background tab.
------------------------------------------------------------------ */
function initTimer() {
  const timer = $("#timer");
  if (!timer) return;

  const LABEL = { focus: "Stay with it", short: "Breathe", long: "Step away" };
  const NAME = { focus: "focus session", short: "short break", long: "long break" };
  const CIRC = 2 * Math.PI * 90;

  // durations in seconds (saved in the browser)
  const DEFAULTS = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
  let SECS = { ...DEFAULTS };
  try { SECS = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("hush-secs") || "{}") }; } catch (e) {}
  const save = () => { try { localStorage.setItem("hush-secs", JSON.stringify(SECS)); } catch (e) {} };

  const timeEl = $("#time");
  const stateEl = $("#state");
  const ringEl = $("#ring");
  const startBtn = $("#startBtn");
  const resetBtn = $("#resetBtn");
  const taskInput = $("#taskInput");
  const dots = $$("#dots i");
  const editBtn = $("#editBtn");
  const editBox = $("#timeEdit");
  const inH = $("#editH"), inM = $("#editM"), inS = $("#editS");
  const alarm = $("#alarm");
  const baseTitle = document.title;

  let mode = "focus";
  let total = SECS[mode];
  let left = total;
  let endAt = 0;
  let tick = null;
  let done = 0;
  let nextMode = "short";
  let audio = null;

  // the tools below (tasks, stats, sounds) listen to these
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

  const pad = n => String(n).padStart(2, "0");
  const fmt = s => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  };

  const draw = () => {
    timeEl.textContent = fmt(left);
    timeEl.classList.toggle("long", total >= 3600);
    ringEl.style.strokeDashoffset = String(CIRC * (1 - left / total));
    if (tick) document.title = fmt(left) + " | Hush";
  };

  /* ---------- sound ---------- */
  const unlockAudio = () => {
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!audio && C) audio = new C();
      if (audio && audio.state === "suspended") audio.resume();
    } catch (e) {}
  };
  const beep = () => {
    if (!audio) return;
    [0, 0.4, 0.8].forEach(t => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 660;
      o.connect(g); g.connect(audio.destination);
      const s = audio.currentTime + t;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.25, s + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.35);
      o.start(s); o.stop(s + 0.4);
    });
  };

  /* ---------- full-screen alarm ---------- */
  const showAlarm = (finished, task) => {
    if (!alarm) return;
    $("#alarmTitle").textContent = finished === "focus" ? "Congratulations!" : "Break is over!";
    $("#alarmText").textContent = finished === "focus"
      ? (task ? `You finished "${task}". Time for a ${NAME[nextMode]}.` : `Your ${NAME[finished]} is complete. Time for a ${NAME[nextMode]}.`)
      : "Rested and ready. Let's get back to it.";
    $("#alarmNext").textContent = nextMode === "focus" ? "Start focus" : "Start " + NAME[nextMode];
    alarm.classList.add("show");
    alarm.setAttribute("aria-hidden", "false");
    $("#alarmNext").focus();
    beep();
  };
  const hideAlarm = () => {
    if (!alarm) return;
    alarm.classList.remove("show");
    alarm.setAttribute("aria-hidden", "true");
  };
  const alarmOpen = () => alarm && alarm.classList.contains("show");

  /* ---------- core ---------- */
  const stop = () => {
    clearInterval(tick);
    tick = null;
    startBtn.textContent = left === total ? "Start" : "Resume";
    document.title = baseTitle;
    emit("hush:timer", { running: false, mode });
  };

  const finish = () => {
    stop();
    left = 0;
    draw();
    const finished = mode;
    const secsDone = total;
    const task = taskInput ? taskInput.value.trim() : "";

    if (finished === "focus") {
      done = Math.min(done + 1, dots.length);
      dots.forEach((d, i) => d.classList.toggle("done", i < done));
      nextMode = done % 4 === 0 ? "long" : "short";
      stateEl.textContent = "Nicely done. Take a break.";
      emit("hush:focus-done", { task, seconds: secsDone });
    } else {
      if (finished === "long") { done = 0; dots.forEach(d => d.classList.remove("done")); }
      nextMode = "focus";
      stateEl.textContent = "Break over. Ready when you are.";
    }
    setMode(nextMode, false);
    showAlarm(finished, task);
  };

  const run = () => {
    const secs = Math.max(0, Math.round((endAt - Date.now()) / 1000));
    if (secs !== left) { left = secs; draw(); }
    if (secs <= 0) finish();
  };

  const start = () => {
    if (tick) return;
    unlockAudio();
    closeEdit();
    endAt = Date.now() + left * 1000;
    tick = setInterval(run, 250);
    emit("hush:timer", { running: true, mode });
    startBtn.textContent = "Pause";
    stateEl.textContent = LABEL[mode];
    draw();
  };

  const pause = () => {
    if (!tick) return;
    run();
    if (!tick) return; // finished inside run()
    stop();
    stateEl.textContent = "Paused";
  };

  function setMode(next, announce = true) {
    stop();
    mode = next;
    total = SECS[mode];
    left = total;
    $$(".mode", timer).forEach(b => {
      const on = b.dataset.mode === mode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    });
    if (announce) stateEl.textContent = "Ready when you are";
    closeEdit();
    draw();
  }

  /* ---------- edit time ---------- */
  function openEdit() {
    if (tick) pause();
    const s = SECS[mode];
    inH.value = Math.floor(s / 3600);
    inM.value = Math.floor((s % 3600) / 60);
    inS.value = s % 60;
    editBox.hidden = false;
    inM.focus(); inM.select();
  }
  function closeEdit() { if (editBox) editBox.hidden = true; }

  const num = (el, max) => Math.min(max, Math.max(0, parseInt(el.value, 10) || 0));
  function saveEdit() {
    const secs = num(inH, 23) * 3600 + num(inM, 59) * 60 + num(inS, 59);
    if (secs < 1) { toast("Pick at least 1 second"); return; }
    SECS[mode] = secs;
    save();
    setMode(mode);
    toast("Time set to " + fmt(secs));
  }

  if (editBtn && editBox) {
    editBtn.addEventListener("click", () => (editBox.hidden ? openEdit() : closeEdit()));
    $("#editSave").addEventListener("click", saveEdit);
    [inH, inM, inS].forEach(i => i.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); saveEdit(); }
    }));
  }

  /* ---------- alarm buttons ---------- */
  if (alarm) {
    $("#alarmClose").addEventListener("click", hideAlarm);
    $("#alarmNext").addEventListener("click", () => { hideAlarm(); start(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && alarmOpen()) hideAlarm(); });
  }

  /* ---------- controls ---------- */
  startBtn.addEventListener("click", () => (tick ? pause() : start()));
  resetBtn.addEventListener("click", () => {
    stop();
    left = total;
    stateEl.textContent = "Ready when you are";
    draw();
  });
  $$(".mode", timer).forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));

  // a task picked from the task list lands in the timer
  document.addEventListener("hush:pick-task", e => {
    if (taskInput) taskInput.value = e.detail.text;
    if (!tick && mode !== "focus") setMode("focus");
    timer.scrollIntoView({ behavior: "smooth", block: "center" });
    toast("Ready: " + e.detail.text);
  });

  // Enter in the task box starts the timer
  if (taskInput) {
    taskInput.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); taskInput.blur(); if (!tick) start(); }
    });
  }

  // Space starts or pauses, unless you are typing
  document.addEventListener("keydown", e => {
    if (e.code !== "Space" || alarmOpen()) return;
    const tag = (document.activeElement && document.activeElement.tagName) || "";
    if (tag === "INPUT" || tag === "BUTTON" || tag === "A" || tag === "TEXTAREA") return;
    e.preventDefault();
    tick ? pause() : start();
  });

  draw();
}

/* ------------------------------------------------------------------
   Count-up numbers
------------------------------------------------------------------ */
function initCounters() {
  const nums = $$("[data-count]");
  if (!nums.length) return;
  const set = (el, v) => { el.textContent = String(v); };

  if (!("IntersectionObserver" in window)) return;   // numbers already show their final value

  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      const el = en.target;
      const end = Number(el.dataset.count);
      if (end <= 1) return;
      const t0 = performance.now();
      const dur = 1200;
      const step = now => {
        const p = Math.min(1, (now - t0) / dur);
        set(el, Math.round(end * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(step);
      };
      set(el, 0);
      requestAnimationFrame(step);
    });
  }, { threshold: 0.6 });
  nums.forEach(n => io.observe(n));
}

/* ------------------------------------------------------------------
   Pricing toggle
------------------------------------------------------------------ */
function initPricing() {
  const buttons = $$(".switch button");
  const price = $("#proPrice");
  const per = $("#proPer");
  if (!buttons.length || !price) return;

  buttons.forEach(b => b.addEventListener("click", () => {
    buttons.forEach(x => {
      x.classList.toggle("active", x === b);
      x.setAttribute("aria-pressed", String(x === b));
    });
    const yearly = b.dataset.period === "yearly";
    price.textContent = "$" + (yearly ? price.dataset.yearly : price.dataset.monthly);
    if (per) per.textContent = yearly ? "per month, billed yearly" : "per month";
  }));
}

/* ------------------------------------------------------------------
   FAQ accordion (one open at a time)
------------------------------------------------------------------ */
function initFaq() {
  const items = $$(".qa");
  if (!items.length) return;
  items.forEach(item => {
    const q = $(".q", item);
    if (!q) return;
    q.addEventListener("click", () => {
      const open = !item.classList.contains("open");
      items.forEach(i => {
        i.classList.remove("open");
        const b = $(".q", i);
        if (b) b.setAttribute("aria-expanded", "false");
      });
      if (open) {
        item.classList.add("open");
        q.setAttribute("aria-expanded", "true");
      }
    });
  });
}

/* ------------------------------------------------------------------
   Email form (sent to Formspree)
   Paste your own form link below: formspree.io > your form > "Integration"
------------------------------------------------------------------ */
const FORMSPREE_URL = "https://formspree.io/f/YOUR_FORM_ID";

function initForm() {
  const form = $("#joinForm");
  if (!form) return;
  const msg = $("#joinMsg");
  const button = $("button[type=submit]", form);
  const say = text => { if (msg) msg.textContent = text; };

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const email = $("#joinEmail").value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      say("That email does not look right. Try again?");
      return;
    }
    if (FORMSPREE_URL.includes("YOUR_FORM_ID")) {
      say("The form is not connected yet. Add your Formspree link in js/main.js.");
      return;
    }

    button.disabled = true;
    say("Sending...");
    try {
      const res = await fetch(FORMSPREE_URL, {
        method: "POST",
        headers: { "Accept": "application/json" },
        body: new FormData(form)
      });
      if (!res.ok) throw new Error("Formspree answered " + res.status);
      say("Thanks. We will tell you once, when Hush is ready.");
      toast("You are on the list");
      form.reset();
    } catch (err) {
      console.error(err);
      say("Something went wrong. Please try again in a moment.");
    } finally {
      button.disabled = false;
    }
  });
}

/* ------------------------------------------------------------------
   Reveal on scroll
------------------------------------------------------------------ */
function initReveal() {
  const items = $$(".reveal");
  if (!items.length) return;
  if (!("IntersectionObserver" in window)) { items.forEach(i => i.classList.add("in")); return; }
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
    });
  }, { threshold: 0.12 });
  items.forEach((el, i) => {
    el.style.transitionDelay = (i % 3) * 80 + "ms";
    io.observe(el);
  });
}

/* ------------------------------------------------------------------
   Tools: tabs, tasks, plan, stats, sounds
   They talk to the timer through three small events:
     hush:pick-task   (task list  -> timer)  "work on this next"
     hush:focus-done  (timer -> tasks, stats) a focus session finished
     hush:timer       (timer -> sounds)       started / stopped
------------------------------------------------------------------ */

// Tabs: Tasks / Plan / Stats / Sounds
function initTabs() {
  const tabs = $$(".tool-tab");
  const panels = $$(".tool-panel");
  if (!tabs.length) return;

  const show = (name, focus = false) => {
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    panels.forEach(p => { p.hidden = p.dataset.panel !== name; });
    store.set("hush-tab", name);
  };

  tabs.forEach(t => t.addEventListener("click", () => show(t.dataset.tab)));

  // left / right arrows move between tabs
  $(".tool-tabs").addEventListener("keydown", e => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = tabs.findIndex(t => t.classList.contains("active"));
    const step = e.key === "ArrowRight" ? 1 : -1;
    show(tabs[(i + step + tabs.length) % tabs.length].dataset.tab, true);
  });

  const saved = store.get("hush-tab", "tasks");
  show(tabs.some(t => t.dataset.tab === saved) ? saved : tabs[0].dataset.tab);
}

// To-do list. The play button sends a task to the timer, and every
// finished focus session is counted on the task you were working on.
function initTasks() {
  const form = $("#taskForm");
  const list = $("#taskList");
  if (!form || !list) return;

  const field = $("#taskNew");
  const countEl = $("#taskCount");
  const clearBtn = $("#taskClear");
  const timerInput = $("#taskInput");

  let tasks = store.get("hush-tasks", []);
  if (!Array.isArray(tasks)) tasks = [];
  let activeId = null;

  const save = () => store.set("hush-tasks", tasks);

  function row(t) {
    const check = el("input", { type: "checkbox", checked: t.done, "aria-label": "Done: " + t.text });
    check.addEventListener("change", () => {
      t.done = check.checked;
      if (t.done && activeId === t.id) activeId = null;
      save();
      render();
    });

    const meta = t.pomos
      ? el("span", { class: "todo-meta" }, `${t.pomos} ${t.pomos === 1 ? "session" : "sessions"}`)
      : "";

    const playBtn = el("button", { class: "icon-sm", type: "button", title: "Focus on this", "aria-label": "Focus on " + t.text }, icon("play"));
    playBtn.addEventListener("click", () => {
      activeId = t.id;
      document.dispatchEvent(new CustomEvent("hush:pick-task", { detail: { text: t.text } }));
      render();
    });

    const removeBtn = el("button", { class: "icon-sm", type: "button", title: "Delete", "aria-label": "Delete " + t.text }, icon("close"));
    removeBtn.addEventListener("click", () => {
      tasks = tasks.filter(x => x !== t);
      if (activeId === t.id) activeId = null;
      save();
      render();
    });

    const cls = "todo" + (t.done ? " done" : "") + (activeId === t.id ? " active" : "");
    return el("li", { class: cls }, check, el("span", { class: "todo-text" }, t.text), meta, t.done ? "" : playBtn, removeBtn);
  }

  function render() {
    list.textContent = "";
    if (!tasks.length) {
      list.append(el("li", { class: "list-empty" }, "No tasks yet. Add the first thing you want to finish today."));
    }
    tasks.forEach(t => list.append(row(t)));

    const left = tasks.filter(t => !t.done).length;
    countEl.textContent = tasks.length ? `${left} left` : "";
    clearBtn.hidden = !tasks.some(t => t.done);
  }

  form.addEventListener("submit", e => {
    e.preventDefault();
    const text = field.value.trim();
    if (!text) return;
    if (tasks.length >= 100) { toast("That is plenty. Finish a few first."); return; }
    tasks.push({ id: uid(), text, done: false, pomos: 0 });
    field.value = "";
    save();
    render();
  });

  clearBtn.addEventListener("click", () => {
    tasks = tasks.filter(t => !t.done);
    save();
    render();
  });

  // typing something else in the timer box means you are no longer on that task
  if (timerInput) {
    timerInput.addEventListener("input", () => {
      const current = tasks.find(t => t.id === activeId);
      if (current && current.text !== timerInput.value.trim()) { activeId = null; render(); }
    });
  }

  document.addEventListener("hush:focus-done", () => {
    const current = tasks.find(t => t.id === activeId);
    if (!current) return;
    current.pomos = (current.pomos || 0) + 1;
    save();
    render();
  });

  render();
}

// Plan for today: items with a time, sorted. Unfinished items carry over
// to the next day, finished ones clear themselves.
function initPlan() {
  const form = $("#planForm");
  const list = $("#planList");
  if (!form || !list) return;

  const timeField = $("#planTime");
  const textField = $("#planText");
  const dateEl = $("#planDate");
  const countEl = $("#planCount");

  const today = dayKey();
  let plan = store.get("hush-plan", null);
  if (!plan || !Array.isArray(plan.items)) plan = { date: today, items: [] };
  if (plan.date !== today) plan = { date: today, items: plan.items.filter(i => !i.done) };

  const save = () => store.set("hush-plan", plan);
  const nowStr = () => { const d = new Date(); return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); };
  // items without a time go to the bottom
  const sorted = () => [...plan.items].sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));

  function render() {
    list.textContent = "";
    const items = sorted();
    const next = items.find(i => !i.done && i.time && i.time >= nowStr());

    if (!items.length) {
      list.append(el("li", { class: "list-empty" }, "Nothing planned yet. Pick a time and add your first block."));
    }

    items.forEach(item => {
      const check = el("input", { type: "checkbox", checked: item.done, "aria-label": "Done: " + item.text });
      check.addEventListener("change", () => { item.done = check.checked; save(); render(); });

      const removeBtn = el("button", { class: "icon-sm", type: "button", title: "Delete", "aria-label": "Delete " + item.text }, icon("close"));
      removeBtn.addEventListener("click", () => {
        plan.items = plan.items.filter(x => x !== item);
        save();
        render();
      });

      const cls = "plan-item" + (item.done ? " done" : "") + (item === next ? " next" : "");
      list.append(el("li", { class: cls },
        check,
        el("span", { class: "plan-time" }, item.time || "Anytime"),
        el("span", { class: "plan-text" }, item.text),
        item === next ? el("span", { class: "mini-tag" }, "Next") : "",
        removeBtn));
    });

    const done = plan.items.filter(i => i.done).length;
    countEl.textContent = plan.items.length ? `${done} of ${plan.items.length} done` : "";
  }

  if (dateEl) {
    dateEl.textContent = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  }

  form.addEventListener("submit", e => {
    e.preventDefault();
    const text = textField.value.trim();
    if (!text) return;
    if (plan.items.length >= 60) { toast("That is a full day already."); return; }
    plan.items.push({ id: uid(), time: timeField.value, text, done: false });
    textField.value = "";
    save();
    render();
  });

  save();
  render();
  setInterval(render, 60000);   // keeps the "Next" tag up to date
}

// Stats: every finished focus session is logged in this browser
function initStats() {
  const chart = $("#weekChart");
  if (!chart) return;

  const sessionsEl = $("#statSessions");
  const minutesEl = $("#statMinutes");
  const weekEl = $("#statWeek");
  const bestEl = $("#bestHour");

  const fresh = () => ({ days: {}, hours: Array(24).fill(0) });
  let log = store.get("hush-log", null);
  if (!log || typeof log.days !== "object" || !Array.isArray(log.hours) || log.hours.length !== 24) log = fresh();

  const save = () => store.set("hush-log", log);
  const fmtMin = m => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`);

  function render() {
    const today = log.days[dayKey()] || { sessions: 0, minutes: 0 };
    sessionsEl.textContent = String(today.sessions);
    minutesEl.textContent = fmtMin(today.minutes);

    // the last 7 days, oldest first
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const entry = log.days[dayKey(d)];
      week.push({ date: d, minutes: entry ? entry.minutes : 0 });
    }
    weekEl.textContent = fmtMin(week.reduce((sum, x) => sum + x.minutes, 0));

    const max = Math.max(...week.map(x => x.minutes), 1);
    chart.textContent = "";
    week.forEach((x, i) => {
      const bar = el("i", { style: `--h:${Math.max(4, Math.round((x.minutes / max) * 100))}%` });
      const name = x.date.toLocaleDateString([], { weekday: "short" });
      chart.append(el("div", { class: "day" + (i === 6 ? " today" : ""), title: `${name}: ${fmtMin(x.minutes)}` },
        el("div", { class: "col" }, bar),
        el("span", {}, name)));
    });

    // best hour needs a few sessions before it means anything
    const total = Object.values(log.days).reduce((sum, x) => sum + x.sessions, 0);
    const top = Math.max(...log.hours);
    if (total >= 3 && top > 0) {
      const h = log.hours.indexOf(top);
      const label = new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric" });
      bestEl.textContent = `Your strongest hour so far: ${label}.`;
    } else {
      bestEl.textContent = "Finish a few sessions and Hush will show when you focus best.";
    }
  }

  document.addEventListener("hush:focus-done", e => {
    const minutes = Math.round(e.detail.seconds / 60);
    const key = dayKey();
    const day = log.days[key] || { sessions: 0, minutes: 0 };
    day.sessions += 1;
    day.minutes += minutes;
    log.days[key] = day;

    const startedAt = new Date(Date.now() - e.detail.seconds * 1000);
    log.hours[startedAt.getHours()] += minutes;

    // keep about the last four months
    Object.keys(log.days).sort().slice(0, -120).forEach(k => delete log.days[k]);
    save();
    render();
  });

  const exportBtn = $("#statExport");
  if (exportBtn) {
    exportBtn.addEventListener("click", () => {
      const days = Object.keys(log.days).sort();
      if (!days.length) { toast("Nothing to export yet"); return; }
      const rows = ["date,sessions,focus_minutes", ...days.map(k => `${k},${log.days[k].sessions},${log.days[k].minutes}`)];
      const link = el("a", { href: URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" })), download: "hush-focus-log.csv" });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }

  const resetBtn = $("#statReset");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      if (!confirm("Clear all of your focus stats?")) return;
      log = fresh();
      save();
      render();
      toast("Stats cleared");
    });
  }

  render();
}

/* ------------------------------------------------------------------
   SOUNDS: background sounds made in the browser (no audio files)
   To add one, add a line to SOUNDS. The options:
     noise:   "white" | "brown" | "pink"   what the sound starts from
     filters: [[type, frequency, q?]]       shapes it (lowpass, highpass, bandpass)
     wave:    { rate, depth }               slow swell in volume (ocean)
     sweep:   { rate, range }               slow movement of a bandpass filter (wind)
     tones:   [Hz, Hz, ...]                 plays steady notes instead of noise
     boost:   how loud it is compared to the others
------------------------------------------------------------------ */
const SOUNDS = {
  // សំឡេងបែប Color Noise មូលដ្ឋាន
  brown: { label: "Brown noise", noise: "brown", boost: 1 },
  white: { label: "White noise", noise: "white", boost: 0.3 },
  pink:  { label: "Pink noise",  noise: "pink",  boost: 0.7 },
  
  // សំឡេងធម្មជាតិ និងបរិយាកាសល្បីៗ
  rain:  { label: "Soft rain",   noise: "white", boost: 0.5, filters: [["highpass", 600], ["lowpass", 7000]] },
  ocean: { label: "Ocean waves", noise: "brown", boost: 1.2, filters: [["lowpass", 900]], wave: { rate: 0.1, depth: 0.8 } },
  wind:  { label: "Wind",        noise: "pink",  boost: 0.8, filters: [["bandpass", 600, 0.9]], sweep: { rate: 0.07, range: 350 } },
  hum:   { label: "Deep hum",    tones: [110, 110.6, 165.2, 220.3], boost: 0.5 },
  snow:  { label: "Red noise",   noise: "brown", boost: 1.5, filters: [["lowpass", 300]] },

  // បន្ថែមថ្មី (សំឡេងល្បីៗសម្រាប់គេង និងសម្រាកលំហែ)៖
  thunder: { label: "Thunderstorm", noise: "brown", boost: 1.4, filters: [["lowpass", 250]], wave: { rate: 0.05, depth: 0.9 } },
  fire:    { label: "Fireplace",    noise: "pink",  boost: 0.9, filters: [["bandpass", 400, 0.5]], sweep: { rate: 0.2, range: 150 } },
  stream:  { label: "Forest stream",noise: "white", boost: 0.6, filters: [["highpass", 1000], ["lowpass", 5000]] },
  fan:     { label: "Box fan",      noise: "white", boost: 0.4, filters: [["lowpass", 1500]] },
  // បន្ថែមប្រភេទសំឡេងថ្មីៗ៖
cafe: { label: "Coffee shop", noise: "pink", boost: 0.6, filters: [["bandpass", 800, 0.7]] },
train: { label: "Train ride", noise: "brown", boost: 1.1, filters: [["lowpass", 400]], wave: { rate: 0.15, depth: 0.5 } },
birds: { label: "Morning birds", noise: "white", boost: 0.4, filters: [["highpass", 3000], ["lowpass", 6000]], sweep: { rate: 0.5, range: 500 } }
};

function initSounds() {
  const root = $("#panel-sounds");
  const kindsEl = $("#soundKinds");
  const toggle = $("#soundToggle");
  const volume = $("#soundVolume");
  const follow = $("#soundFollow");
  if (!root || !kindsEl || !toggle || !volume) return;

  const saved = store.get("hush-sound", {});
  let kind = SOUNDS[saved.kind] ? saved.kind : "brown";
  if (typeof saved.vol === "number") volume.value = saved.vol;
  if (follow) follow.checked = !!saved.follow;

  let ctx = null;
  let current = null;   // { nodes, master } of the sound that is playing
  let playing = false;
  const buffers = {};

  const level = () => Math.pow(Number(volume.value) / 100, 2) * 0.6 * SOUNDS[kind].boost;
  const remember = () => store.set("hush-sound", { kind, vol: Number(volume.value), follow: follow ? follow.checked : false });

  // four seconds of noise that loops
  function noiseBuffer(type) {
    if (buffers[type]) return buffers[type];
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (type === "brown") {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else if (type === "pink") {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else {
        data[i] = white;
      }
    }
    buffers[type] = buffer;
    return buffer;
  }

  // wires up one sound, returns what is needed to fade and stop it
  function build(name) {
    const def = SOUNDS[name];
    const nodes = [];          // everything that has to be stopped later
    const master = ctx.createGain();
    master.gain.value = 0.0001;

    // a slow wobble on any setting (volume, filter...)
    const wobble = (param, rate, amount) => {
      const osc = ctx.createOscillator();
      const size = ctx.createGain();
      osc.frequency.value = rate;
      size.gain.value = amount;
      osc.connect(size);
      size.connect(param);
      osc.start();
      nodes.push(osc);
    };

    let tail;
    if (def.tones) {
      tail = ctx.createGain();
      tail.gain.value = 0.25;
      def.tones.forEach(hz => {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = hz;
        osc.connect(tail);
        osc.start();
        nodes.push(osc);
      });
    } else {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(def.noise);
      src.loop = true;
      src.start();
      nodes.push(src);
      tail = src;

      (def.filters || []).forEach(([type, hz, q]) => {
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = hz;
        if (q) filter.Q.value = q;
        tail.connect(filter);
        tail = filter;
        if (def.sweep && type === "bandpass") wobble(filter.frequency, def.sweep.rate, def.sweep.range);
      });

      if (def.wave) {
        const swell = ctx.createGain();
        swell.gain.value = 1 - def.wave.depth / 2;
        wobble(swell.gain, def.wave.rate, def.wave.depth / 2);
        tail.connect(swell);
        tail = swell;
      }
    }

    tail.connect(master);
    master.connect(ctx.destination);
    return { nodes, master };
  }

  function paint() {
    toggle.textContent = playing ? "Stop" : "Play";
    toggle.setAttribute("aria-pressed", String(playing));
    $$("button", kindsEl).forEach(b => {
      const on = b.dataset.kind === kind;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  function fadeOut() {
    if (!current) return;
    const { nodes, master } = current;
    master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
    setTimeout(() => nodes.forEach(n => { try { n.stop(); } catch (e) {} }), 700);
    current = null;
  }

  function play() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { toast("Sound is not supported in this browser"); return; }
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    fadeOut();
    current = build(kind);
    current.master.gain.setTargetAtTime(level(), ctx.currentTime, 0.25);
    playing = true;
    paint();
  }

  function stopSound() {
    fadeOut();
    playing = false;
    paint();
  }

  // one button for every sound in SOUNDS
  Object.keys(SOUNDS).forEach(name => {
    const b = el("button", { class: "sound-kind", type: "button", "data-kind": name, "aria-pressed": "false" }, SOUNDS[name].label);
    b.addEventListener("click", () => {
      kind = name;
      remember();
      if (playing) play(); else paint();
    });
    kindsEl.append(b);
  });

  toggle.addEventListener("click", () => (playing ? stopSound() : play()));

  volume.addEventListener("input", () => {
    if (current) current.master.gain.setTargetAtTime(level(), ctx.currentTime, 0.05);
    remember();
  });

  if (follow) follow.addEventListener("change", remember);

  // optional: play while the focus timer runs, stop when it pauses or ends
  document.addEventListener("hush:timer", e => {
    if (!follow || !follow.checked) return;
    if (e.detail.running && e.detail.mode === "focus") { if (!playing) play(); }
    else if (playing) stopSound();
  });

  paint();
}

/* ------------------------------------------------------------------
   MUSIC: your own list. One line per song.
     spotify: the share link of the song (Spotify > ... > Share > Copy link)
     file:    a file inside the audio/ folder
   Only use music you are allowed to share. A Spotify link is fine (it plays
   from Spotify). Your own mp3 files must be music you own or that is free
   to use (Pixabay Music, Free Music Archive, YouTube Audio Library...).
   If the list is empty, the Music box stays hidden.
------------------------------------------------------------------ */
const MUSIC = [
  // { title: "Love Me Not", spotify: "https://open.spotify.com/track/PASTE_THE_ID_HERE" },
  // { title: "Lo-fi loop", file: "audio/lofi-loop.mp3" },
];

function initMusic() {
  const box = $("#music");
  const list = $("#musicList");
  const player = $("#musicPlayer");
  if (!box || !list || !player || !MUSIC.length) return;
  box.hidden = false;

  // turns a normal Spotify link into the address used for embedding
  const spotifyEmbed = link => {
    const m = String(link).match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|episode)\/([A-Za-z0-9]+)/);
    return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : null;
  };

  function show(item, button, autoplay = true) {
    $$("button", list).forEach(b => {
      b.classList.toggle("active", b === button);
      b.setAttribute("aria-pressed", String(b === button));
    });
    player.textContent = "";

    if (item.spotify) {
      const src = spotifyEmbed(item.spotify);
      if (!src) { toast("That Spotify link does not look right"); return; }
      player.append(el("iframe", {
        src, title: item.title, height: "152", loading: "lazy",
        allow: "encrypted-media; clipboard-write; fullscreen"
      }));
    } else if (item.file) {
      const audio = el("audio", { src: item.file, controls: true, preload: "none", "aria-label": item.title });
      player.append(audio);
      if (autoplay) audio.play().catch(() => {});   // clicking the song name counts as permission
    }
  }

  MUSIC.forEach(item => {
    const b = el("button", { class: "sound-kind", type: "button", "aria-pressed": "false" }, item.title);
    b.addEventListener("click", () => show(item, b));
    list.append(b);
  });

  // with a single song, show its player straight away (nothing starts by itself)
  if (MUSIC.length === 1) show(MUSIC[0], $("button", list), false);
}

/* ------------------------------------------------------------------
   Start. Each part runs on its own, so one problem cannot stop the rest.
------------------------------------------------------------------ */
document.addEventListener("DOMContentLoaded", () => {
  const year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  [initReveal, initMenu, initTimer, initTabs, initTasks, initPlan, initStats, initSounds, initMusic,
   initCounters, initPricing, initFaq, initForm].forEach(fn => {
    try { fn(); } catch (err) { console.error(fn.name + " stopped:", err); }
  });
});