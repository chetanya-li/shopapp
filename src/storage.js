import Database from 'better-sqlite3';
import config from './config.js';

const dbPath = config.getDatabasePath();

export const db = new Database(dbPath);

export const sql = (strings, ...values) => {
  let text = strings[0];
  for (let i = 0; i < values.length; i++) text += values[i] + strings[i + 1];
  return text;
};

export function initDb() {
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      description TEXT DEFAULT '',
      stock_qty REAL NOT NULL DEFAULT 0,
      low_stock_threshold REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TRIGGER IF NOT EXISTS trg_items_updated
    AFTER UPDATE ON items FOR EACH ROW
    BEGIN
      UPDATE items SET updated_at = datetime('now') WHERE id = OLD.id;
    END;

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT DEFAULT '',
      customer_phone TEXT DEFAULT '',
      payment_type TEXT DEFAULT 'Cash',
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      tax REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      cash_paid REAL NOT NULL DEFAULT 0,
      online_paid REAL NOT NULL DEFAULT 0,
      udhar_amount REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      line_total REAL NOT NULL,
      FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY(item_id) REFERENCES items(id)
    );

    CREATE TABLE IF NOT EXISTS shop_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shop_name TEXT DEFAULT '',
      biller_name TEXT DEFAULT '',
      gst_number TEXT DEFAULT '',
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      gst_percent REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TRIGGER IF NOT EXISTS trg_settings_updated
    AFTER UPDATE ON shop_settings FOR EACH ROW
    BEGIN
      UPDATE shop_settings SET updated_at = datetime('now') WHERE id = OLD.id;
    END;
  `);
  try { db.exec("ALTER TABLE items ADD COLUMN stock_qty REAL NOT NULL DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE items ADD COLUMN low_stock_threshold REAL NOT NULL DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE orders ADD COLUMN customer_name TEXT DEFAULT '';"); } catch {}
  try { db.exec("ALTER TABLE orders ADD COLUMN customer_phone TEXT DEFAULT '';"); } catch {}
  try { db.exec("ALTER TABLE orders ADD COLUMN payment_type TEXT DEFAULT 'Cash';"); } catch {}
  
  // Add new payment split columns
  try { db.exec("ALTER TABLE orders ADD COLUMN cash_paid REAL NOT NULL DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE orders ADD COLUMN online_paid REAL NOT NULL DEFAULT 0;"); } catch {}
  try { db.exec("ALTER TABLE orders ADD COLUMN udhar_amount REAL NOT NULL DEFAULT 0;"); } catch {}
  
  // Migrate existing orders to set cash_paid = total where cash_paid is 0
  try {
    db.exec("UPDATE orders SET cash_paid = total WHERE cash_paid = 0 AND payment_type = 'Cash';");
    db.exec("UPDATE orders SET online_paid = total WHERE online_paid = 0 AND payment_type = 'Online';");
    db.exec("UPDATE orders SET udhar_amount = total WHERE udhar_amount = 0 AND payment_type = 'Udhar';");
  } catch {}
  
  // Add customers table for user management and udhari tracking
  // Check if customers table has required columns, if not recreate it
  try {
    const tableInfo = db.prepare("PRAGMA table_info(customers)").all();
    const columns = tableInfo.map(col => col.name);
    
    // If essential columns are missing, drop and recreate table
    if (!columns.includes('total_purchased') || !columns.includes('total_paid') || !columns.includes('balance_due')) {
      console.log('Customers table schema is outdated, recreating...');
      db.exec('DROP TABLE IF EXISTS customers');
    }
  } catch (e) {
    // Table doesn't exist, that's fine
    console.log('Customers table does not exist, will create it');
  }
  
  // Now create the customers table with proper schema
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT UNIQUE,
        address TEXT DEFAULT '',
        total_purchased REAL NOT NULL DEFAULT 0,
        total_paid REAL NOT NULL DEFAULT 0,
        balance_due REAL NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS trg_customers_updated
      AFTER UPDATE ON customers FOR EACH ROW
      BEGIN
        UPDATE customers SET updated_at = datetime('now') WHERE id = OLD.id;
      END;
    `);
    
    console.log('Customers table created/verified successfully');
  } catch (e) {
    console.error('Error creating customers table:', e);
  }
}
