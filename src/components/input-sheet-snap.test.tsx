// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { INPUT_SHEET_SNAP } from "@/components/bottom-sheet";

import { BugReportButton } from "./bug-report-button";
import { CorrectCastingButton } from "./correct-casting-button";
import { ManualCastingButton } from "./show/manual-casting-button";
import { UploadConfirmSheet } from "./show/upload-confirm-sheet";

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
  usePathname: () => "/show",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
  }: {
    href: string;
    children: React.ReactNode;
    onClick?: () => void;
  }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/app/(main)/actions", () => ({ submitBugReport: vi.fn() }));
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

type OnOpenChange = (open: boolean, details: { cancel: () => void }) => void;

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

  it("문의 및 버그신고 시트는 높은 위치에서 열리고 아래로 내려 둘 수 있다", async () => {
    render(<BugReportButton />);

    const user = userEvent.setup();

    await user.click(screen.getByLabelText("문의하기"));

    const textarea = screen.getByRole<HTMLTextAreaElement>("textbox");

    await user.type(textarea, "작성 중인 문의");

    expectInputSheetSnap("문의 및 버그신고");
    // 내려 두는 것은 닫는 것이 아니라 입력 상태를 버튼 컴포넌트가 그대로 들고 있다
    expect(textarea.value).toBe("작성 중인 문의");

    // 문의 창에서 내가 쓴 문의 기록으로 바로 갈 수 있다
    const link = screen.getByRole("link", { name: "내 문의 내역 보기" });

    expect(link.getAttribute("href")).toBe("/mypage/bug-reports");
  });

  it("업로드 후 일정과 이벤트를 확인하는 시트도 아래로 내려 둘 수 있고, 내려도 닫히지 않는다", () => {
    const onCancel = vi.fn();

    render(
      <UploadConfirmSheet
        open
        castingDrafts={[]}
        eventDrafts={[]}
        noticeDrafts={[]}
        knownDates={new Set()}
        knownSlots={[]}
        previewUrls={[]}
        saving={false}
        error={null}
        initialTab="event"
        onCastingChange={vi.fn()}
        onEventChange={vi.fn()}
        onAddEvent={vi.fn()}
        onNoticeChange={vi.fn()}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    expectInputSheetSnap("읽어낸 내용 확인");

    // 끝까지 끌어 내려 닫으려 해도 확인 중인 내용을 버리지 않는다
    const cancel = vi.fn();
    const props = sheetProps.get("읽어낸 내용 확인") as {
      onOpenChange: OnOpenChange;
    };

    props.onOpenChange(false, { cancel });

    expect(cancel).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});
