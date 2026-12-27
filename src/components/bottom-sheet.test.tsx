// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BottomSheet, INPUT_SHEET_SNAP } from "./bottom-sheet";

type SnapPointChange = (
  snapPoint: number | string | null,
  eventDetails: { event: unknown; cancel: () => void },
) => void;

const drawerProps = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("@/components/ui/drawer", () => ({
  Drawer: ({
    children,
    ...props
  }: { children: React.ReactNode } & Record<string, unknown>) => {
    drawerProps.push(props);

    return <div>{children}</div>;
  },
  DrawerContent: ({
    children,
    onPointerDownCapture,
  }: {
    children: React.ReactNode;
    onPointerDownCapture?: React.PointerEventHandler;
  }) => (
    <div data-testid="sheet" onPointerDownCapture={onPointerDownCapture}>
      {children}
    </div>
  ),
  DrawerHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DrawerTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
  DrawerFooter: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

afterEach(() => {
  cleanup();
  drawerProps.length = 0;
});

const [LOWERED, RAISED] = INPUT_SHEET_SNAP.snapPoints;

const lastDrawer = () =>
  drawerProps.at(-1) as {
    snapPoint: number | string | null;
    onSnapPointChange: SnapPointChange;
  };

// 시트를 START_Y에서 눌러 endY에서 놓았을 때 Base UI가 proposed를 제안한 상황을 흉내 낸다
const START_Y = 300;

const release = (proposed: number | null, endY: number | null) => {
  fireEvent.pointerDown(screen.getByTestId("sheet"), { clientY: START_Y });

  const cancel = vi.fn();

  act(() => {
    lastDrawer().onSnapPointChange(proposed, {
      event: endY === null ? { key: "Escape" } : { clientY: endY },
      cancel,
    });
  });

  return cancel;
};

const renderInputSheet = (open = true) =>
  render(
    <BottomSheet
      open={open}
      onOpenChange={() => {}}
      title="입력"
      {...INPUT_SHEET_SNAP}
    >
      내용
    </BottomSheet>,
  );

describe("INPUT_SHEET_SNAP", () => {
  it("손잡이만 보이는 40px 낮은 위치와 입력하기 좋은 높은 위치를 두고, 높은 위치에서 시작한다", () => {
    // Base UI는 1보다 큰 숫자를 px로 읽는다
    expect(INPUT_SHEET_SNAP.snapPoints).toEqual([40, 1]);
    expect(INPUT_SHEET_SNAP.defaultSnapPoint).toBe(RAISED);
    expect(INPUT_SHEET_SNAP.showSwipeHandle).toBe(true);
  });
});

describe("BottomSheet", () => {
  it("snap point를 직접 들고 높은 위치에서 연다", () => {
    renderInputSheet();

    expect(drawerProps.at(-1)).toMatchObject({
      snapPoints: INPUT_SHEET_SNAP.snapPoints,
      snapPoint: RAISED,
      showSwipeHandle: true,
      modal: true,
      disablePointerDismissal: false,
    });
  });

  it("내려 둔 동안에는 modal을 풀고 바깥을 눌러도 닫히지 않게 하며, 다시 올리면 modal로 돌아간다", () => {
    renderInputSheet();

    release(RAISED, START_Y + 25);
    expect(lastDrawer()).toMatchObject({
      snapPoint: LOWERED,
      modal: false,
      disablePointerDismissal: true,
    });

    release(LOWERED, START_Y - 25);
    expect(lastDrawer()).toMatchObject({
      snapPoint: RAISED,
      modal: true,
      disablePointerDismissal: false,
    });
  });

  it("닫힘 제안을 막고 내려 둔 경우에도 modal을 푼다", () => {
    renderInputSheet();

    release(null, START_Y + 10);
    expect(lastDrawer()).toMatchObject({
      snapPoint: LOWERED,
      modal: false,
      disablePointerDismissal: true,
    });
  });

  it("조금만 끌어 내려도 낮은 위치에 고정되고, 조금만 올려도 높은 위치로 올라온다", () => {
    renderInputSheet();

    release(RAISED, START_Y + 25);
    expect(lastDrawer().snapPoint).toBe(LOWERED);

    release(LOWERED, START_Y - 25);
    expect(lastDrawer().snapPoint).toBe(RAISED);
  });

  it("높은 위치에서 닫힘이 제안돼도 화면 절반 이하로 끌었으면 닫지 않고 내려 둔다", () => {
    renderInputSheet();

    const cancel = release(null, START_Y + 100);

    expect(cancel).toHaveBeenCalled();
    expect(lastDrawer().snapPoint).toBe(LOWERED);
  });

  it("화면 절반을 넘게 끌어 내리면 닫힘 제안을 막지 않는다", () => {
    renderInputSheet();

    const cancel = release(null, START_Y + window.innerHeight / 2 + 1);

    expect(cancel).not.toHaveBeenCalled();
  });

  it("낮은 위치에서 다시 끌어 내리면 닫힘 제안을 막지 않는다", () => {
    renderInputSheet();

    release(RAISED, START_Y + 25);

    const cancel = release(null, START_Y + 60);

    expect(cancel).not.toHaveBeenCalled();
    expect(lastDrawer().snapPoint).toBe(LOWERED);
  });

  it("좌표가 없는 이벤트는 끈 거리 없이 보고 제안을 따른다", () => {
    renderInputSheet();

    release(LOWERED, null);

    expect(lastDrawer().snapPoint).toBe(LOWERED);
  });

  it("내려 둔 채 닫았다 다시 열면 높은 위치에서 시작한다", () => {
    const { rerender } = renderInputSheet();

    release(RAISED, START_Y + 25);
    expect(lastDrawer().snapPoint).toBe(LOWERED);

    const sheet = (open: boolean) => (
      <BottomSheet
        open={open}
        onOpenChange={() => {}}
        title="입력"
        {...INPUT_SHEET_SNAP}
      >
        내용
      </BottomSheet>
    );

    rerender(sheet(false));
    rerender(sheet(true));

    expect(lastDrawer().snapPoint).toBe(RAISED);
  });

  it("snap point를 주지 않은 시트는 기존처럼 snap point 없이 연다", () => {
    render(
      <BottomSheet open onOpenChange={() => {}} title="일반">
        내용
      </BottomSheet>,
    );

    expect(drawerProps.at(-1)).toMatchObject({
      snapPoints: undefined,
      snapPoint: undefined,
      defaultSnapPoint: undefined,
      onSnapPointChange: undefined,
      showSwipeHandle: false,
      modal: true,
      disablePointerDismissal: false,
    });
  });
});
