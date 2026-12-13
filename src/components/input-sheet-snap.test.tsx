// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { INPUT_SHEET_SNAP } from "@/components/bottom-sheet";

import { CorrectCastingButton } from "./correct-casting-button";
import { ManualCastingButton } from "./show/manual-casting-button";

// 배역 입력 시트가 내려 두기용 snap point 설정을 쓰는지 확인한다
const sheetProps = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("@/components/bottom-sheet", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/bottom-sheet")>();

  return {
    ...actual,
    BottomSheet: ({
      open,
      title,
      children,
      ...props
    }: {
      open: boolean;
      title: string;
      children: React.ReactNode;
    } & Record<string, unknown>) => {
      sheetProps.set(title, props);

      return open ? <div>{children}</div> : null;
    },
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/app/(main)/show/[id]/actions", () => ({
  addSlotCasting: vi.fn(),
  correctSlotCasting: vi.fn(),
  correctSlotDate: vi.fn(),
  correctSlotVariant: vi.fn(),
  deleteSlotCasting: vi.fn(),
  deleteSlotVariant: vi.fn(),
  submitManualCasting: vi.fn(),
}));

afterEach(() => {
  cleanup();
  sheetProps.clear();
});

const expectInputSheetSnap = (title: string) =>
  expect(sheetProps.get(title)).toMatchObject({
    snapPoints: INPUT_SHEET_SNAP.snapPoints,
    defaultSnapPoint: INPUT_SHEET_SNAP.defaultSnapPoint,
    showSwipeHandle: true,
  });

describe("배역 입력 시트 내려 두기", () => {
  it("배역 정정 제안 시트는 높은 위치에서 열리고 아래로 내려 둘 수 있다", async () => {
    render(
      <CorrectCastingButton
        showId="show"
        slotId={1}
        date="2026-12-20"
        time="14:00"
        castings={[{ role: "코러스", actor: "가배우" }]}
        variant={null}
        canDelete={false}
      />,
    );

    await userEvent.setup().click(screen.getByText("정정 제안"));

    expectInputSheetSnap("배역 정정 제안");
  });

  it("일정/캐스팅 직접 등록 시트는 높은 위치에서 열리고 아래로 내려 둘 수 있다", async () => {
    render(<ManualCastingButton showId="show" isLoggedIn />);

    await userEvent.setup().click(screen.getByText("일정/캐스팅 직접 등록"));

    expectInputSheetSnap("일정/캐스팅 직접 등록");
  });
});
