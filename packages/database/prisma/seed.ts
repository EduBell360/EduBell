// Seed script — populated in Part 2 with reference data (e.g. common school boards).
// Kept as a no-op in Part 1 so `pnpm prisma:seed` runs cleanly.
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("[seed] No seed data yet — added in Part 2.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
