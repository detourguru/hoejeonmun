import { describe, expect, it } from "vitest";

import {
  decideSheetSnapPoint,
  isSheetLowered,
  readClientY,
} from "./sheet-snap";

// 손잡이만 보이는 높이(px)
const LOWERED = 40;
const RAISED = 1;
const VIEWPORT_HEIGHT = 800;

const decide = (current: number, proposed: number | null, deltaY: number) =>
  decideSheetSnapPoint({
    current,
    proposed,
    deltaY,
    viewportHeight: VIEWPORT_HEIGHT,
    lowered: LOWERED,
    raised: RAISED,
  });

describe("decideSheetSnapPoint", () => {
  it("높은 위치에서 아래로 25px만 끌어도 낮은 위치로 내려 둔다", () => {
    expect(decide(RAISED, RAISED, 25)).toBe(LOWERED);
  });

  it("높은 위치에서 화면 절반을 넘게 끌어 내리면 닫힘 제안을 받는다", () => {
    expect(decide(RAISED, null, VIEWPORT_HEIGHT / 2 + 1)).toBeNull();
  });

  it("높은 위치에서 닫힘 제안이 와도 끈 거리가 화면 절반 이하면 낮은 위치로 내려 둔다", () => {
    expect(decide(RAISED, null, 100)).toBe(LOWERED);
    expect(decide(RAISED, null, VIEWPORT_HEIGHT / 2)).toBe(LOWERED);
  });

  it("높은 위치에서 빠르게 튕겨 조금만 끌어도 닫힘 제안이면 낮은 위치로 내려 둔다", () => {
    expect(decide(RAISED, null, 10)).toBe(LOWERED);
  });

  it("낮은 위치에서 위로 25px만 끌어도 높은 위치로 올린다", () => {
    expect(decide(LOWERED, LOWERED, -25)).toBe(RAISED);
  });

  it("낮은 위치에서 아래로 끌면 닫힘 제안을 그대로 받는다", () => {
    expect(decide(LOWERED, null, 60)).toBeNull();
  });

  it("끈 거리가 24px 이하면 Base UI 제안을 그대로 따른다", () => {
    expect(decide(RAISED, RAISED, 24)).toBe(RAISED);
    expect(decide(LOWERED, LOWERED, -24)).toBe(LOWERED);
    expect(decide(RAISED, null, 0)).toBeNull();
  });
});

describe("isSheetLowered", () => {
  it("손잡이만 보이는 낮은 위치에 있으면 true", () => {
    expect(isSheetLowered({ current: LOWERED, lowered: LOWERED })).toBe(true);
  });

  it("높은 위치에 있거나 위치가 없으면 false", () => {
    expect(isSheetLowered({ current: RAISED, lowered: LOWERED })).toBe(false);
    expect(isSheetLowered({ current: null, lowered: LOWERED })).toBe(false);
  });
});

describe("readClientY", () => {
  it("포인터 이벤트의 clientY를 읽는다", () => {
    expect(readClientY({ clientY: 120 })).toBe(120);
  });

  it("touchend처럼 changedTouches에만 좌표가 있으면 그 값을 읽는다", () => {
    expect(readClientY({ changedTouches: [{ clientY: 300 }] })).toBe(300);
  });

  it("키보드 이벤트처럼 좌표가 없으면 null", () => {
    expect(readClientY({ key: "Escape" })).toBeNull();
    expect(readClientY(undefined)).toBeNull();
  });
});
