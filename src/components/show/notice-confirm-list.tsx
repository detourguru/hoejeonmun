"use client";

import { normalizeActorName } from "@/lib/actor-name";
import {
  CastingChangeStatus,
  isApplicableCastingChange,
  matchCastingChanges,
} from "@/lib/casting-change-match";
import { toShortDate } from "@/lib/date";
import {
  CastingNotices,
  ExcludedNotices,
  ParsedCancelledEvent,
  ParsedCancelledSlot,
  ParsedCastingChange,
} from "@/type/casting";

type NoticeKind = keyof CastingNotices;
type ExistingCasting = {
  date: string;
  time: string;
  role_name_raw: string;
  actor_name_raw: string;
};

export type NoticeDraft = { index: number; include: boolean } & (
  | { kind: "cancelledSlots"; item: ParsedCancelledSlot }
  | {
      kind: "castingChanges";
      item: ParsedCastingChange;
      previousActor?: string;
      // 공지 배역 이름이 아닌 실제 배역으로 적용할 때 표시할 배역 이름
      matchedRole?: string;
      status: CastingChangeStatus;
    }
  | { kind: "cancelledEvents"; item: ParsedCancelledEvent }
);

const NOTICE_LABEL: Record<NoticeKind, string> = {
  cancelledSlots: "회차 취소",
  castingChanges: "캐스팅 변경",
  cancelledEvents: "이벤트 취소",
};

// 체크를 다시 켜도 서버가 같은 규칙으로 다시 판정해 안전하지 않은 변경은 건너뛴다
type CastingChangeNotes = Partial<Record<CastingChangeStatus, string>>;

export const CASTING_CHANGE_NOTE: CastingChangeNotes = {
  apply_name_mismatch:
    "공지의 기존 배우가 현재 캐스팅과 달라요. 포함하면 현재 배우를 바꿔요.",
  apply_role_mismatch:
    "공지 배역명이 현재 캐스팅과 달라요. 기존 배우가 일치하는 배역으로 적용해요.",
  already_applied: "이미 반영된 변경이에요.",
  ambiguous:
    "바꿀 배우나 배역을 특정하지 못해 적용할 수 없어요. 직접 정정해 주세요.",
  mismatch: "현재 캐스팅과 맞지 않아 적용할 수 없어요.",
  conflict: "다른 변경이나 현재 캐스팅과 겹쳐 적용할 수 없어요.",
};

const toCastingChangeDrafts = (
  changes: ParsedCastingChange[],
  existingCastings: ExistingCasting[],
) => {
  const matches = matchCastingChanges(
    changes,
    existingCastings.map((casting) => ({
      date: casting.date,
      time: casting.time,
      role: casting.role_name_raw,
      actor: casting.actor_name_raw,
    })),
  );

  return changes.map((item, index) => {
    const { status, row } = matches[index];
    const matchedRole =
      status === "apply_role_mismatch" && row ? row.role : undefined;
    // 공지에 인쇄된 기존 배우를 우선 표시한다.
    // 없을 때만 현재 캐스팅에서 새 배우가 아닌 배우가 정확히 한 명이면 그 배우로 추정한다
    const inferred = [
      ...new Set(
        existingCastings
          .filter(
            (casting) =>
              casting.date === item.date &&
              casting.time.slice(0, 5) === item.time &&
              casting.role_name_raw === item.role &&
              normalizeActorName(casting.actor_name_raw) !==
                normalizeActorName(item.actor),
          )
          .map(({ actor_name_raw }) => actor_name_raw),
      ),
    ];
    const previousActor =
      item.previousActor || (inferred.length === 1 ? inferred[0] : undefined);

    return {
      kind: "castingChanges" as const,
      index,
      item,
      include: isApplicableCastingChange(status),
      status,
      ...(previousActor ? { previousActor } : {}),
      ...(matchedRole ? { matchedRole } : {}),
    };
  });
};

export const toNoticeDrafts = (
  notices: CastingNotices,
  existingCastings: ExistingCasting[] = [],
): NoticeDraft[] => [
  ...notices.cancelledSlots.map((item, index) => ({
    kind: "cancelledSlots" as const,
    index,
    item,
    include: true,
  })),
  ...toCastingChangeDrafts(notices.castingChanges, existingCastings),
  ...notices.cancelledEvents.map((item, index) => ({
    kind: "cancelledEvents" as const,
    index,
    item,
    include: true,
  })),
];

export const toggleNotice = (
  drafts: NoticeDraft[],
  kind: NoticeKind,
  index: number,
): NoticeDraft[] =>
  drafts.map((draft) =>
    draft.kind === kind && draft.index === index
      ? { ...draft, include: !draft.include }
      : draft,
  );

export const toExcludedNotices = (drafts: NoticeDraft[]): ExcludedNotices => {
  const excluded = (kind: NoticeKind) =>
    drafts
      .filter((draft) => draft.kind === kind && !draft.include)
      .map(({ index }) => index);

  return {
    cancelledSlots: excluded("cancelledSlots"),
    castingChanges: excluded("castingChanges"),
    cancelledEvents: excluded("cancelledEvents"),
  };
};

export const countIncludedNotices = (drafts: NoticeDraft[]) =>
  drafts.filter(({ include }) => include).length;

export const describeNotice = (draft: NoticeDraft) => {
  switch (draft.kind) {
    case "cancelledSlots":
      return `${toShortDate(draft.item.date)} ${draft.item.time}`;
    case "castingChanges":
      return `${toShortDate(draft.item.date)} ${draft.item.time} ${draft.matchedRole ?? draft.item.role} 役 ${draft.previousActor ? `${draft.previousActor} → ` : ""}${draft.item.actor}`;
    case "cancelledEvents":
      return `${draft.item.title} ${toShortDate(draft.item.periodStart)}~${toShortDate(draft.item.periodEnd)}`;
  }
};

type NoticeResultCounts = {
  cancelledSlotCount: number;
  castingChangeCount: number;
  skippedCastingChangeCount: number;
  cancelledEventCount: number;
};

// 저장 완료 문구. 반영하지 못한 캐스팅 변경도 알려 준다
export const describeNoticeResult = ({
  cancelledSlotCount,
  castingChangeCount,
  skippedCastingChangeCount,
  cancelledEventCount,
}: NoticeResultCounts) => {
  if (
    cancelledSlotCount === 0 &&
    castingChangeCount === 0 &&
    skippedCastingChangeCount === 0 &&
    cancelledEventCount === 0
  ) {
    return undefined;
  }

  const applied = `취소된 회차 ${cancelledSlotCount}개, 변경된 캐스팅 ${castingChangeCount}건, 취소된 이벤트 ${cancelledEventCount}건을 반영했어요.`;

  return skippedCastingChangeCount > 0
    ? `${applied} 캐스팅 변경 ${skippedCastingChangeCount}건은 현재 캐스팅과 맞지 않아 반영하지 못했어요.`
    : applied;
};

export const describeNoticeNote = (draft: NoticeDraft) =>
  draft.kind === "castingChanges"
    ? CASTING_CHANGE_NOTE[draft.status]
    : undefined;

export const NoticeConfirmList = ({
  drafts,
  disabled,
  onChange,
}: {
  drafts: NoticeDraft[];
  disabled: boolean;
  onChange: (drafts: NoticeDraft[]) => void;
}) => (
  <section className="flex flex-col gap-2">
    <p className="text-text-muted text-xs">
      공지에서 읽어낸 취소·변경이에요. 저장하면 바로 반영되니 잘못 읽은 항목은
      체크를 풀어 주세요.
    </p>

    <ul className="flex flex-col gap-1">
      {drafts.map((draft) => {
        const note = describeNoticeNote(draft);

        return (
          <li key={`${draft.kind}-${draft.index}`}>
            <label className="text-text flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={draft.include}
                disabled={disabled}
                onChange={() =>
                  onChange(toggleNotice(drafts, draft.kind, draft.index))
                }
              />
              <span className="border-border text-text-muted shrink-0 rounded border px-1 text-[10px]">
                {NOTICE_LABEL[draft.kind]}
              </span>
              {describeNotice(draft)}
            </label>
            {note && <p className="text-text-muted pl-5 text-[11px]">{note}</p>}
          </li>
        );
      })}
    </ul>
  </section>
);
