(() => {
  "use strict";

  const DB_NAME = "lockin-db";
  const DB_VERSION = 1;
  const STORE = "records";
  const KEYS = { routine: "routine", logs: "logs", counter: "sessionCounter", active: "activeWorkout" };
  const $ = (id) => document.getElementById(id);
  const now = () => Date.now();

  const routine = [
    { id: 1, label: "MON — Upper Strength", warmup: ["Band Pull-Aparts 2×15", "Band Dislocates 2×10", "Scapular Push-Ups 2×10"], exercises: [
      ex("Barbell Bench Press",4,5,8,150,"1–2 RIR","+2.5 kg","barbell"),
      ex("Pull-Ups / Lat Pulldown",4,5,8,120,"1–2 RIR","+2.5 kg"),
      ex("Incline DB Press 30°",3,8,10,90,"1–2 RIR","+2 kg"),
      ex("Chest-Supported / Cable Row",3,8,10,90,"1–2 RIR","+2.5 kg"),
      ex("Reverse Pec-Deck / Face Pulls",4,12,15,60,"0–1 RIR","+1 kg"),
      ex("EZ-Bar Curls + Triceps Pushdowns",3,10,12,60,"0–1 RIR","+1 kg","superset")
    ]},
    { id: 2, label: "TUE — Lower & Power", warmup: ["Leg Swings 2×10/leg", "Bodyweight Squats 2×10", "Ankle Pogo Hops 2×15"], exercises: [
      ex("Box / Broad Jumps",4,4,4,90,"Controlled power",""),
      ex("Barbell Back Squat",4,5,8,150,"1–2 RIR","+2.5 kg","barbell"),
      ex("DB / BB Romanian Deadlift",3,8,8,120,"1–2 RIR","+2.5 kg"),
      ex("Standing Calf Raises",3,12,15,60,"0–1 RIR","+2.5 kg"),
      ex("Hanging Knee / Leg Raises",3,10,12,60,"0–1 RIR","")
    ]},
    { id: 3, label: "WED — Speed, Reflex & Zone 2", warmup: ["Easy 400 m jog", "High Knees 2×20 m", "Butt Kicks 2×20 m", "A-Skips 2×20 m", "Hip Openers 2×8/side", "Heel-to-Toe Walk 1 min", "Single-Leg Balance 30 s/leg"], exercises: [
      ex("Hand-Eye Tennis Ball Drill",1,5,5,0,"5 minutes",""),
      ex("Short Sprints",5,30,30,180,"Technique-led; supervised; not all-out",""),
      ex("5-10-5 Agility Shuttles",4,1,1,90,"Controlled turns; supervised",""),
      ex("Easy Zone 2 Run",1,25,25,0,"25 minutes; conversational pace","")
    ]},
    { id: 4, label: "THU — Full Rest", warmup: [], exercises: []},
    { id: 5, label: "FRI — Deadlift, Shoulders & Arms", warmup: ["Hip Hinges 2×12", "Glute Bridges 2×12", "Band Pull-Aparts 2×15"], exercises: [
      ex("Conventional Deadlift",3,5,5,180,"1–2 RIR","+2.5 kg","barbell"),
      ex("Seated DB Overhead Press",3,6,8,120,"1–2 RIR","+2 kg"),
      ex("Parallel Bar Dips",3,8,10,90,"1–2 RIR","+2.5 kg"),
      ex("DB Lateral Raises",4,12,15,60,"0–1 RIR","+1 kg"),
      ex("Incline DB Curls + Overhead Triceps Extension",3,10,12,60,"0–1 RIR","+1 kg","superset"),
      ex("Farmer's Carries",3,30,30,60,"Controlled carry","")
    ]},
    { id: 6, label: "SAT — Rotational, Movement & Core", warmup: ["Jump Rope / Footwork 3 min", "World's Greatest Stretch 2×5/side"], exercises: [
      ex("Rotational Med-Ball Slams / Cable Woodchoppers",3,8,8,60,"Per side",""),
      ex("Kettlebell Swings",4,12,12,60,"Controlled hinge",""),
      ex("Solo Movement Mechanics",3,3,3,60,"3 minutes; non-contact technique",""),
      ex("Core Circuit — Plank Shoulder Taps",3,30,30,45,"30 seconds",""),
      ex("Core Circuit — Side Plank",3,20,20,45,"20 seconds/side",""),
      ex("Core Circuit — Dead Bugs",3,10,10,45,"10 reps/side","")
    ]},
    { id: 7, label: "SUN — Full Rest", warmup: [], exercises: []}
  ];

  function ex(name, sets, min, max, rest, rir, increment, type = "") {
    return { id: slug(name), name, sets, min, max, rest, rir, increment, type };
  }
  function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  const clone = (v) => JSON.parse(JSON.stringify(v));

  let db;
  let active = null;
  let logs = [];
  let completedCount = 0;
  let restInterval = null;
  let audioContext = null;
  let saveTimer = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  function dbGet(key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function dbPut(key, value) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  async function persistActive() {
    if (active) await dbPut(KEYS.active, active);
    $("save-state").textContent = "SAVED";
  }
  function queueSave() {
    $("save-state").textContent = "SAVING";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => persistActive().catch(showStorageError), 180);
  }
  function showStorageError(err) {
    console.error(err);
    $("save-state").textContent = "SAVE ERROR";
  }

  function newActive(dayId) {
    const day = routine.find(d => d.id === dayId) || routine[0];
    const prior = logs.find(l => l.dayId === day.id);
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : `${now()}-${Math.random()}`,
      dayId: day.id, startedAt: now(), warmupDone: [],
      exercises: day.exercises.map(item => ({
        id: item.id,
        sets: Array.from({length:item.sets}, () => ({kg:"", reps:"", rir:"", done:false, completedAt:null}))
      })),
      rest: null,
      workingWeight: prior?.workingWeights?.[day.exercises.find(e => e.type === "barbell")?.id] ?? ""
    };
  }
  function getDay() { return routine.find(d => d.id === active.dayId) || routine[0]; }
  function findExerciseState(id) { return active.exercises.find(e => e.id === id); }
  function getPrevious(dayId, exerciseId) {
    for (const log of logs) {
      if (log.dayId !== dayId) continue;
      const item = log.exercises?.find(e => e.id === exerciseId);
      if (item) {
        const values = item.sets.filter(s => s.done && (s.kg !== "" || s.reps !== ""));
        if (values.length) return values.map(s => `${s.kg || "—"}kg × ${s.reps || "—"}`).join(" / ");
      }
    }
    return "No previous data";
  }
  function fmtDate(ts) {
    return new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",year:"numeric"}).format(new Date(ts));
  }
  function safeText(node, value) { node.textContent = String(value ?? ""); }
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function render() {
    const day = getDay();
    $("day-select").value = String(day.id);
    $("completed-count").textContent = String(completedCount);
    $("exercise-count").textContent = `${day.exercises.length} EXERCISES`;
    renderWarmup(day);
    renderExercises(day);
    renderProgression(day);
    renderRest();
  }
  function renderWarmup(day) {
    const list = $("warmup-list");
    list.replaceChildren();
    day.warmup.forEach((label, index) => {
      const row = el("label", `check-item ${active.warmupDone.includes(index) ? "done" : ""}`);
      const input = el("input");
      input.type = "checkbox";
      input.checked = active.warmupDone.includes(index);
      input.addEventListener("change", () => {
        active.warmupDone = input.checked ? [...active.warmupDone,index] : active.warmupDone.filter(i => i !== index);
        row.classList.toggle("done", input.checked);
        queueSave();
        updateWarmupProgress(day);
      });
      row.append(input, el("span","",label));
      list.append(row);
    });
    updateWarmupProgress(day);
    const hasBarbell = day.exercises.some(e => e.type === "barbell");
    $("barbell-calc").classList.toggle("hidden", !hasBarbell);
    if (hasBarbell) {
      $("working-weight").value = active.workingWeight ?? "";
      renderWarmupCalc();
    }
  }
  function updateWarmupProgress(day) {
    $("warmup-progress").textContent = `${active.warmupDone.length} / ${day.warmup.length}`;
  }
  function renderWarmupCalc() {
    const output = $("warmup-sets");
    output.replaceChildren();
    const weight = Number(active.workingWeight);
    if (!Number.isFinite(weight) || weight <= 0) {
      output.append(el("span","","Enter a working weight to calculate warm-up sets."));
      return;
    }
    const stages = [
      {label:"EMPTY BAR", reps:10, kg:20},
      {label:"~50%", reps:5, kg:round2_5(weight*.5)},
      {label:"~75%", reps:3, kg:round2_5(weight*.75)}
    ];
    stages.forEach(stage => {
      const cell = el("div");
      cell.append(el("strong","",`${stage.kg} kg × ${stage.reps}`),el("span","",stage.label));
      output.append(cell);
    });
  }
  function round2_5(n) { return Math.max(0, Math.round(n / 2.5) * 2.5); }

  function renderExercises(day) {
    const root = $("exercise-list");
    root.replaceChildren();
    if (!day.exercises.length) {
      root.append(el("div","panel empty","Rest day. Recovery is part of the plan."));
      return;
    }
    day.exercises.forEach((exercise, exIndex) => {
      const state = findExerciseState(exercise.id);
      const card = el("article","exercise-card");
      const head = el("div","exercise-head");
      const left = el("div");
      left.append(el("div","exercise-name",`${exIndex+1}. ${exercise.name}`));
      left.append(el("div","exercise-meta",`${exercise.sets} SETS · ${exercise.min === exercise.max ? exercise.min : `${exercise.min}–${exercise.max}`} ${exercise.type === "barbell" ? "REPS" : exercise.min === exercise.max ? "REPS / TIME" : "REPS"} · ${exercise.rest ? `${exercise.rest}s REST` : "NO REST"}`));
      left.append(el("div","exercise-note",exercise.rir));
      head.append(left,el("div","prev-ref",getPrevious(day.id,exercise.id)));
      card.append(head);
      const labels = el("div","set-header");
      ["SET","KG","REPS","RIR","DONE"].forEach(t => labels.append(el("span","",t)));
      card.append(labels);
      state.sets.forEach((set,index) => {
        const row = el("div",`set-row ${set.done ? "completed" : ""}`);
        row.append(el("span","set-num",String(index+1)));
        [["kg","number","0.5","KG"],["reps","number","1","REPS"],["rir","number","1","RIR"]].forEach(([key,type,step,placeholder]) => {
          const input = el("input","set-input");
          input.type = type; input.min = "0"; input.max = key === "rir" ? "10" : "500"; input.step = step;
          input.inputMode = "decimal"; input.placeholder = placeholder; input.value = set[key];
          input.setAttribute("aria-label",`${exercise.name}, set ${index+1}, ${key}`);
          input.addEventListener("change",() => {
            const n = input.value === "" ? "" : Number(input.value);
            if (n !== "" && (!Number.isFinite(n) || n < 0 || n > Number(input.max))) { input.value = set[key]; return; }
            set[key] = n;
            queueSave();
            renderProgression(day);
          });
          row.append(input);
        });
        const done = el("button",`set-done ${set.done ? "checked" : ""}`,set.done ? "✓" : "○");
        done.type = "button";
        done.setAttribute("aria-label",`${set.done ? "Unmark" : "Complete"} set ${index+1}`);
        done.addEventListener("click",() => toggleSet(exercise,set,index,row,done));
        row.append(done);
        card.append(row);
      });
      root.append(card);
    });
  }
  function toggleSet(exercise,set,index,row,button) {
    set.done = !set.done;
    set.completedAt = set.done ? now() : null;
    row.classList.toggle("completed",set.done);
    button.classList.toggle("checked",set.done);
    safeText(button,set.done ? "✓" : "○");
    queueSave();
    if (set.done && exercise.rest > 0) startRest(exercise.rest);
    renderProgression(getDay());
  }

  function renderProgression(day) {
    const banner = $("progression-banner");
    banner.classList.add("hidden");
    banner.replaceChildren();
    const suggestions = [];
    day.exercises.forEach(exercise => {
      const state = findExerciseState(exercise.id);
      if (!state) return;
      const completed = state.sets.filter(s => s.done && s.reps !== "");
      if (!completed.length) return;
      const atTop = completed.filter(s => Number(s.reps) >= exercise.max).length;
      const belowMin = completed.filter(s => Number(s.reps) < exercise.min).length;
      const majority = Math.floor(exercise.sets/2)+1;
      if (atTop >= majority && exercise.increment) suggestions.push(`${exercise.name}: consider reviewing a small increase (${exercise.increment}) with a qualified coach before the next session.`);
      else if (belowMin >= majority) suggestions.push(`${exercise.name}: consider reviewing load and recovery with a qualified coach; do not force reps.`);
    });
    if (!suggestions.length) return;
    banner.classList.remove("hidden");
    banner.append(el("strong","","Progress review"),el("span","",suggestions.join(" ")));
  }
  function renderDeloadBanner() {
    const banner = $("deload-banner");
    banner.replaceChildren();
    if (completedCount > 0 && completedCount % 30 === 0) {
      banner.classList.remove("hidden");
      banner.classList.add("warning");
      banner.append(el("strong","","Recovery check-in"),el("span","","30 sessions completed. Consider a lighter recovery week with a qualified coach. The app does not change your loads automatically."));
    } else banner.classList.add("hidden");
  }

  function startRest(seconds) {
    clearInterval(restInterval);
    active.rest = { startedAt: now(), durationMs: seconds*1000, endsAt: now()+seconds*1000 };
    persistActive().catch(showStorageError);
    renderRest();
    restInterval = setInterval(renderRest,250);
  }
  function renderRest() {
    if (!active?.rest) { $("rest-bar").classList.add("hidden"); return; }
    const remaining = Math.max(0,active.rest.endsAt-now());
    const duration = Math.max(1,active.rest.durationMs);
    $("rest-bar").classList.remove("hidden");
    $("rest-time").textContent = `${String(Math.floor(remaining/60000)).padStart(2,"0")}:${String(Math.floor((remaining%60000)/1000)).padStart(2,"0")}`;
    $("rest-fill").style.width = `${Math.min(100,Math.max(0,100*(1-remaining/duration)))}%`;
    if (remaining <= 0) {
      clearInterval(restInterval);
      active.rest = null;
      $("rest-time").textContent = "00:00";
      $("rest-fill").style.width = "100%";
      beep();
      setTimeout(() => { if (!active.rest) $("rest-bar").classList.add("hidden"); },1200);
      queueSave();
    }
  }
  function beep() {
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine"; oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(.0001,audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.12,audioContext.currentTime+.02);
      gain.gain.exponentialRampToValueAtTime(.0001,audioContext.currentTime+.24);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime+.25);
    } catch (e) { console.warn("Audio cue unavailable",e); }
  }
  function stopRest() {
    clearInterval(restInterval);
    if (active) active.rest = null;
    $("rest-bar").classList.add("hidden");
    queueSave();
  }

  function openConfirm() { $("confirm-modal").classList.remove("hidden"); }
  function closeConfirm() { $("confirm-modal").classList.add("hidden"); }
  async function finishSession() {
    const day = getDay();
    const log = {
      id: active.id, dayId: day.id, dayLabel: day.label,
      startedAt: active.startedAt, completedAt: now(),
      warmupDone: clone(active.warmupDone),
      exercises: clone(active.exercises),
      workingWeights: {}
    };
    const barbell = day.exercises.find(e => e.type === "barbell");
    if (barbell && active.workingWeight !== "") log.workingWeights[barbell.id] = Number(active.workingWeight);
    logs.unshift(log);
    completedCount += 1;
    await dbPut(KEYS.logs,logs);
    await dbPut(KEYS.counter,completedCount);
    active = newActive(day.id);
    await persistActive();
    closeConfirm();
    render();
    renderDeloadBanner();
    renderHistory();
    $("backup-status").textContent = "Session saved locally.";
  }

  function renderHistory() {
    $("history-count").textContent = String(logs.length);
    const root = $("history-list");
    root.replaceChildren();
    if (!logs.length) { root.append(el("p","empty","No completed sessions yet.")); return; }
    logs.slice(0,50).forEach(log => {
      const item = el("div","history-item");
      const left = el("div");
      left.append(el("strong","",log.dayLabel || `Day ${log.dayId}`));
      left.append(el("span","",fmtDate(log.completedAt)));
      const count = log.exercises?.reduce((n,e)=>n+e.sets.filter(s=>s.done).length,0) || 0;
      item.append(left,el("span","",`${count} SETS LOGGED`));
      root.append(item);
    });
  }

  function switchView(name) {
    document.querySelectorAll(".tab").forEach(tab => tab.classList.toggle("active",tab.dataset.view===name));
    $("workout-view").classList.toggle("hidden",name!=="workout");
    $("history-view").classList.toggle("hidden",name!=="history");
  }
  function updateNetwork() {
    const online = navigator.onLine;
    $("network-dot").classList.toggle("online",online);
    $("network-label").textContent = online ? "ONLINE · LOCAL DATA" : "OFFLINE READY";
  }

  function validateBackup(data) {
    if (!data || data.schema !== 1 || !Array.isArray(data.logs) || !Number.isInteger(data.completedCount) || data.completedCount < 0 || !data.active || !Number.isInteger(data.active.dayId) || !routine.some(d=>d.id===data.active.dayId)) {
      throw new Error("Invalid or unsupported LockIN backup.");
    }
    if (data.logs.length > 10000) throw new Error("Backup contains too many records.");
    return {
      logs: data.logs.filter(l => l && Number.isInteger(l.dayId) && typeof l.completedAt === "number").slice(0,10000),
      completedCount: data.completedCount,
      active: data.active
    };
  }
  function exportBackup() {
    const payload = { app:"LockIN", schema:1, exportedAt:now(), routine, logs, completedCount, active };
    const blob = new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = el("a"); a.href=url; a.download=`lockin-backup-${new Date().toISOString().slice(0,10)}.json`;
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    $("backup-status").textContent = "Backup exported.";
  }
  async function importBackup(file) {
    if (!file || file.size > 10*1024*1024) throw new Error("Choose a JSON file smaller than 10 MB.");
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    const data = validateBackup(parsed);
    // Confirm before replacing local data.
    if (!window.confirm("Importing replaces this device's current LockIN history and active workout. Continue?")) return;
    logs = data.logs;
    completedCount = data.completedCount;
    active = data.active;
    active.rest = null; // Do not resurrect a timer from a different device.
    await Promise.all([dbPut(KEYS.logs,logs),dbPut(KEYS.counter,completedCount),dbPut(KEYS.active,active)]);
    render(); renderHistory(); renderDeloadBanner();
    $("backup-status").textContent = "Backup imported successfully.";
  }

  async function init() {
    db = await openDB();
    const [savedLogs,count,savedActive] = await Promise.all([
      dbGet(KEYS.logs),dbGet(KEYS.counter),dbGet(KEYS.active)
    ]);
    logs = Array.isArray(savedLogs) ? savedLogs : [];
    completedCount = Number.isInteger(count) ? count : logs.length;
    active = savedActive && routine.some(d=>d.id===savedActive.dayId) ? savedActive : newActive(new Date().getDay()===0?7:new Date().getDay());
    await dbPut(KEYS.routine,routine);
    await persistActive();
    routine.forEach(day => {
      const option = el("option","",day.label); option.value=String(day.id); $("day-select").append(option);
    });
    $("day-select").value=String(active.dayId);
    $("day-select").addEventListener("change",async()=>{
      if (active.exercises.some(e=>e.sets.some(s=>s.done || s.kg!=="" || s.reps!=="")) || active.warmupDone.length) {
        if (!window.confirm("Switch day? Your current in-progress session will be replaced.")) { $("day-select").value=String(active.dayId); return; }
      }
      stopRest();
      active=newActive(Number($("day-select").value));
      await persistActive(); render();
    });
    $("working-weight").addEventListener("change",()=>{
      const v=$("working-weight").value;
      active.workingWeight = v === "" ? "" : Math.max(0,Math.min(500,Number(v)));
      $("working-weight").value=active.workingWeight;
      renderWarmupCalc(); queueSave();
    });
    $("finish-session").addEventListener("click",openConfirm);
    $("reset-session").addEventListener("click",()=>{
      if (!window.confirm("Reset this session? Unfinished entries will be cleared.")) return;
      stopRest(); active=newActive(active.dayId); persistActive().then(render).catch(showStorageError);
    });
    $("modal-cancel").addEventListener("click",closeConfirm);
    $("modal-confirm").addEventListener("click",()=>finishSession().catch(showStorageError));
    $("rest-add").addEventListener("click",()=>{
      if (!active.rest) return;
      active.rest.endsAt+=15000; active.rest.durationMs+=15000; renderRest(); queueSave();
    });
    $("rest-skip").addEventListener("click",stopRest);
    document.querySelectorAll(".tab").forEach(tab=>tab.addEventListener("click",()=>switchView(tab.dataset.view)));
    $("export-btn").addEventListener("click",exportBackup);
    $("import-file").addEventListener("change",async e=>{
      try { await importBackup(e.target.files[0]); }
      catch(err) { $("backup-status").textContent=err.message || "Import failed."; }
      finally { e.target.value=""; }
    });
    window.addEventListener("online",updateNetwork);
    window.addEventListener("offline",updateNetwork);
    window.addEventListener("pagehide",()=>{ if(active) { active.rest=null; persistActive().catch(()=>{}); } });
    if ("serviceWorker" in navigator && location.protocol !== "file:") {
      navigator.serviceWorker.register("./sw.js").catch(err=>console.warn("Service worker registration failed",err));
    }
    updateNetwork(); render(); renderHistory(); renderDeloadBanner();
    if (active.rest) renderRest();
  }

  init().catch(err=>{
    console.error(err);
    document.body.replaceChildren(el("main","panel","LockIN could not open its local database. Use a modern browser with IndexedDB enabled, then reload."));
  });
})();