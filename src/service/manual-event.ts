import "server-only";

import type { ManualEventValue } from "@/lib/manual-event";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  attachOverlappingEvents,
  computeEventSlotIds,
  createEventGroup,
  insertEvent,
  isExactSameEvent,
} from "@/service/casting-board";
import { ExistingEvent, PendingEvent } from "@/type/casting";

export type ManualEventGroupDecision =
  | { kind: "reuse"; groupId: number }
  | { kind: "new" }
  | { kind: "confirm"; overlapping: ExistingEvent[] };

// 이미지 업로드 저장(saveCastingBoardContent의 saveEvent)과 같은 순서로 그룹을 고른다.
// 사용자가 고른 기존 그룹, 제목과 기간이 똑같은 기존 이벤트 순으로 재사용하고
// 기간만 겹치면 같은 이벤트인지 사용자에게 먼저 물어본다.
// replacesGroupId: undefined는 아직 고르지 않음, null은 따로 있는 이벤트로 고름
export function decideManualEventGroup(
  event: Pick<ManualEventValue, "title" | "periodStart" | "periodEnd">,
  overlapping: ExistingEvent[],
  replacesGroupId: number | null | undefined,
): ManualEventGroupDecision {
  const selectedReplacement =
    typeof replacesGroupId === "number" &&
    overlapping.some(({ groupId }) => groupId === replacesGroupId)
      ? replacesGroupId
      : undefined;

  if (selectedReplacement !== undefined) {
    return { kind: "reuse", groupId: selectedReplacement };
  }

  const exactMatch = overlapping.find((candidate) =>
    isExactSameEvent(event, candidate),
  );

  if (exactMatch) return { kind: "reuse", groupId: exactMatch.groupId };

  if (overlapping.length > 0 && replacesGroupId === undefined) {
    return { kind: "confirm", overlapping };
  }

  return { kind: "new" };
}

const toPendingEvent = (event: ManualEventValue): PendingEvent => ({
  title: event.title,
  description: event.description ?? undefined,
  periodStart: event.periodStart,
  periodEnd: event.periodEnd,
  printedStartWeekday: "",
  printedEndWeekday: "",
  // 확인 창의 이벤트 직접 추가(createManualEventDraft)와 같은 출처로 저장한다
  source: "notice",
  imageIndex: 0,
  confirmReasons: [],
  overlapping: [],
});

export type SaveManualEventResult =
  { status: "saved" } | { status: "confirm"; overlapping: ExistingEvent[] };

// 이미지 없이 이벤트 한 건을 저장한다. 회차 직접 등록처럼 업로드 행을 새로 만들어
// 본인 이벤트 삭제와 업로드 단위 관리 흐름을 그대로 쓴다
export async function saveManualEvent({
  showId,
  userId,
  event,
  replacesGroupId,
}: {
  showId: string;
  userId: string;
  event: ManualEventValue;
  replacesGroupId: number | null | undefined;
}): Promise<SaveManualEventResult> {
  const [checked] = await attachOverlappingEvents(showId, [
    toPendingEvent(event),
  ]);
  const decision = decideManualEventGroup(
    event,
    checked.overlapping,
    replacesGroupId,
  );

  if (decision.kind === "confirm") {
    return { status: "confirm", overlapping: decision.overlapping };
  }

  const admin = createAdminClient();

  const { data: upload, error: uploadError } = await admin
    .from("uploads")
    .insert({ show_id: showId, user_id: userId, source: "user" })
    .select("id")
    .single();

  if (uploadError) throw uploadError;

  try {
    const groupId =
      decision.kind === "reuse"
        ? decision.groupId
        : await createEventGroup(admin);

    const eventId = await insertEvent(admin, {
      group_id: groupId,
      show_id: showId,
      upload_id: upload.id,
      upload_image_id: null,
      title: event.title,
      description: event.description,
      period_start: event.periodStart,
      period_end: event.periodEnd,
      sparse_dates: false,
      source: "notice",
      // 직접 입력한 이벤트는 제보자가 확인한 일정으로 남긴다 (createManualEventDraft와 동일)
      edited_by: userId,
    });

    if (!eventId) throw new Error("이벤트를 저장하지 못했어요.");

    const slotIds = await computeEventSlotIds(admin, showId, {
      periodStart: event.periodStart,
      periodEnd: event.periodEnd,
    });

    if (slotIds.length > 0) {
      const { error: eventSlotsErr } = await admin.from("event_slots").upsert(
        slotIds.map((slotId) => ({ event_id: eventId, slot_id: slotId })),
        { onConflict: "event_id,slot_id", ignoreDuplicates: true },
      );

      if (eventSlotsErr) throw eventSlotsErr;
    }

    return { status: "saved" };
  } catch (error) {
    const { error: cleanupError } = await admin
      .from("uploads")
      .delete()
      .eq("id", upload.id);

    if (cleanupError) console.error("업로드 정리 실패", cleanupError);

    throw error;
  }
}
