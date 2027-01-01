// Serwer Listy marzeń: pliki statyczne z web/ oraz API kont, sesji i list na Postgresie.
// Zmienne: DATABASE_URL (wymagana do kont), PORT, opcjonalnie GOOGLE_CLIENT_ID i GOOGLE_CLIENT_SECRET.
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const { promisify } = require("util");
const scrypt = promisify(crypto.scrypt);

const WEB = path.join(__dirname, "web");
const DB_URL = process.env.DATABASE_URL || "";
const GOOGLE_ID = process.env.GOOGLE_CLIENT_ID || "", GOOGLE_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const SESSION_DAYS = 90, COOKIE = "bl_sid";
let pool = null, dbReady = false;

const SCHEMA = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null default '',
  pass_hash text,
  google_sub text unique,
  newsletter boolean not null default false,
  newsletter_at timestamptz,
  birth_year int,
  share_id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create table if not exists dreams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  key text,
  title text not null check (char_length(title) between 1 and 240),
  cat text not null default 'inne',
  img text,
  done boolean not null default false,
  done_at timestamptz,
  due date,
  plan_year int,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists dreams_user on dreams (user_id);
`;

async function initDb() {
  if (!DB_URL) { console.log("Brak DATABASE_URL: serwer działa bez kont (tryb podglądu)."); return; }
  const { Pool, types } = require("pg"); types.setTypeParser(1082, v => v);   // daty bez przesunięć strefy
  const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(DB_URL);
  pool = new Pool({ connectionString: DB_URL, max: 8, ssl: local ? false : { rejectUnauthorized: false } });
  pool.on("error", e => console.error("pg", e.message));
  for (let i = 0; i < 10 && !dbReady; i++) {
    try { await pool.query(SCHEMA); await pool.query("delete from sessions where expires_at < now()"); dbReady = true; console.log("Baza gotowa."); }
    catch (e) { console.error("Baza jeszcze niedostępna:", e.message); await new Promise(r => setTimeout(r, 3000)); }
  }
}
const q = (text, params) => pool.query(text, params);

/* ---------- pomocnicze ---------- */
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
async function hashPass(p) { const salt = crypto.randomBytes(16); const key = await scrypt(p, salt, 64); return "s1$" + salt.toString("hex") + "$" + key.toString("hex"); }
async function checkPass(p, stored) {
  const m = /^s1\$([0-9a-f]+)\$([0-9a-f]+)$/.exec(stored || ""); if (!m) return false;
  const key = await scrypt(p, Buffer.from(m[1], "hex"), 64), want = Buffer.from(m[2], "hex");
  return key.length === want.length && crypto.timingSafeEqual(key, want);
}
const cookies = req => Object.fromEntries((req.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(c => c[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
const isHttps = req => (req.headers["x-forwarded-proto"] || "").split(",")[0] === "https";
const origin = req => (isHttps(req) ? "https" : "http") + "://" + req.headers.host;
function setCookie(res, req, name, value, maxAge) {
  const c = name + "=" + encodeURIComponent(value) + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + maxAge + (isHttps(req) ? "; Secure" : "");
  res.setHeader("Set-Cookie", [].concat(res.getHeader("Set-Cookie") || [], c));
}
function json(res, code, body) { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); }
function readBody(req) {
  return new Promise((ok, no) => {
    let n = 0; const parts = [];
    req.on("data", c => { n += c.length; if (n > 100000) { no(new Error("big")); req.destroy(); } else parts.push(c); });
    req.on("end", () => { try { ok(parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {}); } catch (e) { no(e); } });
    req.on("error", no);
  });
}
const hits = new Map();   // prosty limit prób logowania i rejestracji na adres IP
function limited(req, max) {
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "?", now = Date.now();
  const h = (hits.get(ip) || []).filter(t => now - t < 600000); h.push(now); hits.set(ip, h);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > 600000) hits.delete(k);
  return h.length > max;
}
const okEmail = s => typeof s === "string" && s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const okDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const okImg = s => typeof s === "string" && /^img\/[\w.-]+$/.test(s) ? s : null;
const okKey = s => typeof s === "string" && /^[a-z0-9_-]{1,40}$/.test(s) ? s : null;
const CATS = new Set(["podroze", "adrenalina", "narty", "natura", "umiejetnosci", "przezycia", "inne"]);
const pubUser = u => ({ id: u.id, email: u.email, name: u.name, birthYear: u.birth_year, shareId: u.share_id, newsletter: u.newsletter });
const dreamOut = r => ({ id: r.id, key: r.key, title: r.title, cat: r.cat, img: r.img, done: r.done, doneAt: r.done_at ? new Date(r.done_at).getTime() : null,
  due: r.due ? (r.due instanceof Date ? r.due.toISOString().slice(0, 10) : String(r.due).slice(0, 10)) : null, planYear: r.plan_year, createdAt: new Date(r.created_at).getTime() });

async function startSession(res, req, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  await q("insert into sessions (token_hash, user_id, expires_at) values ($1,$2, now() + $3::interval)", [sha(token), userId, SESSION_DAYS + " days"]);
  setCookie(res, req, COOKIE, token, SESSION_DAYS * 86400);
}
async function currentUser(req) {
  const t = cookies(req)[COOKIE]; if (!t || !/^[0-9a-f]{64}$/.test(t)) return null;
  const r = await q("select u.* from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()", [sha(t)]);
  return r.rows[0] || null;
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  if (p === "/api/me" && m === "GET") {
    if (!dbReady) return json(res, 200, { db: false, user: null, google: false });
    const u = await currentUser(req); return json(res, 200, { db: true, user: u ? pubUser(u) : null, google: !!(GOOGLE_ID && GOOGLE_SECRET) });
  }
  if (!dbReady) return json(res, 503, { error: "db" });
  if (m !== "GET") {   // zapisy tylko z naszej strony i tylko jako JSON
    const o = req.headers.origin; if (o && o !== origin(req)) return json(res, 403, { error: "origin" });
    if (!/^application\/json/.test(req.headers["content-type"] || "")) return json(res, 415, { error: "type" });
  }

  if (p === "/api/signup" && m === "POST") {
    if (limited(req, 20)) return json(res, 429, { error: "slow" });
    const b = await readBody(req), email = String(b.email || "").trim().toLowerCase(), name = String(b.name || "").trim().slice(0, 60), pass = String(b.password || "");
    if (!okEmail(email) || !name) return json(res, 400, { error: "fields" });
    if (pass.length < 8 || pass.length > 200) return json(res, 400, { error: "password" });
    const nl = b.newsletter === true;
    const r = await q("insert into users (email, name, pass_hash, newsletter, newsletter_at) values ($1,$2,$3,$4, case when $4 then now() end) on conflict (email) do nothing returning *", [email, name, await hashPass(pass), nl]);
    if (!r.rows[0]) return json(res, 409, { error: "exists" });
    await startSession(res, req, r.rows[0].id); return json(res, 200, { user: pubUser(r.rows[0]) });
  }
  if (p === "/api/login" && m === "POST") {
    if (limited(req, 20)) return json(res, 429, { error: "slow" });
    const b = await readBody(req), email = String(b.email || "").trim().toLowerCase(), pass = String(b.password || "");
    const r = await q("select * from users where email = $1", [email]), u = r.rows[0];
    if (!u || !u.pass_hash || !(await checkPass(pass, u.pass_hash))) return json(res, 401, { error: u && !u.pass_hash ? "google" : "bad" });
    await startSession(res, req, u.id); return json(res, 200, { user: pubUser(u) });
  }
  if (p === "/api/logout" && m === "POST") {
    const t = cookies(req)[COOKIE]; if (t) await q("delete from sessions where token_hash = $1", [sha(t)]);
    setCookie(res, req, COOKIE, "", 0); return json(res, 200, { ok: true });
  }

  if (p === "/api/auth/google" && m === "GET") {
    if (!GOOGLE_ID || !GOOGLE_SECRET) return json(res, 404, { error: "off" });
    const state = crypto.randomBytes(16).toString("hex");
    setCookie(res, req, "bl_oauth", state + (url.searchParams.get("nl") === "1" ? ".1" : ".0"), 600);
    const to = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: GOOGLE_ID, redirect_uri: origin(req) + "/api/auth/google/callback", response_type: "code", scope: "openid email profile", state, prompt: "select_account" });
    res.writeHead(302, { Location: to }); return res.end();
  }
  if (p === "/api/auth/google/callback" && m === "GET") {
    const [state, nl] = (cookies(req).bl_oauth || "").split("."), back = code => { res.writeHead(302, { Location: "/?auth=" + code }); res.end(); };
    setCookie(res, req, "bl_oauth", "", 0);
    if (!GOOGLE_ID || !state || state !== url.searchParams.get("state") || !url.searchParams.get("code")) return back("fail");
    try {
      const tok = await (await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, redirect_uri: origin(req) + "/api/auth/google/callback", grant_type: "authorization_code" }) })).json();
      if (!tok.access_token) return back("fail");
      const info = await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + tok.access_token } })).json();
      const email = String(info.email || "").toLowerCase(); if (!info.sub || !okEmail(email) || info.email_verified === false) return back("fail");
      const name = String(info.given_name || info.name || "").slice(0, 60), wants = nl === "1";
      const r = await q(`insert into users (email, name, google_sub, newsletter, newsletter_at) values ($1,$2,$3,$4, case when $4 then now() end)
        on conflict (email) do update set google_sub = excluded.google_sub, name = case when users.name = '' then excluded.name else users.name end,
          newsletter = users.newsletter or excluded.newsletter, newsletter_at = coalesce(users.newsletter_at, excluded.newsletter_at) returning id`, [email, name, String(info.sub), wants]);
      await startSession(res, req, r.rows[0].id); return back("ok");
    } catch (e) { console.error("google", e.message); return back("fail"); }
  }

  const sm = /^\/api\/shared\/([0-9a-f-]{36})$/i.exec(p);
  if (sm && m === "GET") {   // publiczny podgląd: tylko imię i marzenia, nigdy e-mail
    const u = (await q("select id, name from users where share_id = $1", [sm[1]])).rows[0]; if (!u) return json(res, 404, { error: "none" });
    const d = await q("select * from dreams where user_id = $1 order by created_at", [u.id]);
    return json(res, 200, { name: u.name, dreams: d.rows.map(dreamOut).map(x => ({ title: x.title, cat: x.cat, img: x.img, done: x.done, doneAt: x.doneAt, due: x.due, planYear: x.planYear })) });
  }

  const u = await currentUser(req); if (!u) return json(res, 401, { error: "auth" });

  if (p === "/api/me" && m === "PATCH") {
    const b = await readBody(req), sets = [], vals = [u.id];
    if (typeof b.name === "string" && b.name.trim()) { vals.push(b.name.trim().slice(0, 60)); sets.push("name = $" + vals.length); }
    if (Number.isInteger(b.birthYear) && b.birthYear >= 1900 && b.birthYear <= 2100) { vals.push(b.birthYear); sets.push("birth_year = $" + vals.length); }
    if (typeof b.newsletter === "boolean") { vals.push(b.newsletter); sets.push("newsletter = $" + vals.length, "newsletter_at = case when $" + vals.length + " then coalesce(newsletter_at, now()) end"); }
    if (!sets.length) return json(res, 400, { error: "fields" });
    const r = await q("update users set " + sets.join(", ") + " where id = $1 returning *", vals); return json(res, 200, { user: pubUser(r.rows[0]) });
  }
  if (p === "/api/dreams" && m === "GET") {
    const r = await q("select * from dreams where user_id = $1 order by created_at", [u.id]); return json(res, 200, { dreams: r.rows.map(dreamOut) });
  }
  if (p === "/api/dreams" && m === "POST") {
    const b = await readBody(req), list = Array.isArray(b.list) ? b.list.slice(0, 100) : [];
    const n = (await q("select count(*)::int as n from dreams where user_id = $1", [u.id])).rows[0].n; if (n + list.length > 500) return json(res, 400, { error: "limit" });
    for (const d of list) {
      const title = String(d.title || "").replace(/\s+/g, " ").trim().slice(0, 240); if (!title) continue;
      await q("insert into dreams (user_id, key, title, cat, img) values ($1,$2,$3,$4,$5) on conflict (user_id, key) do nothing", [u.id, okKey(d.key), title, CATS.has(d.cat) ? d.cat : "inne", okImg(d.img)]);
    }
    const r = await q("select * from dreams where user_id = $1 order by created_at", [u.id]); return json(res, 200, { dreams: r.rows.map(dreamOut) });
  }
  const dm = /^\/api\/dreams\/([0-9a-f-]{36})$/i.exec(p);
  if (dm && m === "PATCH") {
    const b = await readBody(req), sets = [], vals = [dm[1], u.id], add = (col, v) => { vals.push(v); sets.push(col + " = $" + vals.length); };
    if (typeof b.done === "boolean") { add("done", b.done); add("done_at", b.done ? new Date() : null); }
    if ("due" in b) add("due", okDate(b.due) ? b.due : null);
    if ("planYear" in b) add("plan_year", Number.isInteger(b.planYear) && b.planYear >= 2000 && b.planYear <= 2200 ? b.planYear : null);
    if (!sets.length) return json(res, 400, { error: "fields" });
    const r = await q("update dreams set " + sets.join(", ") + " where id = $1 and user_id = $2 returning *", vals);
    return r.rows[0] ? json(res, 200, { dream: dreamOut(r.rows[0]) }) : json(res, 404, { error: "none" });
  }
  if (dm && m === "DELETE") { await q("delete from dreams where id = $1 and user_id = $2", [dm[1], u.id]); return json(res, 200, { ok: true }); }
  return json(res, 404, { error: "none" });
}

/* ---------- pliki statyczne ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".mp3": "audio/mpeg", ".ico": "image/x-icon", ".json": "application/json" };
function serveStatic(req, res, url) {
  let rel; try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(WEB, rel));
  if (!file.startsWith(WEB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("Nie ma takiej strony."); }
    const ext = path.extname(file).toLowerCase(), long = /^\/(img|vendor)\//.test(rel) || ext === ".mp3";
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": long ? "public, max-age=604800" : "no-cache", "X-Content-Type-Options": "nosniff" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

function handler(req, res) {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/")) return api(req, res, url).catch(e => { console.error("api", req.method, url.pathname, e.message); if (!res.headersSent) json(res, e.message === "big" || e instanceof SyntaxError ? 400 : 500, { error: "server" }); else res.end(); });
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  serveStatic(req, res, url);
}

// 2019 zostaje obok $PORT, bo na ten port kieruje domena ustawiona w Railway przy pierwszym wdrożeniu.
const ports = [...new Set([Number(process.env.PORT) || 8080, 2019])];
function listen(port, host) {   // "::" obsługuje IPv4 i IPv6; gdzie IPv6 nie ma, wracamy do 0.0.0.0
  http.createServer(handler).listen(port, host, () => console.log("Słucham na porcie " + port))
    .on("error", e => { if (host === "::" && e.code === "EAFNOSUPPORT") listen(port, "0.0.0.0"); else console.error("port " + port, e.message); });
}
for (const port of ports) listen(port, "::");
initDb();
