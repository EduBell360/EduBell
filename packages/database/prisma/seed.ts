// Reference data only — no account/child/event fixtures here (those belong
// to Part 24's test-fixture library, seeded per-test rather than globally).
// Schools are deliberately generic/illustrative, not real institutions;
// spec §14 says school data must never drive business logic, so accuracy of
// this list is not load-bearing.
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const REFERENCE_SCHOOLS = [
  { name: "Delhi Public School", city: "New Delhi", state: "Delhi", board: "CBSE" },
  { name: "St. Xavier's High School", city: "Mumbai", state: "Maharashtra", board: "ICSE" },
  { name: "Bishop Cotton School", city: "Bengaluru", state: "Karnataka", board: "State Board" },
  { name: "The International School", city: "Pune", state: "Maharashtra", board: "IB" },
  { name: "Kendriya Vidyalaya", city: "Chennai", state: "Tamil Nadu", board: "CBSE" },
];

async function main() {
  for (const school of REFERENCE_SCHOOLS) {
    const existing = await prisma.school.findFirst({ where: { name: school.name, city: school.city } });
    if (existing) continue;
    await prisma.school.create({ data: school });
  }
  console.log(`[seed] Ensured ${REFERENCE_SCHOOLS.length} reference schools exist.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
