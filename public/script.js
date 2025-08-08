const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

// Configuration variables - will be loaded dynamically
let API_BASE = '/api';
let CONFIG = null;

// Load configuration from server
async function loadConfig() {
  try {
    const response = await fetch('/api/config');
    CONFIG = await response.json();
    API_BASE = CONFIG.API_BASE_URL.endsWith('/api') ? CONFIG.API_BASE_URL : CONFIG.API_BASE_URL + '/api';
    console.log('✅ Configuration loaded:', CONFIG);
    console.log('📡 API Base URL set to:', API_BASE);
  } catch (error) {
    console.warn('⚠️ Failed to load config, using defaults:', error);
    // Fallback to defaults
    API_BASE = '/api';
  }
}

// Helper function to build API URLs
function apiUrl(endpoint) {
  if (endpoint.startsWith('/api')) {
    return endpoint; // Already absolute
  }
  return `${API_BASE}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
}

const state = { items: [], cart: [], settings: {} };

function showToast(msg, type = 'success') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${type}`;
  setTimeout(() => t.classList.remove('show'), 1800);
}

function switchTab(tab) {
  console.log('Switching to tab:', tab);
  
  // Remove active class from all tabs
  $$('.tab').forEach(t => t.classList.remove('active'));
  
  // Remove active class from all tab buttons
  $$('.tab-btn').forEach(btn => btn.classList.remove('active'));
  
  // Add active class to the selected tab
  const targetTab = $(`#tab-${tab}`);
  if (targetTab) {
    targetTab.classList.add('active');
    console.log('Tab activated:', tab);
  } else {
    console.error('Tab not found:', `#tab-${tab}`);
  }
  
  // Add active class to the corresponding tab button
  const targetBtn = $(`.tab-btn[data-tab="${tab}"]`);
  if (targetBtn) {
    targetBtn.classList.add('active');
  }
}

// Initialize tab functionality after DOM is loaded
function initTabs() {
  // Add event listeners to tab buttons
  $$('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const tabName = btn.dataset.tab;
      console.log('Tab button clicked:', tabName);
      switchTab(tabName);
    });
  });
  
  // Set initial active tab
  switchTab('billing');
}

// Wait for DOM to be fully loaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTabs);
} else {
  initTabs();
}

// Items
async function loadItems() {
  const q = $('#item-search').value || '';
  const active = $('#show-active').checked ? '&active=1' : '';
  const res = await fetch(apiUrl(`/items?q=${encodeURIComponent(q)}${active}`));
  const data = await res.json();
  state.items = data;
  renderItems();
  renderBillItems();
}

function renderItems() {
  const tbody = $('#items-table tbody');
  tbody.innerHTML = '';
  for (const it of state.items) {
    const tr = document.createElement('tr');
    const low = Number(it.low_stock_threshold || 0);
    const stock = Number(it.stock_qty || 0);
    const stockHtml = stock <= low ? `<span class="badge danger">${stock.toFixed(2)}</span>` : `${stock.toFixed(2)}`;
    tr.innerHTML = `
      <td data-label="Name">${it.name}</td>
      <td data-label="Price">${Number(it.price).toFixed(2)}</td>
      <td data-label="Stock">${stockHtml}</td>
      <td data-label="Description">${it.description || ''}</td>
      <td data-label="Status">${it.is_active ? '<span class="badge green">Active</span>' : '<span class="badge gray">Inactive</span>'}</td>
      <td data-label="Actions">
        <button data-id="${it.id}" class="btn edit">Edit</button>
        <button data-id="${it.id}" class="btn toggle">${it.is_active ? 'Deactivate' : 'Activate'}</button>
        <button data-id="${it.id}" class="btn danger delete">Delete</button>
      </td>
    `;
    tbody.appendChild(tr);
  }

  tbody.querySelectorAll('button.edit').forEach(btn => btn.addEventListener('click', () => {
    const it = state.items.find(x => x.id == btn.dataset.id);
    $('#item-id').value = it.id;
    $('#item-name').value = it.name;
    $('#item-price').value = it.price;
    $('#item-desc').value = it.description || '';
    $('#item-stock').value = it.stock_qty ?? 0;
    $('#item-threshold').value = it.low_stock_threshold ?? 0;
    showToast('Loaded item for editing');
  }));

  tbody.querySelectorAll('button.toggle').forEach(btn => btn.addEventListener('click', async () => {
    const it = state.items.find(x => x.id == btn.dataset.id);
    await fetch(apiUrl(`/items/${it.id}`), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...it, is_active: it.is_active ? 0 : 1 }) });
    await loadItems();
    showToast('Status updated');
  }));

  tbody.querySelectorAll('button.delete').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('Delete this item?')) return;
    await fetch(apiUrl(`/items/${btn.dataset.id}`), { method: 'DELETE' });
    await loadItems();
    showToast('Item deleted', 'error');
  }));
}

$('#item-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('#item-id').value;
  const payload = {
    name: $('#item-name').value.trim(),
    price: Number($('#item-price').value),
    description: $('#item-desc').value.trim(),
    stock_qty: Number($('#item-stock').value) || 0,
    low_stock_threshold: Number($('#item-threshold').value) || 0,
  };
  if (!payload.name || isNaN(payload.price)) { showToast('Name and price required', 'error'); return; }
  if (id) {
    const it = state.items.find(x => x.id == id);
    await fetch(apiUrl(`/items/${id}`), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...it, ...payload }) });
  } else {
    await fetch(apiUrl('/items'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  }
  $('#item-form').reset();
  await loadItems();
  showToast('Item saved');
});

$('#item-reset').addEventListener('click', () => $('#item-form').reset());
$('#item-search').addEventListener('input', loadItems);
$('#show-active').addEventListener('change', loadItems);
$('#btn-refresh-items').addEventListener('click', loadItems);

// Billing
function renderBillItems() {
  const tbody = $('#bill-items-table tbody');
  tbody.innerHTML = '';
  const q = ($('#bill-search').value || '').toLowerCase();
  const filtered = state.items.filter(i => i.is_active && i.name.toLowerCase().includes(q));
  for (const it of filtered) {
    const tr = document.createElement('tr');
    const stock = Number(it.stock_qty || 0);
    const disabled = stock <= 0;
    tr.innerHTML = `
      <td data-label="Select"><input type="checkbox" data-id="${it.id}" ${disabled ? 'disabled' : ''} /></td>
      <td data-label="Name">${it.name}</td>
      <td data-label="Price">${Number(it.price).toFixed(2)}</td>
      <td data-label="Stock">${stock.toFixed(2)}</td>
      <td data-label="Add"><button class="btn add" data-id="${it.id}" ${disabled ? 'disabled' : ''}+ Add</button></td>
    `;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll('button.add').forEach(btn => btn.addEventListener('click', () => addToCart(Number(btn.dataset.id))));
}

$('#bill-search').addEventListener('input', renderBillItems);
$('#btn-add-selected').addEventListener('click', () => {
  $$('#bill-items-table tbody input[type="checkbox"]:checked').forEach(cb => addToCart(Number(cb.dataset.id)));
  showToast('Added selected to cart');
});

// Adjust stock quick action
$('#btn-adjust-stock').addEventListener('click', async () => {
  const id = Number($('#stock-delta-id').value);
  const delta = Number($('#stock-delta-val').value);
  if (!id || isNaN(delta)) { showToast('Enter valid Item ID and delta', 'error'); return; }
  const res = await fetch(`/api/items/${id}/adjust_stock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ delta }) });
  const data = await res.json();
  if (data.error) { showToast(data.error, 'error'); return; }
  showToast('Stock updated');
  await loadItems();
});

function qtyInCart(itemId) {
  return state.cart.find(c => c.item_id === itemId)?.quantity || 0;
}
function addToCart(itemId) {
  const item = state.items.find(x => x.id === itemId);
  if (!item) {
    showToast('Item not found', 'error');
    return;
  }
  
  const stock = Number(item.stock_qty || 0);
  const inCart = qtyInCart(itemId);
  
  if (stock <= 0) {
    showToast('Out of stock', 'error');
    return;
  }
  
  if (inCart + 1 > stock) { 
    showToast('Not enough stock', 'error'); 
    return; 
  }
  
  const existing = state.cart.find(c => c.item_id === itemId);
  if (existing) {
    existing.quantity += 1;
  } else {
    state.cart.push({ 
      item_id: itemId, 
      name: item.name, 
      unit_price: Number(item.price), 
      quantity: 1 
    });
  }
  
  renderCart();
  showToast(`Added ${item.name} to cart`);
}

function renderCart() {
  const tbody = $('#cart-table tbody');
  tbody.innerHTML = '';
  for (const c of state.cart) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td data-label="Name">${c.name}</td>
      <td data-label="Qty"><input type="number" min="1" step="1" value="${c.quantity}" data-id="${c.item_id}" class="input qty" /></td>
      <td data-label="Price">${c.unit_price.toFixed(2)}</td>
      <td data-label="Total">${(c.unit_price * c.quantity).toFixed(2)}</td>
      <td data-label="Remove"><button class="btn danger remove" data-id="${c.item_id}">Remove</button></td>
    `;
    tbody.appendChild(tr);
  }
  
  // Add event listeners after DOM is updated
  setTimeout(() => {
    tbody.querySelectorAll('input.qty').forEach(inp => {
      inp.addEventListener('change', (e) => {
        e.preventDefault();
        const id = Number(inp.dataset.id);
        const it = state.cart.find(c => c.item_id === id);
        const item = state.items.find(x => x.id === id);
        const stock = Number(item?.stock_qty || 0);
        let desired = Math.max(1, Number(inp.value) || 1);
        
        // Simple stock check - just check if desired quantity is available
        if (desired > stock) { 
          desired = stock; 
          showToast(`Stock limit reached. Available: ${stock}`, 'error'); 
        }
        
        if (desired <= 0) desired = 1;
        
        if (it) {
          it.quantity = desired;
        }
        inp.value = desired;
        
        // Re-render cart to ensure table is properly updated
        renderCart();
      });
      
      inp.addEventListener('blur', () => {
        // Validate on blur and fix if needed
        const id = Number(inp.dataset.id);
        const it = state.cart.find(c => c.item_id === id);
        if (it && inp.value != it.quantity) {
          inp.value = it.quantity;
        }
      });
    });
    
    tbody.querySelectorAll('button.remove').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.id);
        state.cart = state.cart.filter(c => c.item_id !== id);
        renderCart();
      });
    });
  }, 10);
  
  computeTotals();
}

function computeTotals() {
  const discount = Number($('#discount').value) || 0;
  let subtotal = 0;
  for (const c of state.cart) subtotal += c.unit_price * c.quantity;
  const taxable = Math.max(subtotal - discount, 0);
  const gst = Number(state.settings.gst_percent || 0);
  const tax = Math.round((taxable * gst) * 100) / 100 / 100; // percent to fraction
  const total = taxable + tax;
  $('#totals').innerText = `Subtotal: ${subtotal.toFixed(2)} | Discount: ${discount.toFixed(2)} | Tax (${gst}%): ${tax.toFixed(2)} | Total: ${total.toFixed(2)}`;
  
  // Update payment validation
  updatePaymentValidation(total);
  
  return { subtotal, discount, tax, total };
}

function updatePaymentValidation(orderTotal) {
  const cashPaid = Number($('#cash-paid').value) || 0;
  const onlinePaid = Number($('#online-paid').value) || 0;
  const udharAmount = Number($('#udhar-amount').value) || 0;
  const totalPayment = cashPaid + onlinePaid + udharAmount;
  
  $('#total-payment').value = totalPayment.toFixed(2);
  
  const validationDiv = $('#payment-validation');
  const difference = totalPayment - orderTotal;
  
  if (Math.abs(difference) < 0.01) {
    validationDiv.innerHTML = '<span style="color: #16a34a;">✅ Payment amounts match order total</span>';
  } else if (difference > 0.01) {
    validationDiv.innerHTML = `<span style="color: #ea580c;">⚠️ Overpayment by ₹${difference.toFixed(2)}</span>`;
  } else {
    validationDiv.innerHTML = `<span style="color: #dc2626;">❌ Short payment by ₹${Math.abs(difference).toFixed(2)}</span>`;
  }
}

$('#discount').addEventListener('input', computeTotals);

// Payment input event listeners
$('#cash-paid').addEventListener('input', computeTotals);
$('#online-paid').addEventListener('input', computeTotals);
$('#udhar-amount').addEventListener('input', computeTotals);

$('#btn-generate-bill').addEventListener('click', async () => {
  if (state.cart.length === 0) { showToast('Cart is empty', 'error'); return; }
  
  const cashPaid = Number($('#cash-paid').value) || 0;
  const onlinePaid = Number($('#online-paid').value) || 0;
  const udharAmount = Number($('#udhar-amount').value) || 0;
  
  // Determine payment type based on amounts
  let paymentType = 'Mixed';
  if (cashPaid > 0 && onlinePaid === 0 && udharAmount === 0) paymentType = 'Cash';
  else if (onlinePaid > 0 && cashPaid === 0 && udharAmount === 0) paymentType = 'Online';
  else if (udharAmount > 0 && cashPaid === 0 && onlinePaid === 0) paymentType = 'Udhar';
  
  const payload = { 
    items: state.cart.map(c => ({ item_id: c.item_id, quantity: c.quantity })), 
    discount: Number($('#discount').value) || 0,
    customer_name: $('#customer-name').value.trim() || '',
    customer_phone: $('#customer-phone').value.trim() || '',
    payment_type: paymentType,
    cash_paid: cashPaid,
    online_paid: onlinePaid,
    udhar_amount: udharAmount
  };
  
  let res, order;
  if (state.editingOrderId) {
    // Update existing order
    res = await fetch(`/api/orders/${state.editingOrderId}`, { 
      method: 'PUT', 
      headers: { 'Content-Type': 'application/json' }, 
      body: JSON.stringify(payload) 
    });
    order = await res.json();
    if (order.error) { showToast(order.error, 'error'); return; }
    
    // Reset editing mode
    state.editingOrderId = null;
    const generateBtn = $('#btn-generate-bill');
    generateBtn.innerHTML = '🧾 Generate Bill';
    generateBtn.classList.remove('editing');
    
    showToast('Order updated successfully');
  } else {
    // Create new order
    res = await fetch('/api/orders', { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' }, 
      body: JSON.stringify(payload) 
    });
    order = await res.json();
    if (order.error) { showToast(order.error, 'error'); return; }
    
    showToast('Bill generated');
  }
  
  renderBill(order);
  state.cart = [];
  renderCart();
  
  // Clear all billing fields
  clearBillingForm();
  
  showToast('Order completed and form cleared');
});

$('#btn-clear-form').addEventListener('click', () => {
  clearBillingForm();
  showToast('Form cleared');
});

function clearBillingForm() {
  // Clear customer form
  $('#customer-select').value = '';
  $('#customer-name').value = '';
  $('#customer-phone').value = '';
  $('#new-customer-section').style.display = 'none';
  
  // Clear payment fields
  $('#cash-paid').value = 0;
  $('#online-paid').value = 0;
  $('#udhar-amount').value = 0;
  $('#total-payment').value = '0.00';
  
  // Clear discount
  $('#discount').value = 0;
  
  // Clear validation
  $('#payment-validation').innerHTML = '';
  
  // Clear bill preview
  $('#bill-preview').innerHTML = `
    <div id="bill-header"></div>
    <div id="bill-body"></div>
    <div id="bill-footer"></div>
  `;
}

$('#btn-print').addEventListener('click', () => window.print());

function renderBill(order) {
  const settings = state.settings || {};
  const header = $('#bill-header');
  header.innerHTML = `
    <div><strong>${settings.shop_name || 'Shop Name'}</strong></div>
    <div>${settings.address || ''}</div>
    <div>Phone: ${settings.phone || ''}</div>
    <div>GST: ${settings.gst_number || ''}</div>
    <hr />
    <div>Biller: ${settings.biller_name || ''}</div>
    <div>Bill No: ${order.id} | Date: ${new Date(order.created_at).toLocaleString()}</div>
  `;

  const body = $('#bill-body');
  const oiTable = document.createElement('table');
  oiTable.innerHTML = `<thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody></tbody>`;
  const tbody = oiTable.querySelector('tbody');
  tbody.innerHTML = `<tr><td colspan="5">Subtotal: ${order.subtotal.toFixed(2)} | Discount: ${order.discount.toFixed(2)} | Tax: ${order.tax.toFixed(2)} | Total: ${order.total.toFixed(2)}</td></tr>`;

  body.innerHTML = '';
  body.appendChild(oiTable);

  const footer = $('#bill-footer');
  footer.innerHTML = `<strong>Total: ${order.total.toFixed(2)}</strong>`;
}

// Orders Management
async function loadOrders() {
  const range = $('#orders-range').value;
  const res = await fetch(`/api/orders?range=${range}`);
  const orders = await res.json();
  renderOrders(orders);
}

function renderOrders(orders) {
  const tbody = $('#orders-table tbody');
  tbody.innerHTML = '';
  
  for (const order of orders) {
    const tr = document.createElement('tr');
    const date = new Date(order.created_at);
    const dateStr = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
    
    tr.innerHTML = `
      <td>#${order.id}</td>
      <td>${order.customer_name || 'Guest'}</td>
      <td>${order.customer_phone || '-'}</td>
      <td><span class="badge ${order.payment_type === 'Cash' ? 'green' : order.payment_type === 'Udhar' ? 'orange' : 'blue'}">${order.payment_type}</span></td>
      <td>₹${Number(order.total).toFixed(2)}</td>
      <td>${dateStr}</td>
      <td>
        <button class="btn view" data-id="${order.id}">View</button>
        <button class="btn edit" data-id="${order.id}">Edit</button>
        <button class="btn danger delete" data-id="${order.id}">Delete</button>
      </td>
    `;
    tbody.appendChild(tr);
  }
  
  // Add event listeners
  tbody.querySelectorAll('button.view').forEach(btn => {
    btn.addEventListener('click', () => viewOrder(btn.dataset.id));
  });
  
  tbody.querySelectorAll('button.edit').forEach(btn => {
    btn.addEventListener('click', () => editOrder(btn.dataset.id));
  });
  
  tbody.querySelectorAll('button.delete').forEach(btn => {
    btn.addEventListener('click', () => deleteOrder(btn.dataset.id));
  });
}

async function viewOrder(orderId) {
  const res = await fetch(`/api/orders/${orderId}`);
  const order = await res.json();
  if (order.error) {
    showToast(order.error, 'error');
    return;
  }
  
  // Update cart with order items for bill preview
  state.cart = order.items.map(item => ({
    item_id: item.item_id,
    name: item.item_name,
    unit_price: item.unit_price,
    quantity: item.quantity
  }));
  
  // Set discount
  $('#discount').value = order.discount || 0;
  
  // Set customer details
  $('#customer-name').value = order.customer_name || '';
  $('#customer-phone').value = order.customer_phone || '';
  
  // Set payment split values
  $('#cash-paid').value = order.cash_paid || 0;
  $('#online-paid').value = order.online_paid || 0;
  $('#udhar-amount').value = order.udhar_amount || 0;
  
  // Switch to billing tab and render bill
  switchTab('billing');
  renderCart();
  renderBill(order);
  
  showToast('Order loaded for viewing');
}

async function editOrder(orderId) {
  const res = await fetch(`/api/orders/${orderId}`);
  const order = await res.json();
  if (order.error) {
    showToast(order.error, 'error');
    return;
  }
  
  // Update cart with order items
  state.cart = order.items.map(item => ({
    item_id: item.item_id,
    name: item.item_name,
    unit_price: item.unit_price,
    quantity: item.quantity
  }));
  
  // Set other values
  $('#discount').value = order.discount || 0;
  $('#customer-name').value = order.customer_name || '';
  $('#customer-phone').value = order.customer_phone || '';
  $('#payment-type').value = order.payment_type || 'Cash';
  
  // Store order ID for updating
  state.editingOrderId = orderId;
  
  // Switch to billing tab
  switchTab('billing');
  renderCart();
  
  // Change generate bill button to update order
  const generateBtn = $('#btn-generate-bill');
  generateBtn.innerHTML = '💾 Update Order';
  generateBtn.classList.add('editing');
  
  showToast('Order loaded for editing');
}

async function deleteOrder(orderId) {
  if (!confirm('Are you sure you want to delete this order? This action cannot be undone.')) {
    return;
  }
  
  const res = await fetch(`/api/orders/${orderId}`, { method: 'DELETE' });
  const result = await res.json();
  
  if (result.error) {
    showToast(result.error, 'error');
    return;
  }
  
  showToast('Order deleted successfully');
  await loadOrders();
}

$('#orders-range').addEventListener('change', loadOrders);
$('#btn-refresh-orders').addEventListener('click', loadOrders);

// Analytics
async function loadAnalytics() {
  const range = $('#range').value;
  const sumRes = await fetch(`/api/analytics/sales-summary?range=${range}`);
  const summary = await sumRes.json();
  $('#summary').innerText = `Orders: ${summary.orders_count} | Subtotal: ${Number(summary.subtotal).toFixed(2)} | Discount: ${Number(summary.discount).toFixed(2)} | Tax: ${Number(summary.tax).toFixed(2)} | Total: ${Number(summary.total).toFixed(2)}`;

  // Time series chart
  const tsRes = await fetch(`/api/analytics/sales-timeseries?range=${range}`);
  const series = await tsRes.json();
  drawSalesChart(series);

  const topRes = await fetch(`/api/analytics/top-products?range=${range}&limit=10`);
  const top = await topRes.json();
  const tbody = $('#top-products tbody');
  tbody.innerHTML = '';
  for (const row of top) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${row.name}</td><td>${row.total_qty}</td><td>${Number(row.revenue).toFixed(2)}</td>`;
    tbody.appendChild(tr);
  }
}

$('#btn-refresh-analytics').addEventListener('click', loadAnalytics);
$('#range').addEventListener('change', loadAnalytics);

// Settings
async function loadSettings() {
  const res = await fetch('/api/settings');
  const data = await res.json();
  state.settings = data || {};
  for (const k of ['shop_name','biller_name','gst_number','address','phone','gst_percent']) {
    const el = document.getElementById(k);
    if (el) el.value = data?.[k] ?? '';
  }
}

$('#settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    shop_name: $('#shop_name').value,
    biller_name: $('#biller_name').value,
    gst_number: $('#gst_number').value,
    address: $('#address').value,
    phone: $('#phone').value,
    gst_percent: Number($('#gst_percent').value) || 0,
  };
  const res = await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const saved = await res.json();
  state.settings = saved;
  showToast('Settings saved');
});

function drawSalesChart(series) {
  const canvas = document.getElementById('salesChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  // scale backing store for crispness
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const padding = { left: 40, right: 10, top: 10, bottom: 40 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;

  const labels = series.map(s => s.d);
  const values = series.map(s => Number(s.total));
  const maxVal = Math.max(10, ...values);

  // axes
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + innerH);
  ctx.lineTo(padding.left + innerW, padding.top + innerH);
  ctx.stroke();

  if (series.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.fillText('No data', padding.left + innerW/2 - 20, padding.top + innerH/2);
    return;
  }

  // bars
  const barGap = 8;
  const barW = Math.max(6, (innerW - (series.length - 1) * barGap) / series.length);
  ctx.fillStyle = '#0ea5e9';
  values.forEach((v, i) => {
    const x = padding.left + i * (barW + barGap);
    const h = (v / maxVal) * (innerH - 10);
    const y = padding.top + innerH - h;
    ctx.fillRect(x, y, barW, h);
  });

  // y-axis labels (0, mid, max)
  ctx.fillStyle = '#334155';
  ctx.font = '12px system-ui';
  const mid = maxVal / 2;
  ctx.fillText('0', 8, padding.top + innerH);
  ctx.fillText(String(Math.round(mid)), 8, padding.top + innerH - (innerH-10)/2);
  ctx.fillText(String(Math.round(maxVal)), 8, padding.top + 10);

  // x-axis labels (sparse)
  const step = Math.ceil(series.length / 6);
  labels.forEach((d, i) => {
    if (i % step !== 0 && i !== series.length - 1) return;
    const x = padding.left + i * (barW + barGap) + barW/2;
    ctx.save();
    ctx.translate(x, padding.top + innerH + 14);
    ctx.rotate(-Math.PI/6);
    ctx.textAlign = 'right';
    ctx.fillText(d, 0, 0);
    ctx.restore();
  });
}

// Customers Management
async function loadCustomers() {
  const q = $('#customer-search').value || '';
  const active = $('#show-active-customers').checked ? '&active=1' : '';
  const res = await fetch(`/api/customers?q=${encodeURIComponent(q)}${active}`);
  const customers = await res.json();
  state.customers = customers;
  renderCustomers();
  updateCustomerDropdown(); // Update billing dropdown
}

// Update customer dropdown in billing form
function updateCustomerDropdown() {
  const dropdown = $('#customer-select');
  if (!dropdown) return;
  
  // Clear existing options except the first one
  dropdown.innerHTML = '<option value="">-- Select Existing Customer --</option>';
  
  // Add active customers to dropdown
  const activeCustomers = (state.customers || []).filter(c => c.is_active);
  activeCustomers.forEach(customer => {
    const option = document.createElement('option');
    option.value = customer.id;
    option.textContent = `${customer.name}${customer.phone ? ` (${customer.phone})` : ''}`;
    dropdown.appendChild(option);
  });
}

function renderCustomers() {
  const tbody = $('#customers-table tbody');
  tbody.innerHTML = '';
  
  for (const customer of state.customers || []) {
    const tr = document.createElement('tr');
    const balanceDue = Number(customer.balance_due || 0);
    
    // Style based on balance due: red for debt, green for overpayment, normal for zero
    let balanceStyle = '';
    let balanceText = `₹${Math.abs(balanceDue).toFixed(2)}`;
    
    if (balanceDue > 0) {
      balanceStyle = 'color: #dc2626; font-weight: bold;';
      balanceText = `₹${balanceDue.toFixed(2)} (Due)`;
    } else if (balanceDue < 0) {
      balanceStyle = 'color: #16a34a; font-weight: bold;';
      balanceText = `₹${Math.abs(balanceDue).toFixed(2)} (Credit)`;
    } else {
      balanceStyle = 'color: #6b7280;';
      balanceText = `₹0.00 (Settled)`;
    }
    
    tr.innerHTML = `
      <td>${customer.id}</td>
      <td>${customer.name}</td>
      <td>${customer.phone || '-'}</td>
      <td style="${balanceStyle}">${balanceText}</td>
      <td>₹${Number(customer.total_purchased || 0).toFixed(2)}</td>
      <td>${customer.is_active ? '<span class="badge green">Active</span>' : '<span class="badge gray">Inactive</span>'}</td>
      <td>
        <button class="btn edit-customer" data-id="${customer.id}">Edit</button>
        <button class="btn toggle-customer" data-id="${customer.id}">${customer.is_active ? 'Deactivate' : 'Activate'}</button>
        <button class="btn danger delete-customer" data-id="${customer.id}">Delete</button>
      </td>
    `;
    tbody.appendChild(tr);
  }
  
  // Add event listeners
  tbody.querySelectorAll('button.edit-customer').forEach(btn => {
    btn.addEventListener('click', () => {
      const customer = state.customers.find(c => c.id == btn.dataset.id);
      $('#customer-crud-id').value = customer.id;
      $('#customer-crud-name').value = customer.name;
      $('#customer-crud-phone').value = customer.phone || '';
      $('#customer-crud-address').value = customer.address || '';
      showToast('Customer loaded for editing');
    });
  });
  
  tbody.querySelectorAll('button.toggle-customer').forEach(btn => {
    btn.addEventListener('click', async () => {
      const customer = state.customers.find(c => c.id == btn.dataset.id);
      await fetch(`/api/customers/${customer.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...customer, is_active: customer.is_active ? 0 : 1 })
      });
      await loadCustomers();
      showToast('Customer status updated');
    });
  });
  
  tbody.querySelectorAll('button.delete-customer').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this customer? This action cannot be undone.')) return;
      const res = await fetch(`/api/customers/${btn.dataset.id}`, { method: 'DELETE' });
      const result = await res.json();
      if (result.error) {
        showToast(result.error, 'error');
        return;
      }
      await loadCustomers();
      showToast('Customer deleted');
    });
  });
}

// Customer form submission
$('#customer-crud-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('#customer-crud-id').value;
  const payload = {
    name: $('#customer-crud-name').value.trim(),
    phone: $('#customer-crud-phone').value.trim(),
    address: $('#customer-crud-address').value.trim()
  };
  
  if (!payload.name) {
    showToast('Customer name is required', 'error');
    return;
  }
  
  try {
    let res;
    if (id) {
      // Update existing customer
      const customer = state.customers.find(c => c.id == id);
      res = await fetch(`/api/customers/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...customer, ...payload })
      });
    } else {
      // Create new customer
      res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
    
    const result = await res.json();
    if (result.error) {
      showToast(result.error, 'error');
      return;
    }
    
    $('#customer-crud-form').reset();
    await loadCustomers();
    showToast('Customer saved successfully');
  } catch (error) {
    showToast('Error saving customer', 'error');
    console.error(error);
  }
});

$('#customer-crud-reset').addEventListener('click', () => $('#customer-crud-form').reset());
$('#customer-search').addEventListener('input', loadCustomers);
$('#show-active-customers').addEventListener('change', loadCustomers);
$('#btn-refresh-customers').addEventListener('click', loadCustomers);

// Payment update functionality
$('#btn-update-payment').addEventListener('click', async () => {
  const customerId = Number($('#payment-customer-id').value);
  const amountPaid = Number($('#payment-amount').value) || 0;
  
  if (!customerId || amountPaid <= 0) {
    showToast('Please enter valid Customer ID and amount paid', 'error');
    return;
  }
  
  try {
    const res = await fetch(`/api/customers/${customerId}/update_balance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount_paid: amountPaid })
    });
    
    const result = await res.json();
    if (result.error) {
      showToast(result.error, 'error');
      return;
    }
    
    // Clear form
    $('#payment-customer-id').value = '';
    $('#payment-amount').value = '';
    
    await loadCustomers();
    
    // Show the message from the server (includes balance info)
    if (result.message) {
      showToast(result.message);
    } else {
      showToast(`Payment of ₹${amountPaid.toFixed(2)} updated for customer`);
    }
  } catch (error) {
    showToast('Error updating payment', 'error');
    console.error(error);
  }
});

// Sync all customers functionality
const addSyncAllButton = () => {
  const existingBtn = $('#btn-sync-all-customers');
  if (existingBtn) return; // Already added
  
  const actionsDiv = document.querySelector('#tab-customers .card-header .actions');
  if (actionsDiv) {
    const syncBtn = document.createElement('button');
    syncBtn.id = 'btn-sync-all-customers';
    syncBtn.className = 'btn';
    syncBtn.textContent = '🔄 Sync All';
    syncBtn.title = 'Recalculate all customer balances based on orders and payments';
    actionsDiv.appendChild(syncBtn);
    
    syncBtn.addEventListener('click', async () => {
      try {
        syncBtn.disabled = true;
        syncBtn.textContent = '⏳ Syncing...';
        
        const res = await fetch('/api/customers/sync-all', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        
        const result = await res.json();
        if (result.error) {
          showToast(result.error, 'error');
          return;
        }
        
        await loadCustomers();
        showToast(result.message || 'All customer balances synced successfully');
      } catch (error) {
        showToast('Error syncing customer balances', 'error');
        console.error(error);
      } finally {
        syncBtn.disabled = false;
        syncBtn.textContent = '🔄 Sync All';
      }
    });
  }
};

// Call this after DOM is ready
setTimeout(addSyncAllButton, 100);

// Customer selection dropdown handlers
$('#customer-select').addEventListener('change', function(e) {
  const customerId = e.target.value;
  
  if (!customerId) {
    // Clear fields if no customer selected
    $('#customer-name').value = '';
    $('#customer-phone').value = '';
    $('#new-customer-section').style.display = 'none';
    return;
  }
  
  // Find the selected customer
  const customer = state.customers.find(c => c.id == customerId);
  if (customer) {
    $('#customer-name').value = customer.name;
    $('#customer-phone').value = customer.phone || '';
    $('#new-customer-section').style.display = 'block';
    showToast(`Selected customer: ${customer.name}`);
  }
});

$('#btn-new-customer').addEventListener('click', function() {
  $('#customer-select').value = '';
  $('#customer-name').value = '';
  $('#customer-phone').value = '';
  $('#new-customer-section').style.display = 'block';
  $('#customer-name').focus();
  showToast('Ready to add new customer');
});

// Add mobile data labels for responsive tables
function addMobileTableLabels() {
  // Items table
  const itemsTable = document.getElementById('items-table');
  if (itemsTable) {
    const itemsLabels = ['Name', 'Price', 'Stock', 'Description', 'Status', 'Actions'];
    addDataLabelsToTable(itemsTable, itemsLabels);
  }

  // Bill items table
  const billItemsTable = document.getElementById('bill-items-table');
  if (billItemsTable) {
    const billItemsLabels = ['Select', 'Name', 'Price', 'Stock', 'Add'];
    addDataLabelsToTable(billItemsTable, billItemsLabels);
  }

  // Cart table
  const cartTable = document.getElementById('cart-table');
  if (cartTable) {
    const cartLabels = ['Name', 'Qty', 'Price', 'Total', 'Remove'];
    addDataLabelsToTable(cartTable, cartLabels);
  }

  // Orders table
  const ordersTable = document.getElementById('orders-table');
  if (ordersTable) {
    const ordersLabels = ['Bill No', 'Customer', 'Phone', 'Payment', 'Total', 'Date', 'Actions'];
    addDataLabelsToTable(ordersTable, ordersLabels);
  }

  // Customers table
  const customersTable = document.getElementById('customers-table');
  if (customersTable) {
    const customersLabels = ['ID', 'Name', 'Phone', 'Balance', 'Purchases', 'Status', 'Actions'];
    addDataLabelsToTable(customersTable, customersLabels);
  }

  // Top products table
  const topProductsTable = document.getElementById('top-products');
  if (topProductsTable) {
    const topProductsLabels = ['Product', 'Quantity', 'Revenue'];
    addDataLabelsToTable(topProductsTable, topProductsLabels);
  }
}

function addDataLabelsToTable(table, labels) {
  const rows = table.querySelectorAll('tbody tr');
  rows.forEach(row => {
    const cells = row.querySelectorAll('td');
    cells.forEach((cell, index) => {
      if (labels[index]) {
        cell.setAttribute('data-label', labels[index]);
      }
    });
  });
}

// Add mobile labels after tables are loaded
function callMobileLabelsAfterDelay() {
  setTimeout(() => {
    addMobileTableLabels();
  }, 100);
}

// Init
(async function init() {
  // Load configuration first
  await loadConfig();
  
  // Then load other data
  await loadSettings();
  await loadItems();
  await loadAnalytics();
  
  // Don't wait for orders to load initially
  loadOrders();
  loadCustomers();
  switchTab('billing');
  
  // Call mobile labels after initial load
  callMobileLabelsAfterDelay();
})();
