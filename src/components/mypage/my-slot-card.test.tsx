// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MySlot } from "@/service/mypage";

import { MySlotCard } from "./my-slot-card";

vi.mock("next/navigation", () => ({
  usePathname: () => "/mypage/shows",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/app/(main)/mypage/actions", () => ({ toggleMySlot: vi.fn() }));
vi.mock("@/hook/useLoginRedirect", () => ({
  useLoginRedirect: () => vi.fn(),
}));

afterEach(cleanup);

const slot = (overrides: Partial<MySlot> = {}): MySlot => ({
  id: 1,
  showId: "PF000001",
  showName: "테스트 뮤지컬",
  date: "2026-12-20",
  time: "19:30",
  cancelled: false,
  casting: [{ role: "햄릿", actor: "배우A", actorId: null }],
  ...overrides,
});

describe("MySlotCard", () => {
  it("취소되지 않은 회차에는 취소 라벨이 없다", () => {
    render(<MySlotCard slot={slot()} />);

    expect(screen.queryByText("취소된 회차")).toBeNull();
    expect(screen.getByText("테스트 뮤지컬").className).toContain("text-text");
    expect(screen.getByLabelText("내 공연에서 지우기")).toBeTruthy();
  });

  it("취소된 회차는 회색으로 보여 주고 취소 라벨을 붙인다", () => {
    render(<MySlotCard slot={slot({ cancelled: true, casting: [] })} />);

    expect(screen.getByText("취소된 회차")).toBeTruthy();
    expect(screen.getByText("테스트 뮤지컬").className).toContain(
      "text-text-muted",
    );
    expect(screen.getByText("테스트 뮤지컬").className).toContain(
      "line-through",
    );
  });

  it("취소된 회차에서도 담기 해제 버튼을 보여 준다", () => {
    render(<MySlotCard slot={slot({ cancelled: true, casting: [] })} />);

    expect(screen.getByLabelText("내 공연에서 지우기")).toBeTruthy();
  });

  it("공유 달력처럼 읽기 전용이면 취소 라벨만 보이고 해제 버튼은 없다", () => {
    render(<MySlotCard slot={slot({ cancelled: true })} readOnly />);

    expect(screen.getByText("취소된 회차")).toBeTruthy();
    expect(screen.queryByLabelText("내 공연에서 지우기")).toBeNull();
  });
});
