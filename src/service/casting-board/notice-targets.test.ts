import { describe, expect, it } from "vitest";

import { ParsedCastingChange } from "@/type/casting";

import {
  attachActorIds,
  matchCancelledEventIds,
  matchCancelledSlotIds,
  selectCastingChangeTargets,
} from "./notice-targets";

const slots = [
  { id: 1, date: "2026-10-03", time: "14:00" },
  { id: 2, date: "2026-10-03", time: "19:30" },
];

describe("matchCancelledSlotIds", () => {
  it("공지의 날짜와 시각이 같은 회차만 고른다", () => {
    expect(
      matchCancelledSlotIds(slots, [
        { date: "2026-10-03", time: "19:30", imageIndex: 0 },
        { date: "2026-10-04", time: "19:30", imageIndex: 0 },
      ]),
    ).toStrictEqual([2]);
  });
});

describe("matchCancelledEventIds", () => {
  const candidates = [
    {
      id: 10,
      title_key: "스페셜커튼콜위크",
      period_start: "2026-10-01",
      period_end: "2026-10-05",
    },
  ];

  it("띄어쓰기와 문장부호가 달라도 기간이 겹치는 같은 이벤트를 고른다", () => {
    expect(
      matchCancelledEventIds(candidates, [
        {
          title: "스페셜 커튼콜 위크!",
          periodStart: "2026-10-05",
          periodEnd: "2026-10-07",
          imageIndex: 0,
        },
      ]),
    ).toStrictEqual([10]);
  });

  it("기간이 겹치지 않으면 고르지 않는다", () => {
    expect(
      matchCancelledEventIds(candidates, [
        {
          title: "스페셜 커튼콜 위크",
          periodStart: "2026-10-06",
          periodEnd: "2026-10-07",
          imageIndex: 0,
        },
      ]),
    ).toStrictEqual([]);
  });
});

describe("selectCastingChangeTargets", () => {
  const assignment = (
    id: number,
    actor: string,
    { slotId = 1, uploadId = 100, role = "코러스" } = {},
  ) => ({
    id,
    slot_id: slotId,
    upload_id: uploadId,
    role_name_raw: role,
    actor_name_raw: actor,
  });

  const context = {
    slots,
    uploadIdBySlotId: new Map([
      [1, 100],
      [2, 100],
    ]),
    assignments: [
      assignment(11, "가배우"),
      assignment(12, "나 배우"),
      assignment(13, "다배우"),
      assignment(14, "라배우"),
      assignment(15, "주연배우", { role: "주인공" }),
      // 회차 1의 지난 업로드. 현재 캐스팅이 아니라 대상이 되지 않는다
      assignment(91, "예전배우", { uploadId: 90, role: "주인공" }),
    ],
  };

  const change = (
    overrides: Partial<ParsedCastingChange> = {},
  ): ParsedCastingChange => ({
    date: "2026-10-03",
    time: "14:00",
    role: "코러스",
    previousActor: "",
    actor: "새배우",
    imageIndex: 0,
    ...overrides,
  });

  it("코러스 구성원 한 명의 변경은 그 assignment 행 하나를 실제 DB 이름으로 넘긴다", () => {
    expect(
      selectCastingChangeTargets(
        [change({ previousActor: "나배우", actor: "새 배우" })],
        context,
      ),
    ).toStrictEqual({
      resolved: [
        {
          assignment_id: 12,
          slot_id: 1,
          upload_id: 100,
          role: "코러스",
          previous_actor: "나 배우",
          actor: "새배우",
        },
      ],
      skippedCount: 0,
    });
  });

  it("같은 회차와 코러스에서 두 명이 바뀌면 두 대상을 모두 고른다", () => {
    const { resolved, skippedCount } = selectCastingChangeTargets(
      [
        change({ previousActor: "가배우", actor: "마배우" }),
        change({ previousActor: "다배우", actor: "바배우" }),
      ],
      context,
    );

    expect(resolved.map(({ assignment_id }) => assignment_id)).toStrictEqual([
      11, 13,
    ]);
    expect(skippedCount).toBe(0);
  });

  it("previousActor가 없는 이전 형식 결과도 배역 행이 하나면 대상으로 고른다", () => {
    const legacy: ParsedCastingChange = change({ role: "주인공" });
    delete legacy.previousActor;

    const { resolved } = selectCastingChangeTargets([legacy], context);

    expect(resolved).toStrictEqual([
      {
        assignment_id: 15,
        slot_id: 1,
        upload_id: 100,
        role: "주인공",
        previous_actor: "주연배우",
        actor: "새배우",
      },
    ]);
  });

  it("배역 행이 하나인데 공지의 기존 배우가 다르면 실제 행의 배우 이름을 기존 배우로 넘긴다", () => {
    const { resolved } = selectCastingChangeTargets(
      [change({ role: "주인공", previousActor: "오타배우" })],
      context,
    );

    expect(resolved[0]?.previous_actor).toBe("주연배우");
  });

  it("대상을 특정하지 못한 변경은 빼고 건너뛴 건수로 센다", () => {
    expect(
      selectCastingChangeTargets(
        [
          // 기존 배우 없이 배역 행이 여럿
          change(),
          // 이미 반영됨
          change({ previousActor: "없는배우", actor: "가배우" }),
          // 새 배우가 다른 행에 이미 있음
          change({ previousActor: "가배우", actor: "다배우" }),
          // 현재 캐스팅이 없는 회차
          change({ time: "19:30", previousActor: "가배우" }),
          // 없는 회차
          change({ date: "2026-10-04", previousActor: "가배우" }),
        ],
        context,
      ),
    ).toStrictEqual({ resolved: [], skippedCount: 5 });
  });

  it("지난 업로드의 행은 대상이 되지 않는다", () => {
    expect(
      selectCastingChangeTargets(
        [change({ role: "주인공", previousActor: "예전배우" })],
        {
          ...context,
          assignments: context.assignments.filter(({ id }) => id === 91),
        },
      ),
    ).toStrictEqual({ resolved: [], skippedCount: 1 });
  });

  it("같은 요청 안의 새 배우 겹침과 연쇄 교체는 관련 건을 모두 뺀다", () => {
    expect(
      selectCastingChangeTargets(
        [
          change({ previousActor: "가배우", actor: "마배우" }),
          change({ previousActor: "나배우", actor: "마배우" }),
          change({ previousActor: "다배우", actor: "사배우" }),
          change({ previousActor: "사배우", actor: "아배우" }),
        ],
        context,
      ),
    ).toStrictEqual({ resolved: [], skippedCount: 4 });
  });
});

describe("attachActorIds", () => {
  it("새 배우의 id를 붙이고 찾지 못한 배우는 뺀다", () => {
    const base = {
      assignment_id: 11,
      slot_id: 1,
      upload_id: 100,
      role: "코러스",
      previous_actor: "가배우",
    };

    expect(
      attachActorIds(
        [
          { ...base, actor: "정민" },
          { ...base, assignment_id: 12, actor: "모르는배우" },
        ],
        new Map([["정민", 7]]),
      ),
    ).toStrictEqual([{ ...base, actor: "정민", actor_id: 7 }]);
  });
});
