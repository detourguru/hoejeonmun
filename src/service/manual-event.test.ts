import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAdminClient } from "@/lib/supabase/admin";
import {
  attachOverlappingEvents,
  computeEventSlotIds,
  createEventGroup,
  insertEvent,
} from "@/service/casting-board";
import { ExistingEvent, PendingEvent } from "@/type/casting";

import { decideManualEventGroup, saveManualEvent } from "./manual-event";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
// 중복 판정은 실제 규칙을 쓰고, DB를 거치는 저장 함수만 바꿔 끼운다
vi.mock("@/service/casting-board", async () => ({
  isExactSameEvent: (await import("@/service/casting-board/normalize"))
    .isExactSameEvent,
  attachOverlappingEvents: vi.fn(),
  computeEventSlotIds: vi.fn(),
  createEventGroup: vi.fn(),
  insertEvent: vi.fn(),
}));

// 같은 공연에 이미 등록된 이벤트
const existing = (overrides: Partial<ExistingEvent> = {}): ExistingEvent => ({
  id: 10,
  groupId: 100,
  title: "스페셜 커튼콜",
  periodStart: "2026-12-26",
  periodEnd: "2026-12-28",
  source: "notice",
  edited: false,
  ...overrides,
});

const event = {
  title: "스페셜 커튼콜",
  description: null,
  periodStart: "2026-12-26",
  periodEnd: "2026-12-28",
};

describe("decideManualEventGroup", () => {
  it("겹치는 이벤트가 없으면 새 이벤트로 저장한다", () => {
    expect(decideManualEventGroup(event, [], undefined)).toStrictEqual({
      kind: "new",
    });
  });

  it("제목과 기간이 똑같은 기존 이벤트가 있으면 묻지 않고 같은 이벤트로 묶는다", () => {
    expect(
      decideManualEventGroup(
        { ...event, title: "스페셜커튼콜!" },
        [existing()],
        undefined,
      ),
    ).toStrictEqual({ kind: "reuse", groupId: 100 });
  });

  it("정정된 기존 이벤트는 제목과 기간이 같아도 덮어쓰지 않도록 먼저 물어본다", () => {
    expect(
      decideManualEventGroup(event, [existing({ edited: true })], undefined),
    ).toMatchObject({ kind: "confirm" });
  });

  it("기간만 겹치면 같은 이벤트인지 먼저 물어본다", () => {
    const overlapping = [existing({ title: "퇴근길 이벤트" })];

    expect(decideManualEventGroup(event, overlapping, undefined)).toStrictEqual(
      { kind: "confirm", overlapping },
    );
  });

  it("사용자가 같은 이벤트로 고른 기존 그룹을 재사용한다", () => {
    expect(
      decideManualEventGroup(
        event,
        [existing({ title: "퇴근길 이벤트", groupId: 200 })],
        200,
      ),
    ).toStrictEqual({ kind: "reuse", groupId: 200 });
  });

  it("따로 있는 이벤트로 고르면 새 이벤트로 저장한다", () => {
    expect(
      decideManualEventGroup(
        event,
        [existing({ title: "퇴근길 이벤트" })],
        null,
      ),
    ).toStrictEqual({ kind: "new" });
  });

  it("겹치는 목록에 없는 그룹을 보내면 무시한다", () => {
    expect(
      decideManualEventGroup(
        event,
        [existing({ title: "퇴근길 이벤트" })],
        999,
      ),
    ).toStrictEqual({ kind: "new" });
  });
});

describe("saveManualEvent", () => {
  const uploadInsert = vi.fn();
  const uploadDelete = vi.fn();
  const eventSlotsUpsert = vi.fn();

  beforeEach(() => {
    uploadInsert.mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: 7 }, error: null }),
      }),
    });
    uploadDelete.mockReturnValue({
      eq: () => Promise.resolve({ error: null }),
    });
    eventSlotsUpsert.mockResolvedValue({ error: null });

    vi.mocked(createAdminClient).mockReturnValue({
      from: (table: string) =>
        table === "uploads"
          ? { insert: uploadInsert, delete: uploadDelete }
          : { upsert: eventSlotsUpsert },
    } as unknown as ReturnType<typeof createAdminClient>);

    vi.mocked(attachOverlappingEvents).mockImplementation(
      async (_, pending: PendingEvent[]) => pending,
    );
    vi.mocked(createEventGroup).mockResolvedValue(300);
    vi.mocked(insertEvent).mockResolvedValue(50);
    vi.mocked(computeEventSlotIds).mockResolvedValue([1, 2]);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("이미지 없이 직접 입력한 이벤트로 저장하고 기간 안 회차에 연결한다", async () => {
    await expect(
      saveManualEvent({
        showId: "PF1",
        userId: "user-1",
        event,
        replacesGroupId: undefined,
      }),
    ).resolves.toStrictEqual({ status: "saved" });

    expect(uploadInsert).toHaveBeenCalledWith({
      show_id: "PF1",
      user_id: "user-1",
      source: "user",
    });
    expect(vi.mocked(insertEvent).mock.calls[0][1]).toStrictEqual({
      group_id: 300,
      show_id: "PF1",
      upload_id: 7,
      upload_image_id: null,
      title: "스페셜 커튼콜",
      description: null,
      period_start: "2026-12-26",
      period_end: "2026-12-28",
      sparse_dates: false,
      source: "notice",
      edited_by: "user-1",
    });
    expect(computeEventSlotIds).toHaveBeenCalledWith(expect.anything(), "PF1", {
      periodStart: "2026-12-26",
      periodEnd: "2026-12-28",
    });
    expect(eventSlotsUpsert).toHaveBeenCalledWith(
      [
        { event_id: 50, slot_id: 1 },
        { event_id: 50, slot_id: 2 },
      ],
      { onConflict: "event_id,slot_id", ignoreDuplicates: true },
    );
  });

  it("같은 이벤트가 이미 있으면 새 그룹을 만들지 않고 그 그룹에 새 버전으로 저장한다", async () => {
    vi.mocked(attachOverlappingEvents).mockImplementation(
      async (_, pending: PendingEvent[]) =>
        pending.map((item) => ({ ...item, overlapping: [existing()] })),
    );

    await saveManualEvent({
      showId: "PF1",
      userId: "user-1",
      event,
      replacesGroupId: undefined,
    });

    expect(createEventGroup).not.toHaveBeenCalled();
    expect(vi.mocked(insertEvent).mock.calls[0][1].group_id).toBe(100);
  });

  it("같은 이벤트인지 확인이 필요하면 아무것도 저장하지 않고 겹치는 이벤트를 돌려준다", async () => {
    const overlapping = [existing({ title: "퇴근길 이벤트" })];

    vi.mocked(attachOverlappingEvents).mockImplementation(
      async (_, pending: PendingEvent[]) =>
        pending.map((item) => ({ ...item, overlapping })),
    );

    await expect(
      saveManualEvent({
        showId: "PF1",
        userId: "user-1",
        event,
        replacesGroupId: undefined,
      }),
    ).resolves.toStrictEqual({ status: "confirm", overlapping });

    expect(uploadInsert).not.toHaveBeenCalled();
    expect(insertEvent).not.toHaveBeenCalled();
  });

  it("기간 안에 회차가 없으면 회차 연결 없이 이벤트만 저장한다", async () => {
    vi.mocked(computeEventSlotIds).mockResolvedValue([]);

    await saveManualEvent({
      showId: "PF1",
      userId: "user-1",
      event,
      replacesGroupId: undefined,
    });

    expect(insertEvent).toHaveBeenCalled();
    expect(eventSlotsUpsert).not.toHaveBeenCalled();
  });

  it("저장 중 실패하면 만든 업로드를 지워 빈 업로드가 남지 않게 한다", async () => {
    vi.mocked(insertEvent).mockRejectedValue(new Error("db down"));

    await expect(
      saveManualEvent({
        showId: "PF1",
        userId: "user-1",
        event,
        replacesGroupId: undefined,
      }),
    ).rejects.toThrow("db down");

    expect(uploadDelete).toHaveBeenCalled();
  });
});
