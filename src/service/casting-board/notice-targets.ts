import { normalizeActorName } from "@/lib/actor-name";
import {
  isApplicableCastingChange,
  matchCastingChanges,
} from "@/lib/casting-change-match";
import {
  ParsedCancelledEvent,
  ParsedCancelledSlot,
  ParsedCastingChange,
} from "@/type/casting";

import { slotKey, toTitleKey } from "./normalize";

type SlotRow = { id: number; date: string; time: string };

type EventCandidate = {
  id: number;
  title_key: string;
  period_start: string;
  period_end: string;
};

export type CastingChangeTarget = {
  assignment_id: number;
  slot_id: number;
  upload_id: number;
  role: string;
  previous_actor: string;
  actor: string;
  actor_id: number;
};

export const matchCancelledSlotIds = (
  slots: SlotRow[],
  cancelledSlots: ParsedCancelledSlot[],
) => {
  const keys = new Set(
    cancelledSlots.map(({ date, time }) => slotKey(date, time)),
  );

  return slots
    .filter(({ date, time }) => keys.has(slotKey(date, time)))
    .map(({ id }) => id);
};

export const matchCancelledEventIds = (
  candidates: EventCandidate[],
  cancelledEvents: ParsedCancelledEvent[],
) =>
  cancelledEvents.flatMap((cancelled) => {
    const key = toTitleKey(cancelled.title);

    const match = candidates.find(
      (candidate) =>
        candidate.title_key === key &&
        candidate.period_start <= cancelled.periodEnd &&
        cancelled.periodStart <= candidate.period_end,
    );

    return match ? [match.id] : [];
  });

// 회차의 현재 캐스팅 업로드에 속한 assignment 행
export type CurrentAssignmentRow = {
  id: number;
  slot_id: number;
  upload_id: number;
  role_name_raw: string;
  actor_name_raw: string;
};

export type ResolvedCastingChange = Omit<CastingChangeTarget, "actor_id">;

// 변경마다 바꿀 assignment 행을 하나로 정한다. 정하지 못한 변경은 건너뛴 건수로 센다
export const selectCastingChangeTargets = (
  changes: ParsedCastingChange[],
  {
    slots,
    uploadIdBySlotId,
    assignments,
  }: {
    slots: SlotRow[];
    uploadIdBySlotId: Map<number, number>;
    assignments: CurrentAssignmentRow[];
  },
): { resolved: ResolvedCastingChange[]; skippedCount: number } => {
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));

  const rows = assignments.flatMap((assignment) => {
    const slot = slotById.get(assignment.slot_id);

    // 현재 캐스팅 업로드의 행만 교체 대상이 된다
    if (!slot || uploadIdBySlotId.get(slot.id) !== assignment.upload_id) {
      return [];
    }

    return [
      {
        date: slot.date,
        time: slot.time,
        role: assignment.role_name_raw,
        actor: assignment.actor_name_raw,
        assignment,
      },
    ];
  });

  const resolved = matchCastingChanges(changes, rows).flatMap(
    ({ status, row }, index) => {
      if (!row || !isApplicableCastingChange(status)) return [];

      const { assignment } = row;

      return [
        {
          assignment_id: assignment.id,
          slot_id: assignment.slot_id,
          upload_id: assignment.upload_id,
          // 공지 문자열이 아니라 실제 행의 값을 넘겨 RPC가 같은 행인지 다시 확인하게 한다
          role: assignment.role_name_raw,
          previous_actor: assignment.actor_name_raw,
          actor: normalizeActorName(changes[index].actor),
        },
      ];
    },
  );

  return { resolved, skippedCount: changes.length - resolved.length };
};

export const attachActorIds = (
  resolved: ResolvedCastingChange[],
  actorIdByName: Map<string, number>,
): CastingChangeTarget[] =>
  resolved.flatMap((change) => {
    const actorId = actorIdByName.get(normalizeActorName(change.actor));

    return actorId === undefined ? [] : [{ ...change, actor_id: actorId }];
  });
