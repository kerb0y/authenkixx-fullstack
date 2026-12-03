/*
Persistent storage for the Authenkixx prototype backend (by kerb0y).

Backend selection, in order:
  1. PostgreSQL when DATABASE_URL is set (package `pg`). Used on
     Railway, where the service gets DATABASE_URL from the managed
     Postgres service. Requires the `pg` package; if it cannot be
     loaded, startup logs a clear warning and falls back to SQLite.
  2. SQLite file (Node 24 built-in `node:sqlite`, no extra package).
     Default file is backend/data/inventory.db, or SQLITE_PATH when
     set. Used for local development.
  3. The legacy JSON files (backend/data/inventory.json and
     ai_history.json) only when SQLite is unavailable. A clear
     warning is logged in that case.

Public API (same names and return shapes as the original JSON
storage, so server.js only had to add `await`):
  - loadInventory()   -> { products: [...], movements: [...] }
  - saveInventory({ products, movements })
  - loadAiHistory()   -> [ { message, intent, route, answer, created_at } ]
  - appendAiHistory(entry) -> entry
  - getStorageBackend() -> "postgres" | "sqlite" | "json"

Tables are created with CREATE TABLE IF NOT EXISTS at startup
(migration in code, no separate migration files). Seeding is
idempotent: when the products table is empty, the same 120 dummy
Nike products (and their opening stock movements) are loaded from
backend/data/inventory.json, the seed file that stays in the repo.
All data is dummy and every product row carries data_label "dummy".
No real UMKM data is stored here.
*/
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const INVENTORY_FILE = path.join(DATA_DIR, "inventory.json");
const HISTORY_FILE = path.join(DATA_DIR, "ai_history.json");

function sqlitePath() {
  return process.env.SQLITE_PATH || path.join(DATA_DIR, "inventory.db");
}

let backend = null;
let sqliteDb = null;
let pgPool = null;
let initPromise = null;
let warned = false;

function warnOnce(message) {
  if (!warned) {
    warned = true;
    console.warn(`[storage] WARNING: ${message}`);
  }
}

function detectBackend() {
  if (backend) return backend;
  if (process.env.DATABASE_URL) {
    try {
      require.resolve("pg");
      backend = "postgres";
      return backend;
    } catch {
      warnOnce(
        "DATABASE_URL is set but the 'pg' package is not installed; " +
          "falling back to SQLite. Run `npm install` in backend/ to fix this."
      );
    }
  }
  try {
    require("node:sqlite");
    backend = "sqlite";
  } catch {
    warnOnce(
      "node:sqlite is not available in this Node version; falling back " +
        "to the legacy JSON files. Upgrade to Node 22.5+ for SQLite."
    );
    backend = "json";
  }
  return backend;
}

function getStorageBackend() {
  return detectBackend();
}

// --- Shared helpers -------------------------------------------------

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function parseChannels(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function productFromRow(row) {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    stock: row.stock,
    availability: row.availability,
    channels: parseChannels(row.channels),
    data_label: row.data_label || "dummy",
  };
}

function movementFromRow(row) {
  return {
    id: row.id,
    product_id: row.product_id,
    type: row.type,
    quantity: row.quantity,
    note: row.note || "",
    created_at: row.created_at,
  };
}

function historyFromRow(row) {
  return {
    message: row.message,
    intent: row.intent,
    route: row.route,
    answer: row.answer,
    created_at: row.created_at,
  };
}

function seedData() {
  const seed = readJson(INVENTORY_FILE, { products: [], movements: [] });
  return {
    products: Array.isArray(seed.products) ? seed.products : [],
    movements: Array.isArray(seed.movements) ? seed.movements : [],
  };
}

function seedHistory() {
  const history = readJson(HISTORY_FILE, []);
  return Array.isArray(history) ? history : [];
}

// --- SQLite (node:sqlite, synchronous driver wrapped in promises) ---

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  stock INTEGER NOT NULL,
  availability TEXT NOT NULL,
  channels TEXT NOT NULL DEFAULT '[]',
  data_label TEXT NOT NULL DEFAULT 'dummy'
);
CREATE TABLE IF NOT EXISTS movements (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  type TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message TEXT NOT NULL,
  intent TEXT,
  route TEXT,
  answer TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);`;

function initSqlite() {
  const { DatabaseSync } = require("node:sqlite");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  sqliteDb = new DatabaseSync(sqlitePath());
  sqliteDb.exec(SQLITE_SCHEMA);
  const count = sqliteDb.prepare("SELECT COUNT(*) AS n FROM products").get().n;
  if (count === 0) {
    const seed = seedData();
    const insertProduct = sqliteDb.prepare(
      "INSERT OR IGNORE INTO products (id, name, price, stock, availability, channels, data_label) VALUES (?, ?, ?, ?, ?, ?, ?)"
    );
    const insertMovement = sqliteDb.prepare(
      "INSERT OR IGNORE INTO movements (id, product_id, type, quantity, note, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    );
    sqliteDb.exec("BEGIN");
    try {
      for (const p of seed.products) {
        insertProduct.run(
          p.id, p.name, p.price, p.stock, p.availability,
          JSON.stringify(p.channels || []), p.data_label || "dummy"
        );
      }
      for (const m of seed.movements) {
        insertMovement.run(m.id, m.product_id, m.type, m.quantity, m.note || "", m.created_at);
      }
      const historyCount = sqliteDb.prepare("SELECT COUNT(*) AS n FROM ai_history").get().n;
      if (historyCount === 0) {
        const insertHistory = sqliteDb.prepare(
          "INSERT INTO ai_history (message, intent, route, answer, created_at) VALUES (?, ?, ?, ?, ?)"
        );
        for (const h of seedHistory()) {
          insertHistory.run(h.message, h.intent ?? null, h.route ?? null, h.answer || "", h.created_at);
        }
      }
      sqliteDb.exec("COMMIT");
    } catch (err) {
      sqliteDb.exec("ROLLBACK");
      throw err;
    }
    console.log(
      `[storage] SQLite seeded from inventory.json: ${seed.products.length} dummy products, ${seed.movements.length} movements.`
    );
  }
}

async function sqliteLoadInventory() {
  await ensureInit();
  return {
    products: sqliteDb.prepare("SELECT * FROM products ORDER BY id").all().map(productFromRow),
    movements: sqliteDb.prepare("SELECT * FROM movements ORDER BY created_at, id").all().map(movementFromRow),
  };
}

async function sqliteSaveInventory(data) {
  await ensureInit();
  const insertProduct = sqliteDb.prepare(
    "INSERT INTO products (id, name, price, stock, availability, channels, data_label) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  const insertMovement = sqliteDb.prepare(
    "INSERT INTO movements (id, product_id, type, quantity, note, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  sqliteDb.exec("BEGIN");
  try {
    sqliteDb.exec("DELETE FROM movements");
    sqliteDb.exec("DELETE FROM products");
    for (const p of data.products || []) {
      insertProduct.run(
        p.id, p.name, p.price, p.stock, p.availability,
        JSON.stringify(p.channels || []), p.data_label || "dummy"
      );
    }
    for (const m of data.movements || []) {
      insertMovement.run(m.id, m.product_id, m.type, m.quantity, m.note || "", m.created_at);
    }
    sqliteDb.exec("COMMIT");
  } catch (err) {
    sqliteDb.exec("ROLLBACK");
    throw err;
  }
}

async function sqliteLoadAiHistory() {
  await ensureInit();
  return sqliteDb.prepare("SELECT message, intent, route, answer, created_at FROM ai_history ORDER BY id").all().map(historyFromRow);
}

async function sqliteAppendAiHistory(entry) {
  await ensureInit();
  sqliteDb.prepare(
    "INSERT INTO ai_history (message, intent, route, answer, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(entry.message, entry.intent ?? null, entry.route ?? null, entry.answer || "", entry.created_at);
  return entry;
}

// --- PostgreSQL (pg, used when DATABASE_URL is set) ------------------

const PG_SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  stock INTEGER NOT NULL,
  availability TEXT NOT NULL,
  channels TEXT NOT NULL DEFAULT '[]',
  data_label TEXT NOT NULL DEFAULT 'dummy'
);
CREATE TABLE IF NOT EXISTS movements (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  type TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_history (
  id SERIAL PRIMARY KEY,
  message TEXT NOT NULL,
  intent TEXT,
  route TEXT,
  answer TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);`;

async function initPostgres() {
  const { Pool } = require("pg");
  pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pgPool.query(PG_SCHEMA);
  const { rows } = await pgPool.query("SELECT COUNT(*)::int AS n FROM products");
  if (rows[0].n === 0) {
    const seed = seedData();
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      for (const p of seed.products) {
        await client.query(
          "INSERT INTO products (id, name, price, stock, availability, channels, data_label) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING",
          [p.id, p.name, p.price, p.stock, p.availability, JSON.stringify(p.channels || []), p.data_label || "dummy"]
        );
      }
      for (const m of seed.movements) {
        await client.query(
          "INSERT INTO movements (id, product_id, type, quantity, note, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING",
          [m.id, m.product_id, m.type, m.quantity, m.note || "", m.created_at]
        );
      }
      const history = await client.query("SELECT COUNT(*)::int AS n FROM ai_history");
      if (history.rows[0].n === 0) {
        for (const h of seedHistory()) {
          await client.query(
            "INSERT INTO ai_history (message, intent, route, answer, created_at) VALUES ($1, $2, $3, $4, $5)",
            [h.message, h.intent ?? null, h.route ?? null, h.answer || "", h.created_at]
          );
        }
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    console.log(
      `[storage] PostgreSQL seeded from inventory.json: ${seed.products.length} dummy products, ${seed.movements.length} movements.`
    );
  }
}

async function pgLoadInventory() {
  await ensureInit();
  const products = await pgPool.query("SELECT * FROM products ORDER BY id");
  const movements = await pgPool.query("SELECT * FROM movements ORDER BY created_at, id");
  return { products: products.rows.map(productFromRow), movements: movements.rows.map(movementFromRow) };
}

async function pgSaveInventory(data) {
  await ensureInit();
  const client = await pgPool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM movements");
    await client.query("DELETE FROM products");
    for (const p of data.products || []) {
      await client.query(
        "INSERT INTO products (id, name, price, stock, availability, channels, data_label) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [p.id, p.name, p.price, p.stock, p.availability, JSON.stringify(p.channels || []), p.data_label || "dummy"]
      );
    }
    for (const m of data.movements || []) {
      await client.query(
        "INSERT INTO movements (id, product_id, type, quantity, note, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
        [m.id, m.product_id, m.type, m.quantity, m.note || "", m.created_at]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function pgLoadAiHistory() {
  await ensureInit();
  const res = await pgPool.query(
    "SELECT message, intent, route, answer, created_at FROM ai_history ORDER BY id"
  );
  return res.rows.map(historyFromRow);
}

async function pgAppendAiHistory(entry) {
  await ensureInit();
  await pgPool.query(
    "INSERT INTO ai_history (message, intent, route, answer, created_at) VALUES ($1, $2, $3, $4, $5)",
    [entry.message, entry.intent ?? null, entry.route ?? null, entry.answer || "", entry.created_at]
  );
  return entry;
}

// --- Legacy JSON fallback (only when SQLite is unavailable) ----------

async function jsonLoadInventory() {
  await ensureInit();
  return readJson(INVENTORY_FILE, { products: [], movements: [] });
}

async function jsonSaveInventory(data) {
  await ensureInit();
  writeJson(INVENTORY_FILE, data);
}

async function jsonLoadAiHistory() {
  await ensureInit();
  return readJson(HISTORY_FILE, []);
}

async function jsonAppendAiHistory(entry) {
  await ensureInit();
  const history = readJson(HISTORY_FILE, []);
  history.push(entry);
  writeJson(HISTORY_FILE, history);
  return entry;
}

// --- Init + public API ------------------------------------------------

function ensureInit() {
  if (!initPromise) {
    initPromise = (async () => {
      const which = detectBackend();
      if (which === "postgres") {
        await initPostgres();
        console.log("[storage] Backend: PostgreSQL (DATABASE_URL).");
      } else if (which === "sqlite") {
        initSqlite();
        console.log(`[storage] Backend: SQLite (${sqlitePath()}).`);
      } else {
        warnOnce("Using legacy JSON file storage; SQLite is unavailable.");
        console.log("[storage] Backend: JSON files (fallback).");
      }
    })();
  }
  return initPromise;
}

const IMPL = {
  sqlite: {
    loadInventory: sqliteLoadInventory,
    saveInventory: sqliteSaveInventory,
    loadAiHistory: sqliteLoadAiHistory,
    appendAiHistory: sqliteAppendAiHistory,
  },
  postgres: {
    loadInventory: pgLoadInventory,
    saveInventory: pgSaveInventory,
    loadAiHistory: pgLoadAiHistory,
    appendAiHistory: pgAppendAiHistory,
  },
  json: {
    loadInventory: jsonLoadInventory,
    saveInventory: jsonSaveInventory,
    loadAiHistory: jsonLoadAiHistory,
    appendAiHistory: jsonAppendAiHistory,
  },
};

async function loadInventory() {
  return IMPL[detectBackend()].loadInventory();
}

async function saveInventory(data) {
  return IMPL[detectBackend()].saveInventory(data);
}

async function loadAiHistory() {
  return IMPL[detectBackend()].loadAiHistory();
}

async function appendAiHistory(entry) {
  return IMPL[detectBackend()].appendAiHistory(entry);
}

module.exports = {
  loadInventory,
  saveInventory,
  loadAiHistory,
  appendAiHistory,
  getStorageBackend,
  ensureInit,
};
