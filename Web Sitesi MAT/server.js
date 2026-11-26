import { createServer } from "node:http";
import { createReadStream, mkdirSync, existsSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir, networkInterfaces } from "node:os";
import { randomBytes, randomUUID, createHash, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC_ROOT = resolve(ROOT, "public");
const DB_DIR = process.env.PORTAL_DATA_DIR || (process.platform === "win32"
  ? resolve(homedir(), "AppData", "Local", "TakimYonetimPortali")
  : resolve(homedir(), ".local", "share", "TakimYonetimPortali"));
const DB_PATH = resolve(DB_DIR, "portal.sqlite");
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const SESSION_DAYS = 7;
const INVITE_HOURS = 24;
const scrypt = promisify(scryptCallback);

mkdirSync(DB_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    username TEXT UNIQUE,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL CHECK (role IN ('admin','captain','member')),
    department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
    active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0,1)),
    invite_token_hash TEXT,
    invite_expires_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
    assignee_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    starts_on TEXT NOT NULL,
    due_on TEXT,
    status TEXT NOT NULL CHECK (status IN ('Bekliyor','Devam ediyor','Tamamlandı')),
    created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
    publish_on TEXT NOT NULL,
    created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    starts_on TEXT NOT NULL,
    ends_on TEXT NOT NULL,
    starts_at TEXT,
    department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
    created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    CHECK (ends_on >= starts_on)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS profiles_department_idx ON profiles(department_id);
  CREATE INDEX IF NOT EXISTS tasks_department_idx ON tasks(department_id);
  CREATE INDEX IF NOT EXISTS tasks_assignee_idx ON tasks(assignee_id);
  CREATE INDEX IF NOT EXISTS tasks_due_idx ON tasks(due_on);
  CREATE INDEX IF NOT EXISTS announcements_dept_date_idx ON announcements(department_id,publish_on);
  CREATE INDEX IF NOT EXISTS events_dept_start_idx ON events(department_id,starts_on);
`);

const taskColumns = db.prepare("PRAGMA table_info(tasks)").all().map(column => column.name);
if (!taskColumns.includes("description")) db.exec("ALTER TABLE tasks ADD COLUMN description TEXT NOT NULL DEFAULT ''");

const timestamp = () => new Date().toISOString();
const hashToken = token => createHash("sha256").update(token).digest("hex");
const departments = db.prepare("INSERT OR IGNORE INTO departments (id,name,created_at) VALUES (?,?,?)");
for (const name of ["Yazılım", "Mekanik", "PR"]) departments.run(randomUUID(), name, timestamp());

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function sendJson(res, status, payload, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers
  });
  res.end(JSON.stringify(payload));
}

function setSessionCookie(res, token) {
  res.setHeader("Set-Cookie", `portal_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}`);
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", "portal_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
}

function cookieValue(req, name) {
  const pair = (req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : null;
}

function readJson(req) {
  return new Promise((resolveBody, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 65536) { reject(new HttpError(413, "İstek çok büyük.")); req.destroy(); }
    });
    req.on("end", () => {
      if (!body) return resolveBody({});
      try { resolveBody(JSON.parse(body)); }
      catch { reject(new HttpError(400, "İstek içeriği okunamadı.")); }
    });
    req.on("error", reject);
  });
}

function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let parsed;
  try { parsed = new URL(origin); } catch { throw new HttpError(403, "İstek kaynağı kabul edilmedi."); }
  if (parsed.host !== req.headers.host) throw new HttpError(403, "İstek kaynağı kabul edilmedi.");
}

function isLoopback(address = "") {
  return address === "::1" || address === "127.0.0.1" || address.startsWith("::ffff:127.");
}

function publicProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    username: row.username,
    role: row.role,
    department_id: row.department_id,
    created_at: row.created_at,
    invite_pending: !Boolean(row.active)
  };
}

function currentUser(req) {
  const token = cookieValue(req, "portal_session");
  if (!token) return null;
  const row = db.prepare(`
    SELECT p.id,p.email,p.full_name,p.username,p.role,p.department_id,p.active
    FROM sessions s JOIN profiles p ON p.id=s.profile_id
    WHERE s.token_hash=? AND s.expires_at>? AND p.active=1
  `).get(hashToken(token), timestamp());
  return row ? { id: row.id, email: row.email, full_name: row.full_name, username: row.username, role: row.role, department_id: row.department_id } : null;
}

function requireUser(req) {
  const user = currentUser(req);
  if (!user) throw new HttpError(401, "Oturum bulunamadı. Yeniden giriş yap.");
  return user;
}

function requireAdmin(user) {
  if (user.role !== "admin") throw new HttpError(403, "Bu işlem için ana kaptan yetkisi gerekir.");
}

async function passwordHash(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$32768$${salt.toString("hex")}$${Buffer.from(derived).toString("hex")}`;
}

async function passwordMatches(password, saved) {
  if (!saved) return false;
  const [kind, n, saltHex, hashHex] = saved.split("$");
  if (kind !== "scrypt" || !saltHex || !hashHex) return false;
  const derived = Buffer.from(await scrypt(password, Buffer.from(saltHex, "hex"), hashHex.length / 2, {
    N: Number(n), r: 8, p: 1, maxmem: 64 * 1024 * 1024
  }));
  const expected = Buffer.from(hashHex, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

function createSession(profileId, res) {
  db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(timestamp());
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  db.prepare("INSERT INTO sessions (token_hash,profile_id,expires_at,created_at) VALUES (?,?,?,?)")
    .run(hashToken(token), profileId, expires, timestamp());
  setSessionCookie(res, token);
}

function friendlyDatabaseError(error) {
  const text = String(error?.message || "");
  if (text.includes("departments.name")) return "Bu departman adı zaten var.";
  if (text.includes("profiles.username")) return "Bu kullanıcı adı zaten kullanılıyor.";
  if (text.includes("profiles.email")) return "Bu e-posta ile zaten hesap veya davet var.";
  if (text.includes("FOREIGN KEY constraint failed")) return "Bu kayıt başka bilgilerde kullanıldığı için işlem yapılamadı.";
  if (text.includes("CHECK constraint failed")) return "Girilen bilgiler kurallara uymuyor.";
  return "İşlem tamamlanamadı. Bilgileri kontrol edip tekrar dene.";
}

const TABLE_COLUMNS = {
  departments: ["id", "name", "created_at"],
  profiles: ["id", "full_name", "username", "role", "department_id", "created_at", "invite_pending"],
  tasks: ["id", "title", "description", "department_id", "assignee_id", "starts_on", "due_on", "status", "created_by", "created_at"],
  announcements: ["id", "title", "body", "department_id", "publish_on", "created_by", "created_at"],
  events: ["id", "title", "description", "location", "starts_on", "ends_on", "starts_at", "department_id", "created_by", "created_at"]
};
const TABLES = new Set(Object.keys(TABLE_COLUMNS));

function selectedColumns(table, requested) {
  const all = TABLE_COLUMNS[table];
  if (!requested || requested === "*") return all;
  const cols = requested.split(",").map(x => x.trim()).filter(Boolean);
  if (!cols.length || cols.some(x => !all.includes(x))) throw new HttpError(400, "İstenen alan adı geçersiz.");
  return [...new Set(cols)];
}

function queryVisibleRows(table, user, search) {
  const cols = selectedColumns(table, search.get("select"));
  const selectedSql = table === "profiles"
    ? [...new Set([...cols.filter(c => c !== "invite_pending"), "active"])].map(c => `"${c}"`).join(",")
    : cols.map(c => `"${c}"`).join(",");
  const where = [];
  const args = [];
  if (table === "profiles" && user.role !== "admin") {
    where.push("active=1");
  }
  if (["tasks"].includes(table) && user.role !== "admin") { where.push("department_id=?"); args.push(user.department_id); }
  if (["announcements", "events"].includes(table) && user.role !== "admin") {
    where.push("(department_id IS NULL OR department_id=?)"); args.push(user.department_id);
  }
  let filters = {};
  try { filters = JSON.parse(search.get("eq") || "{}"); }
  catch { throw new HttpError(400, "Arama filtresi geçersiz."); }
  if (!filters || typeof filters !== "object" || Array.isArray(filters)) throw new HttpError(400, "Arama filtresi geçersiz.");
  for (const [column, value] of Object.entries(filters)) {
    if (!TABLE_COLUMNS[table].includes(column) || (table === "profiles" && column === "invite_pending")) throw new HttpError(400, "Arama alanı geçersiz.");
    where.push(`"${column}"=?`); args.push(value);
  }
  const order = search.get("order");
  let orderSql = "";
  if (order) {
    const [column, direction] = order.split(":");
    if (!TABLE_COLUMNS[table].includes(column)) throw new HttpError(400, "Sıralama alanı geçersiz.");
    orderSql = ` ORDER BY "${column}" ${direction === "desc" ? "DESC" : "ASC"}`;
  }
  const whereSql = where.length ? " WHERE " + where.join(" AND ") : "";
  const rows = db.prepare(`SELECT ${selectedSql} FROM "${table}"${whereSql}${orderSql}`).all(...args);
  return rows.map(row => {
    const out = { ...row };
    if (table === "profiles") { out.invite_pending = !Boolean(out.active); delete out.active; }
    return out;
  });
}

function assertDepartment(id) {
  if (!id || !db.prepare("SELECT 1 FROM departments WHERE id=?").get(id)) throw new HttpError(400, "Departman bulunamadı.");
}

function ensureCaptainDepartment(user, departmentId) {
  if (user.role === "captain" && departmentId !== user.department_id) throw new HttpError(403, "Yalnızca kendi departmanında işlem yapabilirsin.");
}

function filteredTarget(table, search, user) {
  let filters = {};
  try { filters = JSON.parse(search.get("eq") || "{}"); } catch { throw new HttpError(400, "Arama filtresi geçersiz."); }
  const id = filters.id;
  if (!id) throw new HttpError(400, "Kayıt kimliği eksik.");
  const row = db.prepare(`SELECT * FROM "${table}" WHERE id=?`).get(id);
  if (!row) return null;
  if (table === "tasks" && user.role !== "admin" && row.department_id !== user.department_id) throw new HttpError(403, "Bu göreve erişim iznin yok.");
  if (["announcements", "events"].includes(table) && user.role !== "admin" && row.department_id !== null && row.department_id !== user.department_id) throw new HttpError(403, "Bu içeriğe erişim iznin yok.");
  return row;
}

function insertData(table, body, user) {
  if (table === "departments") {
    requireAdmin(user);
    const name = String(body.name || "").trim();
    if (!name) throw new HttpError(400, "Departman adı gerekli.");
    db.prepare("INSERT INTO departments (id,name,created_at) VALUES (?,?,?)").run(randomUUID(), name, timestamp());
    return;
  }
  if (table === "profiles") throw new HttpError(403, "Hesaplar yalnızca yönetici davetiyle eklenebilir.");
  if (table === "tasks") {
    if (!(["admin", "captain"].includes(user.role))) throw new HttpError(403, "Görev ekleme iznin yok.");
    assertDepartment(body.department_id); ensureCaptainDepartment(user, body.department_id);
    const title = String(body.title || "").trim();
    if (!title) throw new HttpError(400, "Görev adı gerekli.");
    const assignee = body.assignee_id || null;
    if (assignee) {
      const person = db.prepare("SELECT role,department_id FROM profiles WHERE id=? AND active=1").get(assignee);
      if (!person || !["member", "captain"].includes(person.role) || person.department_id !== body.department_id) throw new HttpError(400, "Sorumlu kişi bu departmanda bulunamadı.");
    }
    const starts = String(body.starts_on || new Date().toISOString().slice(0, 10));
    const due = body.due_on || null;
    const status = ["Bekliyor", "Devam ediyor", "Tamamlandı"].includes(body.status) ? body.status : "Bekliyor";
    db.prepare("INSERT INTO tasks (id,title,description,department_id,assignee_id,starts_on,due_on,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(randomUUID(), title, String(body.description || ""), body.department_id, assignee, starts, due, status, user.id, timestamp());
    return;
  }
  if (["announcements", "events"].includes(table)) {
    if (!(["admin", "captain"].includes(user.role))) throw new HttpError(403, "İçerik ekleme iznin yok.");
    const dep = body.department_id || null;
    if (dep) assertDepartment(dep);
    if (user.role === "captain" && (!dep || dep !== user.department_id)) throw new HttpError(403, "Yan kaptan yalnızca kendi departmanına içerik ekleyebilir.");
    const title = String(body.title || "").trim();
    if (!title) throw new HttpError(400, "Başlık gerekli.");
    if (table === "announcements") {
      db.prepare("INSERT INTO announcements (id,title,body,department_id,publish_on,created_by,created_at) VALUES (?,?,?,?,?,?,?)")
        .run(randomUUID(), title, String(body.body || ""), dep, String(body.publish_on || new Date().toISOString().slice(0, 10)), user.id, timestamp());
    } else {
      const starts = String(body.starts_on || ""), ends = String(body.ends_on || "");
      if (!starts || !ends || ends < starts) throw new HttpError(400, "Etkinlik tarihlerini kontrol et.");
      db.prepare("INSERT INTO events (id,title,description,location,starts_on,ends_on,starts_at,department_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run(randomUUID(), title, String(body.description || ""), String(body.location || ""), starts, ends, body.starts_at || null, dep, user.id, timestamp());
    }
    return;
  }
  throw new HttpError(404, "Bu bölüm bulunamadı.");
}

function updateData(table, body, search, user) {
  const row = filteredTarget(table, search, user);
  if (!row) return;
  if (table === "profiles") throw new HttpError(403, "Hesaplar yönetici bölümünden düzenlenir.");
  if (table === "departments") {
    requireAdmin(user);
    const name = String(body.name || "").trim();
    if (!name) throw new HttpError(400, "Departman adı gerekli.");
    db.prepare("UPDATE departments SET name=? WHERE id=?").run(name, row.id); return;
  }
  if (table === "tasks") {
    if (body.claim === true) {
      if (!["member", "captain"].includes(user.role) || Object.keys(body).some(key => key !== "claim")) throw new HttpError(403, "Bu görevi üstlenme iznin yok.");
      if (row.assignee_id || row.status === "Tamamlandı") throw new HttpError(409, "Bu görev artık üstlenilemiyor.");
      const claimed = db.prepare("UPDATE tasks SET assignee_id=? WHERE id=? AND assignee_id IS NULL AND status<>?").run(user.id, row.id, "Tamamlandı");
      if (!claimed.changes) throw new HttpError(409, "Bu görev başka biri tarafından üstlenildi.");
      return;
    }
    if (["member", "captain"].includes(user.role)) {
      if (row.assignee_id !== user.id || Object.keys(body).some(key => key !== "status") || !["Bekliyor", "Devam ediyor", "Tamamlandı"].includes(body.status)) throw new HttpError(403, "Yalnızca kendi görevinin durumunu değiştirebilirsin.");
      db.prepare("UPDATE tasks SET status=? WHERE id=?").run(body.status, row.id); return;
    }
    requireAdmin(user);
    const payload = { ...row, ...body };
    assertDepartment(payload.department_id);
    if (payload.assignee_id) {
      const assignee = db.prepare("SELECT department_id,role,active FROM profiles WHERE id=?").get(payload.assignee_id);
      if (!assignee || !assignee.active || assignee.department_id !== payload.department_id || !["member", "captain"].includes(assignee.role)) throw new HttpError(400, "Sorumlu kişi bu departmanda bulunamadı.");
    }
    const status = ["Bekliyor", "Devam ediyor", "Tamamlandı"].includes(payload.status) ? payload.status : row.status;
    db.prepare("UPDATE tasks SET title=?,description=?,department_id=?,assignee_id=?,starts_on=?,due_on=?,status=? WHERE id=?")
      .run(String(payload.title).trim(), String(payload.description || ""), payload.department_id, payload.assignee_id || null, payload.starts_on, payload.due_on || null, status, row.id); return;
  }
  if (["announcements", "events"].includes(table)) {
    if (!(user.role === "admin" || (user.role === "captain" && row.department_id === user.department_id))) throw new HttpError(403, "Bu içeriği düzenleme iznin yok.");
    const dep = Object.hasOwn(body, "department_id") ? body.department_id || null : row.department_id;
    if (dep) assertDepartment(dep);
    if (user.role === "captain" && dep !== user.department_id) throw new HttpError(403, "İçeriği başka departmana taşıyamazsın.");
    const title = Object.hasOwn(body, "title") ? String(body.title).trim() : row.title;
    if (!title) throw new HttpError(400, "Başlık gerekli.");
    if (table === "announcements") {
      db.prepare("UPDATE announcements SET title=?,body=?,department_id=?,publish_on=? WHERE id=?")
        .run(title, Object.hasOwn(body, "body") ? String(body.body) : row.body, dep, body.publish_on || row.publish_on, row.id);
    } else {
      const starts = body.starts_on || row.starts_on, ends = body.ends_on || row.ends_on;
      if (ends < starts) throw new HttpError(400, "Bitiş tarihi başlangıçtan önce olamaz.");
      db.prepare("UPDATE events SET title=?,description=?,location=?,starts_on=?,ends_on=?,starts_at=?,department_id=? WHERE id=?")
        .run(title, body.description ?? row.description, body.location ?? row.location, starts, ends, body.starts_at || null, dep, row.id);
    }
  }
}

function deleteData(table, search, user) {
  const row = filteredTarget(table, search, user);
  if (!row) return;
  if (table === "profiles") throw new HttpError(403, "Hesaplar yönetici bölümünden silinir.");
  if (table === "departments") requireAdmin(user);
  else if (table === "tasks") requireAdmin(user);
  else if (["announcements", "events"].includes(table)) {
    if (!(user.role === "admin" || (user.role === "captain" && row.department_id === user.department_id))) throw new HttpError(403, "Bu içeriği silme iznin yok.");
  }
  db.prepare(`DELETE FROM "${table}" WHERE id=?`).run(row.id);
}

function validateMemberInput(body) {
  const fullName = String(body.full_name || "").trim();
  const username = body.username == null || String(body.username).trim() === "" ? null : String(body.username).trim();
  const role = body.role;
  const departmentId = String(body.department_id || "");
  if (!fullName) throw new HttpError(400, "Ad soyad gerekli.");
  if (username && username.length > 40) throw new HttpError(400, "Kullanıcı adı en fazla 40 karakter olabilir.");
  if (!["member", "captain"].includes(role)) throw new HttpError(400, "Rol seçimi geçersiz.");
  assertDepartment(departmentId);
  return { fullName, username, role, departmentId };
}

function invitationUrl(req, token) {
  const origin = req.headers.origin ? new URL(req.headers.origin).origin : `http://${req.headers.host || `localhost:${PORT}`}`;
  return `${origin}/public/pages/set-password.html?token=${encodeURIComponent(token)}`;
}

function createInvite(req, body) {
  const { fullName, username, role, departmentId } = validateMemberInput(body);
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Geçerli bir e-posta adresi yaz.");
  if (db.prepare("SELECT 1 FROM profiles WHERE email=? COLLATE NOCASE").get(email)) throw new HttpError(409, "Bu e-posta ile zaten hesap veya davet var.");
  const token = randomBytes(32).toString("base64url");
  const expiry = new Date(Date.now() + INVITE_HOURS * 3600000).toISOString();
  db.prepare(`INSERT INTO profiles (id,full_name,username,email,password_hash,role,department_id,active,invite_token_hash,invite_expires_at,created_at)
    VALUES (?,?,?,?,NULL,?,?,0,?,?,?)`)
    .run(randomUUID(), fullName, username, email, role, departmentId, hashToken(token), expiry, timestamp());
  return { invite_url: invitationUrl(req, token), expires_in_hours: INVITE_HOURS };
}

function renewInvite(req, id) {
  const row = db.prepare("SELECT id,active FROM profiles WHERE id=?").get(id);
  if (!row) throw new HttpError(404, "Kullanıcı bulunamadı.");
  if (row.active) throw new HttpError(409, "Bu hesap daveti zaten tamamlamış.");
  const token = randomBytes(32).toString("base64url");
  const expiry = new Date(Date.now() + INVITE_HOURS * 3600000).toISOString();
  db.prepare("UPDATE profiles SET invite_token_hash=?,invite_expires_at=? WHERE id=?").run(hashToken(token), expiry, id);
  return { invite_url: invitationUrl(req, token), expires_in_hours: INVITE_HOURS };
}

function memberAction(req, body, user) {
  requireAdmin(user);
  if (body.action === "invite") return createInvite(req, body);
  if (body.action === "resend") return renewInvite(req, String(body.id || ""));
  if (body.action === "update") {
    const p = db.prepare("SELECT role FROM profiles WHERE id=?").get(body.id);
    if (!p || p.role === "admin") throw new HttpError(404, "Düzenlenecek üye bulunamadı.");
    const input = validateMemberInput(body);
    db.prepare("UPDATE profiles SET full_name=?,username=?,role=?,department_id=? WHERE id=?")
      .run(input.fullName, input.username, input.role, input.departmentId, body.id);
    return { updated: true };
  }
  if (body.action === "delete") {
    const p = db.prepare("SELECT role FROM profiles WHERE id=?").get(body.id);
    if (!p || p.role === "admin") throw new HttpError(404, "Silinecek üye bulunamadı.");
    db.prepare("DELETE FROM profiles WHERE id=?").run(body.id);
    return { deleted: true };
  }
  throw new HttpError(400, "İşlem türü geçersiz.");
}

const loginFailures = new Map();
function checkLoginLimit(key) {
  const now = Date.now();
  const recent = (loginFailures.get(key) || []).filter(t => now - t < 15 * 60 * 1000);
  loginFailures.set(key, recent);
  if (recent.length >= 10) throw new HttpError(429, "Çok fazla deneme yapıldı. 15 dakika sonra tekrar dene.");
}

async function api(req, res, url) {
  const path = url.pathname;
  if (req.method !== "GET") assertSameOrigin(req);

  if (path === "/api/setup/status" && req.method === "GET") {
    return sendJson(res, 200, { needed: !db.prepare("SELECT 1 FROM profiles LIMIT 1").get() });
  }
  if (path === "/api/setup" && req.method === "POST") {
    if (!isLoopback(req.socket.remoteAddress)) throw new HttpError(403, "İlk kurulum yalnızca sunucu bilgisayarından yapılabilir.");
    if (db.prepare("SELECT 1 FROM profiles LIMIT 1").get()) throw new HttpError(409, "İlk yönetici hesabı zaten oluşturulmuş.");
    const body = await readJson(req);
    const fullName = String(body.full_name || "").trim();
    const username = String(body.username || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!fullName || !username || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Ad, kullanıcı adı ve geçerli e-posta gerekli.");
    if (password.length < 10) throw new HttpError(400, "Şifre en az 10 karakter olmalı.");
    const id = randomUUID();
    const hashed = await passwordHash(password);
    db.prepare("INSERT INTO profiles (id,full_name,username,email,password_hash,role,department_id,active,created_at) VALUES (?,?,?,?,?,'admin',NULL,1,?)")
      .run(id, fullName, username, email, hashed, timestamp());
    createSession(id, res);
    return sendJson(res, 201, { user: { id, email } });
  }
  if (path === "/api/auth/session" && req.method === "GET") {
    const user = currentUser(req);
    return sendJson(res, 200, { session: user ? { user: { id: user.id, email: user.email } } : null });
  }
  if (path === "/api/auth/login" && req.method === "POST") {
    const body = await readJson(req);
    const email = String(body.email || "").trim().toLowerCase();
    const key = `${req.socket.remoteAddress || "unknown"}:${email}`;
    checkLoginLimit(key);
    const profile = db.prepare("SELECT id,email,password_hash,active FROM profiles WHERE email=? COLLATE NOCASE").get(email);
    const valid = await passwordMatches(String(body.password || ""), profile?.password_hash);
    if (!profile || !valid || !profile.active) {
      const values = loginFailures.get(key) || []; values.push(Date.now()); loginFailures.set(key, values);
      throw new HttpError(401, "E-posta veya şifre hatalı.");
    }
    loginFailures.delete(key);
    createSession(profile.id, res);
    return sendJson(res, 200, { user: { id: profile.id, email: profile.email } });
  }
  if (path === "/api/auth/logout" && req.method === "POST") {
    const token = cookieValue(req, "portal_session");
    if (token) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(hashToken(token));
    clearSessionCookie(res);
    return sendJson(res, 200, { signed_out: true });
  }
  if (path === "/api/invitations/validate" && req.method === "GET") {
    const token = url.searchParams.get("token") || "";
    const invite = token && db.prepare("SELECT 1 FROM profiles WHERE invite_token_hash=? AND active=0 AND invite_expires_at>? ").get(hashToken(token), timestamp());
    return sendJson(res, 200, { valid: Boolean(invite) });
  }
  if (path === "/api/invitations/accept" && req.method === "POST") {
    const body = await readJson(req);
    const token = String(body.token || "");
    const password = String(body.password || "");
    if (password.length < 10) throw new HttpError(400, "Şifre en az 10 karakter olmalı.");
    const invite = token && db.prepare("SELECT id,email FROM profiles WHERE invite_token_hash=? AND active=0 AND invite_expires_at>? ").get(hashToken(token), timestamp());
    if (!invite) throw new HttpError(400, "Davet bağlantısı geçersiz veya süresi dolmuş.");
    const hashed = await passwordHash(password);
    db.prepare("UPDATE profiles SET password_hash=?,active=1,invite_token_hash=NULL,invite_expires_at=NULL WHERE id=?")
      .run(hashed, invite.id);
    createSession(invite.id, res);
    return sendJson(res, 200, { user: { id: invite.id, email: invite.email } });
  }
  if (path === "/api/manage-members" && req.method === "POST") {
    const user = requireUser(req);
    const body = await readJson(req);
    return sendJson(res, 200, memberAction(req, body, user));
  }
  if (path.startsWith("/api/data/")) {
    const user = requireUser(req);
    const table = decodeURIComponent(path.slice("/api/data/".length));
    if (!TABLES.has(table)) throw new HttpError(404, "Bölüm bulunamadı.");
    if (req.method === "GET") return sendJson(res, 200, queryVisibleRows(table, user, url.searchParams));
    if (req.method === "POST") { insertData(table, await readJson(req), user); return sendJson(res, 201, { saved: true }); }
    if (req.method === "PATCH") { updateData(table, await readJson(req), url.searchParams, user); return sendJson(res, 200, { saved: true }); }
    if (req.method === "DELETE") { deleteData(table, url.searchParams, user); return sendJson(res, 200, { deleted: true }); }
    throw new HttpError(405, "Bu işlem desteklenmiyor.");
  }
  throw new HttpError(404, "API adresi bulunamadı.");
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon"
};

function serveStatic(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { throw new HttpError(400, "Sayfa adresi geçersiz."); }
  if (pathname === "/") pathname = "/index.html";
  let file;
  if (pathname === "/index.html") file = resolve(ROOT, "index.html");
  else if (pathname.startsWith("/public/")) file = resolve(PUBLIC_ROOT, pathname.slice("/public/".length));
  else throw new HttpError(404, "Sayfa bulunamadı.");
  if (!file.startsWith(PUBLIC_ROOT + sep) && file !== resolve(ROOT, "index.html")) throw new HttpError(404, "Sayfa bulunamadı.");
  if (!existsSync(file)) throw new HttpError(404, "Sayfa bulunamadı.");
  res.writeHead(200, {
    "Content-Type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  });
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || `localhost:${PORT}`}`);
  try {
    if (url.pathname.startsWith("/api/")) await api(req, res, url);
    else serveStatic(req, res, url);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 400;
    const message = error instanceof HttpError ? error.message : friendlyDatabaseError(error);
    if (!res.headersSent) sendJson(res, status, { error: message });
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Takım Portalı hazır: http://localhost:${PORT}`);
  const addresses = Object.values(networkInterfaces()).flat().filter(address => address && address.family === "IPv4" && !address.internal && !address.address.startsWith("169.254."));
  for (const address of addresses) console.log(`Aynı ağdaki cihazlar için: http://${address.address}:${PORT}`);
  console.log(`Veritabanı: ${DB_PATH}`);
  console.log("Diğer bilgisayarlar aynı ağdaysa sunucu bilgisayarının yerel IP adresini ve bu portu kullanabilir.");
  console.log("İnternete açmayın ve modemden port yönlendirme yapmayın.");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => { db.close(); process.exit(0); });
}
