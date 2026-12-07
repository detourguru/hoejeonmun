import type { StateName } from "@/type/show";

// 폐막일까지는 공연 중으로 본다. YYYY-MM-DD 두 값만 비교한다
export const isEndedPeriod = (periodEnd: string, today: string) =>
  today > periodEnd;

export function computeShowState(
  periodStart: string,
  periodEnd: string,
  today: string,
): StateName {
  if (today < periodStart) return "공연예정";
  if (isEndedPeriod(periodEnd, today)) return "공연완료";

  return "공연중";
}
