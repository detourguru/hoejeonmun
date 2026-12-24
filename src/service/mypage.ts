import {
  MY_BUG_REPORT_COLUMNS,
  MyBugReport,
  MyBugReportRow,
  toMyBugReports,
} from "@/lib/my-bug-report";
import type { AdminClient } from "@/lib/supabase/admin";
import { selectAllRows } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import {
  CalendarEvent,
  getEventsWithReportStatus,
  getSlotIdsByEvent,
  getUploadImagesByUploadIds,
  ShowEvent,
} from "@/service/casting";
import { getShowNames } from "@/service/show";

export type MyUpload = {
  id: number;
  showId: string;
  showName: string;
  createdAt: string;
  images: string[];
  // 공연이 끝나 지운 원본 수
  purgedImageCount: number;
};

type UploadRow = { id: number; show_id: string; created_at: string };

async function toMyUploads(rows: UploadRow[]): Promise<MyUpload[]> {
  const [showNameById, imagesByUploadId] = await Promise.all([
    getShowNames([...new Set(rows.map(({ show_id }) => show_id))]),
    getUploadImagesByUploadIds(rows.map(({ id }) => id)),
  ]);

  return rows.map((row) => {
    const images = imagesByUploadId.get(row.id);

    return {
      id: row.id,
      showId: row.show_id,
      showName: showNameById.get(row.show_id) ?? "알 수 없는 공연",
      createdAt: row.created_at,
      images: images?.urls ?? [],
      purgedImageCount: images?.purged ?? 0,
    };
  });
}

function selectMyUploads(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
) {
  return supabase
    .from("uploads")
    .select("id, show_id, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
}

export async function getMyUploads(userId: string): Promise<MyUpload[]> {
  const supabase = await createClient();
  const rows = await selectAllRows<UploadRow>((from, to) =>
    selectMyUploads(supabase, userId).order("id").range(from, to),
  );

  return toMyUploads(rows);
}

// 본인 행만 읽는 RLS("read own bug reports")가 걸린 일반 클라이언트로 읽는다
export async function getMyBugReports(userId: string): Promise<MyBugReport[]> {
  const supabase = await createClient();
  const rows = await selectAllRows<MyBugReportRow>((from, to) =>
    supabase
      .from("bug_reports")
      .select(MY_BUG_REPORT_COLUMNS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
  );

  return toMyBugReports(rows, process.env.GITHUB_REPOSITORY);
}

// 미리보기용. 하나 더 가져와서 더 있는지만 판단한다
export async function getMyRecentUploads(
  userId: string,
  limit: number,
): Promise<{ uploads: MyUpload[]; hasMore: boolean }> {
  const supabase = await createClient();
  const { data, error } = await selectMyUploads(supabase, userId).limit(
    limit + 1,
  );

  if (error) throw error;

  const rows = data as UploadRow[];

  return {
    uploads: await toMyUploads(rows.slice(0, limit)),
    hasMore: rows.length > limit,
  };
}

export type MyContributionStats = {
  favoriteActorCount: number;
  uploadCount: number;
  reportedSlotCount: number;
};

export async function getMyContributionStats(
  userId: string,
): Promise<MyContributionStats> {
  const supabase = await createClient();

  const [favorites, uploads, assignments] = await Promise.all([
    supabase
      .from("favorites")
      .select("actor_id", { count: "exact", head: true }),
    supabase
      .from("uploads")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId),
    supabase
      .from("assignments")
      .select("slot_id, uploads!inner(user_id)")
      .eq("uploads.user_id", userId),
  ]);

  if (favorites.error) throw favorites.error;
  if (uploads.error) throw uploads.error;
  if (assignments.error) throw assignments.error;

  const reportedSlotCount = new Set(
    (assignments.data as { slot_id: number }[]).map(({ slot_id }) => slot_id),
  ).size;

  return {
    favoriteActorCount: favorites.count ?? 0,
    uploadCount: uploads.count ?? 0,
    reportedSlotCount,
  };
}

export type MySlot = {
  id: number;
  showId: string;
  showName: string;
  // YYYY-MM-DD
  date: string;
  // HH:mm
  time: string;
  casting: { role: string; actor: string; actorId: number | null }[];
};

// 담아둔 회차 중 보고 있는 달과 겹치는 것만 조회
export async function getMySlots(
  userId: string,
  start: string,
  end: string,
  client?: Awaited<ReturnType<typeof createClient>> | AdminClient,
): Promise<MySlot[]> {
  const supabase = client ?? (await createClient());

  const { data: bookmarks, error: bookmarksError } = await supabase
    .from("my_slots")
    .select("slot_id")
    .eq("user_id", userId);

  if (bookmarksError) throw bookmarksError;

  const slotIds = (bookmarks ?? []).map(({ slot_id }) => slot_id);

  if (slotIds.length === 0) return [];

  const { data, error } = await supabase
    .from("slot_castings")
    .select(
      "slot_id, show_id, date, time, role_name_raw, actor_name_raw, actor_id, assignment_id, role_order",
    )
    .in("slot_id", slotIds)
    .gte("date", start)
    .lte("date", end)
    .order("date")
    .order("time")
    .order("role_order")
    .order("assignment_id");

  if (error) throw error;

  const rows = data as {
    slot_id: number;
    show_id: string;
    date: string;
    time: string;
    role_name_raw: string;
    actor_name_raw: string;
    actor_id: number | null;
  }[];

  const slotsById = new Map<number, MySlot>();

  for (const row of rows) {
    const slot = slotsById.get(row.slot_id) ?? {
      id: row.slot_id,
      showId: row.show_id,
      showName: "",
      date: row.date,
      time: row.time.slice(0, 5),
      casting: [],
    };

    slot.casting.push({
      role: row.role_name_raw,
      actor: row.actor_name_raw,
      actorId: row.actor_id,
    });
    slotsById.set(row.slot_id, slot);
  }

  const slots = [...slotsById.values()];
  const showNameById = await getShowNames([
    ...new Set(slots.map(({ showId }) => showId)),
  ]);

  return slots.map((slot) => ({
    ...slot,
    showName: showNameById.get(slot.showId) ?? "알 수 없는 공연",
  }));
}

export async function getMyEvents(
  userId: string,
  start: string,
  end: string,
  client?: Awaited<ReturnType<typeof createClient>> | AdminClient,
): Promise<CalendarEvent[]> {
  const supabase = client ?? (await createClient());

  const { data: bookmarks, error: bookmarksError } = await supabase
    .from("my_event_groups")
    .select("group_id")
    .eq("user_id", userId);

  if (bookmarksError) throw bookmarksError;

  if (!bookmarks || bookmarks.length === 0) return [];

  const groupIds = [...new Set(bookmarks.map(({ group_id }) => group_id))];

  const { data, error } = await supabase
    .from("current_events")
    .select(
      "id, group_id, show_id, title, description, period_start, period_end, sparse_dates, upload_id, upload_image_id, edited",
    )
    .in("group_id", groupIds)
    .lte("period_start", end)
    .gte("period_end", start);

  if (error) throw error;

  const rows = data as {
    id: number;
    group_id: number;
    show_id: string;
    title: string;
    description: string | null;
    period_start: string;
    period_end: string;
    sparse_dates: boolean;
    upload_id: number;
    upload_image_id: number | null;
    edited: boolean;
  }[];

  const showIdById = new Map(rows.map(({ id, show_id }) => [id, show_id]));
  const slotIdsByEvent = await getSlotIdsByEvent(
    supabase,
    rows.map(({ id }) => id),
  );

  const events: ShowEvent[] = rows.map((row) => ({
    id: row.id,
    groupId: row.group_id,
    title: row.title,
    description: row.description,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    sparseDates: row.sparse_dates,
    slotIds: slotIdsByEvent.get(row.id) ?? [],
    uploadId: row.upload_id,
    uploadImageId: row.upload_image_id,
    edited: row.edited,
  }));

  const [eventsWithStatus, showNameById] = await Promise.all([
    getEventsWithReportStatus(events),
    getShowNames([...new Set(rows.map(({ show_id }) => show_id))]),
  ]);

  return eventsWithStatus.map((event) => {
    const showId = showIdById.get(event.id) ?? "";

    return {
      ...event,
      showId,
      showName: showNameById.get(showId) ?? "알 수 없는 공연",
      readOnly: true,
    };
  });
}
