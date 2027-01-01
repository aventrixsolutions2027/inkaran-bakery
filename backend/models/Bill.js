const { getPool } = require('../config/db');

const TZ_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Convert a Date (or date-like value) into a +05:30 DATETIME string 'YYYY-MM-DD HH:MM:SS'.
 */
function toMySqlDateTime(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const shifted = new Date(safeDate.getTime() + TZ_OFFSET_MS);
  return shifted.toISOString().slice(0, 19).replace('T', ' ');
}

function mapBillItem(row) {
  return {
    productId: row.product_id ? String(row.product_id) : undefined,
    name: row.name,
    tamilName: row.tamil_name || '',
    category: row.category,
    unit: row.unit || 'pc',
    quantity: Number(row.quantity),
    unitPrice: Number(row.unit_price),
    lineTotal: Number(row.line_total),
  };
}

function mapBill(row, items = []) {
  if (!row) return null;
  return {
    _id: String(row.id),
    id: row.id,
    invoiceNumber: row.invoice_number,
    items,
    subtotal: Number(row.subtotal),
    discountType: row.discount_type || 'flat',
    discountValue: Number(row.discount_value || 0),
    discountAmount: Number(row.discount_amount || 0),
    netTotal: Number(row.net_total),
    paymentMethod: row.payment_method || 'Cash',
    cashReceived: Number(row.cash_received || 0),
    balance: Number(row.balance || 0),
    customerName: row.customer_name || 'Walk-in Customer',
    customerPhone: row.customer_phone || '',
    cashierName: row.cashier_name || 'Counter 01',
    notes: row.notes || '',
    billedAt: row.billed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function attachItemsToBills(billRows) {
  if (!billRows || billRows.length === 0) return [];
  const billIds = billRows.map((b) => b.id);
  const placeholders = billIds.map(() => '?').join(',');
  const [itemRows] = await getPool().execute(
    `SELECT * FROM bill_items WHERE bill_id IN (${placeholders}) ORDER BY id ASC`,
    billIds
  );

  const itemsByBillId = new Map();
  for (const itemRow of itemRows) {
    if (!itemsByBillId.has(itemRow.bill_id)) {
      itemsByBillId.set(itemRow.bill_id, []);
    }
    itemsByBillId.get(itemRow.bill_id).push(mapBillItem(itemRow));
  }

  return billRows.map((b) => mapBill(b, itemsByBillId.get(b.id) || []));
}

async function getLastInvoiceNumberByPrefix(prefix) {
  const [rows] = await getPool().execute(
    'SELECT invoice_number FROM bills WHERE invoice_number LIKE ? ORDER BY invoice_number DESC LIMIT 1',
    [`${prefix}%`]
  );
  return rows[0]?.invoice_number || null;
}

function buildFilterWhere({ search, paymentMethod, startDate, endDate, startDateTime, endDateTime } = {}) {
  const conditions = [];
  const params = [];

  if (paymentMethod && paymentMethod !== 'All') {
    conditions.push('payment_method = ?');
    params.push(paymentMethod);
  }

  if (search && String(search).trim()) {
    const like = `%${String(search).trim()}%`;
    conditions.push('(invoice_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)');
    params.push(like, like, like);
  }

  if (startDateTime) {
    conditions.push('billed_at >= ?');
    params.push(startDateTime);
  } else if (startDate) {
    conditions.push('billed_at >= ?');
    params.push(`${String(startDate).slice(0, 10)} 00:00:00`);
  }

  if (endDateTime) {
    conditions.push('billed_at <= ?');
    params.push(endDateTime);
  } else if (endDate) {
    conditions.push('billed_at <= ?');
    params.push(`${String(endDate).slice(0, 10)} 23:59:59`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
}

async function findAll({ search, paymentMethod, startDate, endDate, startDateTime, endDateTime, limit = 100, page } = {}) {
  const { whereClause, params } = buildFilterWhere({
    search,
    paymentMethod,
    startDate,
    endDate,
    startDateTime,
    endDateTime,
  });

  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const hasPagination = page !== undefined && page !== '';

  if (hasPagination) {
    const [countRows] = await getPool().execute(
      `SELECT COUNT(*) AS total FROM bills ${whereClause}`,
      params
    );
    const total = Number(countRows[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const safePage = Math.min(Math.max(parseInt(page, 10) || 1, 1), totalPages);
    const offset = (safePage - 1) * safeLimit;

    const [billRows] = await getPool().execute(
      `SELECT * FROM bills ${whereClause} ORDER BY billed_at DESC LIMIT ${safeLimit} OFFSET ${offset}`,
      params
    );
    const bills = await attachItemsToBills(billRows);
    return {
      bills,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages,
      },
    };
  }

  const [billRows] = await getPool().execute(
    `SELECT * FROM bills ${whereClause} ORDER BY billed_at DESC LIMIT ${safeLimit}`,
    params
  );
  const bills = await attachItemsToBills(billRows);
  return { bills, pagination: null };
}

async function findById(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const [billRows] = await getPool().execute('SELECT * FROM bills WHERE id = ? LIMIT 1', [numId]);
  if (billRows.length === 0) return null;
  const [withItems] = await attachItemsToBills(billRows);
  return withItems;
}

async function createWithItems(billData) {
  const pool = getPool();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const billedAtStr = toMySqlDateTime(billData.billedAt || new Date());
    const [billRes] = await connection.execute(
      `INSERT INTO bills
        (invoice_number, subtotal, discount_type, discount_value, discount_amount, net_total,
         payment_method, cash_received, balance, customer_name, customer_phone, cashier_name, notes, billed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(billData.invoiceNumber).trim().toUpperCase(),
        Number(billData.subtotal || 0),
        billData.discountType === 'percent' ? 'percent' : 'flat',
        Number(billData.discountValue || 0),
        Number(billData.discountAmount || 0),
        Number(billData.netTotal || 0),
        ['Cash', 'Card', 'QR'].includes(billData.paymentMethod) ? billData.paymentMethod : 'Cash',
        Number(billData.cashReceived || 0),
        Number(billData.balance || 0),
        String(billData.customerName || 'Walk-in Customer').trim(),
        String(billData.customerPhone || '').trim(),
        String(billData.cashierName || 'Counter 01').trim(),
        String(billData.notes || '').trim(),
        billedAtStr,
      ]
    );

    const billId = billRes.insertId;

    // Resolve valid product IDs so foreign key constraint never fails on stale cart IDs
    const candidateProductIds = billData.items
      .map((item) => Number(item.productId))
      .filter((id) => Number.isInteger(id) && id > 0);

    const validProductIdSet = new Set();
    if (candidateProductIds.length > 0) {
      const uniqueIds = Array.from(new Set(candidateProductIds));
      const placeholders = uniqueIds.map(() => '?').join(',');
      const [existingProds] = await connection.execute(
        `SELECT id FROM products WHERE id IN (${placeholders})`,
        uniqueIds
      );
      for (const row of existingProds) {
        validProductIdSet.add(Number(row.id));
      }
    }

    for (const item of billData.items) {
      const rawPid = Number(item.productId);
      const safeProductId = validProductIdSet.has(rawPid) ? rawPid : null;
      await connection.execute(
        `INSERT INTO bill_items
          (bill_id, product_id, name, tamil_name, category, unit, quantity, unit_price, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          billId,
          safeProductId,
          String(item.name).trim(),
          String(item.tamilName || '').trim(),
          String(item.category || 'Bread & Buns').trim(),
          String(item.unit || 'pc').trim(),
          Math.round(Number(item.quantity)),
          Number(item.unitPrice),
          Number(item.lineTotal),
        ]
      );
    }

    await connection.commit();
    return findById(billId);
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function deleteAll() {
  await getPool().execute('DELETE FROM bill_items');
  await getPool().execute('DELETE FROM bills');
}

module.exports = {
  toMySqlDateTime,
  getLastInvoiceNumberByPrefix,
  findAll,
  findById,
  createWithItems,
  deleteAll,
};
