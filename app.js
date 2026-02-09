console.log("✅ Function Dash: full rewrite");

// ===================== helpers =====================
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const deep = (o) => JSON.parse(JSON.stringify(o));
const rectsOverlap = (ax, ay, aw, ah, bx, by, bw, bh) =>
  ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

function hashDemo(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}
function newSeed() {
  return ((Date.now() ^ ((Math.random() * 1e9) | 0)) >>> 0);
}
function makeRng(seed) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17; x >>>= 0;
    x ^= x << 5;  x >>>= 0;
    return (x >>> 0) / 4294967296;
  };
}

// ===================== config (추천 반영) =====================
// 히트박스 축소(추천): 값이 클수록 충돌 범위가 줄어서 쉬워짐
const HIT = {
  playerInset: 14,
  obsInset: 16,
};

// 장애물 크기 고정(큰 장애물 금지)
const OB_SIZE = { w: 60, h: 70 };

// 웨이브(사인) 구간 추천: 난이도 낮을수록 amp/tolerance 쉬움
function waveAmpByDiff(diff) {
  // diff 1~5: 70..100
  return 70 + (diff - 1) * 7.5;
}
function waveTolByDiff(diff) {
  // diff 1~5: 70..45 (낮을수록 관대)
  return 70 - (diff - 1) * 6.25;
}

// ===================== storage keys =====================
const KEY = {
  session: "fd_session_v1",
  users: "fd_users_v1",
  levels: (u) => `fd_levels_${u}_v1`,
  best: (u, levelId) => `fd_best_${u}_${levelId}_v1`,
};

// ===================== views =====================
const viewLogin = $("viewLogin");
const viewMenu = $("viewMenu");
const viewEditor = $("viewEditor");
const viewPlay = $("viewPlay");

function showView(v) {
  [viewLogin, viewMenu, viewEditor, viewPlay].forEach(x => x.classList.add("hidden"));
  v.classList.remove("hidden");
}

// ===================== UI refs =====================
const userLabel = $("userLabel");
const btnLogout = $("btnLogout");
const loginUser = $("loginUser");
const loginPass = $("loginPass");
const btnLogin = $("btnLogin");

const levelSelect = $("levelSelect");
const btnPlay = $("btnPlay");
const btnOpenEditor = $("btnOpenEditor");
const btnNewLevel = $("btnNewLevel");

const ioBox = $("ioBox");
const btnExport = $("btnExport");
const btnImport = $("btnImport");

const edName = $("edName");
const edLength = $("edLength");
const edDifficulty = $("edDifficulty");
const edGrid = $("edGrid");
const edSnap = $("edSnap");
const edAutoLen = $("edAutoLen");
const btnEditorBack = $("btnEditorBack");
const btnSaveLevel = $("btnSaveLevel");
const btnDeleteLevel = $("btnDeleteLevel");
const btnTestPlay = $("btnTestPlay");
const toolSeg = $("toolSeg");
const editorCanvas = $("editorCanvas");
const ectx = editorCanvas.getContext("2d");

const playTitle = $("playTitle");
const diffLabel = $("diffLabel");
const gameCanvas = $("gameCanvas");
const ctx = gameCanvas.getContext("2d");
const scoreEl = $("score");
const bestEl = $("best");
const btnPlayBack = $("btnPlayBack");
const btnRestart = $("btnRestart");
const btnPause = $("btnPause");

const overlay = $("overlay");
const ovTitle = $("ovTitle");
const ovDesc = $("ovDesc");
const btnOvRestart = $("btnOvRestart");
const btnOvClose = $("btnOvClose");

const choiceBar = $("choiceBar");
const choiceTitle = $("choiceTitle");
const choiceHint = $("choiceHint");
const choiceBtns = [$("choice0"), $("choice1"), $("choice2")];

// ===================== Choice HUD (안정 설계) =====================
// - 문제는 obstacle을 "통과하기 전"에는 절대 사라지지 않음
// - 정답/오답 선택 후에는 LOCK(잠김) 상태로 남아있다가,
//   통과하면 다음 문제로 교체됨.
const ChoiceUI = {
  state: "hidden", // hidden | active | locked
  show(title, hint, options) {
    this.state = "active";
    choiceTitle.textContent = title;
    choiceHint.textContent = hint;
    for (let i = 0; i < 3; i++) choiceBtns[i].textContent = options[i];
    choiceBtns.forEach(b => (b.disabled = false));
    choiceBar.classList.remove("hidden");
  },
  lock(hintText) {
    this.state = "locked";
    choiceHint.textContent = hintText;
    choiceBtns.forEach(b => (b.disabled = true));
  },
  hide() {
    this.state = "hidden";
    choiceBar.classList.add("hidden");
    choiceBtns.forEach(b => (b.disabled = true));
  }
};
ChoiceUI.hide();

choiceBar.addEventListener("click", (e) => e.stopPropagation());
choiceBtns.forEach((btn, idx) => {
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    app.game?.pickChoice(idx);
  });
});

// Q/W/E 입력
window.addEventListener("keydown", (e) => {
  if (!viewPlay.classList.contains("hidden")) {
    if (e.code === "KeyQ") app.game?.pickChoice(0);
    if (e.code === "KeyW") app.game?.pickChoice(1);
    if (e.code === "KeyE") app.game?.pickChoice(2);
    if (e.code === "KeyR") app.game?.reset();
    if (e.code === "KeyP") app.game?.togglePause();
  }

  // editor shortcuts
  if (!viewEditor.classList.contains("hidden")) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      const last = app.undo.pop();
      if (last && app.editorLevel) app.editorLevel.items = last;
      autoLen();
    }
    if (e.key === "Delete") {
      if (!app.editorLevel) return;
      pushUndo();
      app.editorLevel.items.pop();
      autoLen();
    }
  }
});

// ===================== app state =====================
const app = {
  user: null,
  levels: [],
  selectedLevelId: null,

  editorLevel: null,
  tool: "jump",
  cursorWaveLen: 900, // mousewheel changes
  undo: [],

  game: null,
};

// ===================== level model =====================
// item types:
// - jump: ground obstacle (requires JUMP)
// - drop: air obstacle (requires DROP)
// - wave: wave zone (requires WAVE)
function makeLevel(diff, name) {
  diff = clamp(Number(diff) || 1, 1, 5);
  const groundY = 420;

  // 기본 레벨은 “쉽게”: 간격 넉넉 + wave도 짧게
  const items = [
    { type: "jump", x: 1500, y: groundY, w: OB_SIZE.w, h: OB_SIZE.h },
    { type: "drop", x: 2800, y: groundY - 140, w: OB_SIZE.w, h: OB_SIZE.h },
    { type: "wave", x: 4200, len: 900, wl: 260, amp: waveAmpByDiff(diff) },
    { type: "jump", x: 5800, y: groundY, w: OB_SIZE.w, h: OB_SIZE.h },
  ];

  return {
    id: "lvl_" + Math.random().toString(16).slice(2),
    name: name || `Level ${diff}`,
    difficulty: diff,
    length: 7000,
    groundY,
    items,
    meta: { createdAt: Date.now(), updatedAt: Date.now() },
  };
}

function defaultLevels() {
  return [
    makeLevel(1, "Level 1 (Beginner)"),
    makeLevel(2, "Level 2 (Easy)"),
    makeLevel(3, "Level 3 (Normal)"),
    makeLevel(4, "Level 4 (Hard)"),
    makeLevel(5, "Level 5 (Expert)"),
  ];
}

// ===================== storage =====================
function loadUsers() { return JSON.parse(localStorage.getItem(KEY.users) || "{}"); }
function saveUsers(obj) { localStorage.setItem(KEY.users, JSON.stringify(obj)); }
function setSession(username) { localStorage.setItem(KEY.session, JSON.stringify({ username })); }
function getSession() {
  try { return JSON.parse(localStorage.getItem(KEY.session) || "null")?.username || null; }
  catch { return null; }
}
function clearSession() { localStorage.removeItem(KEY.session); }

function sanitizeLevel(lvl) {
  // ensure required fields, remove huge obstacles
  const out = deep(lvl);
  out.difficulty = clamp(Number(out.difficulty) || 1, 1, 5);
  out.groundY = Number(out.groundY) || 420;
  out.length = Math.max(1200, Number(out.length) || 7000);
  out.items = Array.isArray(out.items) ? out.items : [];

  out.items = out.items.map(it => {
    if (it.type === "wave") {
      return {
        type: "wave",
        x: Number(it.x) || 1200,
        len: clamp(Number(it.len) || 900, 450, 1400),
        wl: clamp(Number(it.wl) || 260, 180, 340),
        amp: clamp(Number(it.amp) || waveAmpByDiff(out.difficulty), 50, 115),
      };
    }
    if (it.type === "drop") {
      return {
        type: "drop",
        x: Number(it.x) || 1200,
        y: (Number(it.y) || (out.groundY - 140)),
        w: OB_SIZE.w, h: OB_SIZE.h,
      };
    }
    // default to jump
    return {
      type: "jump",
      x: Number(it.x) || 1200,
      y: out.groundY,
      w: OB_SIZE.w, h: OB_SIZE.h,
    };
  });

  out.items.sort((a,b)=>a.x-b.x);
  return out;
}

function loadLevels(username) {
  const k = KEY.levels(username);
  const raw = localStorage.getItem(k);
  if (!raw) {
    const seeded = defaultLevels();
    localStorage.setItem(k, JSON.stringify(seeded));
    return seeded;
  }
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || !arr.length) return defaultLevels();
    return arr.map(sanitizeLevel);
  } catch {
    return defaultLevels();
  }
}
function saveLevels() {
  localStorage.setItem(KEY.levels(app.user), JSON.stringify(app.levels));
}
function getLevel(id) {
  return app.levels.find(l => l.id === id) || app.levels[0];
}

// ===================== menu helpers =====================
function refreshLevelSelect() {
  levelSelect.innerHTML = "";
  app.levels.forEach(l => {
    const opt = document.createElement("option");
    opt.value = l.id;
    opt.textContent = `${l.name} · Diff ${l.difficulty}`;
    levelSelect.appendChild(opt);
  });
  if (!app.selectedLevelId || !app.levels.some(l => l.id === app.selectedLevelId)) {
    app.selectedLevelId = app.levels[0]?.id || null;
  }
  levelSelect.value = app.selectedLevelId || "";
}

function setUser(username) {
  app.user = username;
  userLabel.textContent = username;
  btnLogout.classList.remove("hidden");

  app.levels = loadLevels(username);
  app.selectedLevelId = app.levels[0]?.id || null;
  refreshLevelSelect();
}

// ===================== login =====================
btnLogin.addEventListener("click", () => {
  const u = loginUser.value.trim();
  const p = loginPass.value;
  if (!u || !p) return alert("Enter username and password.");

  const users = loadUsers();
  const hp = hashDemo(p);

  if (!users[u]) {
    users[u] = { passHash: hp, createdAt: Date.now() };
    saveUsers(users);
    localStorage.setItem(KEY.levels(u), JSON.stringify(defaultLevels()));
  } else {
    if (users[u].passHash !== hp) return alert("Wrong password.");
  }

  setSession(u);
  setUser(u);
  showView(viewMenu);
});

btnLogout.addEventListener("click", () => {
  clearSession();
  app.user = null;
  userLabel.textContent = "-";
  btnLogout.classList.add("hidden");
  showView(viewLogin);
});

// ===================== import/export =====================
btnExport.addEventListener("click", () => {
  const lvl = deep(getLevel(app.selectedLevelId));
  ioBox.value = JSON.stringify(lvl, null, 2);
});
btnImport.addEventListener("click", () => {
  try {
    const obj = sanitizeLevel(JSON.parse(ioBox.value));
    if (!obj.id) obj.id = "lvl_" + Math.random().toString(16).slice(2);
    if (app.levels.some(l => l.id === obj.id)) obj.id = "lvl_" + Math.random().toString(16).slice(2);
    obj.meta = obj.meta || {};
    obj.meta.updatedAt = Date.now();

    app.levels.push(obj);
    saveLevels();
    app.selectedLevelId = obj.id;
    refreshLevelSelect();
    alert("Import complete.");
  } catch {
    alert("Invalid JSON.");
  }
});

// ===================== navigation =====================
levelSelect.addEventListener("change", () => (app.selectedLevelId = levelSelect.value));

btnPlay.addEventListener("click", () => startPlay(getLevel(app.selectedLevelId)));
btnPlayBack.addEventListener("click", () => { stopGame(); showView(viewMenu); });

btnRestart.addEventListener("click", () => app.game?.reset());
btnPause.addEventListener("click", () => app.game?.togglePause());

btnOvRestart.addEventListener("click", () => app.game?.reset());
btnOvClose.addEventListener("click", () => overlay.classList.add("hidden"));

function ovShow(t, d) {
  ovTitle.textContent = t;
  ovDesc.textContent = d;
  overlay.classList.remove("hidden");
}

// ===================== editor =====================
btnOpenEditor.addEventListener("click", () => openEditor(app.selectedLevelId));
btnNewLevel.addEventListener("click", () => {
  const lvl = makeLevel(1, "New Level");
  app.levels.push(lvl);
  saveLevels();
  app.selectedLevelId = lvl.id;
  refreshLevelSelect();
  alert("New level created.");
});

btnEditorBack.addEventListener("click", () => {
  app.editorLevel = null;
  showView(viewMenu);
});
btnSaveLevel.addEventListener("click", () => {
  commitEditorLevel();
  showView(viewMenu);
});
btnDeleteLevel.addEventListener("click", () => {
  if (!app.editorLevel) return;
  if (!confirm("Delete this level?")) return;
  app.levels = app.levels.filter(l => l.id !== app.editorLevel.id);
  saveLevels();
  app.selectedLevelId = app.levels[0]?.id || null;
  refreshLevelSelect();
  app.editorLevel = null;
  showView(viewMenu);
});
btnTestPlay.addEventListener("click", () => {
  commitEditorLevel();
  startPlay(getLevel(app.selectedLevelId));
});

// tool segment
toolSeg.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tool]");
  if (!btn) return;
  [...toolSeg.querySelectorAll(".segBtn")].forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  app.tool = btn.dataset.tool;
});

const EW = editorCanvas.width, EH = editorCanvas.height;
let emouse = { x: 0, y: 0, over: false };

function snap(v, g) { return Math.round(v / g) * g; }

editorCanvas.addEventListener("mousemove", (e) => {
  const r = editorCanvas.getBoundingClientRect();
  emouse.x = (e.clientX - r.left) * (EW / r.width);
  emouse.y = (e.clientY - r.top) * (EH / r.height);
  emouse.over = true;
});
editorCanvas.addEventListener("mouseleave", () => (emouse.over = false));

// mousewheel changes wave length (no huge)
editorCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  app.cursorWaveLen = clamp(app.cursorWaveLen + Math.sign(e.deltaY) * 120, 450, 1400);
}, { passive: false });

function pushUndo() {
  if (!app.editorLevel) return;
  app.undo.push(deep(app.editorLevel.items));
  if (app.undo.length > 50) app.undo.shift();
}

function autoLen() {
  if (!app.editorLevel || !edAutoLen.checked) return;
  let maxX = 1200;
  for (const it of app.editorLevel.items) {
    const w = it.type === "wave" ? it.len : it.w;
    maxX = Math.max(maxX, it.x + w + 300);
  }
  app.editorLevel.length = Math.max(1200, Math.ceil(maxX / 300) * 300);
  edLength.value = app.editorLevel.length;
}

function openEditor(levelId) {
  app.editorLevel = deep(getLevel(levelId));
  app.undo = [];
  edName.value = app.editorLevel.name;
  edLength.value = app.editorLevel.length;
  edDifficulty.value = app.editorLevel.difficulty;
  showView(viewEditor);
}

function commitEditorLevel() {
  if (!app.editorLevel) return;

  app.editorLevel.name = edName.value.trim() || "Untitled";
  app.editorLevel.length = Math.max(1200, Number(edLength.value) || app.editorLevel.length);
  app.editorLevel.difficulty = clamp(Number(edDifficulty.value) || 1, 1, 5);
  app.editorLevel.meta = app.editorLevel.meta || {};
  app.editorLevel.meta.updatedAt = Date.now();

  // sanitize before saving
  app.editorLevel = sanitizeLevel(app.editorLevel);

  const idx = app.levels.findIndex(l => l.id === app.editorLevel.id);
  if (idx >= 0) app.levels[idx] = deep(app.editorLevel);
  else app.levels.push(deep(app.editorLevel));

  saveLevels();
  app.selectedLevelId = app.editorLevel.id;
  refreshLevelSelect();
}

editorCanvas.addEventListener("mousedown", () => {
  if (!app.editorLevel) return;
  const gy = app.editorLevel.groundY || 420;
  const grid = 24;

  let x = emouse.x, y = emouse.y;
  if (edSnap.checked) { x = snap(x, grid); y = snap(y, grid); }

  if (app.tool === "erase") {
    pushUndo();
    app.editorLevel.items = app.editorLevel.items.filter(it => {
      if (it.type === "wave") {
        const hit = x >= it.x && x <= it.x + it.len && y >= 70 && y <= gy + 40;
        return !hit;
      }
      const baseY = it.type === "drop" ? it.y : gy;
      const topY = baseY - it.h;
      const hit = x >= it.x && x <= it.x + it.w && y >= topY && y <= baseY;
      return !hit;
    });
    autoLen();
    return;
  }

  pushUndo();

  if (app.tool === "jump") {
    app.editorLevel.items.push({ type: "jump", x, y: gy, w: OB_SIZE.w, h: OB_SIZE.h });
  } else if (app.tool === "drop") {
    const bottomY = clamp(y, 140, gy - 60);
    app.editorLevel.items.push({ type: "drop", x, y: bottomY, w: OB_SIZE.w, h: OB_SIZE.h });
  } else if (app.tool === "wave") {
    const diff = clamp(Number(edDifficulty.value) || app.editorLevel.difficulty || 1, 1, 5);
    app.editorLevel.items.push({
      type: "wave",
      x,
      len: app.cursorWaveLen,
      wl: 260,
      amp: waveAmpByDiff(diff),
    });
  }

  app.editorLevel.items.sort((a,b)=>a.x-b.x);
  autoLen();
});

// editor render
function drawEditor() {
  if (viewEditor.classList.contains("hidden") || !app.editorLevel) return;
  const lvl = app.editorLevel;
  const gy = lvl.groundY || 420;

  ectx.clearRect(0,0,EW,EH);

  const bg = ectx.createLinearGradient(0,0,0,EH);
  bg.addColorStop(0, "rgba(255,255,255,.06)");
  bg.addColorStop(1, "rgba(0,0,0,.25)");
  ectx.fillStyle = bg;
  ectx.fillRect(0,0,EW,EH);

  if (edGrid.checked) {
    ectx.save();
    ectx.globalAlpha = 0.25;
    const sp = 24;
    for (let yy=0; yy<=EH; yy+=sp){
      ectx.beginPath(); ectx.moveTo(0,yy); ectx.lineTo(EW,yy);
      ectx.strokeStyle="rgba(60,255,234,.18)";
      ectx.stroke();
    }
    for (let xx=0; xx<=EW; xx+=sp){
      ectx.beginPath(); ectx.moveTo(xx,0); ectx.lineTo(xx,EH);
      ectx.strokeStyle="rgba(255,60,230,.14)";
      ectx.stroke();
    }
    ectx.restore();
  }

  // ground
  ectx.save();
  ectx.beginPath();
  ectx.moveTo(0, gy + 6);
  ectx.lineTo(EW, gy + 6);
  ectx.lineWidth = 6;
  ectx.strokeStyle = "rgba(60,255,234,.16)";
  ectx.stroke();
  ectx.lineWidth = 2;
  ectx.strokeStyle = "rgba(60,255,234,.55)";
  ectx.stroke();
  ectx.restore();

  for (const it of lvl.items) {
    if (it.type === "wave") {
      // zone
      ectx.save();
      ectx.fillStyle = "rgba(255,60,230,.14)";
      ectx.fillRect(it.x, 70, it.len, gy - 70);
      // sine preview
      ectx.strokeStyle = "rgba(255,60,230,.9)";
      ectx.lineWidth = 3;
      ectx.beginPath();
      for (let i=0;i<=it.len;i+=10){
        const wx = it.x + i;
        const t = (i / it.wl) * Math.PI * 2;
        const y = (gy - 150) - Math.sin(t) * it.amp;
        if (i===0) ectx.moveTo(wx,y); else ectx.lineTo(wx,y);
      }
      ectx.stroke();

      ectx.fillStyle="rgba(0,0,0,.55)";
      ectx.fillRect(it.x+10,80,70,20);
      ectx.fillStyle="rgba(255,255,255,.9)";
      ectx.font="bold 12px system-ui";
      ectx.fillText("WAVE", it.x+22, 94);
      ectx.restore();
      continue;
    }

    const baseY = it.type === "drop" ? it.y : gy;
    const topY = baseY - it.h;

    ectx.save();
    ectx.fillStyle = (it.type === "drop") ? "rgba(255,60,230,.86)" : "rgba(60,255,234,.86)";
    ectx.shadowColor = (it.type === "drop") ? "rgba(255,60,230,.25)" : "rgba(60,255,234,.25)";
    ectx.shadowBlur = 14;
    ectx.fillRect(it.x, topY, it.w, it.h);
    ectx.restore();
  }
}
(function editorLoop(){ drawEditor(); requestAnimationFrame(editorLoop); })();

// ===================== game =====================
function stopGame() {
  if (app.game) app.game.stop();
  app.game = null;
  ChoiceUI.hide();
}
function startPlay(level) {
  stopGame();
  const lvl = sanitizeLevel(level);

  showView(viewPlay);
  playTitle.textContent = `Play: ${lvl.name}`;
  diffLabel.textContent = String(lvl.difficulty);

  app.game = new Runner(lvl, newSeed());
  app.game.start();
}

class Runner {
  constructor(level, seed) {
    this.level = level;
    this.seed = seed >>> 0;
    this.rng = makeRng(this.seed);

    this.W = gameCanvas.width;
    this.H = gameCanvas.height;
    this.groundY = level.groundY || 420;
    this.diff = level.difficulty;

    // 추천: 레벨 낮을수록 속도 느림
    // diff 1..5: base 240..420
    this.speedBase = 240 + (this.diff - 1) * 45;
    this.speedMax  = 360 + (this.diff - 1) * 60;
    this.speedGrow = 6 + (this.diff - 1) * 2;

    this.gravity = 2100;

    this.running = false;
    this.paused = false;
    this.over = false;

    this.t = 0;
    this.scroll = 0;

    this.player = {
      x: 200,
      y: this.groundY,
      w: 44,
      h: 44,
      vy: 0,
      onGround: true,
      rot: 0,

      waveMode: false,
      waveZone: null, // {start,end,amp,wl}
    };

    this.items = deep(level.items).sort((a,b)=>a.x-b.x);

    this.score = 0;
    this.bestKey = KEY.best(app.user, level.id);
    this.best = Number(localStorage.getItem(this.bestKey) || 0);
    bestEl.textContent = String(this.best);
    scoreEl.textContent = "0";

    // 안정적인 문제 흐름용
    this.challenge = null; // {itRef, action, set, asked, answered, locked, passed}
  }

  start() {
    this.running = true;
    this.last = performance.now();
    ovShow("READY?", "Press Q/W/E to choose. After answering, choices lock until you pass the obstacle.");
    requestAnimationFrame(this.loop.bind(this));
  }
  stop() { this.running = false; }
  togglePause() { if (!this.over) this.paused = !this.paused; }

  reset() {
    this.seed = newSeed();
    this.rng = makeRng(this.seed);

    this.t = 0;
    this.scroll = 0;
    this.over = false;
    this.paused = false;

    this.score = 0;
    scoreEl.textContent = "0";

    this.player.y = this.groundY;
    this.player.vy = 0;
    this.player.onGround = true;
    this.player.rot = 0;
    this.player.waveMode = false;
    this.player.waveZone = null;

    this.challenge = null;
    ChoiceUI.hide();
    overlay.classList.add("hidden");
  }

  // ---------- actions ----------
  doJump() {
    if (this.player.onGround && !this.player.waveMode) {
      this.player.vy = -800;
      this.player.onGround = false;
    }
  }
  doDrop() {
    if (!this.player.onGround && !this.player.waveMode) {
      this.player.vy = Math.max(this.player.vy, 1450);
    }
  }
  enterWave(it) {
    this.player.waveMode = true;
    this.player.waveZone = {
      start: it.x,
      end: it.x + it.len,
      amp: it.amp,
      wl: it.wl,
    };
  }
  exitWave() {
    this.player.waveMode = false;
    this.player.waveZone = null;
  }

  // ---------- questions (초등/중1급 느낌: 아주 단순) ----------
  makeSet(action) {
    const correct =
      action === "JUMP" ? "y(t) = t(1 - t)" :
      action === "DROP" ? "y(t) = 1 - t" :
      "y = sin(x)";

    const wrongA = "y = 0";
    const wrongB = "y = 1";

    const opts = [correct, wrongA, wrongB];
    // shuffle to prevent memorization
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }

    return { options: opts, correctIndex: opts.indexOf(correct) };
  }

  requiredActionFor(it) {
    if (it.type === "jump") return "JUMP";
    if (it.type === "drop") return "DROP";
    return "WAVE";
  }

  nextObstacle() {
    const pWorldX = this.scroll + this.player.x;
    for (const it of this.items) {
      const w = (it.type === "wave") ? it.len : it.w;
      if (it.x + w < pWorldX - 10) continue;
      return it;
    }
    return null;
  }

  ensureChallenge() {
    if (this.challenge && !this.challenge.passed) return;
    const it = this.nextObstacle();
    if (!it) { this.challenge = null; ChoiceUI.hide(); return; }

    const action = this.requiredActionFor(it);
    this.challenge = {
      itRef: it,
      action,
      asked: false,
      answered: false,
      locked: false,
      passed: false,
      set: null,
    };
  }

  maybeAsk() {
    this.ensureChallenge();
    const ch = this.challenge;
    if (!ch || ch.passed || ch.asked) return;

    const pWorldX = this.scroll + this.player.x;
    const dist = ch.itRef.x - pWorldX;

    // ask window
    if (dist < 650 || dist > 2300) return;

    ch.set = this.makeSet(ch.action);
    ch.asked = true;

    const labeled = ch.set.options.map((t, i) => {
      const key = i === 0 ? "Q" : i === 1 ? "W" : "E";
      return `[${key}] ${t}`;
    });

    ChoiceUI.show(
      `Action: ${ch.action}`,
      "Press Q / W / E (left → right). After answering, choices lock until you pass.",
      labeled
    );
  }

  pickChoice(idx) {
    const ch = this.challenge;
    if (!ch || !ch.asked) return;
    if (ChoiceUI.state !== "active") return; // 이미 잠겼으면 무시
    if (ch.answered) return;

    ch.answered = true;

    const correct = (idx === ch.set.correctIndex);
    if (correct) {
      if (ch.action === "JUMP") this.doJump();
      else if (ch.action === "DROP") this.doDrop();
      else this.enterWave(ch.itRef);

      ch.locked = true;
      ChoiceUI.lock(`✅ Correct. Now pass the obstacle → next question.`);
    } else {
      // 오답 패널티(추천: 너무 가혹하지 않게)
      this.score = Math.max(0, this.score - 20);
      scoreEl.textContent = String(Math.floor(this.score));

      ch.locked = true;
      ChoiceUI.lock(`❌ Wrong (score -20). Still pass the obstacle → next question.`);
    }
  }

  // ---------- wave math ----------
  waveTargetY(it, worldX) {
    const base = this.groundY - 150;
    const t = ((worldX - it.x) / it.wl) * Math.PI * 2;
    return base - Math.sin(t) * it.amp;
  }

  updateWave(dt) {
    const zone = this.player.waveZone;
    if (!zone) return;

    const worldX = this.scroll + this.player.x;
    if (worldX < zone.start || worldX > zone.end) {
      this.exitWave();
      return;
    }

    const it = { x: zone.start, amp: zone.amp, wl: zone.wl };
    const target = this.waveTargetY(it, worldX);
    const k = 18; // follow strength
    this.player.y += (target - this.player.y) * clamp(k * dt, 0, 1);
  }

  // ---------- collisions ----------
  checkCollisions() {
    const p = this.player;

    const pin = HIT.playerInset;
    const px = (p.x - p.w / 2) + pin;
    const py = (p.y - p.h) + pin;
    const pw = p.w - pin * 2;
    const ph = p.h - pin * 2;

    const pWorldX = this.scroll + p.x;

    for (const it of this.items) {
      const sx = it.x - this.scroll;
      if (sx < -420 || sx > this.W + 420) continue;

      if (it.type === "wave") {
        // inside wave zone: must be in waveMode and close to sine path
        const inZone = (pWorldX >= it.x && pWorldX <= it.x + it.len);
        if (inZone) {
          if (!p.waveMode) { this.die("WAVE zone: you must enter WAVE mode."); return; }
          const target = this.waveTargetY(it, pWorldX);
          const tol = waveTolByDiff(this.diff);
          if (Math.abs(p.y - target) > tol) { this.die("WAVE zone: you deviated from the sine path."); return; }
        }
        continue;
      }

      const baseY = (it.type === "drop") ? it.y : this.groundY;
      const oin = HIT.obsInset;
      const ox = sx + oin;
      const oy = (baseY - it.h) + oin;
      const ow = it.w - oin * 2;
      const oh = it.h - oin * 2;
      if (ow <= 4 || oh <= 4) continue;

      if (rectsOverlap(px, py, pw, ph, ox, oy, ow, oh)) {
        this.die("Crashed into an obstacle.");
        return;
      }
    }
  }

  die(msg) {
    this.over = true;
    const s = Math.floor(this.score);

    if (s > this.best) {
      this.best = s;
      localStorage.setItem(this.bestKey, String(this.best));
      bestEl.textContent = String(this.best);
      ovShow("NEW BEST!", msg + " Press R to restart.");
    } else {
      ovShow("GAME OVER", msg + " Press R to restart.");
    }
    ChoiceUI.hide();
  }

  // ---------- pass obstacle ----------
  checkPassed() {
    const ch = this.challenge;
    if (!ch || ch.passed) return;
    const pWorldX = this.scroll + this.player.x;

    const it = ch.itRef;
    const w = (it.type === "wave") ? it.len : it.w;

    if (it.x + w < pWorldX - 10) {
      ch.passed = true;
      this.challenge = null;     // 다음 프레임에 새 obstacle로 문제 생성
      ChoiceUI.hide();           // 통과했으니 새 문제 준비
    }
  }

  // ---------- update/render ----------
  update(dt) {
    this.t += dt;

    const speed = clamp(this.speedBase + this.t * this.speedGrow, this.speedBase, this.speedMax);
    this.scroll += speed * dt;

    // score
    this.score += dt * 9 * (speed / this.speedBase);
    scoreEl.textContent = String(Math.floor(this.score));

    if (this.player.waveMode) {
      this.updateWave(dt);
    } else {
      // gravity
      this.player.vy += this.gravity * dt;
      this.player.y += this.player.vy * dt;

      if (this.player.y >= this.groundY) {
        this.player.y = this.groundY;
        this.player.vy = 0;
        this.player.onGround = true;
        this.player.rot = 0;
      } else {
        this.player.onGround = false;
        this.player.rot += dt * 7;
      }
    }

    // ask question when appropriate
    this.maybeAsk();

    // collision + pass
    this.checkCollisions();
    if (!this.over) this.checkPassed();
  }

  render() {
    const W = this.W, H = this.H;
    ctx.clearRect(0,0,W,H);

    const bg = ctx.createLinearGradient(0,0,0,H);
    bg.addColorStop(0, "rgba(255,255,255,.06)");
    bg.addColorStop(1, "rgba(0,0,0,.25)");
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,W,H);

    // ground
    const gy = this.groundY + 6;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy);
    ctx.lineWidth=6; ctx.strokeStyle="rgba(60,255,234,.16)"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy);
    ctx.lineWidth=2; ctx.strokeStyle="rgba(60,255,234,.55)"; ctx.stroke();
    ctx.restore();

    // obstacles
    for (const it of this.items) {
      const sx = it.x - this.scroll;
      if (sx < -420 || sx > W + 420) continue;

      if (it.type === "wave") this.drawWave(sx, it);
      else this.drawObstacle(sx, it);
    }

    // player
    this.drawPlayer();
  }

  drawObstacle(x, it) {
    const baseY = (it.type === "drop") ? it.y : this.groundY;
    ctx.save();
    ctx.shadowBlur = 16;
    ctx.shadowColor = (it.type === "drop") ? "rgba(255,60,230,.25)" : "rgba(60,255,234,.25)";
    ctx.fillStyle = (it.type === "drop") ? "rgba(255,60,230,.86)" : "rgba(60,255,234,.86)";
    ctx.fillRect(x, baseY - it.h, it.w, it.h);
    ctx.restore();
  }

  drawWave(x, it) {
    ctx.save();
    ctx.fillStyle = "rgba(255,60,230,.12)";
    ctx.fillRect(x, 70, it.len, this.groundY - 70);

    // sine path
    ctx.strokeStyle = "rgba(255,60,230,.9)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i=0;i<=it.len;i+=10){
      const worldX = it.x + i;
      const y = this.waveTargetY(it, worldX);
      const sx = (it.x - this.scroll) + i;
      if (i===0) ctx.moveTo(sx,y); else ctx.lineTo(sx,y);
    }
    ctx.stroke();

    ctx.fillStyle="rgba(0,0,0,.55)";
    ctx.fillRect(x+10,80,70,20);
    ctx.fillStyle="rgba(255,255,255,.9)";
    ctx.font="bold 12px system-ui";
    ctx.fillText("WAVE", x+22, 94);

    ctx.restore();
  }

  drawPlayer() {
    const p = this.player;
    ctx.save();
    ctx.translate(p.x, p.y - p.h/2);
    ctx.rotate(p.rot);

    ctx.shadowColor = "rgba(60,255,234,.55)";
    ctx.shadowBlur = 20;

    ctx.fillStyle = "rgba(60,255,234,.95)";
    ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h);

    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 3;
    ctx.strokeRect(-p.w/2+3, -p.h/2+3, p.w-6, p.h-6);

    ctx.restore();
  }

  loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.033, (now - this.last) / 1000);
    this.last = now;

    if (!this.paused && !this.over) this.update(dt);
    this.render();

    requestAnimationFrame(this.loop.bind(this));
  }
}

// ===================== play buttons =====================
btnPlay.addEventListener("click", () => startPlay(getLevel(app.selectedLevelId)));
btnRestart.addEventListener("click", () => app.game?.reset());
btnPause.addEventListener("click", () => app.game?.togglePause());

// ===================== boot =====================
window.addEventListener("DOMContentLoaded", () => {
  const username = getSession();
  if (username) {
    setUser(username);
    showView(viewMenu);
  } else {
    showView(viewLogin);
  }
});
