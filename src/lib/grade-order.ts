import { gradeRank } from "./validation";

export function defaultGrades(levels: string[]) {
  return [...new Set(levels)].sort((a,b) => gradeRank(a) - gradeRank(b) || a.localeCompare(b, "en", {numeric:true}));
}

export function readOrder(value: string): string[] {
  try {
    const order = JSON.parse(value);
    if (Array.isArray(order) && order.every(g => typeof g === "string") && new Set(order).size === order.length) return order;
  } catch { /* use standard progression */ }
  return [];
}

export function nextGrade(from: string, to: string, order: string[]) {
  if (order.length) {
    const index = order.indexOf(from);
    return index >= 0 && order[index + 1] === to;
  }
  const rank = gradeRank(from);
  return rank >= -3 && rank < 12 && gradeRank(to) === (rank === -1 ? 1 : rank + 1);
}

export function sortRooms<T extends {gradeLevel:string; name:string; section:string}>(rooms:T[], order:string[]) {
  const ranks = new Map([...order, ...defaultGrades(rooms.map(r=>r.gradeLevel)).filter(g=>!order.includes(g))].map((g,i)=>[g,i]));
  return [...rooms].sort((a,b) => ranks.get(a.gradeLevel)! - ranks.get(b.gradeLevel)! ||
    a.section.localeCompare(b.section,"en",{numeric:true}) || a.name.localeCompare(b.name));
}
