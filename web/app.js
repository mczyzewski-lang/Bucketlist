(() => {
  const CATS = [["podroze","Podróże"],["adrenalina","Adrenalina"],["narty","Narty i zima"],["natura","Natura"],["umiejetnosci","Umiejętności"],["przezycia","Przeżycia"],["inne","Inne"]];
  const CAT = Object.fromEntries(CATS);
  const GUESS = [
    ["adrenalina", /skok|skocz|spadochron|bungee|helikopt|freeride|rajd|wyścig|nurkow|wspin|paralot|maraton|triathlon/],
    ["umiejetnosci", /naucz|pouczy|kurs|język|zagrać na|lekcj|opanowa|napisać/],
    ["narty", /nart|snowboard|stok|zimow|śnieg|skitour/],
    ["natura", /zorz|wieloryb|safari|wulkan|lodowiec|rafa|dżungl|gwiazd|wodospad/],
    ["przezycia", /hotel|nocleg|spać|przespać|balon|koncert|kolacj|festiwal|opera|spa\b/],
    ["podroze", /podróż|pojech|polecie|wyjazd|wyjech|zwiedz|wypraw|rejs|objech|odwiedz|zobaczyć/]
  ];
  const guessCat = t => { t = t.toLowerCase(); for (const [id, re] of GUESS) if (re.test(t)) return id; return "inne"; };
  const DREAMS = window.BL_DREAMS || [];
  const CFG = window.BL_CONFIG || {};
  const LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);

  const $ = id => document.getElementById(id);
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  let toastT;
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 5000); }
  const okImg = s => (typeof s === "string" && /^img\/[\w.-]+$/.test(s)) ? s : null;
  const okDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "x" + Date.now() + Math.random().toString(16).slice(2));

  /* ---------- dane: Supabase albo tryb podglądu w przeglądarce ---------- */
  let sharedBoot = false;
  let sb = null, user = null;          // user: {id, email, name}
  let items = [];                      // {id,key,title,cat,img,done,doneAt,due,createdAt}
  const fromRow = r => ({ id: r.id, key: r.key, title: r.title, cat: r.cat, img: r.img, done: !!r.done,
    doneAt: r.done_at ? Date.parse(r.done_at) : null, due: r.due || null, planYear: r.plan_year || null, createdAt: Date.parse(r.created_at) || 0 });
  const toRow = p => {
    const r = {};
    if ("title" in p) r.title = p.title; if ("cat" in p) r.cat = p.cat; if ("img" in p) r.img = p.img; if ("key" in p) r.key = p.key;
    if ("done" in p) r.done = p.done; if ("doneAt" in p) r.done_at = p.doneAt ? new Date(p.doneAt).toISOString() : null;
    if ("due" in p) r.due = p.due; if ("planYear" in p) r.plan_year = p.planYear; return r;
  };
  const store = {
    async load() {
      if (!LIVE) { items = ls.get("bl-items", []); return; }
      const { data, error } = await sb.from("dreams").select("*");
      if (error) throw error; items = data.map(fromRow);
    },
    async add(list) {
      if (!list.length) return;
      if (!LIVE) { for (const d of list) items.push(Object.assign({ id: uid(), done: false, doneAt: null, due: null, createdAt: Date.now() }, d)); ls.set("bl-items", items); return; }
      const keyed = list.filter(d => d.key).map(toRow), free = list.filter(d => !d.key).map(toRow);
      if (keyed.length) { const { error } = await sb.from("dreams").upsert(keyed, { onConflict: "user_id,key", ignoreDuplicates: true }); if (error) throw error; }
      if (free.length) { const { error } = await sb.from("dreams").insert(free); if (error) throw error; }
      await store.load();
    },
    async update(id, patch) {
      const it = items.find(x => x.id === id); if (!it) return;
      if (LIVE) { const { error } = await sb.from("dreams").update(toRow(patch)).eq("id", id); if (error) throw error; }
      Object.assign(it, patch); if (!LIVE) ls.set("bl-items", items);
    },
    async remove(id) {
      if (LIVE) { const { error } = await sb.from("dreams").delete().eq("id", id); if (error) throw error; }
      items = items.filter(x => x.id !== id); if (!LIVE) ls.set("bl-items", items);
    }
  };
  const redirectTo = () => location.origin + location.pathname;
  function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); }); }

  /* ---------- widoki ---------- */
  const VIEWS = ["home", "swipe", "save", "list", "shared", "plan"];
  let view = "";
  function show(v) {
    view = v; document.body.dataset.view = v;
    for (const n of VIEWS) $("v-" + n).hidden = n !== v;
    $("fab").hidden = v !== "list";
    $("free").hidden = !!user;
    document.body.classList.toggle("modal", v === "save");
    if (v !== "plan") stopYears();
    if (v !== "swipe") { $("savebar").hidden = true; document.body.classList.remove("has-save"); }
    const bar = v === "list" && items.length > 0; $("sharebar").hidden = !bar; document.body.classList.toggle("has-share", bar);
    $("who").hidden = !user; if (user) $("who-name").textContent = user.name || user.email || "";
    scrollTo(0, 0);
  }
  $("brand").onclick = () => show(user ? "list" : "home");

  /* ---------- karty do przesuwania ---------- */
  let queue = [], pos = 0, picks = ls.get("bl-picks", []), busy = false;
  const deck = $("deck");
  function startSwipe() {
    const have = new Set(items.map(i => i.key).filter(Boolean));
    if (!user) { picks = []; ls.set("bl-picks", picks); }
    queue = DREAMS.filter(d => !have.has(d.key)); if (!user) queue = queue.slice(0, 10); pos = 0;
    show("swipe"); drawDeck();
  }
  function drawDeck() {
    deck.textContent = "";
    const rest = queue.slice(pos, pos + 3);
    for (let i = rest.length - 1; i >= 0; i--) {
      const d = rest[i], c = h("div", "sw");
      const im = h("img"); im.src = d.img; im.alt = ""; im.draggable = false;
      const cap = h("div", "cap"); cap.append(h("span", null, CAT[d.cat] || CAT.inne), h("b", null, d.title));
      c.append(im, cap, h("div", "tag yes", "Chcę!"), h("div", "tag no", "Nie"));
      c.style.transform = "translateY(" + i * 10 + "px) scale(" + (1 - i * .04) + ")";
      if (i === 0) grab(c);
      deck.append(c);
    }
    const n = user ? null : picks.length, left = queue.length - pos;
    $("tally").textContent = left ? "Zostało kart: " + left + (n != null ? " · wybrane: " + n : "") : "";
    $("yes").disabled = $("no").disabled = !left;
    const fin = $("finish"), sbar = $("savebar");
    if (user) { sbar.hidden = false; fin.textContent = "Gotowe, wróć do listy"; }
    else { sbar.hidden = !picks.length; fin.textContent = "Zapisz listę bezpłatnie (" + picks.length + ")"; }
    if (!left) {
      const end = h("p", "note", queue.length ? (user ? "To wszystkie karty. Resztę marzeń dopisz po swojemu." : picks.length ? "To wszystkie karty." : "Nic nie trafiło na listę. Przejrzyj karty jeszcze raz albo dopisz własne marzenia po zapisaniu.") : "Masz już na liście wszystko z naszych kart.");
      deck.append(end);
      if (!user && picks.length) setTimeout(() => { if (view === "swipe") openSave(); }, 500);
      if (!user && !picks.length && queue.length) { sbar.hidden = false; fin.textContent = "Jeszcze raz"; }
    }
    document.body.classList.toggle("has-save", !sbar.hidden);
  }
  function grab(c) {
    let x0 = 0, y0 = 0, dx = 0, on = false, lx = 0, lt = 0, vx = 0;
    const yes = c.querySelector(".yes"), no = c.querySelector(".no");
    c.addEventListener("pointerdown", e => { if (busy || on) return; e.preventDefault(); on = true; x0 = lx = e.clientX; y0 = e.clientY; dx = 0; vx = 0; lt = e.timeStamp; c.classList.remove("back"); c.classList.add("drag"); try { c.setPointerCapture(e.pointerId); } catch (x) {} });
    c.addEventListener("pointermove", e => {
      if (!on) return; dx = e.clientX - x0;
      const dt = e.timeStamp - lt; if (dt > 0) { vx = .6 * vx + .4 * (e.clientX - lx) / dt; lx = e.clientX; lt = e.timeStamp; }
      c.style.transform = "translate(" + dx + "px," + (e.clientY - y0) * .25 + "px) rotate(" + dx / 18 + "deg)";
      yes.style.opacity = Math.max(0, Math.min(1, dx / 60)); no.style.opacity = Math.max(0, Math.min(1, -dx / 60));
    });
    const end = () => {
      if (!on) return; on = false; c.classList.remove("drag");
      const limit = Math.min(70, c.offsetWidth * .2), flick = Math.abs(vx) > .45 && Math.abs(dx) > 18 && vx * dx > 0;
      if (Math.abs(dx) > limit || flick) decide(dx > 0);
      else { c.classList.add("back"); c.style.transform = ""; yes.style.opacity = no.style.opacity = 0; }
    };
    c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end); c.addEventListener("lostpointercapture", end);
    c.addEventListener("dragstart", e => e.preventDefault());
  }
  function decide(want) {
    const d = queue[pos], c = deck.lastElementChild;
    if (!d || busy || !c || !c.classList.contains("sw")) return;
    busy = true;
    c.classList.add("fly"); c.querySelector(want ? ".yes" : ".no").style.opacity = 1;
    c.style.transform = "translate(" + (want ? 1 : -1) * (innerWidth * .7 + 200) + "px,-30px) rotate(" + (want ? 24 : -24) + "deg)"; c.style.opacity = 0;
    if (want) {
      if (user) store.add([{ key: d.key, title: d.title, cat: d.cat, img: d.img }]).catch(() => toast("Nie udało się dodać. Spróbuj jeszcze raz."));
      else { picks.push(d.key); ls.set("bl-picks", picks); }
    }
    setTimeout(() => { pos++; busy = false; drawDeck(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
  }
  $("yes").onclick = () => decide(true);
  $("no").onclick = () => decide(false);
  $("finish").onclick = () => { if (user) openList(); else if (picks.length) openSave(); else startSwipe(); };
  $("start").onclick = startSwipe;
  $("start2").onclick = startSwipe;

  /* ---------- „Jak to działa?”: cztery sceny, które same się zmieniają ---------- */
  (() => {
    const steps = [...$("how-steps").children], scenes = [...$("how-stage").querySelectorAll(".scene")], prog = $("how-prog");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, DUR = 4200;
    let cur = -1, timer = 0, seen = false;
    const go = (i, auto) => {
      cur = (i + steps.length) % steps.length;
      steps.forEach((s, k) => s.classList.toggle("on", k === cur));
      scenes.forEach((s, k) => { s.classList.remove("on"); if (k === cur) { void s.offsetWidth; s.classList.add("on"); } });
      prog.style.transition = "none"; prog.style.width = "0"; clearTimeout(timer);
      if (calm || !auto) { prog.style.width = ((cur + 1) / steps.length * 100) + "%"; return; }
      void prog.offsetWidth; prog.style.transition = "width " + DUR + "ms linear"; prog.style.width = "100%";
      timer = setTimeout(() => go(cur + 1, true), DUR);
    };
    steps.forEach((s, k) => s.firstElementChild.onclick = () => go(k, false));
    go(0, false);
    if ("IntersectionObserver" in window) new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting && !seen) { seen = true; go(0, true); } else if (!e.isIntersecting) { clearTimeout(timer); seen = false; } } }, { threshold: .35 }).observe($("how-stage"));
    $("how-go").onclick = () => $("how").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  })();
  $("more").onclick = startSwipe;
  $("have").onclick = () => { picks = []; ls.set("bl-picks", picks); openSave(); };

  /* ---------- zapis listy i logowanie ---------- */
  function openSave() {
    const box = $("picks"); box.textContent = "";
    const chosen = DREAMS.filter(d => picks.includes(d.key));
    for (const d of (chosen.length ? chosen : DREAMS.slice(0, 6))) {
      const el = h("article", "card"), cover = h("div", "cover"); fillCover(cover, d, false);
      const body = h("div", "body"), txt = h("div", "txt"); txt.append(h("h3", null, d.title), h("span", "cat", CAT[d.cat] || CAT.inne)); body.append(txt); el.append(cover, body); box.append(el);
    }
    $("ghost-n").textContent = "0/" + chosen.length;
    $("save-t").textContent = chosen.length ? "Zapisz swoją listę bezpłatnie" : "Wróć do swojej listy";
    $("save-lead").textContent = chosen.length
      ? "Na liście czeka " + chosen.length + " " + (chosen.length === 1 ? "marzenie" : chosen.length < 5 ? "marzenia" : "marzeń") + ". Podaj imię i e-mail, a lista będzie na Ciebie czekać na każdym urządzeniu."
      : "Podaj e-mail, na który masz zapisaną listę. Wyślemy link do logowania.";
    $("a-msg").textContent = LIVE ? "" : "Tryb podglądu: lista zapisze się tylko w tej przeglądarce, a e-mail nigdzie nie trafi.";
    $("a-msg").className = "msg";
    show("save");
  }
  $("save-x").onclick = () => { if (picks.length) { show("swipe"); drawDeck(); } else show("home"); };
  const pending = () => ({ name: $("a-name").value.trim().slice(0, 60), newsletter: $("a-news").checked });
  $("auth").addEventListener("submit", async e => {
    e.preventDefault();
    const p = pending(), email = $("a-email").value.trim(), msg = $("a-msg"), btn = $("a-send");
    if (!p.name || !email) return;
    if (!LIVE) { ls.set("bl-user", { id: "local", email, name: p.name }); user = ls.get("bl-user"); await afterLogin(); return; }
    btn.disabled = true; ls.set("bl-pending", p);
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo(), data: { name: p.name, newsletter: p.newsletter } } });
    btn.disabled = false;
    if (error) { msg.className = "msg"; msg.textContent = "Nie udało się wysłać linku. Sprawdź adres i spróbuj jeszcze raz."; return; }
    msg.className = "msg ok"; msg.textContent = "Sprawdź skrzynkę: link do logowania poszedł na " + email + ". Otwórz go w tej przeglądarce.";
  });
  $("a-google").onclick = async () => {
    if (!LIVE) { $("a-msg").textContent = "Tryb podglądu: rejestracja przez Google zadziała po podłączeniu bazy. Tutaj wpisz imię i dowolny e-mail."; return; }
    ls.set("bl-pending", { name: "", newsletter: $("a-news").checked });
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) { $("a-msg").className = "msg"; $("a-msg").textContent = "Logowanie przez Google nie zadziałało. Spróbuj e-mailem."; }
  };
  $("logout").onclick = async () => {
    if (LIVE) await sb.auth.signOut(); else ls.del("bl-user");
    user = null; items = []; show("home");
  };
  async function afterLogin() {
    try {
      if (LIVE) {
        const p = ls.get("bl-pending", null);
        if (p) {
          const patch = { newsletter: !!p.newsletter, newsletter_at: p.newsletter ? new Date().toISOString() : null };
          if (p.name) patch.name = p.name;
          const { data: cur } = await sb.from("profiles").select("name,newsletter").eq("id", user.id).maybeSingle();
          if (cur && cur.newsletter && !p.newsletter) { delete patch.newsletter; delete patch.newsletter_at; }   // logowanie bez zaznaczenia nie cofa wcześniejszej zgody
          if (Object.keys(patch).length) await sb.from("profiles").update(patch).eq("id", user.id);
          ls.del("bl-pending");
        }
        const { data: prof } = await sb.from("profiles").select("name,birth_year").eq("id", user.id).maybeSingle();
        if (prof && prof.name) user.name = prof.name;
        if (prof && prof.birth_year) user.birthYear = prof.birth_year;
      }
      await store.load();
      const have = new Set(items.map(i => i.key));
      const add = DREAMS.filter(d => picks.includes(d.key) && !have.has(d.key)).map(d => ({ key: d.key, title: d.title, cat: d.cat, img: d.img }));
      await store.add(add);
      picks = []; ls.set("bl-picks", picks);
    } catch (e) { toast("Nie udało się wczytać listy. Odśwież stronę."); }
    if (!user.birthYear && items.some(d => !d.done)) openPlan(); else openList();
  }

  /* ---------- lista ---------- */
  let filter = "all";
  const grid = $("grid"), note = $("note");
  function dueInfo(s) {
    if (!okDate(s)) return null;
    const [y, m, dd] = s.split("-").map(Number), t = new Date(), day = new Date(y, m - 1, dd);
    const n = Math.round((day - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
    if (!isFinite(n)) return null;
    const dn = k => k + (k === 1 ? " dzień" : " dni");
    return { n, late: n < 0, date: day.toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" }),
      text: n === 0 ? "Dziś!" : n === 1 ? "Jutro" : n > 0 ? "Za " + dn(n) : dn(-n) + " po terminie" };
  }
  function fillCover(cover, d, fresh) {
    const src = okImg(d.img);
    if (src) { const i = h("img"); i.src = src; i.alt = ""; cover.append(i); }
    else { const ph = h("span", "ph"); ph.append(h("b", null, CAT[d.cat] || CAT.inne), h("span", null, "Twoje własne marzenie")); cover.append(ph); }
    if (d.done) {
      const st = h("span", "stamp" + (fresh ? " fresh" : "")); st.append(h("b", null, "Zrealizowane"));
      if (d.doneAt) st.append(h("i", null, new Date(d.doneAt).toLocaleDateString("pl-PL")));
      cover.append(st);
    }
  }
  let freshId = null;
  function openList() { show("list"); drawList(); }
  function drawList() {
    const counts = {}; for (const d of items) counts[d.cat] = (counts[d.cat] || 0) + 1;
    if (filter !== "all" && !counts[filter]) filter = "all";
    const fb = $("filters"); fb.textContent = "";
    const mk = (id, label, n) => { const b = h("button", "chip", label); b.type = "button"; b.setAttribute("aria-pressed", String(filter === id)); b.append(h("small", null, String(n))); b.onclick = () => { filter = id; drawList(); }; fb.append(b); };
    mk("all", "Wszystkie", items.length);
    for (const [id, label] of CATS) if (counts[id]) mk(id, label, counts[id]);
    $("score-n").textContent = items.filter(d => d.done).length + "/" + items.length;

    const list = items.filter(d => filter === "all" || d.cat === filter)
      .sort((a, b) => (a.done - b.done) || (a.done ? (b.doneAt || 0) - (a.doneAt || 0) : (b.createdAt || 0) - (a.createdAt || 0)));
    const bar = view === "list" && items.length > 0; $("sharebar").hidden = !bar; document.body.classList.toggle("has-share", bar);
    grid.textContent = "";
    if (!list.length) { note.textContent = "Lista jest pusta. Dobierz marzenia z kart albo dopisz własne przyciskiem na dole."; grid.append(note); }
    for (const d of list) {
      const el = h("article", "card" + (d.done ? " done" : "")), open = h("button", "open"); open.type = "button"; open.onclick = () => openDetail(d.id);
      const cover = h("div", "cover"); fillCover(cover, d, freshId === d.id);
      const due = d.done ? null : dueInfo(d.due); if (due) cover.append(h("div", "due" + (due.late ? " late" : ""), due.text));
      else if (!d.done && d.planYear) cover.append(h("div", "due plan", "Plan: " + d.planYear));
      const body = h("div", "body"), txt = h("div", "txt"); txt.append(h("h3", null, d.title), h("span", "cat", CAT[d.cat] || CAT.inne)); body.append(txt);
      body.style.paddingBottom = "16px"; open.append(cover, body); el.append(open); grid.append(el);
    }
    freshId = null;
  }

  /* ---------- plan na lata: wiek, droga lat w 3D, pierwsze marzenie ---------- */
  const ACTIVE_TO = 75, PRI = ["adrenalina", "narty", "natura", "podroze", "przezycia", "umiejetnosci", "inne"];
  const plStep = n => { for (const s of ["age", "show", "pick"]) $("pl-" + s).hidden = s !== n; scrollTo(0, 0); };
  let yearsRun = null, plPick = null;
  function stopYears() { if (yearsRun) { yearsRun(); yearsRun = null; } }
  function openPlan() {
    show("plan"); plStep("age");
    $("pl-years").value = user && user.birthYear ? new Date().getFullYear() - user.birthYear : "";
    $("pl-years").focus();
  }
  $("replan").onclick = openPlan;
  $("pl-skip").onclick = openList;
  $("pl-age").addEventListener("submit", async e => {
    e.preventDefault();
    const age = Math.round(Number($("pl-years").value)); if (!(age >= 10 && age <= 100)) return;
    const now = new Date().getFullYear(), years = Math.max(5, ACTIVE_TO - age);
    user.birthYear = now - age;
    try { if (LIVE) await sb.from("profiles").update({ birth_year: user.birthYear }).eq("id", user.id); else ls.set("bl-user", user); } catch (x) {}
    const todo = items.filter(d => !d.done).sort((a, b) => (PRI.indexOf(a.cat) - PRI.indexOf(b.cat)) || (a.createdAt - b.createdAt));
    const plan = todo.map((d, i) => ({ d, idx: Math.min(years - 1, Math.floor(i * years / todo.length)) }));
    for (const p of plan) { const y = okDate(p.d.due) ? Number(p.d.due.slice(0, 4)) : now + p.idx; p.idx = Math.max(0, Math.min(years - 1, y - now)); if (p.d.planYear !== y) store.update(p.d.id, { planYear: y }).catch(() => {}); }
    const n = todo.length, per = years / Math.max(1, n);
    $("pl-sum").textContent = "Do " + ACTIVE_TO + ". roku życia masz około " + years + " aktywnych lat i " + n + " " + (n === 1 ? "marzenie" : n < 5 ? "marzenia" : "marzeń") + " na liście. "
      + (n > years ? "To więcej niż jedno na rok, więc nie ma na co czekać." : per >= 2 ? "To jedno marzenie mniej więcej co " + Math.round(per) + " lata. Czasu jest mniej, niż się wydaje." : "To mniej więcej jedno marzenie na rok.");
    $("pl-n").textContent = "0"; plStep("show");
    stopYears(); yearsRun = await runYears($("pl-stage"), years, now, plan.map(p => ({ idx: p.idx, img: okImg(p.d.img), title: p.d.title })));
  });
  $("pl-next").onclick = () => {
    stopYears(); plPick = null; $("pl-datebox").hidden = true;
    const box = $("pl-list"); box.textContent = "";
    for (const d of items.filter(x => !x.done).sort((a, b) => (a.planYear || 9999) - (b.planYear || 9999))) {
      const b = h("button"); b.type = "button"; b.setAttribute("aria-pressed", "false");
      if (okImg(d.img)) { const i = h("img"); i.src = d.img; i.alt = ""; b.append(i); } else b.append(h("div", "noimg"));
      b.append(h("span", null, d.title), h("small", null, d.planYear ? "Plan: " + d.planYear : ""));
      b.onclick = () => {
        plPick = d.id; for (const o of box.children) o.setAttribute("aria-pressed", String(o === b));
        const t = new Date(), iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
        const def = new Date(t.getFullYear(), t.getMonth() + 6, t.getDate());
        $("pl-date").min = iso(t); if (!okDate($("pl-date").value)) $("pl-date").value = okDate(d.due) ? d.due : iso(def);
        $("pl-datebox").hidden = false;
      };
      box.append(b);
    }
    plStep("pick");
  };
  $("pl-ok").onclick = async () => {
    const v = $("pl-date").value; if (!plPick || !okDate(v)) return;
    try { await store.update(plPick, { due: v, planYear: Number(v.slice(0, 4)) }); } catch (e) { toast("Nie udało się zapisać terminu."); return; }
    const info = dueInfo(v); openList(); toast("Termin ustawiony" + (info ? ": " + info.text.toLowerCase() : "") + ". Odliczamy!");
  };

  // Droga lat: każda płyta to rok, na płytach stoją zdjęcia marzeń. Zwraca funkcję zatrzymującą.
  async function runYears(stage, years, now, plan) {
    const nEl = $("pl-n"), done = () => { nEl.textContent = String(years); };
    try { if (!window.THREE) await loadScript("vendor/three.min.js"); } catch (e) { done(); return () => {}; }
    const T = window.THREE; let R;
    try { R = new T.WebGLRenderer({ antialias: true }); } catch (e) { done(); return () => {}; }
    const old = stage.querySelector("canvas"); if (old) old.remove();
    stage.prepend(R.domElement); R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const BG = 0x10262E, GAP = 2.3, LEN = (years - 1) * GAP;
    const scene = new T.Scene(); scene.background = new T.Color(BG); scene.fog = new T.Fog(BG, 12, 46);
    const cam = new T.PerspectiveCamera(50, 1, .1, 2000);
    const size = () => { const w = stage.clientWidth, hh = stage.clientHeight; R.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); };
    size(); addEventListener("resize", size);
    const label = (text, color) => {
      const c = document.createElement("canvas"); c.width = 256; c.height = 96; const g = c.getContext("2d");
      g.font = "900 72px 'Big Shoulders Display', sans-serif"; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 128, 52);
      const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true })); s.scale.set(2.4, .9, 1); return s;
    };
    const titleTex = text => {
      const c = document.createElement("canvas"); c.width = 640; c.height = 360; const g = c.getContext("2d");
      g.fillStyle = "#CF2350"; g.fillRect(0, 0, 640, 360); g.fillStyle = "#fff"; g.font = "700 44px Figtree, sans-serif"; g.textAlign = "center";
      const words = text.split(" "), lines = []; let line = "";
      for (const w of words) { if (g.measureText(line + " " + w).width > 560 && line) { lines.push(line); line = w; } else line = line ? line + " " + w : w; }
      lines.push(line); lines.slice(0, 5).forEach((l, i) => g.fillText(l, 320, 180 - (Math.min(5, lines.length) - 1) * 27 + i * 54 + 14));
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
    };
    const by = {}; for (const p of plan) (by[p.idx] = by[p.idx] || []).push(p);
    const slabGeo = new T.BoxGeometry(3, .16, 1.7), cardGeo = new T.PlaneGeometry(2.56, 1.44), frameGeo = new T.PlaneGeometry(2.72, 1.6);
    const loader = new T.TextureLoader(), parts = [];
    for (let i = 0; i < years; i++) {
      const g = new T.Group(); g.position.z = -i * GAP; g.scale.setScalar(.001); scene.add(g);
      const has = by[i];
      g.add(new T.Mesh(slabGeo, new T.MeshBasicMaterial({ color: has ? 0xCF2350 : 0x2F4A54 })));
      if (has || i % 5 === 0 || i === years - 1) { const l = label(String(now + i), has ? "#FFFFFF" : "#8FA5AD"); l.position.set(-3.1, .5, 0); g.add(l); }
      (has || []).forEach((p, j) => {
        const x = (j - (has.length - 1) / 2) * 2.9, tex = p.img ? loader.load(p.img) : titleTex(p.title); tex.colorSpace = T.SRGBColorSpace;
        const frame = new T.Mesh(frameGeo, new T.MeshBasicMaterial({ color: 0xF8FAFB })); frame.position.set(x, 1.05, -.01);
        const card = new T.Mesh(cardGeo, new T.MeshBasicMaterial({ map: tex })); card.position.set(x, 1.05, 0);
        g.add(frame, card);
      });
      parts.push(g);
    }
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const FLY = calm ? 0 : Math.max(4, Math.min(11, years * .26)) * 1000, LIFT = calm ? 0 : 2200;
    const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const far = new T.Vector3(0, LEN * .2 + 5, 10), farLook = new T.Vector3(0, 0, -LEN * .36);
    let raf = 0, t0 = performance.now(), stopped = false;
    const frame = t => {
      if (stopped) return;
      const el = t - t0, p = FLY ? Math.min(1, el / FLY) : 1, z = -ease(p) * LEN;
      const shown = Math.min(years, Math.floor(ease(p) * years) + (p >= 1 ? 0 : 1)); nEl.textContent = String(p >= 1 ? years : shown);
      for (let i = 0; i < years; i++) { const g = parts[i], want = -i * GAP > z - 16 ? 1 : .001; g.scale.setScalar(g.scale.x + (want - g.scale.x) * (calm ? 1 : .14)); }
      const q = LIFT ? Math.max(0, Math.min(1, (el - FLY) / LIFT)) : 1, e = ease(q);
      const near = new T.Vector3(0, 2.7, z + 6.5), nearLook = new T.Vector3(0, .9, z - 5);
      cam.position.lerpVectors(near, far, e); cam.lookAt(nearLook.lerp(farLook, e));
      scene.fog.near = 12 + e * LEN * 1.2; scene.fog.far = 46 + e * LEN * 3;
      R.render(scene, cam);
      if (q < 1 || el < FLY + LIFT + 1500) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { stopped = true; cancelAnimationFrame(raf); removeEventListener("resize", size); try { R.dispose(); R.forceContextLoss(); } catch (e) {} R.domElement.remove(); };
  }

  /* ---------- udostępnianie ---------- */
  $("share").onclick = async () => {
    if (!LIVE) { toast("Tryb podglądu: link do listy zadziała po podłączeniu bazy."); return; }
    try {
      const { data, error } = await sb.from("profiles").select("share_id").eq("id", user.id).maybeSingle();
      if (error || !data || !data.share_id) throw error || new Error("brak");
      const url = redirectTo() + "?l=" + data.share_id, text = "To mój BucketPact: lista marzeń, z której mnie rozliczysz. Trzymaj mnie za słowo!";
      if (navigator.share) { try { await navigator.share({ title: "Mój BucketPact", text, url }); } catch (e) {} return; }
      await navigator.clipboard.writeText(url); toast("Link do listy skopiowany. Wyślij go komuś bliskiemu.");
    } catch (e) { toast("Nie udało się przygotować linku. Spróbuj jeszcze raz."); }
  };
  async function openShared(id) {
    show("shared");
    const g = $("sh-grid"); g.textContent = ""; g.append(h("p", "note", "Wczytuję listę…"));
    let res = null;
    try { const { data, error } = await sb.rpc("shared_list", { share: id }); if (!error) res = data; } catch (e) {}
    g.textContent = "";
    if (!res) { $("sh-title").textContent = "Lista marzeń"; $("sh-lead").textContent = "Ta lista nie istnieje albo link jest niepełny."; return; }
    const list = (Array.isArray(res.dreams) ? res.dreams : []).map(r => ({ title: String(r.title || ""), cat: r.cat, img: r.img, done: !!r.done, doneAt: r.done_at ? Date.parse(r.done_at) : null, due: r.due }));
    $("sh-title").textContent = res.name ? "Marzenia: " + String(res.name) : "Lista marzeń";
    $("sh-score").textContent = list.filter(d => d.done).length + "/" + list.length;
    $("sh-lead").textContent = "Ktoś podzielił się z Tobą swoją listą. Trzymaj kciuki i pytaj o postępy.";
    for (const d of list) {
      const el = h("article", "card ro" + (d.done ? " done" : "")), cover = h("div", "cover"); fillCover(cover, d, false);
      const due = d.done ? null : dueInfo(d.due); if (due) cover.append(h("div", "due" + (due.late ? " late" : ""), due.text));
      const body = h("div", "body"), txt = h("div", "txt"); txt.append(h("h3", null, d.title), h("span", "cat", CAT[d.cat] || CAT.inne)); body.append(txt);
      body.style.paddingBottom = "16px"; el.append(cover, body); g.append(el);
    }
  }
  $("sh-start").onclick = () => { history.replaceState(null, "", redirectTo()); if (user) openList(); else startSwipe(); };

  /* ---------- widok jednego marzenia ---------- */
  let openId = null, dAsk = null;
  const dveil = $("dveil"), dDate = $("d-date");
  const cur = () => items.find(x => x.id === openId);
  function openDetail(id) { openId = id; dAsk = null; drawDetail(); dveil.hidden = false; $("d-close").focus(); }
  function closeDetail() { dveil.hidden = true; openId = null; dAsk = null; }
  async function change(id, patch) { try { await store.update(id, patch); } catch (e) { toast("Nie udało się zapisać. Spróbuj jeszcze raz."); } drawList(); if (openId) drawDetail(); }
  function drawDetail() {
    const d = cur(); if (!d) return closeDetail();
    const cover = $("d-cover"); cover.textContent = ""; fillCover(cover, d, false);
    $("d-cat").textContent = CAT[d.cat] || CAT.inne; $("d-title").textContent = d.title;
    const due = d.done ? null : dueInfo(d.due); $("d-count").hidden = !due;
    if (due) {
      const a = Math.abs(due.n);
      $("d-count-n").textContent = due.n === 0 ? "Dziś" : due.n === 1 ? "Jutro" : String(a);
      $("d-count-t").textContent = (due.n === 0 || due.n === 1 ? "" : due.late ? (a === 1 ? "dzień po terminie · " : "dni po terminie · ") : "dni do realizacji · ") + due.date;
    }
    const val = okDate(d.due) ? d.due : "";
    if (document.activeElement !== dDate && dDate.value !== val) dDate.value = val;
    $("d-clear").hidden = !val;
    const st = $("d-state"); st.textContent = "";
    const b = (label, cls, fn) => { const x = h("button", cls, label); x.type = "button"; x.onclick = fn; st.append(x); };
    if (dAsk === "del") {
      st.append(h("p", null, "Usunąć to marzenie z listy?"));
      b("Usuń", "btn", async () => { const id = openId; closeDetail(); try { await store.remove(id); } catch (e) { toast("Nie udało się usunąć."); } drawList(); });
      b("Zostaw", "btn main", () => { dAsk = null; drawDetail(); });
    } else if (!d.done && dAsk === "done") {
      st.append(h("p", null, "Na pewno zrealizowane? To duża rzecz, więc potwierdź."));
      b("Tak, zrealizowane!", "btn main big", () => celebrate(d)); b("Jeszcze nie", "btn", () => { dAsk = null; drawDetail(); });
    } else if (!d.done) b("Oznacz jako zrealizowane", "btn main big", () => { dAsk = "done"; drawDetail(); });
    else if (dAsk === "undo") {
      st.append(h("p", null, "Cofnąć realizację? Stempel zniknie."));
      b("Cofnij", "btn", () => { dAsk = null; change(d.id, { done: false, doneAt: null }); }); b("Zostaw", "btn main", () => { dAsk = null; drawDetail(); });
    } else {
      st.append(h("p", null, "Zrealizowane" + (d.doneAt ? " " + new Date(d.doneAt).toLocaleDateString("pl-PL") : "") + ". Gratulacje!"));
      b("Cofnij realizację", "lnk quiet", () => { dAsk = "undo"; drawDetail(); });
    }
  }
  const saveDue = () => { if (openId) change(openId, { due: okDate(dDate.value) ? dDate.value : null }); };
  dDate.addEventListener("change", saveDue);
  $("d-clear").onclick = () => { dDate.value = ""; saveDue(); };
  $("d-close").onclick = closeDetail;
  $("d-del").onclick = () => { dAsk = "del"; drawDetail(); };
  dveil.addEventListener("pointerdown", e => { if (e.target === dveil) closeDetail(); });

  function celebrate(d) {
    const a = $("tada"); try { a.currentTime = 0; a.volume = .9; const pr = a.play(); if (pr) pr.catch(() => {}); } catch (e) {}
    confetti();
    $("party-t").textContent = d.title; const party = $("party"); party.hidden = false;
    clearTimeout(celebrate.t); celebrate.t = setTimeout(() => party.hidden = true, 5200);
    freshId = d.id; closeDetail();
    change(d.id, { done: true, doneAt: Date.now() });
  }
  let raf = 0;
  function confetti() {
    const cv = $("confetti"), ctx = cv.getContext("2d"), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr; cv.hidden = false;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cols = ["#CF2350", "#FFB703", "#2EC4B6", "#3A86FF", "#FFFFFF", "#FF7B00", "#8AC926", "#B5179E"];
    const P = [], R = (a, b) => a + Math.random() * (b - a), N = calm ? 70 : 420, reach = Math.sqrt(H * 2.2 * .55 * dpr);
    for (let i = 0; i < N; i++) {
      const rain = i % 3 === 0, left = i % 2 === 0, ang = left ? R(-1.45, -.55) : R(-2.6, -1.7), sp = reach * R(.45, 1.25);
      P.push({ x: rain ? R(0, W) : left ? R(-20, 40) * dpr : W - R(-20, 40) * dpr, y: rain ? R(-H * .5, -20) : H + 10,
        vx: rain ? R(-1.5, 1.5) * dpr : Math.cos(ang) * sp, vy: rain ? R(2, 6) * dpr : Math.sin(ang) * sp,
        w: R(10, 22) * dpr, hh: R(6, 14) * dpr, c: cols[i % cols.length], r: R(0, 6.3), vr: R(-.25, .25), f: R(0, 6.3), vf: R(.08, .22),
        wait: rain ? R(0, 90) | 0 : (i % 4 < 2 ? 0 : 38), round: i % 7 === 0 });
    }
    cancelAnimationFrame(raf); let frame = 0;
    (function tick() {
      ctx.clearRect(0, 0, W, H); let alive = 0; frame++;
      for (const p of P) {
        if (p.wait > 0) { p.wait--; alive++; continue; }
        p.vy += .55 * dpr; p.vx *= .985; p.vy *= .985; if (p.vy > 7 * dpr) p.vy = 7 * dpr + (p.vy - 7 * dpr) * .9;
        p.x += p.vx + Math.sin(p.f) * 1.2 * dpr; p.y += p.vy; p.r += p.vr; p.f += p.vf;
        if (p.y < H + 40 * dpr) alive++; else continue;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.cos(p.f)); ctx.fillStyle = p.c;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.hh * .7, 0, 6.3); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.hh / 2, p.w, p.hh);
        ctx.restore();
      }
      if (alive && frame < 600) raf = requestAnimationFrame(tick); else { ctx.clearRect(0, 0, W, H); cv.hidden = true; }
    })();
  }

  /* ---------- własne marzenie: tekst albo głos ---------- */
  const veil = $("veil"), ta = $("f-title"), heard = $("heard");
  let pickedCat = null, rec = null, listening = false;
  function drawCats() {
    const box = $("f-cats"); box.textContent = ""; const c = pickedCat || guessCat(ta.value);
    for (const [id, label] of CATS) { const b = h("button", "chip", label); b.type = "button"; b.setAttribute("aria-pressed", String(id === c)); b.onclick = () => { pickedCat = id; drawCats(); }; box.append(b); }
  }
  function openSheet() { veil.hidden = false; drawCats(); if (!listening) ta.focus(); }
  function closeSheet() { veil.hidden = true; if (rec && listening) rec.stop(); }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    $("fab-mic").hidden = false; $("f-mic").hidden = false;
    rec = new SR(); rec.lang = "pl-PL"; rec.interimResults = true; rec.continuous = false;
    const look = () => { $("f-mic").classList.toggle("on", listening); $("fab-mic").classList.toggle("on", listening); $("f-mic-t").textContent = listening ? "Stop" : "Mów"; if (!listening) heard.textContent = ""; };
    rec.onstart = () => { listening = true; look(); };
    rec.onend = () => { listening = false; look(); };
    rec.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Mikrofon jest zablokowany. Możesz pisać."); };
    rec.onresult = e => {
      let fin = "", tmp = "";
      for (let i = e.resultIndex; i < e.results.length; i++) (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (tmp += e.results[i][0].transcript));
      heard.textContent = tmp;
      if (fin.trim()) { ta.value = (ta.value.trim() ? ta.value.trim() + " " : "") + fin.trim(); if (!pickedCat) drawCats(); }
    };
  }
  const talk = () => { if (!rec) return; try { listening ? rec.stop() : rec.start(); } catch (e) {} };
  $("fab-add").onclick = openSheet;
  $("fab-mic").onclick = () => { talk(); openSheet(); };
  $("f-mic").onclick = talk;
  $("f-cancel").onclick = closeSheet;
  veil.addEventListener("pointerdown", e => { if (e.target === veil) closeSheet(); });
  ta.addEventListener("input", () => { if (!pickedCat) drawCats(); });
  $("sheet").addEventListener("submit", async e => {
    e.preventDefault();
    let title = ta.value.replace(/\s+/g, " ").trim().slice(0, 240); if (!title) { ta.focus(); return; }
    title = title[0].toUpperCase() + title.slice(1);
    const ok = $("f-ok"); ok.disabled = true;
    try { await store.add([{ title, cat: pickedCat || guessCat(title), img: null }]); ta.value = ""; pickedCat = null; closeSheet(); drawList(); }
    catch (err) { toast("Nie udało się dodać. Spróbuj jeszcze raz."); }
    ok.disabled = false;
  });
  addEventListener("keydown", e => {
    if (e.key === "Escape") { if (!veil.hidden) closeSheet(); else if (!dveil.hidden) closeDetail(); return; }
    if (view !== "swipe" || /INPUT|TEXTAREA/.test((e.target || {}).tagName || "")) return;
    if (e.key === "ArrowRight") decide(true); else if (e.key === "ArrowLeft") decide(false);
  });

  /* ---------- start ---------- */
  (async () => {
    if (!LIVE) {
      user = ls.get("bl-user", null);
      if (user) { await store.load(); openList(); } else show("home");
      return;
    }
    try {
      await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js");
      sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
      const { data } = await sb.auth.getSession();
      const set = s => { user = s ? { id: s.user.id, email: s.user.email, name: (s.user.user_metadata || {}).name || (s.user.user_metadata || {}).full_name || "" } : null; };
      set(data.session);
      sb.auth.onAuthStateChange((ev, s) => { const was = user && user.id; set(s); if (user && user.id !== was && !sharedBoot) setTimeout(afterLogin, 0); });
      const shared = new URLSearchParams(location.search).get("l");
      if (shared && /^[0-9a-f-]{36}$/i.test(shared)) { sharedBoot = true; await openShared(shared); return; }
      if (user) await afterLogin(); else show("home");
    } catch (e) { show("home"); toast("Nie udało się połączyć z serwerem. Odśwież stronę."); }
  })();
})();
