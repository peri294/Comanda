// Persistencia en SQLite usando node:sqlite (incluido en Node >= 22.13, sin
// dependencias nativas que compilar). Este módulo es solo la plomería de la base:
// esquema, prepared statements y conversión fila <-> objeto. La lógica de negocio
// vive en server.js y sigue operando sobre las estructuras en memoria; acá solo se
// refleja cada mutación en disco (write-through) y se recarga el estado al arrancar.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DB_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'cafeteria.db');
export const DB_PATH = process.env.DB_PATH || DEFAULT_DB_PATH;

mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

// WAL: escrituras rápidas sin bloquear lecturas; suficiente durabilidad para este uso.
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
  CREATE TABLE IF NOT EXISTS tables (
    id               TEXT PRIMARY KEY,
    status           TEXT NOT NULL,
    current_order_id TEXT,
    payment_method   TEXT,
    total            REAL NOT NULL DEFAULT 0,
    -- Secreto del QR de la mesa: sin él no se puede unir a la mesa ni pedir a su nombre.
    qr_token         TEXT,
    -- Mesa habilitada para pedidos (el Mostrador la abre al iniciar el día o una por una).
    -- Una mesa bloqueada siempre está vacía: si tenía clientes, queda marcada con
    -- block_on_close y se bloquea recién cuando se cobra.
    enabled          INTEGER NOT NULL DEFAULT 0,
    block_on_close   INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS orders (
    id              TEXT PRIMARY KEY,
    table_id        TEXT NOT NULL,
    -- Items como JSON embebido: siempre se leen/escriben en bloque junto al pedido y
    -- sanitizeItems() ya garantiza su estructura al entrar. Una tabla order_items
    -- separada obligaría a joins y sincronización extra sin ninguna consulta que lo
    -- justifique hoy (si algún día hay reportes por producto, existe json_each()).
    items           TEXT NOT NULL,
    notes           TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL,
    archived        INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL,
    closed_at       TEXT,
    payment_method  TEXT,
    discount        REAL NOT NULL DEFAULT 0,
    discount_reason TEXT NOT NULL DEFAULT '',
    source          TEXT NOT NULL DEFAULT 'qr'
  );

  -- Menú administrable desde el Mostrador. 'available' permite apagar un producto
  -- agotado sin borrarlo (el cliente lo ve como "Agotado" y el server rechaza pedirlo).
  -- Borrar un producto no rompe el historial: orders.items guarda un snapshot JSON
  -- con nombre y precio al momento de la compra.
  CREATE TABLE IF NOT EXISTS menu (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price       REAL NOT NULL,
    category    TEXT NOT NULL,
    image       TEXT NOT NULL,
    available   INTEGER NOT NULL DEFAULT 1,
    image_url   TEXT NOT NULL DEFAULT '',
    modifiers   TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS assistance_requests (
    table_id    TEXT PRIMARY KEY,
    timestamp   INTEGER NOT NULL,
    resolved    INTEGER NOT NULL DEFAULT 0,
    resolved_at INTEGER
  );

  -- Cierres de caja del mostrador: cada cierre sella cuánto se cobró desde el cierre
  -- anterior. La "caja actual" siempre se calcula desde el último cierre en adelante.
  CREATE TABLE IF NOT EXISTS register_closures (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    closed_at    TEXT NOT NULL,
    total        REAL NOT NULL,
    orders_count INTEGER NOT NULL,
    by_method    TEXT NOT NULL DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS categories (
    id         TEXT PRIMARY KEY,
    label      TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS shop_config (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Migraciones para bases creadas antes de que existieran estas columnas (CREATE TABLE
// IF NOT EXISTS no agrega columnas a una tabla ya existente, y el sentido de la
// persistencia es justamente que las bases viejas sigan funcionando tras actualizar).
const addColumnIfMissing = (table, column, definition) => {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(col => col.name);
  if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
};
addColumnIfMissing('orders', 'closed_at', 'TEXT');
// Las mesas de una base vieja quedan sin token (server.js les genera uno al arrancar)
// y arrancan bloqueadas: se habilitan con "Iniciar día".
addColumnIfMissing('tables', 'qr_token', 'TEXT');
addColumnIfMissing('tables', 'enabled', 'INTEGER NOT NULL DEFAULT 0');
addColumnIfMissing('tables', 'block_on_close', 'INTEGER NOT NULL DEFAULT 0');
addColumnIfMissing('menu', 'image_url', "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing('menu', 'modifiers', "TEXT NOT NULL DEFAULT '[]'");
addColumnIfMissing('orders', 'payment_method', 'TEXT');
addColumnIfMissing('orders', 'discount', 'REAL NOT NULL DEFAULT 0');
addColumnIfMissing('orders', 'discount_reason', "TEXT NOT NULL DEFAULT ''");
addColumnIfMissing('orders', 'source', "TEXT NOT NULL DEFAULT 'qr'");
addColumnIfMissing('register_closures', 'by_method', "TEXT NOT NULL DEFAULT '{}'");

// --- PREPARED STATEMENTS ---

const upsertTableStmt = db.prepare(`
  INSERT INTO tables (id, status, current_order_id, payment_method, total, qr_token, enabled, block_on_close)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    status = excluded.status,
    current_order_id = excluded.current_order_id,
    payment_method = excluded.payment_method,
    total = excluded.total,
    qr_token = excluded.qr_token,
    enabled = excluded.enabled,
    block_on_close = excluded.block_on_close
`);

const upsertOrderStmt = db.prepare(`
  INSERT INTO orders (
    id, table_id, items, notes, status, archived, created_at, closed_at,
    payment_method, discount, discount_reason, source
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    items = excluded.items,
    notes = excluded.notes,
    status = excluded.status,
    archived = excluded.archived,
    closed_at = excluded.closed_at,
    payment_method = excluded.payment_method,
    discount = excluded.discount,
    discount_reason = excluded.discount_reason,
    source = excluded.source
`);

const upsertAssistanceStmt = db.prepare(`
  INSERT INTO assistance_requests (table_id, timestamp, resolved, resolved_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(table_id) DO UPDATE SET
    timestamp = excluded.timestamp,
    resolved = excluded.resolved,
    resolved_at = excluded.resolved_at
`);

const upsertMenuStmt = db.prepare(`
  INSERT INTO menu (id, name, description, price, category, image, available, image_url, modifiers)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    description = excluded.description,
    price = excluded.price,
    category = excluded.category,
    image = excluded.image,
    available = excluded.available,
    image_url = excluded.image_url,
    modifiers = excluded.modifiers
`);

const upsertCategoryStmt = db.prepare(`
  INSERT INTO categories (id, label, sort_order)
  VALUES (?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    label = excluded.label,
    sort_order = excluded.sort_order
`);

const getShopConfigStmt = db.prepare('SELECT value FROM shop_config WHERE key = ?');
const upsertShopConfigStmt = db.prepare(`
  INSERT INTO shop_config (key, value)
  VALUES (?, ?)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value
`);

const deleteAssistanceStmt = db.prepare('DELETE FROM assistance_requests WHERE table_id = ?');
const deleteTableStmt = db.prepare('DELETE FROM tables WHERE id = ?');
const deleteMenuStmt = db.prepare('DELETE FROM menu WHERE id = ?');
const deleteCategoryStmt = db.prepare('DELETE FROM categories WHERE id = ?');
const insertClosureStmt = db.prepare(
  'INSERT INTO register_closures (closed_at, total, orders_count, by_method) VALUES (?, ?, ?, ?)'
);

// --- CONVERSIÓN FILA <-> OBJETO ---

const safeParseJson = (raw, fallback) => {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
};

const rowToTable = (row) => ({
  id: row.id,
  status: row.status,
  currentOrderId: row.current_order_id,
  paymentMethod: row.payment_method,
  total: row.total,
  qrToken: row.qr_token,
  enabled: Boolean(row.enabled),
  blockOnClose: Boolean(row.block_on_close)
});

const rowToMenuItem = (row) => {
  const parsedMods = safeParseJson(row.modifiers, []);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: row.price,
    category: row.category,
    image: row.image,
    available: Boolean(row.available),
    imageUrl: row.image_url || '',
    modifiers: Array.isArray(parsedMods) ? parsedMods : []
  };
};

const rowToOrder = (row) => ({
  id: row.id,
  tableId: row.table_id,
  items: JSON.parse(row.items),
  notes: row.notes,
  status: row.status,
  archived: Boolean(row.archived),
  createdAt: row.created_at,
  closedAt: row.closed_at,
  paymentMethod: row.payment_method || null,
  discount: row.discount || 0,
  discountReason: row.discount_reason || '',
  source: row.source || 'qr'
});

const rowToCategory = (row) => ({
  id: row.id,
  label: row.label,
  sortOrder: row.sort_order
});

// --- API DEL MÓDULO ---

// Agrupa varias escrituras para que un crash a mitad de camino no deje estado
// inconsistente (ej.: close-table archiva N pedidos + resetea la mesa).
export const runInTransaction = (fn) => {
  db.exec('BEGIN');
  try {
    fn();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
};

export const persistTable = (table) => {
  upsertTableStmt.run(table.id, table.status, table.currentOrderId, table.paymentMethod, table.total, table.qrToken || null,
    table.enabled ? 1 : 0, table.blockOnClose ? 1 : 0);
};

export const persistOrder = (order) => {
  upsertOrderStmt.run(
    order.id,
    order.tableId,
    JSON.stringify(order.items),
    order.notes || '',
    order.status,
    order.archived ? 1 : 0,
    order.createdAt,
    order.closedAt || null,
    order.paymentMethod || null,
    Number.isFinite(order.discount) ? order.discount : 0,
    order.discountReason || '',
    order.source || 'qr'
  );
};

export const persistAssistance = (tableId, request) => {
  upsertAssistanceStmt.run(tableId, request.timestamp, request.resolved ? 1 : 0, request.resolvedAt);
};

export const deleteAssistance = (tableId) => {
  deleteAssistanceStmt.run(tableId);
};

export const deleteTable = (tableId) => {
  deleteTableStmt.run(tableId);
};

export const persistMenuItem = (item) => {
  upsertMenuStmt.run(
    item.id,
    item.name,
    item.description || '',
    item.price,
    item.category,
    item.image,
    item.available ? 1 : 0,
    item.imageUrl || '',
    JSON.stringify(Array.isArray(item.modifiers) ? item.modifiers : [])
  );
};

export const deleteMenuItem = (id) => {
  deleteMenuStmt.run(id);
};

export const persistCategory = (cat) => {
  upsertCategoryStmt.run(cat.id, cat.label, Number.isFinite(cat.sortOrder) ? cat.sortOrder : 0);
};

export const deleteCategory = (id) => {
  deleteCategoryStmt.run(id);
};

export const getShopConfig = (key) => {
  const row = getShopConfigStmt.get(key);
  return row ? row.value : null;
};

export const setShopConfig = (key, value) => {
  upsertShopConfigStmt.run(key, String(value));
};

// Carga el estado persistido a memoria. Si la base está vacía (primer arranque),
// la siembra con las mesas iniciales. Los pedidos ya archivados (mesa cobrada o
// pedido cancelado) quedan en la base como historial pero no se cargan: ningún
// flujo los lee después de archivar, y así la memoria no crece sin límite.
export const loadState = (initialTables, defaultMenu, defaultCategories = []) => {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM tables').get();
  if (n === 0) {
    runInTransaction(() => initialTables.forEach(persistTable));
  }

  // El menú se siembra aparte de las mesas: una base creada antes de que existiera
  // la tabla menu ya tiene mesas, pero el menú igual necesita su semilla inicial.
  const { m } = db.prepare('SELECT COUNT(*) AS m FROM menu').get();
  if (m === 0) {
    runInTransaction(() => defaultMenu.forEach(persistMenuItem));
  }

  const { c } = db.prepare('SELECT COUNT(*) AS c FROM categories').get();
  if (c === 0 && Array.isArray(defaultCategories) && defaultCategories.length > 0) {
    runInTransaction(() => defaultCategories.forEach(persistCategory));
  }

  return {
    tables: db.prepare('SELECT * FROM tables ORDER BY CAST(id AS INTEGER)').all().map(rowToTable),
    // rowid preserva el orden de inserción, igual que el array en memoria.
    orders: db.prepare('SELECT * FROM orders WHERE archived = 0 ORDER BY rowid').all().map(rowToOrder),
    menu: db.prepare('SELECT * FROM menu ORDER BY rowid').all().map(rowToMenuItem),
    categories: db.prepare('SELECT * FROM categories ORDER BY sort_order, rowid').all().map(rowToCategory),
    assistanceRequests: new Map(
      db.prepare('SELECT * FROM assistance_requests').all().map(row => [
        row.table_id,
        { timestamp: row.timestamp, resolved: Boolean(row.resolved), resolvedAt: row.resolved_at }
      ])
    )
  };
};

// Ventas cobradas después de un instante dado. Se filtra por closed_at (momento del
// cobro, no de la creación del pedido: una mesa que pidió a las 23:50 y pagó a las
// 00:10 cuenta para la caja en que entró la plata; comparar ISO strings funciona
// porque ordenan lexicográficamente). Los cancelados nunca tienen closed_at, así que
// quedan afuera. El total se suma en JS desde el JSON de items — son un puñado de
// filas por caja y evita denormalizar un total que pueda divergir de los items.
export const getSalesSummarySince = (sinceIso) => {
  const rows = db
    .prepare("SELECT items, payment_method, discount FROM orders WHERE archived = 1 AND status = 'entregado' AND closed_at > ?")
    .all(sinceIso);

  let total = 0;
  const byMethod = { efectivo: 0, tarjeta: 0, transferencia: 0 };
  const productsMap = new Map();

  for (const row of rows) {
    const items = safeParseJson(row.items, []);
    const orderGross = items.reduce((s, i) => s + i.price * i.quantity, 0);
    const orderNet = Math.max(0, orderGross - (row.discount || 0));
    total += orderNet;

    const method = Object.prototype.hasOwnProperty.call(byMethod, row.payment_method)
      ? row.payment_method
      : 'efectivo';
    byMethod[method] += orderNet;

    for (const item of items) {
      const existing = productsMap.get(item.name);
      const itemRevenue = item.price * item.quantity;
      if (existing) {
        existing.quantity += item.quantity;
        existing.revenue += itemRevenue;
      } else {
        productsMap.set(item.name, {
          name: item.name,
          quantity: item.quantity,
          revenue: itemRevenue
        });
      }
    }
  }

  const topProducts = Array.from(productsMap.values())
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, 5);

  return {
    total,
    ordersCount: rows.length,
    byMethod,
    topProducts
  };
};

// La caja actual arranca en el último cierre de caja. Si nunca se cerró la caja, en la
// medianoche LOCAL del server (el comportamiento previo a que existieran los cierres).
// Ojo: si el último cierre fue ayer, lo cobrado después de ese cierre cuenta para la
// caja de hoy — la plata que no entró en un arqueo entra en el siguiente, no se pierde.
const getRegisterStartIso = () => {
  const lastClosure = db.prepare('SELECT MAX(closed_at) AS at FROM register_closures').get().at;
  if (lastClosure) return lastClosure;
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return midnight.toISOString();
};

export const getCurrentRegisterSummary = () => getSalesSummarySince(getRegisterStartIso());

// "Caja del Día" que muestra el mostrador: lo cobrado desde el último cierre.
export const getDailySalesTotal = () => getCurrentRegisterSummary().total;

// Cierre de caja: sella lo cobrado desde el cierre anterior como una fila del
// histórico y devuelve el resumen. La caja siguiente arranca desde este instante.
export const closeRegister = () => {
  const { total, ordersCount, byMethod } = getCurrentRegisterSummary();
  const closedAt = new Date().toISOString();
  insertClosureStmt.run(closedAt, total, ordersCount, JSON.stringify(byMethod));
  return { closedAt, total, ordersCount, byMethod };
};

export const getRegisterClosures = (limit = 50) => {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 50;
  return db
    .prepare('SELECT id, closed_at, total, orders_count, by_method FROM register_closures ORDER BY id DESC LIMIT ?')
    .all(safeLimit)
    .map(row => ({
      id: row.id,
      closedAt: row.closed_at,
      total: row.total,
      ordersCount: row.orders_count,
      byMethod: safeParseJson(row.by_method, { efectivo: 0, tarjeta: 0, transferencia: 0 })
    }));
};

// Solo para /api/test/reset y el reset de la demo pública: vuelve la base al estado de
// primer arranque. Borra también el historial de pedidos archivados — aceptable porque
// en un despliegue real (producción sin DEMO_MODE) no se llama nunca.
export const resetState = (initialTables, defaultMenu, defaultCategories = []) => {
  runInTransaction(() => {
    db.exec(
      'DELETE FROM orders; DELETE FROM assistance_requests; DELETE FROM register_closures; DELETE FROM tables; DELETE FROM menu; DELETE FROM categories;'
    );
    initialTables.forEach(persistTable);
    defaultMenu.forEach(persistMenuItem);
    if (Array.isArray(defaultCategories) && defaultCategories.length > 0) {
      defaultCategories.forEach(persistCategory);
    }
  });
};
