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
    doneAt: r.done_at ? Date.parse(r.done_at) : null, due: r.due || null, createdAt: Date.parse(r.created_at) || 0 });
  const toRow = p => {
    const r = {};
    if ("title" in p) r.title = p.title; if ("cat" in p) r.cat = p.cat; if ("img" in p) r.img = p.img; if ("key" in p) r.key = p.key;
    if ("done" in p) r.done = p.done; if ("doneAt" in p) r.done_at = p.doneAt ? new Date(p.doneAt).toISOString() : null;
    if ("due" in p) r.due = p.due; return r;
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
  const VIEWS = ["home", "swipe", "save", "list", "shared"];
  let view = "";
  function show(v) {
    view = v;
    for (const n of VIEWS) $("v-" + n).hidden = n !== v;
    $("fab").hidden = v !== "list";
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
    queue = DREAMS.filter(d => !have.has(d.key)); pos = 0;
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
    const fin = $("finish");
    if (user) { fin.hidden = false; fin.textContent = "Wróć do listy"; }
    else { fin.hidden = !picks.length; fin.textContent = "Zapisz listę (" + picks.length + ")"; }
    if (!left) {
      const end = h("p", "note", queue.length ? (user ? "To wszystkie karty. Resztę marzeń dopisz po swojemu." : picks.length ? "To wszystkie karty." : "Nic nie trafiło na listę. Przejrzyj karty jeszcze raz albo dopisz własne marzenia po zapisaniu.") : "Masz już na liście wszystko z naszych kart.");
      deck.append(end);
      if (!user && picks.length) setTimeout(() => { if (view === "swipe") openSave(); }, 500);
      if (!user && !picks.length && queue.length) { fin.hidden = false; fin.textContent = "Jeszcze raz"; }
    }
  }
  function grab(c) {
    let x0 = 0, y0 = 0, dx = 0, on = false;
    const yes = c.querySelector(".yes"), no = c.querySelector(".no");
    c.addEventListener("pointerdown", e => { if (busy) return; on = true; x0 = e.clientX; y0 = e.clientY; dx = 0; c.classList.remove("back"); c.classList.add("drag"); try { c.setPointerCapture(e.pointerId); } catch (x) {} });
    c.addEventListener("pointermove", e => {
      if (!on) return; dx = e.clientX - x0;
      c.style.transform = "translate(" + dx + "px," + (e.clientY - y0) * .25 + "px) rotate(" + dx / 18 + "deg)";
      yes.style.opacity = Math.max(0, Math.min(1, dx / 90)); no.style.opacity = Math.max(0, Math.min(1, -dx / 90));
    });
    const end = () => {
      if (!on) return; on = false; c.classList.remove("drag");
      if (Math.abs(dx) > 90) decide(dx > 0);
      else { c.classList.add("back"); c.style.transform = ""; yes.style.opacity = no.style.opacity = 0; }
    };
    c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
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
    setTimeout(() => { pos++; busy = false; drawDeck(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 260);
  }
  $("yes").onclick = () => decide(true);
  $("no").onclick = () => decide(false);
  $("finish").onclick = () => { if (user) openList(); else if (picks.length) openSave(); else startSwipe(); };
  $("start").onclick = startSwipe;
  $("more").onclick = startSwipe;
  $("have").onclick = () => { picks = []; ls.set("bl-picks", picks); openSave(); };

  /* ---------- zapis listy i logowanie ---------- */
  function openSave() {
    const box = $("picks"); box.textContent = "";
    const chosen = DREAMS.filter(d => picks.includes(d.key));
    for (const d of chosen) { const i = h("img"); i.src = d.img; i.alt = d.title; i.title = d.title; box.append(i); }
    $("save-t").textContent = chosen.length ? "Zapisz swoją listę" : "Wróć do swojej listy";
    $("save-lead").textContent = chosen.length
      ? "Na liście czeka " + chosen.length + " " + (chosen.length === 1 ? "marzenie" : chosen.length < 5 ? "marzenia" : "marzeń") + ". Podaj imię i e-mail, a lista będzie na Ciebie czekać na każdym urządzeniu."
      : "Podaj e-mail, na który masz zapisaną listę. Wyślemy link do logowania.";
    $("a-msg").textContent = LIVE ? "" : "Tryb podglądu: lista zapisze się tylko w tej przeglądarce, a e-mail nigdzie nie trafi.";
    $("a-msg").className = "msg";
    $("a-google").hidden = $("a-or").hidden = !LIVE;
    show("save");
  }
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
        const { data: prof } = await sb.from("profiles").select("name").eq("id", user.id).maybeSingle();
        if (prof && prof.name) user.name = prof.name;
      }
      await store.load();
      const have = new Set(items.map(i => i.key));
      const add = DREAMS.filter(d => picks.includes(d.key) && !have.has(d.key)).map(d => ({ key: d.key, title: d.title, cat: d.cat, img: d.img }));
      await store.add(add);
      picks = []; ls.set("bl-picks", picks);
    } catch (e) { toast("Nie udało się wczytać listy. Odśwież stronę."); }
    openList();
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
      const body = h("div", "body"), txt = h("div", "txt"); txt.append(h("h3", null, d.title), h("span", "cat", CAT[d.cat] || CAT.inne)); body.append(txt);
      body.style.paddingBottom = "16px"; open.append(cover, body); el.append(open); grid.append(el);
    }
    freshId = null;
  }

  /* ---------- udostępnianie ---------- */
  $("share").onclick = async () => {
    if (!LIVE) { toast("Tryb podglądu: link do listy zadziała po podłączeniu bazy."); return; }
    try {
      const { data, error } = await sb.from("profiles").select("share_id").eq("id", user.id).maybeSingle();
      if (error || !data || !data.share_id) throw error || new Error("brak");
      const url = redirectTo() + "?l=" + data.share_id, text = "To moja lista marzeń. Trzymaj mnie za słowo!";
      if (navigator.share) { try { await navigator.share({ title: "Moja lista marzeń", text, url }); } catch (e) {} return; }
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
