const { PrismaClient } = require("@prisma/client");

// One shared database connection for the whole app
const prisma = new PrismaClient();

module.exports = prisma;
