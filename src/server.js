import express from 'express';
import morgan from 'morgan';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { db, initDb, sql } from './storage.js';
import config from './config.js';
import dayjs from 'dayjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// CORS configuration with environment-based origins
const corsOptions = {
  origin: config.ALLOWED_ORIGINS,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(morgan(config.LOG_LEVEL));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Initialize DB (creates tables if not exist)
initDb();

// Helper function to sync customer totals
function syncCustomerTotals(customerId) {
  if (!customerId) return;

  // Calculate total purchases from all orders for this customer
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
  if (!customer) return;

  // Get all orders for this customer (matching by name and phone)
  const customerOrders = db.prepare(`
    SELECT 
      COALESCE(SUM(total), 0) as total_purchased, 
      COALESCE(SUM(cash_paid + online_paid), 0) as total_paid_from_orders, 
      COALESCE(SUM(udhar_amount), 0) as total_udhar
    FROM orders 
    WHERE customer_name = ? AND customer_phone = ?
  `).get(customer.name, customer.phone || '');

  const totalPurchased = Number(customerOrders.total_purchased || 0);
  const totalPaidFromOrders = Number(customerOrders.total_paid_from_orders || 0);
  const totalManualPayments = Number(customer.total_paid || 0); // Manual payments added separately
  const totalPaid = totalPaidFromOrders + totalManualPayments;

  // Calculate balance due (can be negative for overpayments)
  const balanceDue = totalPurchased - totalPaid;

  console.log(`Customer ${customer.name} sync:`, {
    totalPurchased,
    totalPaidFromOrders,
    totalManualPayments,
    totalPaid,
    balanceDue
  });

  // Update customer record with proper balance calculation
  db.prepare(`
    UPDATE customers 
    SET total_purchased = ?, balance_due = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(totalPurchased, balanceDue, customerId);
}

// Helper function to find or create customer
function findOrCreateCustomer(customerName, customerPhone) {
  console.log('=== findOrCreateCustomer called ===');
  console.log('Customer name:', customerName);
  console.log('Customer phone:', customerPhone);
  
  if (!customerName.trim()) {
    console.log('Empty customer name, returning null');
    return null;
  }
  
  // Ensure customers table exists before querying
  try {
    const tableExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='customers'").get();
    console.log('Customers table exists:', !!tableExists);
    if (!tableExists) {
      console.log('Customers table does not exist, initializing database...');
      initDb();
    }
    
    // Check table schema
    const tableInfo = db.prepare("PRAGMA table_info(customers)").all();
    console.log('Customers table columns:', tableInfo.map(col => col.name));
    
  } catch (e) {
    console.error('Error checking customers table:', e.message);
    return null;
  }
  
  // First try to find existing customer by name and phone
  let customer = null;
  try {
    if (customerPhone && customerPhone.trim()) {
      console.log('Searching by name and phone...');
      customer = db.prepare('SELECT * FROM customers WHERE name = ? AND phone = ?').get(customerName.trim(), customerPhone.trim());
      console.log('Found by name+phone:', customer);
    }
  } catch (e) {
    console.error('Error finding customer by name and phone:', e.message);
    return null;
  }
  
  // Skip name-only search for now since phone is always provided
  // Will go directly to customer creation

  // If still not found, create new customer automatically
  if (!customer) {
    try {
      console.log(`Creating new customer: ${customerName.trim()}, Phone: ${customerPhone.trim() || 'Not provided'}`);
      const info = db.prepare('INSERT INTO customers (name, phone, address, is_active) VALUES (?,?,?,1)')
        .run(customerName.trim(), customerPhone.trim() || '', '');
      customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid);
      console.log(`New customer created with ID: ${customer.id}`);
    } catch (e) {
      console.error('Error creating customer:', e.message);
      // If there's a unique constraint error on phone, try to find by phone
      if (e.message.includes('UNIQUE constraint failed') && customerPhone.trim()) {
        customer = db.prepare('SELECT * FROM customers WHERE phone = ?').get(customerPhone.trim());
        if (customer) {
          console.log(`Found existing customer by phone: ${customer.name} (ID: ${customer.id})`);
        }
      }
    }
  } else {
    console.log(`Found existing customer: ${customer.name} (ID: ${customer.id})`);
  }

  return customer;
}

// Health
app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

// Settings CRUD (single row)
app.get('/api/settings', (req, res) => {
  const row = db.prepare('SELECT * FROM shop_settings LIMIT 1').get();
  res.json(row || {});
});

app.put('/api/settings', (req, res) => {
  const {
    shop_name = '',
    biller_name = '',
    gst_number = '',
    address = '',
    phone = '',
    gst_percent = 0
  } = req.body || {};

  const existing = db.prepare('SELECT id FROM shop_settings LIMIT 1').get();
  if (existing) {
    db.prepare(`UPDATE shop_settings SET shop_name=?, biller_name=?, gst_number=?, address=?, phone=?, gst_percent=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(
      shop_name, biller_name, gst_number, address, phone, Number(gst_percent) || 0, existing.id
    );
  } else {
    db.prepare(`INSERT INTO shop_settings (shop_name, biller_name, gst_number, address, phone, gst_percent) VALUES (?,?,?,?,?,?)`).run(
      shop_name, biller_name, gst_number, address, phone, Number(gst_percent) || 0
    );
  }
  const row = db.prepare('SELECT * FROM shop_settings LIMIT 1').get();
  res.json(row);
});

// Items CRUD
app.get('/api/items', (req, res) => {
  const { q = '', active } = req.query;
  let rows;
  if (active === '1') {
    rows = db.prepare('SELECT * FROM items WHERE is_active=1 AND name LIKE ? ORDER BY name ASC').all(`%${q}%`);
  } else {
    rows = db.prepare('SELECT * FROM items WHERE name LIKE ? ORDER BY name ASC').all(`%${q}%`);
  }
  res.json(rows);
});

app.post('/api/items', (req, res) => {
  const { name, price, description = '', stock_qty = 0, low_stock_threshold = 0 } = req.body || {};
  if (!name || price == null) return res.status(400).json({ error: 'name and price are required' });
  const stmt = db.prepare('INSERT INTO items (name, price, description, stock_qty, low_stock_threshold, is_active) VALUES (?,?,?,?,?,1)');
  const info = stmt.run(name, Number(price), description, Number(stock_qty) || 0, Number(low_stock_threshold) || 0);
  const row = db.prepare('SELECT * FROM items WHERE id=?').get(info.lastInsertRowid);
  res.json(row);
});

app.put('/api/items/:id', (req, res) => {
  const { id } = req.params;
  const { name, price, description, is_active, stock_qty, low_stock_threshold } = req.body || {};
  const exists = db.prepare('SELECT id FROM items WHERE id=?').get(id);
  if (!exists) return res.status(404).json({ error: 'Item not found' });
  const stmt = db.prepare('UPDATE items SET name=?, price=?, description=?, is_active=?, stock_qty=?, low_stock_threshold=?, updated_at=CURRENT_TIMESTAMP WHERE id=?');
  stmt.run(name, Number(price), description ?? '', is_active ? 1 : 0, Number(stock_qty) ?? 0, Number(low_stock_threshold) ?? 0, id);
  const row = db.prepare('SELECT * FROM items WHERE id=?').get(id);
  res.json(row);
});

app.delete('/api/items/:id', (req, res) => {
  const { id } = req.params;
  const exists = db.prepare('SELECT id FROM items WHERE id=?').get(id);
  if (!exists) return res.status(404).json({ error: 'Item not found' });
  db.prepare('DELETE FROM items WHERE id=?').run(id);
  res.json({ ok: true });
});

// Stock adjust endpoint
app.post('/api/items/:id/adjust_stock', (req, res) => {
  const { id } = req.params;
  const { delta = 0 } = req.body || {};
  const item = db.prepare('SELECT * FROM items WHERE id=?').get(id);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  const newQty = Number(item.stock_qty || 0) + Number(delta || 0);
  if (newQty < 0) return res.status(400).json({ error: 'Stock cannot be negative' });
  db.prepare('UPDATE items SET stock_qty=? WHERE id=?').run(newQty, id);
  const updated = db.prepare('SELECT * FROM items WHERE id=?').get(id);
  res.json(updated);
});

// Orders
app.post('/api/orders', (req, res) => {
  const {
    items,
    discount = 0,
    customer_name = '',
    customer_phone = '',
    payment_type = 'Mixed',
    cash_paid = 0,
    online_paid = 0,
    udhar_amount = 0
  } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items array required' });

  const settings = db.prepare('SELECT gst_percent FROM shop_settings LIMIT 1').get() || { gst_percent: 0 };
  const tx = db.transaction(() => {
    let subtotal = 0;
    const orderItems = [];

    for (const it of items) {
      // it: { item_id, quantity }
      const base = db.prepare('SELECT id, name, price, stock_qty FROM items WHERE id=? AND is_active=1').get(it.item_id);
      if (!base) throw new Error(`Invalid item ${it.item_id}`);
      const qty = Number(it.quantity) || 1;
      if (base.stock_qty != null && base.stock_qty < qty) {
        throw new Error(`Insufficient stock for item ${base.name}. Available: ${base.stock_qty}`);
      }
      const unitPrice = Number(base.price);
      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      orderItems.push({ item_id: base.id, quantity: qty, unit_price: unitPrice, line_total: lineTotal });
    }

    const discountAmt = Number(discount) || 0;
    const taxable = Math.max(subtotal - discountAmt, 0);
    const tax = Math.round((taxable * (Number(settings.gst_percent) || 0)) * 100) / 100 / 100; // gst_percent as whole percent
    const total = taxable + tax;

    // Validate payment amounts
    const totalPayment = Number(cash_paid) + Number(online_paid) + Number(udhar_amount);
    if (Math.abs(totalPayment - total) > 0.01) {
      throw new Error(`Payment amounts (₹${totalPayment.toFixed(2)}) don't match order total (₹${total.toFixed(2)})`);
    }

    // Determine payment type based on amounts
    let finalPaymentType = 'Mixed';
    if (Number(cash_paid) > 0 && Number(online_paid) === 0 && Number(udhar_amount) === 0) finalPaymentType = 'Cash';
    else if (Number(online_paid) > 0 && Number(cash_paid) === 0 && Number(udhar_amount) === 0) finalPaymentType = 'Online';
    else if (Number(udhar_amount) > 0 && Number(cash_paid) === 0 && Number(online_paid) === 0) finalPaymentType = 'Udhar';

    const orderInfo = db.prepare('INSERT INTO orders (customer_name, customer_phone, payment_type, subtotal, discount, tax, total, cash_paid, online_paid, udhar_amount) VALUES (?,?,?,?,?,?,?,?,?,?)').run(
      customer_name, customer_phone, finalPaymentType, subtotal, discountAmt, tax, total, Number(cash_paid), Number(online_paid), Number(udhar_amount)
    );
    const orderId = orderInfo.lastInsertRowid;

    const oiStmt = db.prepare('INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total) VALUES (?,?,?,?,?)');
    const decStmt = db.prepare('UPDATE items SET stock_qty = stock_qty - ? WHERE id = ?');
    for (const oi of orderItems) {
      oiStmt.run(orderId, oi.item_id, oi.quantity, oi.unit_price, oi.line_total);
      decStmt.run(oi.quantity, oi.item_id);
    }

    return db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  });

  try {
    const order = tx();

    // Sync customer totals if customer info provided
    if (order.customer_name.trim()) {
      const customer = findOrCreateCustomer(order.customer_name, order.customer_phone);
      if (customer) {
        syncCustomerTotals(customer.id);
      }
    }

    res.json(order);
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message || 'Failed to create order' });
  }
});

app.get('/api/orders', (req, res) => {
  const { range } = req.query; // today|week|month|year or custom via start,end
  let where = '1=1';
  const params = [];

  if (range) {
    const now = dayjs();
    let start;
    if (range === 'today') start = now.startOf('day');
    else if (range === 'week') start = now.startOf('week');
    else if (range === 'month') start = now.startOf('month');
    else if (range === 'year') start = now.startOf('year');
    if (start) {
      where = 'created_at >= ?';
      params.push(start.toDate().toISOString());
    }
  }

  const rows = db.prepare(`SELECT * FROM orders WHERE ${where} ORDER BY created_at DESC`).all(...params);
  res.json(rows);
});

// Get single order with items
app.get('/api/orders/:id', (req, res) => {
  const { id } = req.params;
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const items = db.prepare(`
    SELECT oi.*, i.name as item_name 
    FROM order_items oi 
    JOIN items i ON i.id = oi.item_id 
    WHERE oi.order_id = ?
  `).all(id);

  res.json({ ...order, items });
});

// Edit/Update order
app.put('/api/orders/:id', (req, res) => {
  const { id } = req.params;
  const { customer_name = '', customer_phone = '', payment_type = 'Cash', discount = 0, items } = req.body || {};

  const existingOrder = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  if (!existingOrder) return res.status(404).json({ error: 'Order not found' });

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Items array required' });
  }

  const settings = db.prepare('SELECT gst_percent FROM shop_settings LIMIT 1').get() || { gst_percent: 0 };

  const tx = db.transaction(() => {
    // Get existing order items to restore stock
    const existingItems = db.prepare('SELECT item_id, quantity FROM order_items WHERE order_id = ?').all(id);

    // Restore stock for existing items
    const restoreStmt = db.prepare('UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?');
    for (const item of existingItems) {
      restoreStmt.run(item.quantity, item.item_id);
    }

    // Delete existing order items
    db.prepare('DELETE FROM order_items WHERE order_id = ?').run(id);

    // Calculate new totals
    let subtotal = 0;
    const orderItems = [];

    for (const it of items) {
      const base = db.prepare('SELECT id, name, price, stock_qty FROM items WHERE id=? AND is_active=1').get(it.item_id);
      if (!base) throw new Error(`Invalid item ${it.item_id}`);

      const qty = Number(it.quantity) || 1;
      if (base.stock_qty != null && base.stock_qty < qty) {
        throw new Error(`Insufficient stock for item ${base.name}. Available: ${base.stock_qty}`);
      }

      const unitPrice = Number(base.price);
      const lineTotal = unitPrice * qty;
      subtotal += lineTotal;
      orderItems.push({ item_id: base.id, quantity: qty, unit_price: unitPrice, line_total: lineTotal });
    }

    const discountAmt = Number(discount) || 0;
    const taxable = Math.max(subtotal - discountAmt, 0);
    const tax = Math.round((taxable * (Number(settings.gst_percent) || 0)) * 100) / 100 / 100;
    const total = taxable + tax;

    // Update order
    db.prepare('UPDATE orders SET customer_name=?, customer_phone=?, payment_type=?, subtotal=?, discount=?, tax=?, total=? WHERE id=?').run(
      customer_name, customer_phone, payment_type, subtotal, discountAmt, tax, total, id
    );

    // Insert new order items and update stock
    const oiStmt = db.prepare('INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total) VALUES (?,?,?,?,?)');
    const decStmt = db.prepare('UPDATE items SET stock_qty = stock_qty - ? WHERE id = ?');

    for (const oi of orderItems) {
      oiStmt.run(id, oi.item_id, oi.quantity, oi.unit_price, oi.line_total);
      decStmt.run(oi.quantity, oi.item_id);
    }

    return db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  });

  try {
    const order = tx();

    // Sync customer totals if customer info provided
    if (order.customer_name.trim()) {
      const customer = findOrCreateCustomer(order.customer_name, order.customer_phone);
      if (customer) {
        syncCustomerTotals(customer.id);
      }
    }

    // Also sync for the original customer if they were different
    if (existingOrder.customer_name.trim() &&
      (existingOrder.customer_name !== order.customer_name || existingOrder.customer_phone !== order.customer_phone)) {
      const originalCustomer = findOrCreateCustomer(existingOrder.customer_name, existingOrder.customer_phone);
      if (originalCustomer) {
        syncCustomerTotals(originalCustomer.id);
      }
    }

    res.json(order);
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message || 'Failed to update order' });
  }
});

// Delete order
app.delete('/api/orders/:id', (req, res) => {
  const { id } = req.params;
  const existingOrder = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  if (!existingOrder) return res.status(404).json({ error: 'Order not found' });

  const tx = db.transaction(() => {
    // Get existing order items to restore stock
    const existingItems = db.prepare('SELECT item_id, quantity FROM order_items WHERE order_id = ?').all(id);

    // Restore stock for existing items
    const restoreStmt = db.prepare('UPDATE items SET stock_qty = stock_qty + ? WHERE id = ?');
    for (const item of existingItems) {
      restoreStmt.run(item.quantity, item.item_id);
    }

    // Delete order items first (foreign key constraint)
    db.prepare('DELETE FROM order_items WHERE order_id = ?').run(id);

    // Delete order
    db.prepare('DELETE FROM orders WHERE id = ?').run(id);
  });

  try {
    tx();

    // Sync customer totals if customer was involved
    if (existingOrder.customer_name.trim()) {
      const customer = findOrCreateCustomer(existingOrder.customer_name, existingOrder.customer_phone);
      if (customer) {
        syncCustomerTotals(customer.id);
      }
    }

    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message || 'Failed to delete order' });
  }
});

// Customers CRUD
app.get('/api/customers', (req, res) => {
  const { q = '', active } = req.query;
  let rows;
  if (active === '1') {
    rows = db.prepare('SELECT * FROM customers WHERE is_active=1 AND name LIKE ? ORDER BY name ASC').all(`%${q}%`);
  } else {
    rows = db.prepare('SELECT * FROM customers WHERE name LIKE ? ORDER BY name ASC').all(`%${q}%`);
  }
  res.json(rows);
});

app.post('/api/customers', (req, res) => {
  const { name, phone = '', address = '' } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Name is required' });

  try {
    const stmt = db.prepare('INSERT INTO customers (name, phone, address, is_active) VALUES (?,?,?,1)');
    const info = stmt.run(name, phone, address);
    const row = db.prepare('SELECT * FROM customers WHERE id=?').get(info.lastInsertRowid);
    res.json(row);
  } catch (e) {
    if (e.message.includes('UNIQUE constraint failed')) {
      res.status(400).json({ error: 'Phone number already exists' });
    } else {
      res.status(400).json({ error: e.message });
    }
  }
});

app.put('/api/customers/:id', (req, res) => {
  const { id } = req.params;
  const { name, phone, address, is_active } = req.body || {};
  const exists = db.prepare('SELECT id FROM customers WHERE id=?').get(id);
  if (!exists) return res.status(404).json({ error: 'Customer not found' });

  try {
    const stmt = db.prepare('UPDATE customers SET name=?, phone=?, address=?, is_active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?');
    stmt.run(name, phone || '', address || '', is_active ? 1 : 0, id);
    const row = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
    res.json(row);
  } catch (e) {
    if (e.message.includes('UNIQUE constraint failed')) {
      res.status(400).json({ error: 'Phone number already exists' });
    } else {
      res.status(400).json({ error: e.message });
    }
  }
});

app.delete('/api/customers/:id', (req, res) => {
  const { id } = req.params;
  const exists = db.prepare('SELECT id FROM customers WHERE id=?').get(id);
  if (!exists) return res.status(404).json({ error: 'Customer not found' });
  db.prepare('DELETE FROM customers WHERE id=?').run(id);
  res.json({ ok: true });
});

// Update customer balance (for udhari management)
app.post('/api/customers/:id/update_balance', (req, res) => {
  const { id } = req.params;
  const { amount_paid = 0 } = req.body || {};

  const customer = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  if (Number(amount_paid) <= 0) {
    return res.status(400).json({ error: 'Amount paid must be greater than 0' });
  }

  // Add the payment to total_paid
  const newTotalPaid = Number(customer.total_paid || 0) + Number(amount_paid);

  // Update the customer's total_paid
  db.prepare('UPDATE customers SET total_paid = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(
    newTotalPaid, id
  );

  // Now sync the totals to recalculate balance_due (including overpayment scenarios)
  syncCustomerTotals(id);

  const updated = db.prepare('SELECT * FROM customers WHERE id=?').get(id);

  const balanceDue = Number(updated.balance_due || 0);
  let message = `Payment of ₹${Number(amount_paid).toFixed(2)} added successfully.`;

  if (balanceDue < 0) {
    message += ` Customer has an overpayment credit of ₹${Math.abs(balanceDue).toFixed(2)}.`;
  } else if (balanceDue > 0) {
    message += ` Remaining balance due: ₹${balanceDue.toFixed(2)}.`;
  } else {
    message += ` Account is now fully settled.`;
  }

  res.json({ ...updated, message });
});

// Sync all customers' totals (bulk sync)
app.post('/api/customers/sync-all', (req, res) => {
  const customers = db.prepare('SELECT * FROM customers').all();
  let synced = 0;

  for (const customer of customers) {
    syncCustomerTotals(customer.id);
    synced++;
  }

  res.json({ message: `Synced ${synced} customers`, synced });
});

// Analytics
app.get('/api/analytics/sales-summary', (req, res) => {
  const { range } = req.query; // today|week|month|year
  const now = dayjs();
  let start;
  if (range === 'today') start = now.startOf('day');
  else if (range === 'week') start = now.startOf('week');
  else if (range === 'month') start = now.startOf('month');
  else if (range === 'year') start = now.startOf('year');

  let where = '1=1';
  const params = [];
  if (start) { where = 'created_at >= ?'; params.push(start.toDate().toISOString()); }

  const row = db.prepare(`SELECT COUNT(*) AS orders_count, IFNULL(SUM(subtotal),0) AS subtotal, IFNULL(SUM(discount),0) AS discount, IFNULL(SUM(tax),0) AS tax, IFNULL(SUM(total),0) AS total FROM orders WHERE ${where}`).get(...params);
  res.json(row);
});

app.get('/api/analytics/sales-timeseries', (req, res) => {
  const { range } = req.query; // today|week|month|year
  const now = dayjs();
  let start;
  if (range === 'today') start = now.startOf('day');
  else if (range === 'week') start = now.startOf('week');
  else if (range === 'month') start = now.startOf('month');
  else if (range === 'year') start = now.startOf('year');
  const params = [];
  let where = '';
  if (start) { where = 'WHERE created_at >= ?'; params.push(start.toDate().toISOString()); }
  const rows = db.prepare(`
    SELECT date(created_at) AS d, IFNULL(SUM(total),0) AS total
    FROM orders
    ${where}
    GROUP BY date(created_at)
    ORDER BY d ASC
  `).all(...params);
  res.json(rows);
});

app.get('/api/analytics/top-products', (req, res) => {
  const { limit = 10, range } = req.query;
  const now = dayjs();
  let start;
  if (range === 'today') start = now.startOf('day');
  else if (range === 'week') start = now.startOf('week');
  else if (range === 'month') start = now.startOf('month');
  else if (range === 'year') start = now.startOf('year');

  let where = '';
  const params = [];
  if (start) { where = 'WHERE o.created_at >= ?'; params.push(start.toDate().toISOString()); }

  const rows = db.prepare(`
    SELECT i.id, i.name, SUM(oi.quantity) AS total_qty, SUM(oi.line_total) AS revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN items i ON i.id = oi.item_id
    ${where}
    GROUP BY i.id, i.name
    ORDER BY total_qty DESC
    LIMIT ?
  `).all(...params, Number(limit));
  res.json(rows);
});

// Serve index.html for root
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Add config endpoint for frontend
app.get('/api/config', (req, res) => {
  res.json({
    SERVER_URL: config.SERVER_URL,
    API_BASE_URL: config.API_BASE_URL,
    NODE_ENV: config.NODE_ENV
  });
});

app.listen(config.PORT, config.HOST, () => {
  console.log(`\n🚀 Shop Billing System Started!`);
  console.log(`Environment: ${config.NODE_ENV}`);
  console.log(`Server URL: ${config.SERVER_URL}`);
  console.log(`API Base URL: ${config.API_BASE_URL}`);
  console.log(`Database: ${config.getDatabasePath()}`);
  console.log(`Allowed Origins: ${config.ALLOWED_ORIGINS.join(', ')}\n`);
});
