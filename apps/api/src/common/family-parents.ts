import type { Prisma } from "@edubell/database";

/// Every parent who shares a family's children, events and documents: the
/// account that holds them, and any account that has joined it.
export function familyParents(prisma: Pick<Prisma.TransactionClient, "account">, familyId: string) {
  return prisma.account.findMany({ where: { OR: [{ id: familyId }, { familyId }], deletedAt: null }, orderBy: { createdAt: "asc" } });
}
