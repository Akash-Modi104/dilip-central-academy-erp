import type { Prisma } from "@prisma/client";

// Only annual decisions lock a student for the session. A section change or TC is not a result.
export const decisions = ["LEGACY", "PROMOTED", "GRADUATED", "REPEAT_FAILED", "REPEAT_OTHER"];

export async function recordPlacement(tx: Prisma.TransactionClient, actorId:string,
  student:{id:string; classroomId:string|null}, kind:string, previousId?:string|null, date?:Date) {
  const [config, rooms] = await Promise.all([
    tx.schoolConfig.findUnique({where:{id:"default"},select:{academicSession:true}}),
    tx.classroom.findMany({where:{id:{in:[student.classroomId,previousId].filter((v):v is string=>!!v)}},select:{id:true,name:true}}),
  ]);
  const name = (id?:string|null) => rooms.find(r=>r.id===id)?.name ?? "Unassigned";
  await tx.classMovement.create({data:{
    studentId:student.id,actorId,kind,session:config?.academicSession || "Unknown",
    fromClass:previousId===undefined?"":name(previousId),toClass:name(student.classroomId),movedAt:date,
  }});
}
