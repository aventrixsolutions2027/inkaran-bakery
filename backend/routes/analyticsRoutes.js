const express = require('express');
const { getPool } = require('../config/db');
const Bill = require('../models/Bill');
const Product = require('../models/Product');

const router = express.Router();

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function getTodayYMD() {
  const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
    dateStr: now.toISOString().slice(0, 10),
  };
}

function roundMoney(val) {
  return Math.round(Number(val || 0) * 100) / 100;
}

async function aggregateSalesRange(startDateTime, endDateTime) {
  const pool = getPool();

  const [
    [summaryRows],
    [itemsCountRows],
    [paymentRows],
    [categoryRows],
    [topProductRows],
  ] = await Promise.all([
    pool.execute(
      `SELECT
         COALESCE(SUM(net_total), 0) AS totalSales,
         COALESCE(SUM(discount_amount), 0) AS totalDiscount,
         COUNT(*) AS totalBills
       FROM bills
       WHERE billed_at >= ? AND billed_at <= ?`,
      [startDateTime, endDateTime]
    ),
    pool.execute(
      `SELECT COALESCE(SUM(bi.quantity), 0) AS totalItemsSold
       FROM bill_items bi
       INNER JOIN bills b ON b.id = bi.bill_id
       WHERE b.billed_at >= ? AND b.billed_at <= ?`,
      [startDateTime, endDateTime]
    ),
    pool.execute(
      `SELECT
         payment_method AS method,
         COALESCE(SUM(net_total), 0) AS amount,
         COUNT(*) AS count
       FROM bills
       WHERE billed_at >= ? AND billed_at <= ?
       GROUP BY payment_method
       ORDER BY amount DESC`,
      [startDateTime, endDateTime]
    ),
    pool.execute(
      `SELECT
         bi.category AS category,
         COALESCE(SUM(bi.line_total), 0) AS revenue,
         COALESCE(SUM(bi.quantity), 0) AS quantity
       FROM bill_items bi
       INNER JOIN bills b ON b.id = bi.bill_id
       WHERE b.billed_at >= ? AND b.billed_at <= ?
       GROUP BY bi.category
       ORDER BY revenue DESC`,
      [startDateTime, endDateTime]
    ),
    pool.execute(
      `SELECT
         bi.name AS name,
         MAX(bi.tamil_name) AS tamilName,
         MAX(bi.category) AS category,
         COALESCE(SUM(bi.line_total), 0) AS revenue,
         COALESCE(SUM(bi.quantity), 0) AS quantity
       FROM bill_items bi
       INNER JOIN bills b ON b.id = bi.bill_id
       WHERE b.billed_at >= ? AND b.billed_at <= ?
       GROUP BY bi.name
       ORDER BY revenue DESC
       LIMIT 10`,
      [startDateTime, endDateTime]
    ),
  ]);

  const rawSummary = summaryRows[0] || { totalSales: 0, totalDiscount: 0, totalBills: 0 };
  const totalSales = roundMoney(rawSummary.totalSales);
  const totalDiscount = roundMoney(rawSummary.totalDiscount);
  const totalBills = Number(rawSummary.totalBills || 0);
  const totalItemsSold = Number(itemsCountRows[0]?.totalItemsSold || 0);

  return {
    summary: {
      totalSales,
      totalDiscount,
      totalBills,
      totalItemsSold,
      averageBillValue: totalBills > 0 ? roundMoney(totalSales / totalBills) : 0,
    },
    paymentBreakdown: paymentRows.map((p) => ({
      method: p.method || 'Cash',
      amount: roundMoney(p.amount),
      count: Number(p.count || 0),
    })),
    categoryBreakdown: categoryRows.map((c) => ({
      category: c.category || 'Other',
      revenue: roundMoney(c.revenue),
      quantity: Number(c.quantity || 0),
    })),
    topProducts: topProductRows.map((p) => ({
      name: p.name,
      tamilName: p.tamilName || '',
      category: p.category,
      revenue: roundMoney(p.revenue),
      quantity: Number(p.quantity || 0),
    })),
  };
}

// GET /api/analytics/overview
router.get('/overview', async (_req, res, next) => {
  try {
    const today = getTodayYMD();
    const todayStart = `${today.dateStr} 00:00:00`;
    const todayEnd = `${today.dateStr} 23:59:59`;

    const monthStr = String(today.month).padStart(2, '0');
    const daysInMonth = new Date(Date.UTC(today.year, today.month, 0)).getUTCDate();
    const monthStart = `${today.year}-${monthStr}-01 00:00:00`;
    const monthEnd = `${today.year}-${monthStr}-${String(daysInMonth).padStart(2, '0')} 23:59:59`;

    const yearStart = `${today.year}-01-01 00:00:00`;
    const yearEnd = `${today.year}-12-31 23:59:59`;

    const [todayAgg, monthAgg, yearAgg, totalProducts, [yearsRes]] = await Promise.all([
      aggregateSalesRange(todayStart, todayEnd),
      aggregateSalesRange(monthStart, monthEnd),
      aggregateSalesRange(yearStart, yearEnd),
      Product.countAll(),
      getPool().execute('SELECT DISTINCT YEAR(billed_at) AS yearVal FROM bills ORDER BY yearVal DESC'),
    ]);

    const availableYears = yearsRes
      .map((y) => Number(y.yearVal))
      .filter((y) => Number.isFinite(y));
    if (!availableYears.includes(today.year)) {
      availableYears.unshift(today.year);
    }

    res.json({
      success: true,
      data: {
        todayDate: today.dateStr,
        today: todayAgg.summary,
        thisMonth: monthAgg.summary,
        thisYear: yearAgg.summary,
        totalProducts,
        lowStockCount: 0,
        lowStockProducts: [],
        availableYears,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/by-date?date=YYYY-MM-DD
router.get('/by-date', async (req, res, next) => {
  try {
    const today = getTodayYMD();
    const rawDate = String(req.query.date || today.dateStr).slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate);

    const year = match ? parseInt(match[1], 10) : today.year;
    const month = match ? Math.min(12, Math.max(1, parseInt(match[2], 10))) : today.month;
    const day = match ? parseInt(match[3], 10) : today.day;
    const monthStr = String(month).padStart(2, '0');
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const clampedDay = String(Math.min(daysInMonth, Math.max(1, day))).padStart(2, '0');
    const dateStr = `${year}-${monthStr}-${clampedDay}`;

    const dayStart = `${dateStr} 00:00:00`;
    const dayEnd = `${dateStr} 23:59:59`;

    const monthStart = `${year}-${monthStr}-01 00:00:00`;
    const monthEnd = `${year}-${monthStr}-${String(daysInMonth).padStart(2, '0')} 23:59:59`;

    const yearStart = `${year}-01-01 00:00:00`;
    const yearEnd = `${year}-12-31 23:59:59`;

    const [dayAgg, monthAgg, yearAgg] = await Promise.all([
      aggregateSalesRange(dayStart, dayEnd),
      aggregateSalesRange(monthStart, monthEnd),
      aggregateSalesRange(yearStart, yearEnd),
    ]);

    res.json({
      success: true,
      data: {
        date: dateStr,
        year,
        month,
        monthName: MONTH_NAMES[month - 1],
        daySummary: dayAgg.summary,
        monthSummary: monthAgg.summary,
        yearSummary: yearAgg.summary,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/daily?date=YYYY-MM-DD
router.get('/daily', async (req, res, next) => {
  try {
    const today = getTodayYMD();
    const dateStr = String(req.query.date || today.dateStr).slice(0, 10);
    const start = `${dateStr} 00:00:00`;
    const end = `${dateStr} 23:59:59`;

    const [base, [hourlyRes], billsResult] = await Promise.all([
      aggregateSalesRange(start, end),
      getPool().execute(
        `SELECT
           HOUR(billed_at) AS hourVal,
           COALESCE(SUM(net_total), 0) AS sales,
           COUNT(*) AS bills
         FROM bills
         WHERE billed_at >= ? AND billed_at <= ?
         GROUP BY HOUR(billed_at)
         ORDER BY hourVal ASC`,
        [start, end]
      ),
      Bill.findAll({ startDateTime: start, endDateTime: end, limit: 500 }),
    ]);

    const hourMap = new Map(hourlyRes.map((h) => [Number(h.hourVal), h]));
    const hourlyBreakdown = [];
    for (let h = 6; h <= 21; h += 1) {
      const found = hourMap.get(h);
      const label = `${String(h).padStart(2, '0')}:00`;
      hourlyBreakdown.push({
        hour: h,
        label,
        sales: found ? roundMoney(found.sales) : 0,
        bills: found ? Number(found.bills || 0) : 0,
      });
    }

    res.json({
      success: true,
      data: {
        date: dateStr,
        ...base,
        hourlyBreakdown,
        bills: billsResult.bills,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/monthly?year=YYYY&month=M
router.get('/monthly', async (req, res, next) => {
  try {
    const today = getTodayYMD();
    const year = parseInt(req.query.year, 10) || today.year;
    const month = Math.min(12, Math.max(1, parseInt(req.query.month, 10) || today.month));
    const monthStr = String(month).padStart(2, '0');
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

    const start = `${year}-${monthStr}-01 00:00:00`;
    const end = `${year}-${monthStr}-${String(daysInMonth).padStart(2, '0')} 23:59:59`;

    const pool = getPool();
    const [base, [dailySalesRes], [dailyItemsRes]] = await Promise.all([
      aggregateSalesRange(start, end),
      pool.execute(
        `SELECT
           DAY(billed_at) AS dayVal,
           COALESCE(SUM(net_total), 0) AS sales,
           COUNT(*) AS bills
         FROM bills
         WHERE billed_at >= ? AND billed_at <= ?
         GROUP BY DAY(billed_at)
         ORDER BY dayVal ASC`,
        [start, end]
      ),
      pool.execute(
        `SELECT
           DAY(b.billed_at) AS dayVal,
           COALESCE(SUM(bi.quantity), 0) AS itemsSold
         FROM bill_items bi
         INNER JOIN bills b ON b.id = bi.bill_id
         WHERE b.billed_at >= ? AND b.billed_at <= ?
         GROUP BY DAY(b.billed_at)`,
        [start, end]
      ),
    ]);

    const daySalesMap = new Map(dailySalesRes.map((d) => [Number(d.dayVal), d]));
    const dayItemsMap = new Map(dailyItemsRes.map((d) => [Number(d.dayVal), Number(d.itemsSold || 0)]));
    const dailyBreakdown = [];
    let activeDays = 0;

    for (let d = 1; d <= daysInMonth; d += 1) {
      const found = daySalesMap.get(d);
      const billsCount = found ? Number(found.bills || 0) : 0;
      if (billsCount > 0) activeDays += 1;
      dailyBreakdown.push({
        day: d,
        label: String(d),
        dateStr: `${year}-${monthStr}-${String(d).padStart(2, '0')}`,
        sales: found ? roundMoney(found.sales) : 0,
        bills: billsCount,
        itemsSold: dayItemsMap.get(d) || 0,
      });
    }

    res.json({
      success: true,
      data: {
        year,
        month,
        monthName: MONTH_NAMES[month - 1],
        activeDays,
        ...base,
        dailyBreakdown,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/yearly?year=YYYY
router.get('/yearly', async (req, res, next) => {
  try {
    const today = getTodayYMD();
    const year = parseInt(req.query.year, 10) || today.year;

    const start = `${year}-01-01 00:00:00`;
    const end = `${year}-12-31 23:59:59`;

    const pool = getPool();
    const [
      base,
      [monthlySalesRes],
      [monthlyItemsRes],
      [yearlySalesRes],
      [yearlyItemsRes],
    ] = await Promise.all([
      aggregateSalesRange(start, end),
      pool.execute(
        `SELECT
           MONTH(billed_at) AS monthVal,
           COALESCE(SUM(net_total), 0) AS sales,
           COUNT(*) AS bills
         FROM bills
         WHERE billed_at >= ? AND billed_at <= ?
         GROUP BY MONTH(billed_at)
         ORDER BY monthVal ASC`,
        [start, end]
      ),
      pool.execute(
        `SELECT
           MONTH(b.billed_at) AS monthVal,
           COALESCE(SUM(bi.quantity), 0) AS itemsSold
         FROM bill_items bi
         INNER JOIN bills b ON b.id = bi.bill_id
         WHERE b.billed_at >= ? AND b.billed_at <= ?
         GROUP BY MONTH(b.billed_at)`,
        [start, end]
      ),
      pool.execute(
        `SELECT
           YEAR(billed_at) AS yearVal,
           COALESCE(SUM(net_total), 0) AS sales,
           COUNT(*) AS bills
         FROM bills
         GROUP BY YEAR(billed_at)
         ORDER BY yearVal ASC`
      ),
      pool.execute(
        `SELECT
           YEAR(b.billed_at) AS yearVal,
           COALESCE(SUM(bi.quantity), 0) AS itemsSold
         FROM bill_items bi
         INNER JOIN bills b ON b.id = bi.bill_id
         GROUP BY YEAR(b.billed_at)`
      ),
    ]);

    const monthSalesMap = new Map(monthlySalesRes.map((m) => [Number(m.monthVal), m]));
    const monthItemsMap = new Map(monthlyItemsRes.map((m) => [Number(m.monthVal), Number(m.itemsSold || 0)]));
    const monthlyBreakdown = [];
    let activeMonths = 0;

    for (let m = 1; m <= 12; m += 1) {
      const found = monthSalesMap.get(m);
      const billsCount = found ? Number(found.bills || 0) : 0;
      if (billsCount > 0) activeMonths += 1;
      monthlyBreakdown.push({
        month: m,
        label: MONTH_NAMES[m - 1],
        sales: found ? roundMoney(found.sales) : 0,
        bills: billsCount,
        itemsSold: monthItemsMap.get(m) || 0,
      });
    }

    const yearItemsMap = new Map(yearlyItemsRes.map((y) => [Number(y.yearVal), Number(y.itemsSold || 0)]));

    res.json({
      success: true,
      data: {
        year,
        activeMonths,
        ...base,
        monthlyBreakdown,
        yearlyComparison: yearlySalesRes.map((y) => {
          const yVal = Number(y.yearVal);
          return {
            year: yVal,
            sales: roundMoney(y.sales),
            bills: Number(y.bills || 0),
            itemsSold: yearItemsMap.get(yVal) || 0,
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
