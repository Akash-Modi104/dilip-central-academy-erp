import { nextGrade } from "./grade-order";
import { canOpen } from "./access";
import type { SessionUser } from "./auth";

type Room = { id: string; name: string; section: string; gradeLevel: string; classTeacherId: string | null };

export function teacherCanPromote(user: SessionUser) {
  return user.role === "TEACHER" && !!user.teacherProfileId &&
    canOpen(user, "students") && canOpen(user, "promotion");
}

export function routineDestination(from: Room, to: Room, order: string[] = []) {
  return nextGrade(from.gradeLevel, to.gradeLevel, order) &&
    from.section.trim().toUpperCase() === to.section.trim().toUpperCase();
}

// Grade labels can differ even when the charge, tax, due date and bus treatment match.
export function monthlyTerms(charge: import("./fee-jobs").MonthlyCharge) {
  const heads = charge.heads.map(({ category, amount, gstRate, gstAmount }) =>
    JSON.stringify([category, amount, gstRate, gstAmount])).sort();
  return JSON.stringify([charge.gross, charge.discount, charge.net, charge.dueDate, heads]);
}
