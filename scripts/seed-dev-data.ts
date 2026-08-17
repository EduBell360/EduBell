// Convenience wrapper around the Prisma seed script (packages/database/prisma/seed.ts).
// Real reference data (school boards, etc.) is added in Part 2.
import { execSync } from "node:child_process";

execSync("pnpm --filter @edubell/database prisma:seed", { stdio: "inherit" });
