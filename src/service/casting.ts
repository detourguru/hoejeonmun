import { unstable_cache } from "next/cache";

import { getRolesByActor } from "@/lib/actor-filter";
import { getToday, toInputDate } from "@/lib/date";
import { createAdminClient } from "@/lib/supabase/admin";
import { chunkArray, selectAllRows } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { getIsAdmin } from "@/service/admin";
import { getPosterThumbnailUrls } from "@/service/poster-thumbnail";
import { getShowSummaries } from "@/service/show";
import { getVenueSeatScales } from "@/service/venue";
import { CASTING_BOARD_BUCKET, SIGNED_URL_TTL_SECONDS } from "@/type/casting";

const REVALIDATE = 60 * 5;

export const CASTING_FEED_CACHE_TAG = "casting-feed";
export const showCastTag = (showId: string) => `show-cast:${showId}`;

export type CastingRole = {
  role: string;
  actor: string;
  actorId: number | null;
  verified: boolean;
};

export type CastingSlot = {
  id: number;
  uploadId: number;
  // YYYY-MM-DD
  date: string;
  // HH:mm
  time: string;
  casting: CastingRole[];
  uploadSource: "user" | "system";
  fallback: boolean;
  variant: string | null;
};

export type SlotCastingRow = {
  slot_id: number;
  upload_id: number;
  date: string;
  time: string;
  role_name_raw: string;
  actor_name_raw: string;
  actor_id: number | null;
  verified: boolean;
  assignment_id: number;
  role_order: number;
  upload_source: "user" | "system";
  fallback: boolean;
  variant: string | null;
};

type UploadImageRow = {
  id: number;
  upload_id: number;
  storage_path: string;
  position: number;
  purged_at: string | null;
};

// 원본 표의 앞 두 열을 주연 페어로 본다
export const LEAD_COUNT = 2;

export const getPairKey = (actors: string[]) =>
  actors.slice(0, LEAD_COUNT).join("·");

export const getSlotPairKey = (slot: CastingSlot) =>
  getPairKey(slot.casting.map(({ actor }) => actor));

export function groupBySlot(rows: SlotCastingRow[]): CastingSlot[] {
  const slots = new Map<number, CastingSlot>();

  for (const row of rows) {
    const slot = slots.get(row.slot_id) ?? {
      id: row.slot_id,
      date: row.date,
      time: row.time.slice(0, 5),
      uploadId: row.upload_id,
      uploadSource: row.upload_source,
      fallback: row.fallback,
      variant: row.variant,
      casting: [],
    };

    slot.casting.push({
      role: row.role_name_raw,
      actor: row.actor_name_raw,
      actorId: row.actor_id,
      verified: row.verified,
    });

    slots.set(row.slot_id, slot);
  }

  return [...slots.values()];
}

// getShowCastings는 보고 있는 달만 조회
export async function getShowCastings(
  showId: string,
  start: string,
  end: string,
): Promise<CastingSlot[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("slot_castings")
    .select(
      "slot_id, date, upload_id, time, role_name_raw, actor_name_raw, actor_id, verified, assignment_id, role_order, upload_source, fallback, variant",
    )
    .eq("show_id", showId)
    .gte("date", start)
    .lte("date", end)
    .order("date")
    .order("time")
    // 파싱 시점에 고정한 원본 캐스팅보드 헤더 순서
    .order("role_order")
    .order("assignment_id");

  if (error) throw error;

  return groupBySlot(data as SlotCastingRow[]);
}

export async function getShowFilterData(showId: string) {
  return unstable_cache(
    async (id: string) => {
      const supabase = createAdminClient();

      const { data, error } = await supabase
        .from("slot_castings")
        .select("actor_name_raw, role_name_raw")
        .eq("show_id", id);

      if (error) throw error;

      const rows = data as Pick<
        SlotCastingRow,
        "actor_name_raw" | "role_name_raw"
      >[];

      const rolesByActor = getRolesByActor(
        rows.map(({ actor_name_raw, role_name_raw }) => ({
          actor: actor_name_raw,
          role: role_name_raw,
        })),
      );

      return {
        actors: [...rolesByActor.keys()],
        roles: Object.fromEntries(rolesByActor),
      };
    },
    ["show-filter-data"],
    { tags: [showCastTag(showId)], revalidate: REVALIDATE },
  )(showId);
}

export type ShowEvent = {
  id: number;
  groupId: number;
  title: string;
  description: string | null;
  // YYYY-MM-DD
  periodStart: string;
  periodEnd: string;
  sparseDates: boolean;
  slotIds: number[];
  uploadId: number;
  // 이벤트 직접 등록은 원본 이미지가 없어 null이다
  uploadImageId: number | null;
  edited: boolean;
};

type EventRow = {
  id: number;
  group_id: number;
  title: string;
  description: string | null;
  period_start: string;
  period_end: string;
  sparse_dates: boolean;
  upload_id: number;
  upload_image_id: number | null;
  edited: boolean;
};

// 이벤트 id -> 적용되는 회차 id 목록
export async function getSlotIdsByEvent(
  supabase: Pick<Awaited<ReturnType<typeof createClient>>, "from">,
  eventIds: number[],
): Promise<Map<number, number[]>> {
  if (eventIds.length === 0) return new Map();

  const { data, error } = await supabase
    .from("event_slots")
    .select("event_id, slot_id")
    .in("event_id", eventIds);

  if (error) throw error;

  const rows = data as { event_id: number; slot_id: number }[];
  const slotIdsByEvent = new Map<number, number[]>();

  for (const { event_id, slot_id } of rows) {
    slotIdsByEvent.set(event_id, [
      ...(slotIdsByEvent.get(event_id) ?? []),
      slot_id,
    ]);
  }

  return slotIdsByEvent;
}

// getShowEvents는 보고 있는 달과 기간이 겹치는 이벤트만 조회
export async function getShowEvents(
  showId: string,
  start: string,
  end: string,
): Promise<ShowEvent[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("current_events")
    .select(
      "id, group_id, title, description, period_start, period_end, sparse_dates, upload_id, upload_image_id, edited",
    )
    .eq("show_id", showId)
    .lte("period_start", end)
    .gte("period_end", start)
    .order("period_start");

  if (error) throw error;

  const rows = data as EventRow[];
  const slotIdsByEvent = await getSlotIdsByEvent(
    supabase,
    rows.map(({ id }) => id),
  );

  return rows.map((row) => ({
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
}

export type EventWithReportStatus = ShowEvent & {
  reported: boolean;
  bookmarked: boolean;
  imageUrl: string | null;
  // 공연이 끝나 원본을 지운 이벤트인지
  purgedImage: boolean;
  // 지금 요청 중인 사용자가 올린 업로드에서 나온 이벤트인지
  isMine: boolean;
  canDelete: boolean;
};

export type CalendarEvent = EventWithReportStatus & {
  showId?: string;
  showName?: string;
  readOnly?: boolean;
};

export type RecentUploadedShow = {
  showId: string;
  uploadedAt: string;
};

const RECENT_UPLOADS_FETCH_LIMIT = 100;

type RecentUploadRow = {
  show_id: string;
  created_at: string;
  assignments: { count: number }[];
  events: { count: number }[];
};

// 이벤트만 올린 업로드는 이벤트 카드로 따로 보이므로 캐스팅 소식에서 뺀다
export function pickRecentCastingUploads(
  rows: RecentUploadRow[],
  limit: number,
): RecentUploadedShow[] {
  const seen = new Set<string>();
  const recent: RecentUploadedShow[] = [];

  for (const row of rows) {
    const eventOnly =
      (row.assignments[0]?.count ?? 0) === 0 && (row.events[0]?.count ?? 0) > 0;

    if (eventOnly || seen.has(row.show_id)) continue;

    seen.add(row.show_id);
    recent.push({ showId: row.show_id, uploadedAt: row.created_at });

    if (recent.length >= limit) break;
  }

  return recent;
}

// 최근 캐스팅보드가 올라온 공연
export async function getRecentUploadedShows(
  limit: number,
): Promise<RecentUploadedShow[]> {
  const data = await unstable_cache(
    async () => {
      const supabase = createAdminClient();

      const { data, error } = await supabase
        .from("uploads")
        .select("show_id, created_at, assignments(count), events(count)")
        .order("created_at", { ascending: false })
        .limit(RECENT_UPLOADS_FETCH_LIMIT);

      if (error) throw error;

      return data as RecentUploadRow[];
    },
    // 캐시된 행 모양이 바뀌어 키를 새로 쓴다
    ["recent-uploaded-shows-with-counts"],
    { tags: [CASTING_FEED_CACHE_TAG], revalidate: REVALIDATE },
  )();

  return pickRecentCastingUploads(data, limit);
}

export async function getLatestUploadsByShowIds(
  showIds: string[],
): Promise<Map<string, string>> {
  if (showIds.length === 0) return new Map();

  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("uploads")
    .select("show_id, created_at")
    .in("show_id", showIds)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const latestByShowId = new Map<string, string>();

  for (const { show_id, created_at } of data as {
    show_id: string;
    created_at: string;
  }[]) {
    if (!latestByShowId.has(show_id)) latestByShowId.set(show_id, created_at);
  }

  return latestByShowId;
}

export type RecentEvent = ShowEvent & {
  showId: string;
  createdAt: string;
};

type RecentEventRow = EventRow & { show_id: string; created_at: string };

export async function getRecentEvents(limit: number): Promise<RecentEvent[]> {
  const data = await unstable_cache(
    async (limit: number) => {
      const supabase = createAdminClient();

      const { data, error } = await supabase
        .from("current_events")
        .select(
          "id, group_id, show_id, title, description, period_start, period_end, sparse_dates, upload_id, upload_image_id, edited, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;

      const rows = data as RecentEventRow[];
      const slotIdsByEvent = await getSlotIdsByEvent(
        supabase,
        rows.map(({ id }) => id),
      );

      return rows.map((row) => ({
        ...row,
        slotIds: slotIdsByEvent.get(row.id) ?? [],
      }));
    },
    ["recent-events"],
    { tags: [CASTING_FEED_CACHE_TAG], revalidate: REVALIDATE },
  )(limit);

  return data.map((row) => ({
    id: row.id,
    groupId: row.group_id,
    showId: row.show_id,
    title: row.title,
    description: row.description,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    sparseDates: row.sparse_dates,
    slotIds: row.slotIds,
    uploadId: row.upload_id,
    uploadImageId: row.upload_image_id,
    edited: row.edited,
    createdAt: row.created_at,
  }));
}

export function groupByDate<T extends { date: string }>(items: T[]) {
  const grouped = new Map<string, T[]>();

  for (const item of items) {
    grouped.set(item.date, [...(grouped.get(item.date) ?? []), item]);
  }

  return grouped;
}

const SIGN_BATCH_SIZE = 100;

async function getSignedUrlsByPath(paths: string[]) {
  const uniquePaths = [...new Set(paths)];

  if (uniquePaths.length === 0) return new Map<string, string>();

  const storage = createAdminClient().storage.from(CASTING_BOARD_BUCKET);
  const signedByPath = new Map<string, string>();

  await Promise.all(
    chunkArray(uniquePaths, SIGN_BATCH_SIZE).map(async (batch) => {
      const { data, error } = await storage.createSignedUrls(
        batch,
        SIGNED_URL_TTL_SECONDS,
      );

      if (error) throw error;

      for (const [index, { path, signedUrl }] of data.entries()) {
        const requestedPath = path || batch[index];

        if (requestedPath && signedUrl) {
          signedByPath.set(requestedPath, signedUrl);
        }
      }
    }),
  );

  return signedByPath;
}

// uploads의 "read own uploads" 정책이 user_id = auth.uid()로 걸러주므로
// 주어진 upload_id 중 실제로 이 응답을 요청한 사람 것만 그대로 돌아온다
async function getMyUploadIds(
  supabase: Pick<Awaited<ReturnType<typeof createClient>>, "from">,
  uploadIds: number[],
): Promise<Set<number>> {
  if (uploadIds.length === 0) return new Set();

  const { data, error } = await supabase
    .from("uploads")
    .select("id")
    .in("id", uploadIds);

  if (error) throw error;

  return new Set((data as { id: number }[]).map(({ id }) => id));
}

export async function getEventsWithReportStatus(
  events: ShowEvent[],
): Promise<EventWithReportStatus[]> {
  if (events.length === 0) return [];

  const supabase = await createClient();
  const admin = createAdminClient();
  const eventIds = [...new Set(events.map(({ id }) => id))];
  const groupIds = [...new Set(events.map(({ groupId }) => groupId))];
  const uploadIds = [...new Set(events.map(({ uploadId }) => uploadId))];
  const uploadImageIds = [
    ...new Set(
      events.flatMap(({ uploadImageId }) =>
        uploadImageId === null ? [] : [uploadImageId],
      ),
    ),
  ];

  const [
    { data: reports },
    { data: bookmarks },
    myUploadIds,
    isAdmin,
    { data: images, error: imagesError },
  ] = await Promise.all([
    supabase.from("event_reports").select("event_id").in("event_id", eventIds),
    supabase
      .from("my_event_groups")
      .select("group_id")
      .in("group_id", groupIds),
    getMyUploadIds(supabase, uploadIds),
    getIsAdmin(supabase),
    // 전부 직접 등록한 이벤트면 조회할 이미지가 없다
    uploadImageIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : admin
          .from("upload_images")
          .select("id, storage_path, purged_at")
          .in("id", uploadImageIds),
  ]);

  if (imagesError) throw imagesError;

  const reportedEventIds = new Set(
    (reports ?? []).map(({ event_id }) => event_id),
  );
  const bookmarkedGroupIds = new Set(
    (bookmarks ?? []).map(({ group_id }) => group_id),
  );
  const imageRows = images as Pick<
    UploadImageRow,
    "id" | "storage_path" | "purged_at"
  >[];
  const purgedImageIds = new Set(
    imageRows.filter(({ purged_at }) => !!purged_at).map(({ id }) => id),
  );
  const signedByPath = await getSignedUrlsByPath(
    imageRows
      .filter(({ purged_at }) => !purged_at)
      .map(({ storage_path }) => storage_path),
  );
  const imageUrlById = new Map(
    imageRows.map(({ id, storage_path }) => [
      id,
      signedByPath.get(storage_path) ?? null,
    ]),
  );

  return events.map((event) => ({
    ...event,
    reported: reportedEventIds.has(event.id),
    bookmarked: bookmarkedGroupIds.has(event.groupId),
    imageUrl:
      event.uploadImageId === null
        ? null
        : (imageUrlById.get(event.uploadImageId) ?? null),
    purgedImage:
      event.uploadImageId !== null && purgedImageIds.has(event.uploadImageId),
    isMine: myUploadIds.has(event.uploadId),
    canDelete: isAdmin || myUploadIds.has(event.uploadId),
  }));
}

const UPLOAD_ID_CHUNK_SIZE = 100;

export function groupSignedUrlsByUploadId(
  rows: Pick<UploadImageRow, "upload_id" | "storage_path">[],
  signedByPath: Map<string, string>,
): Map<number, string[]> {
  const imagesByUploadId = new Map<number, string[]>();

  for (const { upload_id, storage_path } of rows) {
    const url = signedByPath.get(storage_path);

    if (!url) continue;

    imagesByUploadId.set(upload_id, [
      ...(imagesByUploadId.get(upload_id) ?? []),
      url,
    ]);
  }

  return imagesByUploadId;
}

export function countPurgedImagesByUploadId(
  rows: Pick<UploadImageRow, "upload_id" | "purged_at">[],
): Map<number, number> {
  const purgedByUploadId = new Map<number, number>();

  for (const { upload_id, purged_at } of rows) {
    if (!purged_at) continue;

    purgedByUploadId.set(upload_id, (purgedByUploadId.get(upload_id) ?? 0) + 1);
  }

  return purgedByUploadId;
}

export type UploadImages = {
  urls: string[];
  purged: number;
};

// 업로드 여러 개의 이미지를 업로드마다 따로 조회하지 않고 묶어서 가져온다
export async function getUploadImagesByUploadIds(
  uploadIds: number[],
): Promise<Map<number, UploadImages>> {
  if (uploadIds.length === 0) return new Map();

  const supabase = createAdminClient();

  // 업로드마다 이미지가 여러 장이라 행 수가 한 응답 제한을 넘을 수 있다
  const rows = (
    await Promise.all(
      chunkArray(uploadIds, UPLOAD_ID_CHUNK_SIZE).map((ids) =>
        selectAllRows<
          Pick<UploadImageRow, "upload_id" | "storage_path" | "purged_at">
        >((from, to) =>
          supabase
            .from("upload_images")
            .select("upload_id, storage_path, purged_at")
            .in("upload_id", ids)
            .order("upload_id")
            .order("position")
            .order("id")
            .range(from, to),
        ),
      ),
    )
  ).flat();
  const liveRows = rows.filter(({ purged_at }) => !purged_at);
  const signedByPath = await getSignedUrlsByPath(
    liveRows.map(({ storage_path }) => storage_path),
  );
  const imagesByUploadId = groupSignedUrlsByUploadId(liveRows, signedByPath);
  const purgedByUploadId = countPurgedImagesByUploadId(rows);

  return new Map(
    uploadIds.map((uploadId) => [
      uploadId,
      {
        urls: imagesByUploadId.get(uploadId) ?? [],
        purged: purgedByUploadId.get(uploadId) ?? 0,
      },
    ]),
  );
}

export async function getEventsBySlotIds(
  supabase: Pick<Awaited<ReturnType<typeof createClient>>, "from">,
  slotIds: number[],
): Promise<Map<number, { id: number; title: string }[]>> {
  if (slotIds.length === 0) return new Map();

  const { data, error } = await supabase
    .from("event_slots")
    .select("event_id, slot_id")
    .in("slot_id", slotIds);

  if (error) throw error;

  const rows = data as { event_id: number; slot_id: number }[];
  const eventIds = [...new Set(rows.map(({ event_id }) => event_id))];

  if (eventIds.length === 0) return new Map();

  const { data: events, error: eventsError } = await supabase
    .from("current_events")
    .select("id, title")
    .in("id", eventIds);

  if (eventsError) throw eventsError;

  const titleById = new Map(
    (events as { id: number; title: string }[]).map(({ id, title }) => [
      id,
      title,
    ]),
  );

  const eventsBySlot = new Map<number, { id: number; title: string }[]>();

  for (const { event_id, slot_id } of rows) {
    const title = titleById.get(event_id);

    if (!title) continue;

    eventsBySlot.set(slot_id, [
      ...(eventsBySlot.get(slot_id) ?? []),
      { id: event_id, title },
    ]);
  }

  return eventsBySlot;
}

export type TodayShowSlot = {
  id: number;
  showId: string;
  showName: string;
  poster: string;
  // HH:mm
  time: string;
  events: { id: number; title: string }[];
  daehakro?: "N" | "Y";
  seatScale?: number | null;
  lookupFailed: boolean;
};

// unstable_cache 안의 fetch 는 데이터 캐시를 거치지 않으므로 KOPIS 조회는 캐시 밖에서 한다
export async function getTodayShowSlots(): Promise<TodayShowSlot[]> {
  const slots = await unstable_cache(
    loadSlotsWithEvents,
    ["today-slots-with-events"],
    { tags: [CASTING_FEED_CACHE_TAG], revalidate: REVALIDATE },
  )(toInputDate(getToday()));

  if (slots.length === 0) return [];

  const showSummaryById = await getShowSummaries([
    ...new Set(slots.map(({ showId }) => showId)),
  ]);

  const mt13ids = [...showSummaryById.values()]
    .map((summary) => summary.mt13id)
    .filter((mt13id): mt13id is string => !!mt13id);

  const [seatScaleByMt13id, thumbnailByShowId] = await Promise.all([
    getVenueSeatScales(mt13ids),
    getPosterThumbnailUrls(
      [...showSummaryById.entries()].map(([showId, { poster }]) => ({
        showId,
        poster,
      })),
    ),
  ]);

  return slots.map((slot) => {
    const summary = showSummaryById.get(slot.showId);

    return {
      ...slot,
      showName: summary?.name ?? "알 수 없는 공연",
      poster: thumbnailByShowId.get(slot.showId) ?? summary?.poster ?? "",
      daehakro: summary?.daehakro,
      seatScale: summary?.mt13id
        ? (seatScaleByMt13id.get(summary.mt13id) ?? null)
        : null,
      lookupFailed: summary?.lookupFailed ?? false,
    };
  });
}

async function loadSlotsWithEvents(
  date: string,
): Promise<Pick<TodayShowSlot, "id" | "showId" | "time" | "events">[]> {
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("slot_castings")
    .select("slot_id, show_id, time")
    .eq("date", date)
    .order("time");

  if (error) throw error;

  const rows = data as { slot_id: number; show_id: string; time: string }[];
  const slotsById = new Map<
    number,
    { id: number; showId: string; time: string }
  >();

  for (const row of rows) {
    if (slotsById.has(row.slot_id)) continue;

    slotsById.set(row.slot_id, {
      id: row.slot_id,
      showId: row.show_id,
      time: row.time.slice(0, 5),
    });
  }

  const slots = [...slotsById.values()];

  if (slots.length === 0) return [];

  const eventsBySlot = await getEventsBySlotIds(
    admin,
    slots.map(({ id }) => id),
  );

  return slots.map((slot) => ({
    ...slot,
    events: eventsBySlot.get(slot.id) ?? [],
  }));
}

export type CastingSlotWithStatus = CastingSlot & {
  reported: boolean;
  bookmarked: boolean;
  images: string[];
  // 공연이 끝나 지운 원본 수. images에서 빠지므로 화면에서 지웠다고 알려 준다
  purgedImageCount: number;
  // 지금 요청 중인 사용자가 올린 업로드에서 나온 회차인지
  isMine: boolean;
  canDelete: boolean;
};

export async function getSlotsWithStatus(
  slots: CastingSlot[],
): Promise<CastingSlotWithStatus[]> {
  if (slots.length === 0) return [];

  const supabase = await createClient();
  const admin = createAdminClient();
  const slotIds = [...new Set(slots.map(({ id }) => id))];
  const uploadIds = [...new Set(slots.map(({ uploadId }) => uploadId))];

  const [
    { data: reports },
    { data: bookmarks },
    myUploadIds,
    isAdmin,
    { data: images, error: imagesError },
  ] = await Promise.all([
    supabase
      .from("vandal_reports")
      .select("upload_id, slot_id")
      .in("slot_id", slotIds),
    supabase.from("my_slots").select("slot_id").in("slot_id", slotIds),
    getMyUploadIds(supabase, uploadIds),
    getIsAdmin(supabase),
    admin
      .from("upload_images")
      .select("upload_id, storage_path, purged_at")
      .in("upload_id", uploadIds)
      .order("position"),
  ]);

  if (imagesError) throw imagesError;

  const reportedKeys = new Set(
    (reports ?? []).map(({ upload_id, slot_id }) => `${upload_id}:${slot_id}`),
  );
  const bookmarkedSlotIds = new Set(
    (bookmarks ?? []).map(({ slot_id }) => slot_id),
  );

  const imageRows = images as Pick<
    UploadImageRow,
    "upload_id" | "storage_path" | "purged_at"
  >[];
  const liveRows = imageRows.filter(({ purged_at }) => !purged_at);
  const signedByPath = await getSignedUrlsByPath(
    liveRows.map(({ storage_path }) => storage_path),
  );
  const imagesByUpload = groupSignedUrlsByUploadId(liveRows, signedByPath);
  const purgedByUpload = countPurgedImagesByUploadId(imageRows);

  return slots.map((slot) => ({
    ...slot,
    reported: reportedKeys.has(`${slot.uploadId}:${slot.id}`),
    bookmarked: bookmarkedSlotIds.has(slot.id),
    isMine: myUploadIds.has(slot.uploadId),
    canDelete: isAdmin || myUploadIds.has(slot.uploadId),
    images: imagesByUpload.get(slot.uploadId) ?? [],
    purgedImageCount: purgedByUpload.get(slot.uploadId) ?? 0,
  }));
}
