import { describe, expect, it } from "vitest";

import {
  MANUAL_EVENT_REQUIRED_MESSAGE,
  ManualEventInput,
  validateManualEvent,
} from "./manual-event";

const input = (
  overrides: Partial<ManualEventInput> = {},
): ManualEventInput => ({
  title: "스페셜 커튼콜",
  description: "",
  periodStart: "2026-12-26",
  periodEnd: "2026-12-28",
  ...overrides,
});

describe("validateManualEvent", () => {
  it("제목 앞뒤 공백을 지우고, 비운 설명은 null로 저장한다", () => {
    expect(
      validateManualEvent(
        input({ title: "  스페셜 커튼콜 ", description: "  " }),
      ),
    ).toStrictEqual({
      ok: true,
      value: {
        title: "스페셜 커튼콜",
        description: null,
        periodStart: "2026-12-26",
        periodEnd: "2026-12-28",
      },
    });
  });

  it("설명을 적었으면 앞뒤 공백만 지워 그대로 저장한다", () => {
    const result = validateManualEvent(
      input({ description: " 공연 후 포토타임\n선착순 " }),
    );

    expect(result).toMatchObject({
      ok: true,
      value: { description: "공연 후 포토타임\n선착순" },
    });
  });

  it("하루짜리 이벤트는 시작일과 종료일이 같아도 된다", () => {
    expect(
      validateManualEvent(
        input({ periodStart: "2026-12-31", periodEnd: "2026-12-31" }),
      ).ok,
    ).toBe(true);
  });

  it.each<[string, Partial<ManualEventInput>]>([
    ["제목이 공백뿐", { title: "   " }],
    ["시작일이 비어 있음", { periodStart: "" }],
    ["종료일이 비어 있음", { periodEnd: "" }],
  ])("%s이면 이름과 기간을 입력하라고 안내한다", (_, overrides) => {
    expect(validateManualEvent(input(overrides))).toStrictEqual({
      ok: false,
      message: MANUAL_EVENT_REQUIRED_MESSAGE,
    });
  });

  it("날짜 형식이 아니면 기간을 확인하라고 안내한다", () => {
    expect(validateManualEvent(input({ periodStart: "12/26" }))).toStrictEqual({
      ok: false,
      message: "기간을 확인해 주세요.",
    });
  });

  it("시작일이 종료일보다 늦으면 저장하지 않는다", () => {
    expect(
      validateManualEvent(
        input({ periodStart: "2026-12-29", periodEnd: "2026-12-28" }),
      ),
    ).toStrictEqual({ ok: false, message: "시작일이 종료일보다 늦어요." });
  });
});
