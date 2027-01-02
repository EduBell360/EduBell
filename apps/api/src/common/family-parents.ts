import type { PrismaService } from "../database/prisma.service";

/// Every parent who shares a family's children, events and documents: the
/// account that holds them, and any account that has joined it.
export function familyParents(prisma: PrismaService, familyId: string) {
  return prisma.account.findMany({ where: { OR: [{ id: familyId }, { familyId }], deletedAt: null }, orderBy: { createdAt: "asc" } });
}
