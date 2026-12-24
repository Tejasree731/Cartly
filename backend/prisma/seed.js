import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

async function main() {
  console.log("Seeding Cartly database...");

  // 1. Users
  const adminPassword = await bcrypt.hash("admin123", 10);
  const cashierPassword = await bcrypt.hash("cashier123", 10);

  const admin = await prisma.user.upsert({
    where: { email: "admin@cartly.local" },
    update: {},
    create: {
      name: "Aarav Sharma",
      email: "admin@cartly.local",
      password: adminPassword,
      role: "ADMIN",
      isVerified: true
    }
  });

  const cashier = await prisma.user.upsert({
    where: { email: "cashier@cartly.local" },
    update: {},
    create: {
      name: "Priya Nair",
      email: "cashier@cartly.local",
      password: cashierPassword,
      role: "CASHIER",
      isVerified: true
    }
  });

  // 2. Categories
  const categoryDefs = [
    { name: "Beverages", description: "Juices, soft drinks, tea, coffee, and bottled water" },
    { name: "Dairy & Bakery", description: "Fresh milk, curd, paneer, butter, bread, and eggs" },
    { name: "Snacks", description: "Chips, biscuits, namkeen, chocolates, and instant noodles" },
    { name: "Pantry Staples", description: "Rice, atta, dal, cooking oils, sugar, and spices" },
    { name: "Personal Care", description: "Soaps, shampoos, toothpaste, and skincare essentials" },
    { name: "Household", description: "Detergents, dishwash liquids, cleaners, and paper goods" }
  ];

  const categories = {};
  for (const def of categoryDefs) {
    categories[def.name] = await prisma.category.upsert({
      where: { name: def.name },
      update: { description: def.description, isActive: true },
      create: def
    });
  }

  // 3. Suppliers
  const supplierDefs = [
    { name: "FreshFarm Distributors", email: "orders@freshfarm.in", phone: "9848011223", address: "Begumpet, Hyderabad" },
    { name: "Deccan FMCG Traders", email: "supply@deccanfmcg.in", phone: "9848022334", address: "Secunderabad, Telangana" },
    { name: "GreenHarvest Foods", email: "sales@greenharvest.in", phone: "9848033445", address: "Gachibowli, Hyderabad" },
    { name: "Apex Consumer Goods", email: "b2b@apexcpg.in", phone: "9848044556", address: "Kukatpally, Hyderabad" }
  ];

  const suppliers = {};
  for (const def of supplierDefs) {
    suppliers[def.name] = await prisma.supplier.upsert({
      where: { email: def.email },
      update: { name: def.name, phone: def.phone, address: def.address, isActive: true },
      create: def
    });
  }

  // 4. Products (with realistic INR prices and a few low-stock/out-of-stock examples)
  const productDefs = [
    { name: "Classic Filter Coffee 250g", sku: "BEV-001", barcode: "8901001000011", buyPrice: 135, sellPrice: 185, stock: 18, minStock: 15, leadTimeDays: 3, cat: "Beverages", sup: "Deccan FMCG Traders", baseDaily: 4 },
    { name: "Assam Gold Tea 500g", sku: "BEV-002", barcode: "8901001000028", buyPrice: 210, sellPrice: 280, stock: 42, minStock: 12, leadTimeDays: 4, cat: "Beverages", sup: "Deccan FMCG Traders", baseDaily: 3 },
    { name: "Mango Juice Tetra 1L", sku: "BEV-003", barcode: "8901001000035", buyPrice: 78, sellPrice: 110, stock: 8, minStock: 20, leadTimeDays: 2, cat: "Beverages", sup: "FreshFarm Distributors", baseDaily: 7 },
    { name: "Toned Fresh Milk 1L", sku: "DRY-001", barcode: "8901002000012", buyPrice: 48, sellPrice: 58, stock: 28, minStock: 25, leadTimeDays: 1, cat: "Dairy & Bakery", sup: "FreshFarm Distributors", baseDaily: 12 },
    { name: "Malai Paneer 200g", sku: "DRY-002", barcode: "8901002000029", buyPrice: 68, sellPrice: 92, stock: 6, minStock: 12, leadTimeDays: 2, cat: "Dairy & Bakery", sup: "FreshFarm Distributors", baseDaily: 5 },
    { name: "Whole Wheat Bread 400g", sku: "DRY-003", barcode: "8901002000036", buyPrice: 32, sellPrice: 45, stock: 22, minStock: 15, leadTimeDays: 1, cat: "Dairy & Bakery", sup: "FreshFarm Distributors", baseDaily: 8 },
    { name: "Salted Butter 500g", sku: "DRY-004", barcode: "8901002000043", buyPrice: 225, sellPrice: 275, stock: 0, minStock: 10, leadTimeDays: 2, cat: "Dairy & Bakery", sup: "FreshFarm Distributors", baseDaily: 3 },
    { name: "Masala Potato Chips 90g", sku: "SNK-001", barcode: "8901003000013", buyPrice: 18, sellPrice: 30, stock: 95, minStock: 30, leadTimeDays: 3, cat: "Snacks", sup: "Apex Consumer Goods", baseDaily: 10 },
    { name: "Butter Cookies Pack 200g", sku: "SNK-002", barcode: "8901003000020", buyPrice: 38, sellPrice: 60, stock: 54, minStock: 20, leadTimeDays: 3, cat: "Snacks", sup: "Apex Consumer Goods", baseDaily: 6 },
    { name: "Instant Noodles 4-Pack", sku: "SNK-003", barcode: "8901003000037", buyPrice: 42, sellPrice: 56, stock: 14, minStock: 18, leadTimeDays: 3, cat: "Snacks", sup: "Deccan FMCG Traders", baseDaily: 7 },
    { name: "Premium Basmati Rice 5kg", sku: "PAN-001", barcode: "8901004000014", buyPrice: 480, sellPrice: 620, stock: 26, minStock: 10, leadTimeDays: 5, cat: "Pantry Staples", sup: "GreenHarvest Foods", baseDaily: 2 },
    { name: "Chakki Fresh Atta 5kg", sku: "PAN-002", barcode: "8901004000021", buyPrice: 195, sellPrice: 245, stock: 34, minStock: 15, leadTimeDays: 4, cat: "Pantry Staples", sup: "GreenHarvest Foods", baseDaily: 4 },
    { name: "Sunflower Cooking Oil 1L", sku: "PAN-003", barcode: "8901004000038", buyPrice: 112, sellPrice: 145, stock: 12, minStock: 18, leadTimeDays: 4, cat: "Pantry Staples", sup: "GreenHarvest Foods", baseDaily: 5 },
    { name: "Toor Dal Unpolished 1kg", sku: "PAN-004", barcode: "8901004000045", buyPrice: 125, sellPrice: 165, stock: 38, minStock: 14, leadTimeDays: 5, cat: "Pantry Staples", sup: "GreenHarvest Foods", baseDaily: 3 },
    { name: "Herbal Bath Soap 3-Pack", sku: "PRC-001", barcode: "8901005000015", buyPrice: 78, sellPrice: 115, stock: 46, minStock: 15, leadTimeDays: 4, cat: "Personal Care", sup: "Apex Consumer Goods", baseDaily: 4 },
    { name: "Fresh Mint Toothpaste 150g", sku: "PRC-002", barcode: "8901005000022", buyPrice: 62, sellPrice: 95, stock: 9, minStock: 12, leadTimeDays: 3, cat: "Personal Care", sup: "Apex Consumer Goods", baseDaily: 3 },
    { name: "Liquid Laundry Detergent 1L", sku: "HSH-001", barcode: "8901006000016", buyPrice: 155, sellPrice: 220, stock: 29, minStock: 10, leadTimeDays: 4, cat: "Household", sup: "Deccan FMCG Traders", baseDaily: 2 },
    { name: "Lemon Dishwash Gel 500ml", sku: "HSH-002", barcode: "8901006000023", buyPrice: 74, sellPrice: 110, stock: 31, minStock: 12, leadTimeDays: 3, cat: "Household", sup: "Deccan FMCG Traders", baseDaily: 3 }
  ];

  const products = [];
  for (const def of productDefs) {
    const product = await prisma.product.upsert({
      where: { sku: def.sku },
      update: {},
      create: {
        name: def.name,
        sku: def.sku,
        barcode: def.barcode,
        buyPrice: def.buyPrice,
        sellPrice: def.sellPrice,
        stock: def.stock,
        minStock: def.minStock,
        leadTimeDays: def.leadTimeDays,
        categoryId: categories[def.cat].id,
        supplierId: suppliers[def.sup].id
      }
    });
    products.push({ ...product, baseDaily: def.baseDaily });
  }

  // 5. Customers
  const customerDefs = [
    { name: "Ananya Reddy", phone: "9000111222", email: "ananya.r@example.com", address: "Banjara Hills, Hyderabad" },
    { name: "Rohan Kulkarni", phone: "9000222333", email: "rohan.k@example.com", address: "Madhapur, Hyderabad" },
    { name: "Meera Iyer", phone: "9000333444", email: "meera.i@example.com", address: "Jubilee Hills, Hyderabad" },
    { name: "Karthik Rao", phone: "9000444555", email: "karthik.r@example.com", address: "Kondapur, Hyderabad" },
    { name: "Sneha Patel", phone: "9000555666", email: "sneha.p@example.com", address: "Ameerpet, Hyderabad" },
    { name: "Vikram Verma", phone: "9000666777", email: "vikram.v@example.com", address: "Hitech City, Hyderabad" }
  ];

  const customers = [];
  for (const def of customerDefs) {
    const customer = await prisma.customer.upsert({
      where: { phone: def.phone },
      update: {},
      create: def
    });
    customers.push(customer);
  }

  // 6. Seed 120 days of seasonal sales history only if no sales exist yet
  const existingSalesCount = await prisma.sale.count();
  if (existingSalesCount === 0) {
    console.log("Generating 120 days of realistic retail sales history...");
    const rand = seededRandom(42);
    const paymentMethods = ["UPI", "UPI", "UPI", "CARD", "CARD", "CASH"];
    const now = new Date();
    let seq = 1;

    for (let dayOffset = 120; dayOffset >= 0; dayOffset--) {
      const date = new Date(now);
      date.setUTCHours(10, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - dayOffset);

      const dow = date.getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      const isPayday = date.getUTCDate() <= 7 || date.getUTCDate() >= 28;
      const ordersToday = Math.floor((isWeekend ? 7 : 4) + (isPayday ? 2 : 0) + rand() * 3);

      for (let o = 0; o < ordersToday; o++) {
        const orderTime = new Date(date.getTime() + Math.floor(rand() * 10 * 3600 * 1000));
        const itemCount = 2 + Math.floor(rand() * 4);
        const chosenIds = new Set();
        const items = [];
        let subtotal = 0;

        for (let i = 0; i < itemCount; i++) {
          const p = products[Math.floor(rand() * products.length)];
          if (chosenIds.has(p.id)) continue;
          chosenIds.add(p.id);
          const qty = Math.max(1, Math.round((p.baseDaily / 4) * (isWeekend ? 1.4 : 1) * (0.6 + rand() * 0.9)));
          const price = Number(p.sellPrice);
          subtotal += price * qty;
          items.push({ productId: p.id, quantity: qty, unitPrice: price });
        }

        if (items.length === 0) continue;

        const discount = rand() < 0.25 ? Math.round(subtotal * 0.05) : 0;
        const tax = Math.round((subtotal - discount) * 0.05 * 100) / 100;
        const total = Math.round((subtotal - discount + tax) * 100) / 100;
        const ymd = orderTime.toISOString().slice(0, 10).replace(/-/g, "");
        const invoiceNumber = `INV-${ymd}-${String(seq++).padStart(5, "0")}`;

        await prisma.sale.create({
          data: {
            invoiceNumber,
            status: "COMPLETED",
            subtotal: Math.round(subtotal * 100) / 100,
            discount,
            tax,
            total,
            paymentMethod: paymentMethods[Math.floor(rand() * paymentMethods.length)],
            userId: rand() < 0.35 ? admin.id : cashier.id,
            customerId: rand() < 0.55 ? customers[Math.floor(rand() * customers.length)].id : null,
            createdAt: orderTime,
            items: { create: items }
          }
        });
      }
    }
    console.log(`Seeded ${seq - 1} historical sales.`);
  } else {
    console.log(`Skipping sales seed (${existingSalesCount} sales already exist).`);
  }

  console.log("Seed complete!");
  console.log("Demo Admin:   admin@cartly.local / admin123");
  console.log("Demo Cashier: cashier@cartly.local / cashier123");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

