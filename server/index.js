import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import session from "express-session";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";

const app = express();
const port = Number(process.env.PORT || 3001);
const isProduction = process.env.NODE_ENV === "production";
if (isProduction && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be set in production.");
}
const root = path.dirname(fileURLToPath(import.meta.url));
const database = new Database(process.env.DATABASE_PATH || path.join(root, "passwords.db"));
database.pragma("journal_mode = WAL");
database.pragma("foreign_keys = ON");
database.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS security_preferences (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    length INTEGER NOT NULL DEFAULT 20,
    uppercase INTEGER NOT NULL DEFAULT 1,
    lowercase INTEGER NOT NULL DEFAULT 1,
    numbers INTEGER NOT NULL DEFAULT 1,
    symbols INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT NOT NULL,
    expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
`);

class SQLiteSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.getStatement = db.prepare("SELECT sess, expires FROM sessions WHERE sid = ?");
    this.setStatement = db.prepare(`
      INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires
    `);
    this.deleteStatement = db.prepare("DELETE FROM sessions WHERE sid = ?");
    this.touchStatement = db.prepare("UPDATE sessions SET expires = ? WHERE sid = ?");
    this.db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  }

  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid);
      if (!row || row.expires <= Date.now()) {
        this.deleteStatement.run(sid);
        return callback(null, null);
      }
      callback(null, JSON.parse(row.sess));
    } catch (error) {
      callback(error);
    }
  }

  set(sid, sess, callback = () => {}) {
    try {
      const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 86400000;
      this.setStatement.run(sid, JSON.stringify(sess), expires);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.deleteStatement.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, sess, callback = () => {}) {
    try {
      const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 86400000;
      this.touchStatement.run(expires, sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }
}

app.disable("x-powered-by");
if (isProduction) app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));
app.use(
  session({
    name: "keywise.sid",
    secret: process.env.SESSION_SECRET || (!isProduction ? "development-only-change-this-session-secret" : crypto.randomBytes(48).toString("hex")),
    store: new SQLiteSessionStore(database),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000,
    },
  }),
);

const characterSets = {
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  numbers: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/|~",
};
const commonPasswords = new Set([
  "password", "password1", "123456", "12345678", "123456789", "qwerty", "qwerty123",
  "letmein", "welcome", "admin", "iloveyou", "abc123", "111111", "monkey", "dragon",
]);

function analyzePassword(password) {
  const checks = {
    length: password.length >= 12,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    numbers: /\d/.test(password),
    symbols: /[^A-Za-z0-9]/.test(password),
  };
  const suggestions = [];
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (password.length >= 16) score += 1;
  score += Number(checks.uppercase) + Number(checks.lowercase) + Number(checks.numbers) + Number(checks.symbols);

  const normalized = password.toLowerCase();
  const compact = normalized.replace(/[^a-z0-9]/g, "");
  const weak =
    commonPasswords.has(normalized) ||
    commonPasswords.has(compact) ||
    /^(?:password|qwerty|letmein|welcome|admin|iloveyou|monkey|dragon)\d{0,4}$/.test(compact);
  const sequence = /(?:abcdefghijklmnopqrstuvwxyz|0123456789|qwertyuiop|asdfghjkl|zxcvbnm)/i.test(password);
  const repeated = /(.)\1{2,}/.test(password);
  if (weak) score = 0;
  if (sequence) score -= 2;
  if (repeated) score -= 1;
  score = Math.max(0, Math.min(7, score));

  if (password.length < 12) suggestions.push("Use at least 12 characters — longer is stronger.");
  if (!checks.uppercase || !checks.lowercase || !checks.numbers || !checks.symbols) {
    suggestions.push("Mix uppercase and lowercase letters, numbers, and symbols.");
  }
  if (weak) suggestions.push("This is a commonly used password. Choose something unique.");
  if (sequence) suggestions.push("Avoid predictable keyboard or number sequences.");
  if (repeated) suggestions.push("Avoid repeating the same character several times.");
  if (password.length >= 12 && !weak && !sequence && !repeated && score >= 6) {
    suggestions.push("Great work — use this password for one account only.");
  }

  const label = score <= 1 ? "Very weak" : score <= 2 ? "Weak" : score <= 4 ? "Fair" : score <= 5 ? "Strong" : "Very strong";
  return { score, label, checks, suggestions };
}

function generatePassword(options) {
  const length = options.length;
  const enabled = Object.keys(characterSets).filter((key) => options[key] === true);
  if (!enabled.length) {
    const error = new Error("Choose at least one character type.");
    error.status = 400;
    throw error;
  }

  const pool = enabled.map((key) => characterSets[key]).join("");
  const chars = enabled.map((key) => characterSets[key][crypto.randomInt(characterSets[key].length)]);
  while (chars.length < length) chars.push(pool[crypto.randomInt(pool.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  if (!origin) return next();
  try {
    const originUrl = new URL(origin);
    const sameHost = originUrl.host === req.get("host");
    const localDevelopment = !isProduction &&
      ["localhost", "127.0.0.1"].includes(originUrl.hostname) &&
      ["localhost", "127.0.0.1"].includes(req.hostname);
    if (!sameHost && !localDevelopment) return res.status(403).json({ error: "Request origin not allowed." });
  } catch {
    return res.status(403).json({ error: "Request origin not allowed." });
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: "Please sign in to access saved settings." });
  next();
}

app.use("/api", requireSameOrigin);

app.post("/api/analyze", (req, res) => {
  const password = req.body?.password;
  if (typeof password !== "string" || password.length > 512) {
    return res.status(400).json({ error: "Provide a password of up to 512 characters." });
  }
  res.json(analyzePassword(password));
});

app.post("/api/generate", (req, res) => {
  const { length, uppercase, lowercase, numbers, symbols } = req.body || {};
  if (!Number.isInteger(length) || length < 8 || length > 64) {
    return res.status(400).json({ error: "Password length must be between 8 and 64 characters." });
  }
  try {
    res.set("Cache-Control", "no-store");
    res.json({ password: generatePassword({ length, uppercase, lowercase, numbers, symbols }) });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message });
  }
});

app.post("/api/auth/register", async (req, res, next) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = req.body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 128) {
    return res.status(400).json({ error: "Choose a password between 12 and 128 characters." });
  }

  try {
    const hash = await bcrypt.hash(password, 12);
    const createUser = database.transaction((address, passwordHash) => {
      const result = database.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(address, passwordHash);
      database.prepare("INSERT INTO security_preferences (user_id) VALUES (?)").run(result.lastInsertRowid);
      return Number(result.lastInsertRowid);
    });
    const userId = createUser(email, hash);
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.userId = userId;
      res.status(201).json({ user: { email } });
    });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") return res.status(409).json({ error: "An account with this email already exists." });
    next(error);
  }
});

app.post("/api/auth/login", (req, res, next) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = req.body?.password;
  const user = database.prepare("SELECT id, email, password_hash FROM users WHERE email = ?").get(email);
  const dummyHash = "$2a$12$C6UzMDM.H6dfI/f/IKcEe.8r1VZlWxS0zYqPbAM3QJQ8Q.z4Rz2eK";
  bcrypt.compare(typeof password === "string" ? password : "", user?.password_hash || dummyHash, (error, valid) => {
    if (error) return next(error);
    if (!user || !valid) return res.status(401).json({ error: "Email or password is incorrect." });
    req.session.regenerate((sessionError) => {
      if (sessionError) return next(sessionError);
      req.session.userId = user.id;
      res.json({ user: { email: user.email } });
    });
  });
});

app.post("/api/auth/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("keywise.sid", { httpOnly: true, secure: isProduction, sameSite: "lax" });
    res.status(204).end();
  });
});

app.get("/api/auth/me", (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = database.prepare("SELECT email FROM users WHERE id = ?").get(req.session.userId);
  if (!user) {
    return req.session.destroy((error) => {
      if (error) return res.status(500).json({ error: "Unable to validate session." });
      res.json({ user: null });
    });
  }
  res.json({ user });
});

const preferenceFields = ["length", "uppercase", "lowercase", "numbers", "symbols"];
app.get("/api/preferences", requireAuth, (req, res) => {
  const preferences = database
    .prepare("SELECT length, uppercase, lowercase, numbers, symbols FROM security_preferences WHERE user_id = ?")
    .get(req.session.userId);
  res.json(Object.fromEntries(preferenceFields.map((key) => [key, key === "length" ? preferences[key] : Boolean(preferences[key])])));
});

app.put("/api/preferences", requireAuth, (req, res) => {
  const { length, uppercase, lowercase, numbers, symbols } = req.body || {};
  if (
    !Number.isInteger(length) || length < 8 || length > 64 ||
    [uppercase, lowercase, numbers, symbols].some((value) => typeof value !== "boolean") ||
    ![uppercase, lowercase, numbers, symbols].some(Boolean)
  ) {
    return res.status(400).json({ error: "Choose a length from 8 to 64 and at least one character type." });
  }
  database.prepare(`
    INSERT INTO security_preferences (user_id, length, uppercase, lowercase, numbers, symbols, updated_at)
    VALUES (@userId, @length, @uppercase, @lowercase, @numbers, @symbols, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET
      length = excluded.length, uppercase = excluded.uppercase,
      lowercase = excluded.lowercase, numbers = excluded.numbers,
      symbols = excluded.symbols, updated_at = CURRENT_TIMESTAMP
  `).run({ userId: req.session.userId, length, uppercase: +uppercase, lowercase: +lowercase, numbers: +numbers, symbols: +symbols });
  res.json({ saved: true });
});

if (isProduction) {
  const clientDist = path.resolve(root, "..", "dist");
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

app.use((error, _req, res, _next) => {
  console.error("Request failed:", error.message);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

app.listen(port, () => {
  console.log(`Keywise API listening on http://localhost:${port}`);
});
