// Hush - landing page script
// Every block checks that its elements exist, so you can delete a section
// from index.html without breaking the rest of the page.

const $ = (sel, parent = document) => parent.querySelector(sel);
const $$ = (sel, parent = document) => [...parent.querySelectorAll(sel)];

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
  };

  const finish = () => {
    stop();
    left = 0;
    draw();
    const finished = mode;
    const task = taskInput ? taskInput.value.trim() : "";

    if (finished === "focus") {
      done = Math.min(done + 1, dots.length);
      dots.forEach((d, i) => d.classList.toggle("done", i < done));
      nextMode = done % 4 === 0 ? "long" : "short";
      stateEl.textContent = "Nicely done. Take a break.";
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
   Email form (demo: nothing is sent anywhere)
------------------------------------------------------------------ */
function initForm() {
  const form = $("#joinForm");
  if (!form) return;
  const msg = $("#joinMsg");
  form.addEventListener("submit", e => {
    e.preventDefault();
    const email = $("#joinEmail").value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      if (msg) msg.textContent = "That email does not look right. Try again?";
      return;
    }
    if (msg) msg.textContent = "Thanks. We will tell you once, when Hush is ready.";
    toast("You are on the list");
    form.reset();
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
   Start. Each part runs on its own, so one problem cannot stop the rest.
------------------------------------------------------------------ */
document.addEventListener("DOMContentLoaded", () => {
  const year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  [initReveal, initMenu, initTimer, initCounters, initPricing, initFaq, initForm].forEach(fn => {
    try { fn(); } catch (err) { console.error(fn.name + " stopped:", err); }
  });
});