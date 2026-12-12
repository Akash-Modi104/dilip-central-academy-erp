import type { Prisma } from "@prisma/client";
import type { UserRole } from "./auth";

export const ACADEMIC_READ_ROLES: UserRole[] = ["PRINCIPAL", "ADMIN", "TEACHER", "STUDENT", "PARENT"];

export function teacherClassroomFilter(teacherProfileId: string | null): Prisma.ClassroomWhereInput {
  if (!teacherProfileId) return { id: { in: [] } };

  return {
    OR: [
      { classTeacherId: teacherProfileId },
      { classSubjects: { some: { teacherId: teacherProfileId } } },
    ],
  };
}
