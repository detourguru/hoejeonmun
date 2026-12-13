import { describe, expect, it } from "vitest";

import { ParsedCastingChange } from "@/type/casting";

import { CastingRow, matchCastingChanges } from "./casting-change-match";

const row = (actor: string, role = "코러스"): CastingRow => ({
  date: "2026-12-20",
  time: "14:00:00",
  role,
  actor,
});

const change = (
  overrides: Partial<ParsedCastingChange> = {},
): ParsedCastingChange => ({
  date: "2026-12-20",
  time: "14:00",
  role: "코러스",
  previousActor: "",
  actor: "새배우",
  imageIndex: 0,
  ...overrides,
});

const chorus = ["가배우", "나배우", "다배우", "라배우"].map((actor) =>
  row(actor),
);

const statuses = (
  changes: ParsedCastingChange[],
  rows: CastingRow[] = chorus,
) => matchCastingChanges(changes, rows).map(({ status }) => status);

describe("matchCastingChanges", () => {
  it("코러스 4명 중 한 명이 바뀌면 그 구성원의 행 하나만 고른다", () => {
    const [match] = matchCastingChanges(
      [change({ previousActor: "나배우" })],
      chorus,
    );

    expect(match).toStrictEqual({ status: "apply", row: chorus[1] });
  });

  it("같은 회차와 코러스에서 두 명이 바뀌면 두 행을 각각 고른다", () => {
    const matches = matchCastingChanges(
      [
        change({ previousActor: "가배우", actor: "마배우" }),
        change({ previousActor: "다배우", actor: "바배우" }),
      ],
      chorus,
    );

    expect(matches).toStrictEqual([
      { status: "apply", row: chorus[0] },
      { status: "apply", row: chorus[2] },
    ]);
  });

  it("배우 이름의 띄어쓰기와 배역 이름의 공백 차이는 같은 것으로 본다", () => {
    const [match] = matchCastingChanges(
      [change({ role: " 코러스 ", previousActor: "나 배우" })],
      [...chorus.slice(0, 1), row("나 배우"), ...chorus.slice(2)],
    );

    expect(match.status).toBe("apply");
    expect(match.row?.actor).toBe("나 배우");
  });

  it("기존 배우가 없고 배역 행이 하나면 이전 형식 결과처럼 그 행을 고른다", () => {
    const lead = row("주연배우", "주인공");
    const legacy: ParsedCastingChange = change({ role: "주인공" });
    delete legacy.previousActor;

    expect(matchCastingChanges([legacy], [lead])).toStrictEqual([
      { status: "apply", row: lead },
    ]);
  });

  it("기존 배우가 없고 배역 행이 여럿이면 고르지 않는다", () => {
    expect(statuses([change()])).toStrictEqual(["ambiguous"]);
  });

  it("기존 배우 행이 없고 새 배우가 이미 있으면 이미 반영된 것으로 본다", () => {
    expect(
      statuses([change({ previousActor: "없는배우", actor: "나배우" })]),
    ).toStrictEqual(["already_applied"]);
    expect(statuses([change({ actor: "나배우" })])).toStrictEqual([
      "already_applied",
    ]);
  });

  it("기존 배우도 새 배우도 현재 캐스팅에 없으면 맞지 않는 항목으로 본다", () => {
    expect(statuses([change({ previousActor: "없는배우" })])).toStrictEqual([
      "mismatch",
    ]);
    expect(statuses([change({ role: "없는배역" })])).toStrictEqual([
      "mismatch",
    ]);
  });

  it("새 배우가 같은 배역의 다른 행에 이미 있으면 충돌로 본다", () => {
    expect(
      statuses([change({ previousActor: "가배우", actor: "나배우" })]),
    ).toStrictEqual(["conflict"]);
  });

  it("서로 다른 기존 배우가 같은 새 배우로 바뀌면 관련 건을 모두 뺀다", () => {
    expect(
      statuses([
        change({ previousActor: "가배우", actor: "마배우" }),
        change({ previousActor: "나배우", actor: "마배우" }),
        change({ previousActor: "다배우", actor: "바배우" }),
      ]),
    ).toStrictEqual(["conflict", "conflict", "apply"]);
  });

  it("같은 기존 배우가 서로 다른 새 배우로 바뀌면 관련 건을 모두 뺀다", () => {
    expect(
      statuses([
        change({ previousActor: "가배우", actor: "마배우" }),
        change({ previousActor: "가배우", actor: "바배우" }),
      ]),
    ).toStrictEqual(["conflict", "conflict"]);
  });

  it("같은 행을 두 변경이 가리키면 관련 건을 모두 뺀다", () => {
    const lead = [row("주연배우", "주인공")];

    expect(
      statuses(
        [
          change({ role: "주인공", actor: "마배우" }),
          change({
            role: "주인공",
            previousActor: "주연배우",
            actor: "바배우",
          }),
        ],
        lead,
      ),
    ).toStrictEqual(["conflict", "conflict"]);
  });

  it("연쇄 교체는 관련 건을 모두 뺀다", () => {
    expect(
      statuses([
        change({ previousActor: "가배우", actor: "마배우" }),
        change({ previousActor: "마배우", actor: "바배우" }),
      ]),
    ).toStrictEqual(["conflict", "conflict"]);
    expect(
      statuses([
        change({ previousActor: "가배우", actor: "나배우" }),
        change({ previousActor: "나배우", actor: "바배우" }),
      ]),
    ).toStrictEqual(["conflict", "conflict"]);
  });

  it("배역 행이 하나인데 공지의 기존 배우 이름이 다르면 경고와 함께 그 행을 고른다", () => {
    const lead = row("주연배우", "주인공");

    expect(
      matchCastingChanges(
        [change({ role: "주인공", previousActor: "오타배우" })],
        [lead],
      ),
    ).toStrictEqual([{ status: "apply_name_mismatch", row: lead }]);
  });

  it("공백만 다른 배역 이름이 둘이면 모호한 것으로 본다", () => {
    expect(
      statuses(
        [change({ role: "코러스 A", previousActor: "가배우" })],
        [row("가배우", "코러스 A"), row("나배우", "코러스  A")],
      ),
    ).toStrictEqual(["ambiguous"]);
  });

  it("다른 회차나 다른 배역의 변경은 서로 부딪히지 않는다", () => {
    expect(
      statuses(
        [
          change({ previousActor: "가배우", actor: "마배우" }),
          change({ time: "19:00", previousActor: "가배우", actor: "마배우" }),
        ],
        [...chorus, { ...chorus[0], time: "19:00" }],
      ),
    ).toStrictEqual(["apply", "apply"]);
  });
});
