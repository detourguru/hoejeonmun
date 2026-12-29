import { CANCELLED_SLOT_COLOR, SLOT_COLOR } from "@/lib/color";
import type { MySlot } from "@/service/mypage";
import type { CalendarSlot } from "@/type/casting";

export const CANCELLED_SLOT_LABEL = "[취소]";

// 내 공연 달력과 공유 달력이 담아둔 회차를 같은 모양으로 그리도록 한곳에서 변환한다
export function toMyCalendarSlot(slot: MySlot): CalendarSlot {
  return {
    id: slot.id,
    date: slot.date,
    time: slot.time,
    showId: slot.showId,
    label: slot.cancelled
      ? `${CANCELLED_SLOT_LABEL} ${slot.showName}`
      : slot.showName,
    colorClass: slot.cancelled ? CANCELLED_SLOT_COLOR : SLOT_COLOR,
    cancelled: slot.cancelled,
  };
}
