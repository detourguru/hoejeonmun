"use client";

import { ReactNode } from "react";

import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";

type SnapPoints = NonNullable<DrawerPrimitive.Root.Props["snapPoints"]>;

// 배역 입력 시트: 입력 도중 손잡이를 끌어 아래로 내려 두고 화면을 본 뒤 다시 올려 이어서 입력한다.
// 입력 상태는 시트를 여는 컴포넌트가 들고 있어 내려 둬도 유지된다
const INPUT_SHEET_LOWERED_SNAP_POINT = 0.3;
const INPUT_SHEET_RAISED_SNAP_POINT = 1;

export const INPUT_SHEET_SNAP = {
  snapPoints: [INPUT_SHEET_LOWERED_SNAP_POINT, INPUT_SHEET_RAISED_SNAP_POINT],
  // 처음 열릴 때는 입력하기 좋은 높은 위치에서 시작한다
  defaultSnapPoint: INPUT_SHEET_RAISED_SNAP_POINT,
  showSwipeHandle: true,
} satisfies {
  snapPoints: SnapPoints;
  defaultSnapPoint: SnapPoints[number];
  showSwipeHandle: boolean;
};

export const BottomSheet = ({
  open,
  onOpenChange,
  title,
  footer,
  children,
  snapPoints,
  defaultSnapPoint,
  showSwipeHandle = false,
}: {
  open: boolean;
  onOpenChange: NonNullable<DrawerPrimitive.Root.Props["onOpenChange"]>;
  title: string;
  footer?: ReactNode;
  children: ReactNode;
  snapPoints?: DrawerPrimitive.Root.Props["snapPoints"];
  defaultSnapPoint?: DrawerPrimitive.Root.Props["defaultSnapPoint"];
  showSwipeHandle?: boolean;
}) => (
  <Drawer
    open={open}
    onOpenChange={onOpenChange}
    snapPoints={snapPoints}
    defaultSnapPoint={defaultSnapPoint}
    showSwipeHandle={showSwipeHandle}
  >
    <DrawerContent className="border-border bg-surface text-text">
      <div className="mx-auto flex min-h-0 w-full flex-1 flex-col sm:max-w-sm">
        <DrawerHeader>
          <DrawerTitle className="text-text">{title}</DrawerTitle>
        </DrawerHeader>

        <div className="text-text flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 text-sm">
          {children}
        </div>

        {footer && <DrawerFooter>{footer}</DrawerFooter>}
      </div>
    </DrawerContent>
  </Drawer>
);
