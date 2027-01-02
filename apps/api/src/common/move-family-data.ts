import type { Prisma } from "@edubell/database";

/// Gives one account's children, events and documents to another. Neither may
/// have an upload in use with the same content as one of the other's.
export async function moveFamilyData(tx: Prisma.TransactionClient, fromId: string, toId: string): Promise<void> {
  // (accountId, contentHash) is unique for deleted uploads too, and those
  // deleted along with an account still hold their hash.
  const deleted = await tx.upload.findMany({ where: { accountId: { in: [fromId, toId] }, deletedAt: { not: null } } });
  for (const upload of deleted.filter((u) => !u.contentHash.includes(":deleted:"))) {
    await tx.upload.update({ where: { id: upload.id }, data: { contentHash: `${upload.contentHash}:deleted:${upload.id}` } });
  }
  const move = { where: { accountId: fromId }, data: { accountId: toId } };
  await tx.upload.updateMany(move);
  await tx.child.updateMany(move);
  await tx.familyItem.updateMany(move);
}
