// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BottomSheet, INPUT_SHEET_SNAP } from "./bottom-sheet";

const drawerProps = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("@/components/ui/drawer", () => ({
  Drawer: ({
    children,
    ...props
  }: { children: React.ReactNode } & Record<string, unknown>) => {
    drawerProps.push(props);

    return <div>{children}</div>;
  },
  DrawerContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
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

describe("INPUT_SHEET_SNAP", () => {
  it("아래로 내려 둘 낮은 위치와 입력하기 좋은 높은 위치를 두고, 높은 위치에서 시작한다", () => {
    const [lowered, raised] = INPUT_SHEET_SNAP.snapPoints;

    expect(INPUT_SHEET_SNAP.snapPoints).toHaveLength(2);
    expect(lowered).toBeLessThan(raised);
    expect(INPUT_SHEET_SNAP.defaultSnapPoint).toBe(raised);
    expect(INPUT_SHEET_SNAP.showSwipeHandle).toBe(true);
  });
});

describe("BottomSheet", () => {
  it("snap point와 시작 위치, 손잡이 표시를 Drawer에 그대로 넘긴다", () => {
    render(
      <BottomSheet
        open
        onOpenChange={() => {}}
        title="입력"
        {...INPUT_SHEET_SNAP}
      >
        내용
      </BottomSheet>,
    );

    expect(drawerProps.at(-1)).toMatchObject({
      snapPoints: INPUT_SHEET_SNAP.snapPoints,
      defaultSnapPoint: INPUT_SHEET_SNAP.defaultSnapPoint,
      showSwipeHandle: true,
    });
  });

  it("snap point를 주지 않은 시트는 기존처럼 snap point 없이 연다", () => {
    render(
      <BottomSheet open onOpenChange={() => {}} title="일반">
        내용
      </BottomSheet>,
    );

    expect(drawerProps.at(-1)).toMatchObject({
      snapPoints: undefined,
      defaultSnapPoint: undefined,
      showSwipeHandle: false,
    });
  });
});
