// 내려 두기 시트의 snap point 판정.
// Base UI Drawer는 손을 뗀 위치에서 가장 가까운 snap point로 정착해 조금 끌면 원래 자리로 돌아간다.
// 내리려는 시늉만 해도 내려가고, 조금만 올려도 올라오도록 끈 거리로 직접 정한다.
// 낮은 위치는 손잡이만 보이는 높이(px)이고, 거기서 다시 내려 끌면 닫힌다

// 이 거리보다 많이 끌어야 의도한 이동으로 본다
export const SHEET_DRAG_INTENT_PX = 24;

export type SheetSnapPoint = number | string;

/**
 * 끈 거리로 다음 snap point를 정한다. null은 닫힘 제안을 그대로 받는다는 뜻이다.
 * deltaY는 아래로 끌면 양수, 위로 끌면 음수다.
 */
export function decideSheetSnapPoint({
  current,
  proposed,
  deltaY,
  viewportHeight,
  lowered,
  raised,
}: {
  current: SheetSnapPoint | null;
  proposed: SheetSnapPoint | null;
  deltaY: number;
  viewportHeight: number;
  lowered: SheetSnapPoint;
  raised: SheetSnapPoint;
}): SheetSnapPoint | null {
  // 빠르게 튕기면 조금만 끌어도 닫힘 제안이 온다. 높은 위치에서 아래로 끈 것이면
  // 거리가 짧아도 닫지 않고 낮은 위치에 내려 둔다
  if (
    proposed === null &&
    deltaY > 0 &&
    deltaY <= viewportHeight / 2 &&
    Object.is(current, raised)
  ) {
    return lowered;
  }

  if (Math.abs(deltaY) <= SHEET_DRAG_INTENT_PX) return proposed;

  if (deltaY < 0) return raised;

  // 화면 절반을 넘게 끌어 내렸으면 닫으려는 것으로 보고 제안을 따른다
  if (deltaY > viewportHeight / 2) return proposed;

  // 높은 위치에서 내렸으면 닫힘 제안이 와도 낮은 위치에 내려 둔다
  if (Object.is(current, raised)) return lowered;

  // 낮은 위치에서 다시 내리면 닫힘 제안을 그대로 받는다
  return proposed;
}

/**
 * 시트가 낮은 위치(손잡이만 보이는 위치)에 내려가 있는지.
 * 내려 둔 동안에는 뒤 화면을 스크롤하고 누를 수 있게 modal을 끈다
 */
export function isSheetLowered({
  current,
  lowered,
}: {
  current: SheetSnapPoint | null;
  lowered: SheetSnapPoint;
}): boolean {
  return Object.is(current, lowered);
}

/** 놓은 이벤트에서 세로 좌표를 읽는다. 키보드 이벤트처럼 좌표가 없으면 null */
export function readClientY(event: unknown): number | null {
  if (typeof event !== "object" || event === null) return null;

  if ("clientY" in event && typeof event.clientY === "number") {
    return event.clientY;
  }

  // touchend는 clientY 없이 changedTouches에만 좌표가 있다
  if ("changedTouches" in event) {
    const touch = (event.changedTouches as ArrayLike<{ clientY?: unknown }>)[0];

    if (touch && typeof touch.clientY === "number") return touch.clientY;
  }

  return null;
}
