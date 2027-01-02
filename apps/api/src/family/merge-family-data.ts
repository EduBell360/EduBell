import type { Child, FamilyItem, Prisma, Upload } from "@edubell/database";
import { moveFamilyData } from "../common/move-family-data";

/// A document still being read was matched against the children as they were
/// when it started. One that got stuck shouldn't block a merge for ever.
const READING_STATUSES = ["SCANNING", "READY_FOR_PROCESSING", "PROCESSING"] as const;
const STUCK_AFTER_MS = 60 * 60 * 1000;

const active = (accountId: string) => ({ accountId, deletedAt: null });
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function isReadingDocuments(tx: Pick<Prisma.TransactionClient, "upload">, accountIds: string[]): Promise<boolean> {
  return tx.upload
    .findFirst({
      where: { accountId: { in: accountIds }, deletedAt: null, status: { in: [...READING_STATUSES] }, updatedAt: { gt: new Date(Date.now() - STUCK_AFTER_MS) } },
    })
    .then(Boolean);
}

/// Children on both accounts with the same first name and date of birth. Only
/// a suggestion: an adult confirms each one.
export function pairSameChildren<C extends Pick<Child, "id" | "firstName" | "dateOfBirth">>(from: C[], to: C[]): { from: C; to: C }[] {
  const left = [...to];
  return from.flatMap((child) => {
    const index = left.findIndex(
      (other) => child.dateOfBirth && other.dateOfBirth && child.dateOfBirth.getTime() === other.dateOfBirth.getTime() && sameText(child.firstName, other.firstName),
    );
    return index < 0 ? [] : [{ from: child, to: left.splice(index, 1)[0] }];
  });
}

type EventFields = Pick<FamilyItem, "childId" | "title" | "dateStart" | "dateEnd" | "time" | "location" | "details" | "uploadId">;

/// The same child, date and title, and nothing else that disagrees, so that
/// combining the two loses nothing. Two readings of one document word the
/// details differently, which doesn't count.
export function isSameEvent(a: EventFields, b: EventFields): boolean {
  const agrees = <T>(x: T | null, y: T | null) => x === null || y === null || String(x) === String(y);
  return (
    a.dateStart !== null &&
    b.dateStart !== null &&
    a.childId === b.childId &&
    sameText(a.title, b.title) &&
    agrees(a.dateStart, b.dateStart) &&
    agrees(a.dateEnd, b.dateEnd) &&
    agrees(a.time, b.time) &&
    agrees(a.location, b.location) &&
    (agrees(a.details, b.details) || (a.uploadId !== null && a.uploadId === b.uploadId))
  );
}

/// Moves everything from one account into another's family, combining the
/// children the adult confirmed, documents with the same content, and events
/// that are the same. Returns a record of what was done.
export async function mergeFamilyData(tx: Prisma.TransactionClient, fromId: string, toId: string, sameChildren: { from: Child; to: Child }[]) {
  const moved = {
    children: (await tx.child.findMany({ where: active(fromId) })).map((c) => c.id),
    uploads: (await tx.upload.findMany({ where: active(fromId) })).map((u) => u.id),
    items: (await tx.familyItem.findMany({ where: active(fromId) })).map((i) => i.id),
  };

  for (const { from, to } of sameChildren) {
    await tx.familyItem.updateMany({ where: { childId: from.id }, data: { childId: to.id } });
    await tx.upload.updateMany({ where: { childIdHint: from.id }, data: { childIdHint: to.id } });
    await tx.child.update({
      where: { id: to.id },
      data: {
        lastName: to.lastName ?? from.lastName,
        grade: to.grade ?? from.grade,
        section: to.section ?? from.section,
        schoolId: to.schoolId ?? from.schoolId,
        schoolName: to.schoolName ?? from.schoolName,
      },
    });
    await tx.child.update({ where: { id: from.id }, data: { status: "ARCHIVED", deletedAt: new Date() } });
  }

  const combinedUploads = await combineUploads(tx, fromId, toId);
  const combinedItems = await combineItems(tx, fromId, toId);
  await moveFamilyData(tx, fromId, toId);

  return { moved, combinedChildren: sameChildren.map(({ from, to }) => ({ from: from.id, to: to.id })), combinedUploads, combinedItems };
}

/// One document can be in an account only once. The caller deletes the files
/// of the dropped copies once the merge has gone through.
async function combineUploads(tx: Prisma.TransactionClient, fromId: string, toId: string) {
  const theirs = new Map((await tx.upload.findMany({ where: active(toId) })).map((u) => [u.contentHash, u]));
  const combined: { from: string; to: string }[] = [];
  for (const mine of await tx.upload.findMany({ where: active(fromId) })) {
    const other = theirs.get(mine.contentHash);
    if (!other) continue;
    // A copy that could be read beats one that couldn't.
    const unread = (upload: Upload) => ["FAILED", "REJECTED", "QUEUED"].includes(upload.status);
    const [keep, drop] = unread(other) && !unread(mine) ? [mine, other] : [other, mine];
    await tx.familyItem.updateMany({ where: { uploadId: drop.id }, data: { uploadId: keep.id } });
    if (drop.status === "REVIEW_REQUIRED") await tx.upload.update({ where: { id: keep.id }, data: { status: "REVIEW_REQUIRED" } });
    await tx.upload.update({ where: { id: drop.id }, data: { deletedAt: new Date() } });
    combined.push({ from: drop.id, to: keep.id });
  }
  return combined;
}

async function combineItems(tx: Prisma.TransactionClient, fromId: string, toId: string) {
  const notRejected = (accountId: string) => ({ ...active(accountId), reviewStatus: { in: ["CONFIRMED" as const, "PENDING_REVIEW" as const] } });
  const left = await tx.familyItem.findMany({ where: notRejected(toId) });
  const combined: { from: string; to: string }[] = [];
  for (const mine of await tx.familyItem.findMany({ where: notRejected(fromId) })) {
    const index = left.findIndex((other) => isSameEvent(mine, other));
    if (index < 0) continue;
    const [other] = left.splice(index, 1);
    // An approved event must not go back to waiting for review.
    const [keep, drop] = mine.reviewStatus === "CONFIRMED" && other.reviewStatus !== "CONFIRMED" ? [mine, other] : [other, mine];
    await tx.familyItem.update({
      where: { id: keep.id },
      data: {
        dateEnd: keep.dateEnd ?? drop.dateEnd,
        time: keep.time ?? drop.time,
        location: keep.location ?? drop.location,
        details: keep.details ?? drop.details,
      },
    });
    await tx.familyItem.updateMany({ where: { possibleDuplicateOfId: drop.id }, data: { possibleDuplicateOfId: keep.id } });
    await tx.familyItem.update({ where: { id: drop.id }, data: { deletedAt: new Date(), mergedIntoId: keep.id } });
    combined.push({ from: drop.id, to: keep.id });
  }
  return combined;
}
