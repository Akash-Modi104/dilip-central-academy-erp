import { prisma } from "./prisma";

/** Returns an error message if adding this student would exceed the bus seat capacity, else null. */
export async function busCapacityError(routeId: string | null, studentId?: string): Promise<string | null> {
  if (!routeId) return null;
  const route = await prisma.transportRoute.findUnique({ where: { id: routeId } });
  if (!route) return "Bus route not found.";
  const riders = await prisma.studentProfile.count({
    where: { transportRouteId: routeId, enrollmentStatus: "ACTIVE", ...(studentId ? { id: { not: studentId } } : {}) },
  });
  if (riders >= route.capacity) {
    return `${route.routeCode} is full (${riders}/${route.capacity} seats). Increase the bus capacity or choose another route.`;
  }
  return null;
}

/** Returns an error message if adding this student would exceed the classroom capacity, else null. */
export async function classCapacityError(classroomId: string | null, studentId?: string): Promise<string | null> {
  if (!classroomId) return null;
  const room = await prisma.classroom.findUnique({ where: { id: classroomId } });
  if (!room) return "Classroom not found.";
  const count = await prisma.studentProfile.count({
    where: { classroomId, enrollmentStatus: "ACTIVE", ...(studentId ? { id: { not: studentId } } : {}) },
  });
  if (count >= room.capacity) {
    return `${room.name} is full (${count}/${room.capacity}). Increase capacity in Academics or choose another section.`;
  }
  return null;
}
