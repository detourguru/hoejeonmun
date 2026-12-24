// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { submitManualEvent } from "@/app/(main)/show/[id]/actions";
import { INPUT_SHEET_SNAP } from "@/components/bottom-sheet";

import { ManualEventButton } from "./manual-event-button";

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
  submitManualEvent: vi.fn(),
}));

afterEach(() => {
  cleanup();
  sheetProps.clear();
  vi.resetAllMocks();
});

const openAndFill = async () => {
  const user = userEvent.setup();

  render(<ManualEventButton showId="show" isLoggedIn />);

  await user.click(screen.getByText("이벤트 직접 등록"));
  await user.type(
    screen.getByPlaceholderText("예: 스페셜 커튼콜"),
    "막공 이벤트",
  );

  return user;
};

const fillPeriod = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText("시작일"), "2026-12-26");
  await user.type(screen.getByLabelText("종료일"), "2026-12-28");
};

describe("이벤트 직접 등록", () => {
  it("일정/캐스팅 직접 등록처럼 높은 위치에서 열리고 아래로 내려 둘 수 있다", async () => {
    render(<ManualEventButton showId="show" isLoggedIn />);

    await userEvent.setup().click(screen.getByText("이벤트 직접 등록"));

    expect(sheetProps.get("이벤트 직접 등록")).toMatchObject({
      snapPoints: INPUT_SHEET_SNAP.snapPoints,
      defaultSnapPoint: INPUT_SHEET_SNAP.defaultSnapPoint,
      showSwipeHandle: true,
    });
  });

  it("기간을 비우면 저장 요청 없이 이름과 기간을 입력하라고 안내한다", async () => {
    const user = await openAndFill();

    await user.click(screen.getByText("등록하기"));

    expect(
      screen.getByText("이벤트 이름과 시작일, 종료일을 입력해 주세요."),
    ).toBeTruthy();
    expect(submitManualEvent).not.toHaveBeenCalled();
  });

  it("처음 저장할 때는 겹치는 이벤트 선택을 보내지 않는다", async () => {
    vi.mocked(submitManualEvent).mockResolvedValue({ ok: true });

    const user = await openAndFill();

    await fillPeriod(user);
    await user.click(screen.getByText("등록하기"));

    expect(submitManualEvent).toHaveBeenCalledWith(
      "show",
      {
        title: "막공 이벤트",
        description: "",
        periodStart: "2026-12-26",
        periodEnd: "2026-12-28",
      },
      undefined,
    );
  });

  it("기간이 겹치는 이벤트가 있으면 같은 이벤트인지 고르게 하고 고른 그룹으로 다시 저장한다", async () => {
    vi.mocked(submitManualEvent)
      .mockResolvedValueOnce({
        ok: false,
        message:
          "기간이 겹치는 이벤트가 이미 있어요. 같은 이벤트인지 골라 주세요.",
        overlapping: [
          {
            id: 1,
            groupId: 9,
            title: "스페셜 커튼콜",
            periodStart: "2026-12-27",
            periodEnd: "2026-12-27",
            source: "notice",
            edited: false,
          },
        ],
      })
      .mockResolvedValueOnce({ ok: true });

    const user = await openAndFill();

    await fillPeriod(user);
    await user.click(screen.getByText("등록하기"));

    await user.selectOptions(await screen.findByRole("combobox"), "9");
    await user.click(await screen.findByText("등록하기"));

    expect(vi.mocked(submitManualEvent).mock.calls[1][2]).toBe(9);
  });

  it("겹치는 이벤트와 따로 있는 이벤트로 두면 새 이벤트로 저장하도록 보낸다", async () => {
    vi.mocked(submitManualEvent)
      .mockResolvedValueOnce({
        ok: false,
        message:
          "기간이 겹치는 이벤트가 이미 있어요. 같은 이벤트인지 골라 주세요.",
        overlapping: [
          {
            id: 1,
            groupId: 9,
            title: "스페셜 커튼콜",
            periodStart: "2026-12-27",
            periodEnd: "2026-12-27",
            source: "notice",
            edited: false,
          },
        ],
      })
      .mockResolvedValueOnce({ ok: true });

    const user = await openAndFill();

    await fillPeriod(user);
    await user.click(screen.getByText("등록하기"));
    await screen.findByRole("combobox");
    await user.click(await screen.findByText("등록하기"));

    expect(vi.mocked(submitManualEvent).mock.calls[1][2]).toBeNull();
  });
});
