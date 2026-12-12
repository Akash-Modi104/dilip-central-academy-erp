import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";

type Db = PrismaClient | Prisma.TransactionClient;

/** Returns an error message if adding this student would exceed the bus seat capacity, else null. */
export async function busCapacityError(routeId: string | null, studentId?: string, db: Db = prisma): Promise<string | null> {
  if (!routeId) return null;
  const route = await db.transportRoute.findUnique({ where: { id: routeId } });
  if (!route) return "Bus route not found.";
  const riders = await db.studentProfile.count({
    where: { transportRouteId: routeId, enrollmentStatus: "ACTIVE", ...(studentId ? { id: { not: studentId } } : {}) },
  });
  if (riders >= route.capacity) {
    return `${route.routeCode} is full (${riders}/${route.capacity} seats). Increase the bus capacity or choose another route.`;
  }
  return null;
}

/** Returns an error message if adding this student would exceed the classroom capacity, else null. */
export async function classCapacityError(classroomId: string | null, studentId?: string, db: Db = prisma): Promise<string | null> {
  if (!classroomId) return null;
  const room = await db.classroom.findUnique({ where: { id: classroomId } });
  if (!room) return "Classroom not found.";
  const count = await db.studentProfile.count({
    where: { classroomId, enrollmentStatus: "ACTIVE", ...(studentId ? { id: { not: studentId } } : {}) },
  });
  if (count >= room.capacity) {
    return `${room.name} is full (${count}/${room.capacity}). Increase capacity in Academics or choose another section.`;
  }
  return null;
}
