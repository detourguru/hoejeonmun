"use client";

import { ReactNode, useRef, useState } from "react";

import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  decideSheetSnapPoint,
  isSheetLowered,
  readClientY,
} from "@/lib/sheet-snap";

import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";

type SnapPoints = NonNullable<DrawerPrimitive.Root.Props["snapPoints"]>;
type SnapPointChangeHandler = NonNullable<
  DrawerPrimitive.Root.Props["onSnapPointChange"]
>;

// 배역 입력 시트: 입력 도중 손잡이를 끌어 아래로 내려 두고 화면을 본 뒤 다시 올려 이어서 입력한다.
// 입력 상태는 시트를 여는 컴포넌트가 들고 있어 내려 둬도 유지된다.
// 조금만 끌어도 위치가 바뀌도록 BottomSheet가 끈 거리로 직접 판정한다(src/lib/sheet-snap.ts)
// 낮은 위치는 손잡이 높이(ui/drawer.tsx DrawerSwipeHandle의 h-[40px])와 같은 px 값이라
// 내려 두면 손잡이만 보이고 제목과 본문과 푸터는 화면 밖으로 내려간다.
// Base UI는 1보다 큰 숫자 snap point를 px로 읽는다
const INPUT_SHEET_LOWERED_SNAP_POINT = 40;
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
}) => {
  const hasSnapPoints = snapPoints != null && snapPoints.length > 0;
  const initialSnapPoint = defaultSnapPoint ?? snapPoints?.[0] ?? null;
  const [snapPoint, setSnapPoint] = useState(initialSnapPoint);
  const [prevOpen, setPrevOpen] = useState(open);
  const dragStartYRef = useRef<number | null>(null);
  const lowered =
    snapPoints != null &&
    snapPoints.length >= 2 &&
    isSheetLowered({ current: snapPoint, lowered: snapPoints[0] });

  // 닫았다 다시 열면 내려 뒀던 위치가 아니라 처음 위치에서 시작한다
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setSnapPoint(initialSnapPoint);
  }

  const handleSnapPointChange: SnapPointChangeHandler = (
    proposed,
    eventDetails,
  ) => {
    const startY = dragStartYRef.current;
    const endY = readClientY(eventDetails.event);
    const deltaY = startY !== null && endY !== null ? endY - startY : 0;

    dragStartYRef.current = null;

    const next =
      snapPoints && snapPoints.length >= 2
        ? decideSheetSnapPoint({
            current: snapPoint,
            proposed,
            deltaY,
            viewportHeight: window.innerHeight,
            lowered: snapPoints[0],
            raised: snapPoints[snapPoints.length - 1],
          })
        : proposed;

    // 닫힘 제안 대신 낮은 위치에 내려 둘 때는 닫힘 애니메이션이 시작되지 않게 막는다
    if (proposed === null && next !== null) eventDetails.cancel();

    // 닫힘을 받으면 위치는 그대로 두고 닫을지는 onOpenChange가 기존대로 정한다
    if (next !== null) setSnapPoint(next);
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      snapPoints={snapPoints}
      defaultSnapPoint={defaultSnapPoint}
      snapPoint={hasSnapPoints ? snapPoint : undefined}
      onSnapPointChange={hasSnapPoints ? handleSnapPointChange : undefined}
      showSwipeHandle={showSwipeHandle}
      // 내려 둔 동안에는 배경막과 스크롤 잠금과 포커스 가두기를 풀어 뒤 화면을 스크롤하고 누를 수 있게 한다.
      // 뒤 화면을 누르거나 포커스가 밖으로 나가도 닫히지 않게 바깥 누름 닫힘을 끈다.
      // 올려 두면 다시 modal로 돌아가 배경막을 눌러 닫는 기존 동작을 따른다
      modal={!lowered}
      disablePointerDismissal={lowered}
    >
      <DrawerContent
        className="border-border bg-surface text-text"
        onPointerDownCapture={
          hasSnapPoints
            ? (event) => {
                dragStartYRef.current = event.clientY;
              }
            : undefined
        }
      >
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
};
