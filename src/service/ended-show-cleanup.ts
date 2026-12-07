import "server-only";

import { addDays, getToday, toIsoDate, toInputDate } from "@/lib/date";
import { isEndedPeriod } from "@/lib/show-state";
import { type AdminClient, createAdminClient } from "@/lib/supabase/admin";
import { chunkArray, selectAllRows } from "@/lib/supabase/select-all";
import { getShow } from "@/service/show";
import { CASTING_BOARD_BUCKET } from "@/type/casting";

// 방금 올린 원본은 파싱·저장이 끝날 때까지 남긴다. 크론은 하루 한 번이라 실제로는 하루 안팎 뒤에 지운다
export const CASTING_IMAGE_MIN_AGE_MS = 24 * 60 * 60 * 1000;
// 처음 한 번은 여러 날에 걸쳐 채운다
export const PERIOD_SYNC_LIMIT = 40;
// 오픈런처럼 폐막일이 늦춰지는 공연이 있어, 폐막이 가까운 공연은 다시 확인한다
export const PERIOD_REFRESH_WINDOW_DAYS = 14;
const STORAGE_BATCH_SIZE = 100;
const ID_CHUNK_SIZE = 200;
const EXPIRED_THUMBNAIL_LIMIT = 500;
const DEFAULT_BUDGET_MS = 45_000;

export type ShowPeriod = {
  showId: string;
  // YYYY-MM-DD
  periodStart: string;
  periodEnd: string;
};

export type EndedShowPurgeResult = {
  candidateShows: number;
  knownPeriods: number;
  syncedPeriods: number;
  endedShows: number;
  purgedShows: {
    showId: string;
    images: number;
    thumbnails: number;
  }[];
  purgedImages: number;
  purgedThumbnails: number;
  expiredThumbnails: number;
  // 실행 시간이 모자라 다음 실행으로 넘긴 끝난 공연 수
  deferredShows: number;
  // KOPIS에 기간이 없어 아직 종료인지 알 수 없는 공연. 다음 실행에서 다시 확인한다
  unsyncedShows: string[];
  failures: string[];
  dryRun: boolean;
};

const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : error && typeof error === "object" && "message" in error
      ? String(error.message)
      : String(error);

export const endedShowIds = (periods: ShowPeriod[], today: string) =>
  periods
    .filter(({ periodEnd }) => isEndedPeriod(periodEnd, today))
    .map(({ showId }) => showId);

// 이미 지운 이미지와 방금 올라온 이미지는 대상에서 뺀다
export function pickPurgeableImages<
  T extends { created_at: string; purged_at: string | null },
>(rows: T[], now: Date, minAgeMs = CASTING_IMAGE_MIN_AGE_MS) {
  const cutoff = now.getTime() - minAgeMs;

  return rows.filter(
    ({ created_at, purged_at }) =>
      !purged_at &&
      Number.isFinite(Date.parse(created_at)) &&
      Date.parse(created_at) <= cutoff,
  );
}

async function loadCandidateShowIds(admin: AdminClient) {
  const [imageRows, thumbnailRows] = await Promise.all([
    selectAllRows<{ show_id: string | null }>((from, to) =>
      admin
        .from("upload_images")
        .select("show_id")
        .is("purged_at", null)
        .not("show_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    selectAllRows<{ show_id: string }>((from, to) =>
      admin
        .from("poster_thumbnails")
        .select("show_id")
        .order("show_id")
        .range(from, to),
    ),
  ]);

  return [
    ...new Set([
      ...imageRows
        .map(({ show_id }) => show_id)
        .filter((showId): showId is string => !!showId),
      ...thumbnailRows.map(({ show_id }) => show_id),
    ]),
  ];
}

async function loadKnownPeriods(admin: AdminClient, showIds: string[]) {
  const periods = new Map<string, ShowPeriod>();

  await Promise.all(
    chunkArray(showIds, ID_CHUNK_SIZE).map(async (ids) => {
      const { data, error } = await admin
        .from("show_periods")
        .select("show_id, period_start, period_end")
        .in("show_id", ids);

      if (error) throw error;

      for (const row of data as {
        show_id: string;
        period_start: string;
        period_end: string;
      }[]) {
        periods.set(row.show_id, {
          showId: row.show_id,
          periodStart: row.period_start,
          periodEnd: row.period_end,
        });
      }
    }),
  );

  return periods;
}

// 직접 등록한 공연은 user_shows에 기간이 있어 KOPIS를 부르지 않는다
async function loadUserShowPeriods(admin: AdminClient, showIds: string[]) {
  const periods = new Map<string, ShowPeriod>();

  if (showIds.length === 0) return periods;

  await Promise.all(
    chunkArray(showIds, ID_CHUNK_SIZE).map(async (ids) => {
      const { data, error } = await admin
        .from("user_shows")
        .select("id, period_start, period_end")
        .in("id", ids);

      if (error) throw error;

      for (const row of data as {
        id: string;
        period_start: string;
        period_end: string;
      }[]) {
        periods.set(row.id, {
          showId: row.id,
          periodStart: row.period_start,
          periodEnd: row.period_end,
        });
      }
    }),
  );

  return periods;
}

async function fetchShowPeriod(showId: string): Promise<ShowPeriod | null> {
  const show = await getShow(showId);

  if (!show) return null;

  return {
    showId,
    periodStart: toIsoDate(show.prfpdfrom),
    periodEnd: toIsoDate(show.prfpdto),
  };
}

async function savePeriods(admin: AdminClient, periods: ShowPeriod[]) {
  if (periods.length === 0) return;

  const { error } = await admin.from("show_periods").upsert(
    periods.map(({ showId, periodStart, periodEnd }) => ({
      show_id: showId,
      period_start: periodStart,
      period_end: periodEnd,
      synced_at: new Date().toISOString(),
    })),
  );

  if (error) throw error;
}

type PurgeCounts = { images: number; thumbnails: number };

async function removeObjects(
  admin: AdminClient,
  bucket: string,
  paths: string[],
) {
  for (const batch of chunkArray(paths, STORAGE_BATCH_SIZE)) {
    const { error } = await admin.storage.from(bucket).remove(batch);

    if (error) throw error;
  }
}

// 캐스팅/이벤트가 upload_images를 참조하므로 행은 남기고 원본만 지운 뒤 표시만 한다
async function purgeCastingImages(
  admin: AdminClient,
  showId: string,
  { now, dryRun }: { now: Date; dryRun: boolean },
): Promise<PurgeCounts> {
  const { data, error } = await admin
    .from("upload_images")
    .select("id, storage_path, created_at, purged_at")
    .eq("show_id", showId)
    .is("purged_at", null);

  if (error) throw error;

  const images = pickPurgeableImages(
    data as {
      id: number;
      storage_path: string;
      created_at: string;
      purged_at: string | null;
    }[],
    now,
  );

  if (images.length === 0) return { images: 0, thumbnails: 0 };
  if (dryRun) return { images: images.length, thumbnails: 0 };

  await removeObjects(
    admin,
    CASTING_BOARD_BUCKET,
    images.map(({ storage_path }) => storage_path),
  );

  const { error: updateError } = await admin
    .from("upload_images")
    .update({ purged_at: now.toISOString() })
    .in(
      "id",
      images.map(({ id }) => id),
    );

  if (updateError) throw updateError;

  return { images: images.length, thumbnails: 0 };
}

async function purgePosterThumbnails(
  admin: AdminClient,
  showId: string,
  { dryRun }: { dryRun: boolean },
): Promise<PurgeCounts> {
  const { data, error } = await admin
    .from("poster_thumbnails")
    .select("path")
    .eq("show_id", showId);

  if (error) throw error;

  const paths = (data as { path: string }[]).map(({ path }) => path);

  if (paths.length === 0) return { images: 0, thumbnails: 0 };
  if (dryRun) return { images: 0, thumbnails: paths.length };

  await removeObjects(admin, "poster-thumbnails", paths);

  const { error: deleteError } = await admin
    .from("poster_thumbnails")
    .delete()
    .eq("show_id", showId);

  if (deleteError) throw deleteError;

  await Promise.all([
    admin.from("poster_thumbnail_failures").delete().eq("show_id", showId),
    admin.from("poster_thumbnail_stale_files").delete().in("path", paths),
  ]);

  return { images: 0, thumbnails: paths.length };
}

// 검색할 때 만든 종료 공연 썸네일은 수명이 지나면 지운다
async function purgeExpiredThumbnails(
  admin: AdminClient,
  { now, dryRun }: { now: Date; dryRun: boolean },
) {
  const { data, error } = await admin
    .from("poster_thumbnails")
    .select("path")
    .not("expires_at", "is", null)
    .lt("expires_at", now.toISOString())
    .limit(EXPIRED_THUMBNAIL_LIMIT);

  if (error) throw error;

  const paths = (data as { path: string }[]).map(({ path }) => path);

  if (paths.length === 0) return 0;
  if (dryRun) return paths.length;

  await removeObjects(admin, "poster-thumbnails", paths);

  const { error: deleteError } = await admin
    .from("poster_thumbnails")
    .delete()
    .in("path", paths);

  if (deleteError) throw deleteError;

  await admin.from("poster_thumbnail_stale_files").delete().in("path", paths);

  return paths.length;
}

export async function purgeEndedShowAssets({
  admin = createAdminClient(),
  now = new Date(),
  today = toInputDate(getToday()),
  deadline = Date.now() + DEFAULT_BUDGET_MS,
  syncLimit = PERIOD_SYNC_LIMIT,
  dryRun = false,
}: {
  admin?: AdminClient;
  now?: Date;
  // YYYY-MM-DD
  today?: string;
  deadline?: number;
  syncLimit?: number;
  dryRun?: boolean;
} = {}): Promise<EndedShowPurgeResult> {
  const result: EndedShowPurgeResult = {
    candidateShows: 0,
    knownPeriods: 0,
    syncedPeriods: 0,
    endedShows: 0,
    purgedShows: [],
    purgedImages: 0,
    purgedThumbnails: 0,
    expiredThumbnails: 0,
    deferredShows: 0,
    unsyncedShows: [],
    failures: [],
    dryRun,
  };

  const showIds = await loadCandidateShowIds(admin);
  result.candidateShows = showIds.length;

  const periods = await loadKnownPeriods(admin, showIds);
  const refreshCutoff = toInputDate(
    addDays(new Date(today), -PERIOD_REFRESH_WINDOW_DAYS),
  );
  // 아직 모르는 공연과, 폐막이 가까워 늦춰질 수 있는 공연만 다시 확인한다
  const refreshIds = showIds.filter((showId) => {
    const period = periods.get(showId);

    return !period || period.periodEnd >= refreshCutoff;
  });

  if (refreshIds.length > 0) {
    const localPeriods = await loadUserShowPeriods(
      admin,
      refreshIds.filter((showId) => showId.startsWith("local-")),
    );
    const synced: ShowPeriod[] = [];

    for (const showId of refreshIds) {
      // 아직 끝났다고 판단할 수 없는 공연만 '기간을 모르는 공연'으로 남긴다
      const known = periods.has(showId);

      if (synced.length >= syncLimit || Date.now() > deadline) {
        if (!known) result.unsyncedShows.push(showId);

        continue;
      }

      const local = localPeriods.get(showId);

      if (local) {
        periods.set(showId, local);
        synced.push(local);

        continue;
      }

      try {
        const period = await fetchShowPeriod(showId);

        if (!period) {
          if (!known) result.unsyncedShows.push(showId);

          continue;
        }

        periods.set(showId, period);
        synced.push(period);
      } catch (error) {
        if (!known) result.unsyncedShows.push(showId);
        result.failures.push(`기간 조회 실패(${showId}): ${errorText(error)}`);
      }
    }

    if (synced.length > 0 && !dryRun) {
      try {
        await savePeriods(admin, synced);
        result.syncedPeriods = synced.length;
      } catch (error) {
        result.failures.push(`기간 저장 실패: ${errorText(error)}`);
      }
    } else {
      result.syncedPeriods = synced.length;
    }
  }

  result.knownPeriods = periods.size;

  for (const showId of endedShowIds([...periods.values()], today)) {
    if (Date.now() > deadline) {
      result.deferredShows++;

      continue;
    }

    result.endedShows++;

    try {
      const images = await purgeCastingImages(admin, showId, { now, dryRun });
      const thumbnails = await purgePosterThumbnails(admin, showId, { dryRun });

      if (dryRun) {
        result.purgedImages += images.images;
        result.purgedThumbnails += thumbnails.thumbnails;

        if (images.images + thumbnails.thumbnails > 0) {
          result.purgedShows.push({
            showId,
            images: images.images,
            thumbnails: thumbnails.thumbnails,
          });
        }

        continue;
      }

      if (images.images + thumbnails.thumbnails > 0) {
        await admin.from("show_asset_purges").insert({
          show_id: showId,
          casting_images: images.images,
          poster_thumbnails: thumbnails.thumbnails,
          purged_at: now.toISOString(),
        });

        result.purgedShows.push({
          showId,
          images: images.images,
          thumbnails: thumbnails.thumbnails,
        });
      }

      result.purgedImages += images.images;
      result.purgedThumbnails += thumbnails.thumbnails;
    } catch (error) {
      result.failures.push(`정리 실패(${showId}): ${errorText(error)}`);
    }
  }

  try {
    result.expiredThumbnails = await purgeExpiredThumbnails(admin, {
      now,
      dryRun,
    });
  } catch (error) {
    result.failures.push(`만료 썸네일 정리 실패: ${errorText(error)}`);
  }

  return result;
}
