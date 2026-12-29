import { describe, expect, it } from "vitest";

import { CANCELLED_SLOT_COLOR, SLOT_COLOR } from "@/lib/color";
import type { MySlot } from "@/service/mypage";

import { CANCELLED_SLOT_LABEL, toMyCalendarSlot } from "./my-slot-calendar";

const mySlot = (overrides: Partial<MySlot> = {}): MySlot => ({
  id: 1,
  showId: "PF000001",
  showName: "테스트 뮤지컬",
  date: "2026-12-20",
  time: "19:30",
  cancelled: false,
  casting: [],
  ...overrides,
});

describe("toMyCalendarSlot", () => {
  it("취소되지 않은 회차는 기존 색과 공연명을 그대로 쓴다", () => {
    expect(toMyCalendarSlot(mySlot())).toEqual({
      id: 1,
      date: "2026-12-20",
      time: "19:30",
      showId: "PF000001",
      label: "테스트 뮤지컬",
      colorClass: SLOT_COLOR,
      cancelled: false,
    });
  });

  it("취소된 회차는 회색으로 칠하고 공연명 앞에 취소 라벨을 붙인다", () => {
    const slot = toMyCalendarSlot(mySlot({ cancelled: true }));

    expect(slot.colorClass).toBe(CANCELLED_SLOT_COLOR);
    expect(slot.colorClass).toContain("text-text-muted");
    expect(slot.label).toBe(`${CANCELLED_SLOT_LABEL} 테스트 뮤지컬`);
    expect(slot.cancelled).toBe(true);
  });
});
