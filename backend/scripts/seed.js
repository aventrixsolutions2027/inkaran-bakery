require('dotenv').config();
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { connectDB, closeDB } = require('../config/db');
const Product = require('../models/Product');
const Bill = require('../models/Bill');
const User = require('../models/User');

const EXTRA_PRODUCTS = [
  // Malwatta Sweets (left-side prices from invoice)
  { name: 'Malwatta Date Cake', tamilName: 'மல்வத்தை டேட் கேக்', category: 'Cakes', price: 950, unit: 'pc', image: '/images/products/butter-cake-slice.jpg' },
  { name: 'Malwatta Fruit Cake', tamilName: 'மல்வத்தை புரூட் கேக்', category: 'Cakes', price: 1380, unit: 'pc', image: '/images/products/celebration-cake.jpg' },
  { name: 'Malwatta Ribbon Cake', tamilName: 'மல்வத்தை ரிபன் கேக்', category: 'Cakes', price: 1450, unit: 'pc', image: '/images/products/birthday-cake.jpg' },
  { name: 'Malwatta Chocolate Roll', tamilName: 'மல்வத்தை சொக்லட் ரோல்', category: 'Cakes', price: 1650, unit: 'pc', image: '/images/products/cbl-swiss-roll.jpg' },
  { name: 'Malwatta Chocolate Icing (M)', tamilName: 'மல்வத்தை சொக்லட் ஐசிங் (M)', category: 'Cakes', price: 1550, unit: 'pc', image: '/images/products/chocolate-cake.jpg' },
  { name: 'Malwatta Strawberry Icing (L/M)', tamilName: 'மல்வத்தை ஸ்ட்ரோபெரி ஐசிங் (L/M)', category: 'Cakes', price: 1850, unit: 'pc', image: '/images/products/celebration-cake.jpg' },
  // Ebiron receipt item
  { name: 'Ebiron Corn Bites 80g', tamilName: 'எபிரோன் கோர்ன் பைட்ஸ் 80g', category: 'Pastries & Savories', price: 200, unit: 'pkt', image: '/images/products/cassava-chips-real.jpg' },
  // Anchor Milk Powder
  { name: 'Anchor Milk Powder', tamilName: 'ஆங்கர் பால்மா', category: 'Beverages', price: 1370, unit: 'pkt', image: '/images/products/anchor-milk-powder.jpg' },
];

const FALLBACK_SAMPLE_PRODUCTS = [
  { name: 'Sandwich Bread (450g)', tamilName: 'சாண்ட்விச் பாண்', category: 'Bread & Buns', price: 180, unit: 'loaf', image: '/images/products/bread.jpg' },
  { name: 'Roast Paan', tamilName: 'ரோஸ்ட் பாண்', category: 'Bread & Buns', price: 140, unit: 'loaf', image: '/images/products/roast-paan.jpg' },
  { name: 'Seeni Sambol Bun', tamilName: 'சீனி சம்பல் பணிஸ்', category: 'Bread & Buns', price: 90, unit: 'pc', image: '/images/products/buns.jpg' },
  { name: 'Cream Bun', tamilName: 'கிரீம் பணிஸ்', category: 'Bread & Buns', price: 110, unit: 'pc', image: '/images/products/cream-bun.jpg' },
  { name: 'Jam Bun', tamilName: 'ஜாம் பணிஸ்', category: 'Bread & Buns', price: 85, unit: 'pc', image: '/images/products/jam-bun.jpg' },
  { name: 'Fish Bun', tamilName: 'மீன் பணிஸ்', category: 'Pastries & Savories', price: 120, unit: 'pc', image: '/images/products/fish-bun.jpg' },
  { name: 'Chicken Roll', tamilName: 'சிக்கன் ரோல்', category: 'Pastries & Savories', price: 160, unit: 'pc', image: '/images/products/chicken-roll.jpg' },
  { name: 'Vegetable Samosa', tamilName: 'மரக்கறி சமோசா', category: 'Pastries & Savories', price: 80, unit: 'pc', image: '/images/products/samosa.jpg' },
  { name: 'Egg Puff Pastry', tamilName: 'முட்டை பேஸ்ட்ரி', category: 'Pastries & Savories', price: 130, unit: 'pc', image: '/images/products/egg-puff.jpg' },
  { name: 'Butter Croissant', tamilName: 'பட்டர் குரோசண்ட்', category: 'Pastries & Savories', price: 220, unit: 'pc', image: '/images/products/pastries.jpg' },
  { name: 'Ceylon Milk Tea', tamilName: 'பால் தேநீர்', category: 'Beverages', price: 120, unit: 'cup', image: '/images/products/milk-tea.jpg' },
  { name: 'Iced Coffee', tamilName: 'ஐஸ் கோப்பி', category: 'Beverages', price: 220, unit: 'bottle', image: '/images/products/iced-coffee.jpg' },
  ...EXTRA_PRODUCTS,
];

function loadProductsFromExcel() {
  const candidates = [
    path.resolve(__dirname, '../../Inkaran-Bakery-Products.xlsx'),
    path.resolve(__dirname, '../Inkaran-Bakery-Products.xlsx'),
  ];
  const excelPath = candidates.find((p) => fs.existsSync(p));
  if (!excelPath) return null;

  const workbook = XLSX.readFile(excelPath);
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) return null;

  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' });
  const parsed = rows
    .map((row) => ({
      name: String(row.Name || row.name || '').trim(),
      tamilName: String(row['Tamil Name'] || row.tamilName || '').trim(),
      category: String(row.Category || row.category || 'Bread & Buns').trim(),
      price: Number(row.Price ?? row.price ?? 0) || 0,
      unit: String(row.Unit || row.unit || 'pc').trim(),
      image: String(row.Image || row.image || '/images/products/buns.png').trim(),
      isAvailable: true,
    }))
    .filter((p) => p.name);

  if (parsed.length === 0) return null;

  const byName = new Map(parsed.map((p) => [p.name.toLowerCase(), p]));
  for (const extra of EXTRA_PRODUCTS) {
    byName.set(extra.name.toLowerCase(), { ...extra, isAvailable: true });
  }

  return { excelPath, products: Array.from(byName.values()) };
}

async function seedDatabase() {
  await connectDB();

  console.log('Clearing existing users, products, and bills...');
  await Bill.deleteAll();
  await Product.deleteAll();
  await User.deleteAll();

  console.log('Creating Admin and User accounts...');
  await User.create({
    username: 'admin',
    fullName: 'Inkaran Admin',
    role: 'admin',
    passwordHash: User.hashPassword('admin123'),
  });
  await User.create({
    username: 'user',
    fullName: 'Counter Staff',
    role: 'user',
    passwordHash: User.hashPassword('user123'),
  });

  const excelData = loadProductsFromExcel();
  const productsToInsert = excelData ? excelData.products : FALLBACK_SAMPLE_PRODUCTS;
  console.log(
    excelData
      ? `Inserting ${productsToInsert.length} Inkaran Bakery products from ${path.basename(excelData.excelPath)} + extra items...`
      : `Inserting ${productsToInsert.length} fallback sample products...`
  );

  for (const product of productsToInsert) {
    await Product.create(product);
  }

  console.log('Seed completed successfully! (Admin: admin/admin123 | User: user/user123)');
  await closeDB();
}

seedDatabase().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
