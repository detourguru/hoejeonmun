import { describe, expect, it } from "vitest";

import { ParsedCastingChange } from "@/type/casting";

import {
  countIncludedNotices,
  describeNotice,
  describeNoticeNote,
  describeNoticeResult,
  NoticeDraft,
  toExcludedNotices,
  toggleNotice,
  toNoticeDrafts,
} from "./notice-confirm-list";

const castingChange = (
  overrides: Partial<ParsedCastingChange> = {},
): ParsedCastingChange => ({
  date: "2026-10-03",
  time: "14:00",
  role: "배역A",
  actor: "배우1",
  imageIndex: 0,
  ...overrides,
});

const notices = {
  cancelledSlots: [
    { date: "2026-10-03", time: "14:00", imageIndex: 0 },
    { date: "2026-10-03", time: "19:30", imageIndex: 0 },
  ],
  castingChanges: [castingChange()],
  cancelledEvents: [],
};

const casting = (actor: string, role = "배역A") => ({
  date: "2026-10-03",
  time: "14:00:00",
  role_name_raw: role,
  actor_name_raw: actor,
});

const existingCastings = [casting("이전 배우")];

const castingDrafts = (
  changes: ParsedCastingChange[],
  castings: ReturnType<typeof casting>[],
) =>
  toNoticeDrafts(
    { cancelledSlots: [], castingChanges: changes, cancelledEvents: [] },
    castings,
  );

describe("toNoticeDrafts", () => {
  it("적용할 수 있는 항목은 처음에 모두 적용하는 상태로 둔다", () => {
    const drafts = toNoticeDrafts(notices, existingCastings);

    expect(countIncludedNotices(drafts)).toBe(3);
    expect(toExcludedNotices(drafts)).toStrictEqual({
      cancelledSlots: [],
      castingChanges: [],
      cancelledEvents: [],
    });
  });
});

describe("toggleNotice", () => {
  it("체크를 푼 항목은 보관본 번호로 제외 목록에 들어간다", () => {
    const drafts = toggleNotice(
      toggleNotice(
        toNoticeDrafts(notices, existingCastings),
        "cancelledSlots",
        1,
      ),
      "castingChanges",
      0,
    );

    expect(countIncludedNotices(drafts)).toBe(1);
    expect(toExcludedNotices(drafts)).toStrictEqual({
      cancelledSlots: [1],
      castingChanges: [0],
      cancelledEvents: [],
    });
  });

  it("다시 체크하면 제외 목록에서 빠진다", () => {
    const drafts = toggleNotice(
      toggleNotice(toNoticeDrafts(notices), "cancelledSlots", 0),
      "cancelledSlots",
      0,
    );

    expect(toExcludedNotices(drafts).cancelledSlots).toStrictEqual([]);
  });

  it("기본으로 꺼진 캐스팅 변경도 사용자가 다시 켤 수 있다", () => {
    const drafts = castingDrafts([castingChange()], []);

    const toggled = toggleNotice(drafts, "castingChanges", 0);

    expect(toExcludedNotices(drafts).castingChanges).toStrictEqual([0]);
    expect(toExcludedNotices(toggled).castingChanges).toStrictEqual([]);
  });
});

describe("describeNoticeResult", () => {
  const counts = {
    cancelledSlotCount: 0,
    castingChangeCount: 0,
    skippedCastingChangeCount: 0,
    cancelledEventCount: 0,
  };

  it("반영한 공지가 없으면 문구를 띄우지 않는다", () => {
    expect(describeNoticeResult(counts)).toBeUndefined();
  });

  it("건너뛴 캐스팅 변경 건수를 함께 알린다", () => {
    expect(
      describeNoticeResult({
        ...counts,
        castingChangeCount: 6,
        skippedCastingChangeCount: 2,
      }),
    ).toBe(
      "취소된 회차 0개, 변경된 캐스팅 6건, 취소된 이벤트 0건을 반영했어요. 캐스팅 변경 2건은 현재 캐스팅과 맞지 않아 반영하지 못했어요.",
    );
  });

  it("반영한 변경이 없어도 건너뛴 건수가 있으면 알린다", () => {
    expect(
      describeNoticeResult({ ...counts, skippedCastingChangeCount: 1 }),
    ).toContain("캐스팅 변경 1건은");
  });
});

describe("캐스팅 변경 표시", () => {
  const only = (drafts: NoticeDraft[]) =>
    drafts.filter(({ kind }) => kind === "castingChanges");

  it("공지에 기존 배우가 없으면 현재 캐스팅의 배우 한 명을 이전 배우로 표시한다", () => {
    const [change] = only(toNoticeDrafts(notices, existingCastings));

    expect(describeNotice(change)).toBe(
      "10/3 14:00 배역A 役 이전 배우 → 배우1",
    );
    expect(describeNoticeNote(change)).toBeUndefined();
    expect(change.include).toBe(true);
  });

  it("공지에 인쇄된 기존 배우를 현재 캐스팅보다 우선 표시한다", () => {
    const [change] = castingDrafts(
      [castingChange({ role: "코러스", previousActor: "나배우" })],
      [casting("가배우", "코러스"), casting("나배우", "코러스")],
    );

    expect(describeNotice(change)).toBe("10/3 14:00 코러스 役 나배우 → 배우1");
    expect(change.include).toBe(true);
  });

  it("이전 배우가 없거나 여러 명이면 잘못된 이름을 추측하지 않는다", () => {
    const [withoutMatch] = only(toNoticeDrafts(notices));
    const [ambiguous] = castingDrafts(
      [castingChange()],
      [casting("이전 배우1"), casting("이전 배우2")],
    );

    expect(describeNotice(withoutMatch)).toBe("10/3 14:00 배역A 役 배우1");
    expect(describeNotice(ambiguous)).toBe("10/3 14:00 배역A 役 배우1");
  });

  it.each<[string, ParsedCastingChange[], ReturnType<typeof casting>[]]>([
    [
      "기존 배우가 여럿인 배역인데 공지에 기존 배우가 없으면 적용 불가로",
      [castingChange({ role: "코러스" })],
      [casting("가배우", "코러스"), casting("나배우", "코러스")],
    ],
    [
      "기존 배우는 없고 새 배우가 이미 있으면 이미 반영된 항목으로",
      [castingChange({ role: "코러스", previousActor: "다배우" })],
      [casting("가배우", "코러스"), casting("배우1", "코러스")],
    ],
    [
      "기존 배우도 새 배우도 없으면 현재 캐스팅과 맞지 않는 항목으로",
      [castingChange({ role: "코러스", previousActor: "다배우" })],
      [casting("가배우", "코러스"), casting("나배우", "코러스")],
    ],
    [
      "같은 기존 배우에 새 배우가 여럿이면 충돌로",
      [
        castingChange({ role: "코러스", previousActor: "가배우" }),
        castingChange({
          role: "코러스",
          previousActor: "가배우",
          actor: "배우2",
        }),
      ],
      [casting("가배우", "코러스"), casting("나배우", "코러스")],
    ],
  ])("%s 표시하고 기본 체크를 끈다", (_, changes, castings) => {
    const drafts = castingDrafts(changes, castings);

    for (const draft of drafts) {
      expect(draft.include).toBe(false);
      expect(describeNoticeNote(draft)).toEqual(expect.any(String));
    }
  });

  it("배역 행이 하나인데 공지의 기존 배우가 다르면 경고와 함께 포함 상태로 둔다", () => {
    const [change] = castingDrafts(
      [castingChange({ previousActor: "오타 배우" })],
      existingCastings,
    );

    expect(change.include).toBe(true);
    expect(describeNoticeNote(change)).toContain("현재 캐스팅과 달라요");
    expect(describeNotice(change)).toBe(
      "10/3 14:00 배역A 役 오타 배우 → 배우1",
    );
  });

  it("공지 배역 이름을 잘못 읽었어도 기존 배우로 행이 정해지면 실제 배역으로 표시하고 포함한다", () => {
    const [change] = castingDrafts(
      [
        castingChange({
          role: "앙쥬",
          previousActor: "오대석",
          actor: "이석준",
        }),
      ],
      [casting("오대석", "양쥬"), casting("최석진", "케빈")],
    );

    expect(change.include).toBe(true);
    expect(describeNoticeNote(change)).toBe(
      "공지 배역명이 현재 캐스팅과 달라요. 기존 배우가 일치하는 배역으로 적용해요.",
    );
    expect(describeNotice(change)).toBe("10/3 14:00 양쥬 役 오대석 → 이석준");
  });

  it("배역 이름도 기존 배우도 맞지 않으면 공지 배역 이름 그대로 두고 체크를 끈다", () => {
    const [change] = castingDrafts(
      [castingChange({ role: "앙쥬", actor: "이석준" })],
      [casting("오대석", "양쥬")],
    );

    expect(change.include).toBe(false);
    expect(describeNoticeNote(change)).toBe(
      "현재 캐스팅과 맞지 않아 적용할 수 없어요.",
    );
    expect(describeNotice(change)).toBe("10/3 14:00 앙쥬 役 이석준");
  });
});
