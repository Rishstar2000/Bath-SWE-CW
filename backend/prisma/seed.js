// Sample data for development. Safe to re-run: it resets the demo user and stores.
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
const prisma = new PrismaClient();

const daysFromNow = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

async function main() {
  // Demo user: demo@scran.dev / password123
  await prisma.user.deleteMany({ where: { email: "demo@scran.dev" } });
  const user = await prisma.user.create({
    data: {
      email: "demo@scran.dev",
      passwordHash: await bcrypt.hash("password123", 10),
      name: "Demo Student",
      healthProfile: { create: { allergies: ["peanuts"], dietaryPreferences: ["vegetarian"], consentGivenAt: new Date() } },
      inventory: { create: [
        { name: "Milk", quantity: 1, unit: "litre", expiryDate: daysFromNow(1) },
        { name: "Eggs", quantity: 6, expiryDate: daysFromNow(2) },
        { name: "Cheddar", quantity: 200, unit: "g", expiryDate: daysFromNow(9) },
        { name: "Pasta", quantity: 500, unit: "g" },
        { name: "Rice", quantity: 1, unit: "kg" },
      ] },
      budgets: { create: { amountPence: 4000, period: "WEEKLY", startDate: daysFromNow(-2) } },
      transactions: { create: [{ amountPence: 1250, description: "Shopping list - Tesco" }] },
    },
  });

  // Approximate Bath supermarket locations (sample data for Person C)
  await prisma.store.deleteMany();
  await prisma.store.createMany({ data: [
    { name: "Tesco Express Kingsmead", chain: "Tesco", latitude: 51.3811, longitude: -2.3624 },
    { name: "Sainsbury's Green Park", chain: "Sainsbury's", latitude: 51.3793, longitude: -2.3672 },
    { name: "Waitrose Bath", chain: "Waitrose", latitude: 51.3836, longitude: -2.3606 },
    { name: "Aldi Bath", chain: "Aldi", latitude: 51.3780, longitude: -2.3830 },
  ] });

  // Labelled sample prices (D2: every price shows source and estimate label) for Person B
  await prisma.product.deleteMany();
  const products = [
    { name: "Semi-skimmed milk 2 pints", prices: [["Tesco", 145, null], ["Aldi", 125, null], ["Sainsbury's", 165, 145]] },
    { name: "Fusilli pasta 500g", prices: [["Tesco", 85, null], ["Aldi", 75, null], ["Waitrose", 120, null]] },
    { name: "Basmati rice 1kg", prices: [["Tesco", 220, 175], ["Aldi", 169, null]] },
    { name: "Free range eggs 6 pack", prices: [["Tesco", 230, null], ["Sainsbury's", 240, null]] },
  ];
  for (const p of products) {
    await prisma.product.create({ data: { name: p.name, prices: { create: p.prices.map(([chain, pricePence, originalPricePence]) => ({
      chain, pricePence, originalPricePence, isDiscount: originalPricePence !== null,
      isEstimate: true, source: "Sample data (not live)", retrievedAt: new Date(),
    })) } } });
  }

  console.log(`Seeded demo user ${user.email} (password123), 4 stores, ${products.length} products`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
