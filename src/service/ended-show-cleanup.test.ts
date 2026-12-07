import { describe, expect, it, vi } from "vitest";

import type { AdminClient } from "@/lib/supabase/admin";

import {
  endedShowIds,
  pickPurgeableImages,
  purgeEndedShowAssets,
} from "./ended-show-cleanup";

vi.mock("server-only", () => ({}));

const HOUR = 60 * 60 * 1000;

const NOW = new Date("2026-12-07T04:00:00Z");
const TODAY = "2026-12-07";

describe("pickPurgeableImages", () => {
  const image = (createdAt: Date, purgedAt: string | null = null) => ({
    id: 1,
    storage_path: "u/1.png",
    created_at: createdAt.toISOString(),
    purged_at: purgedAt,
  });

  it("하루가 지난 원본만 지운다", () => {
    const rows = [image(new Date(NOW.getTime() - 2 * 24 * HOUR))];

    expect(pickPurgeableImages(rows, NOW)).toHaveLength(1);
  });

  it("방금 올린 원본은 파싱이 끝날 수 있게 남긴다", () => {
    const rows = [image(new Date(NOW.getTime() - HOUR))];

    expect(pickPurgeableImages(rows, NOW)).toEqual([]);
  });

  it("이미 지운 표시가 있는 원본은 다시 지우지 않는다", () => {
    const rows = [
      image(new Date(NOW.getTime() - 2 * 24 * HOUR), NOW.toISOString()),
    ];

    expect(pickPurgeableImages(rows, NOW)).toEqual([]);
  });

  it("만든 시각을 읽을 수 없으면 지우지 않는다", () => {
    const rows = [
      {
        id: 1,
        storage_path: "u/1.png",
        created_at: "not a date",
        purged_at: null,
      },
    ];

    expect(pickPurgeableImages(rows, NOW)).toEqual([]);
  });
});

describe("endedShowIds", () => {
  it("폐막일이 지난 공연만 고른다", () => {
    expect(
      endedShowIds(
        [
          {
            showId: "ENDED",
            periodStart: "2026-10-01",
            periodEnd: "2026-11-30",
          },
          { showId: "TODAY", periodStart: "2026-11-01", periodEnd: TODAY },
          {
            showId: "OPEN",
            periodStart: "2026-12-01",
            periodEnd: "2027-02-28",
          },
        ],
        TODAY,
      ),
    ).toEqual(["ENDED"]);
  });
});

type Row = Record<string, unknown>;

type Recorded = {
  table: string;
  action: "select" | "update" | "delete" | "insert" | "upsert";
  filters: Record<string, unknown>;
  values?: unknown;
};

// 이 테스트가 쓰는 질의만 흉내 내는 최소 클라이언트
function createAdmin(seed: {
  imageRows: Row[];
  thumbnailRows: Row[];
  periods: Row[];
  expired: Row[];
}) {
  const recorded: Recorded[] = [];
  const removed: { bucket: string; paths: string[] }[] = [];

  const builder = (
    table: string,
    action: Recorded["action"] = "select",
    values?: unknown,
  ) => {
    const filters: Record<string, unknown> = {};
    const entry = { table, action, filters, values };
    const self: Record<string, unknown> = {};

    const chain = () => self;

    Object.assign(self, {
      select: chain,
      order: chain,
      limit: chain,
      range: chain,
      is: (column: string, value: unknown) => {
        filters[column] = value;

        return self;
      },
      not: (column: string, operator: string, value: unknown) => {
        filters[`not:${column}:${operator}`] = value;

        return self;
      },
      lt: (column: string, value: unknown) => {
        filters[`lt:${column}`] = value;

        return self;
      },
      in: (column: string, value: unknown) => {
        filters[`in:${column}`] = value;

        return self;
      },
      eq: (column: string, value: unknown) => {
        filters[`eq:${column}`] = value;

        return self;
      },
      update: (nextValues: unknown) => builder(table, "update", nextValues),
      delete: () => builder(table, "delete"),
      insert: (nextValues: unknown) => builder(table, "insert", nextValues),
      upsert: (nextValues: unknown) => builder(table, "upsert", nextValues),
      then: (resolve: (value: unknown) => unknown) => {
        recorded.push(entry);

        return Promise.resolve(resolve({ data: respond(), error: null }));
      },
    });

    const respond = (): Row[] => {
      if (table === "show_periods") {
        const ids = (filters["in:show_id"] as string[]) ?? [];

        return seed.periods.filter((row) =>
          ids.includes(row.show_id as string),
        );
      }

      if (table === "upload_images") {
        if (action === "select") {
          const showId = filters["eq:show_id"] as string | undefined;
          const showIds = filters["in:show_id"] as string[] | undefined;

          return seed.imageRows.filter(
            (row) =>
              (!showId || row.show_id === showId) &&
              (!showIds || showIds.includes(row.show_id as string)),
          );
        }

        return [];
      }

      if (table === "poster_thumbnails") {
        if (action === "select") {
          if (filters["lt:expires_at"]) return seed.expired;

          const showId = filters["eq:show_id"] as string | undefined;

          return seed.thumbnailRows.filter(
            (row) => !showId || row.show_id === showId,
          );
        }

        return [];
      }

      return [];
    };

    return self;
  };

  const client = {
    from: (table: string) => builder(table),
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          removed.push({ bucket, paths });

          return { error: null };
        },
      }),
    },
  };

  return {
    admin: client as unknown as AdminClient,
    recorded,
    removed,
  };
}

const imageRow = (
  id: number,
  showId: string,
  createdAt: Date,
  purgedAt: string | null = null,
): Row => ({
  id,
  show_id: showId,
  storage_path: `${showId}/${id}.png`,
  created_at: createdAt.toISOString(),
  purged_at: purgedAt,
});

describe("purgeEndedShowAssets", () => {
  const seed = () => ({
    imageRows: [
      imageRow(1, "ENDED", new Date(NOW.getTime() - 30 * 24 * HOUR)),
      imageRow(2, "ENDED", new Date(NOW.getTime() - 2 * 24 * HOUR)),
      imageRow(3, "ENDED", new Date(NOW.getTime() - HOUR)),
      imageRow(4, "OPEN", new Date(NOW.getTime() - 30 * 24 * HOUR)),
      imageRow(
        5,
        "ENDED",
        new Date(NOW.getTime() - 30 * 24 * HOUR),
        "2026-12-01T00:00:00Z",
      ),
    ],
    thumbnailRows: [{ show_id: "ENDED", path: "ENDED/abc.webp" }],
    periods: [
      {
        show_id: "ENDED",
        period_start: "2026-10-01",
        period_end: "2026-11-30",
      },
      { show_id: "OPEN", period_start: "2026-12-01", period_end: "2027-02-28" },
    ],
    expired: [{ show_id: "OPEN", path: "OPEN/old.webp" }],
  });

  it("끝난 공연의 오래된 원본만 지우고 지운 표시를 남긴다", async () => {
    const { admin, recorded, removed } = createAdmin(seed());

    const result = await purgeEndedShowAssets({
      admin,
      now: NOW,
      today: TODAY,
      deadline: Date.now() + 10_000,
    });

    expect(removed).toContainEqual({
      bucket: "casting-boards",
      paths: ["ENDED/1.png", "ENDED/2.png"],
    });

    const purged = recorded.find(
      (row) => row.table === "upload_images" && row.action === "update",
    );

    expect(purged?.values).toEqual({ purged_at: NOW.toISOString() });
    expect(purged?.filters["in:id"]).toEqual([1, 2]);
    expect(result.purgedImages).toBe(2);
  });

  it("끝난 공연의 포스터 썸네일과 수명이 지난 썸네일을 함께 지운다", async () => {
    const { admin, removed } = createAdmin(seed());

    const result = await purgeEndedShowAssets({
      admin,
      now: NOW,
      today: TODAY,
      deadline: Date.now() + 10_000,
    });

    expect(removed).toContainEqual({
      bucket: "poster-thumbnails",
      paths: ["ENDED/abc.webp"],
    });
    expect(removed).toContainEqual({
      bucket: "poster-thumbnails",
      paths: ["OPEN/old.webp"],
    });
    expect(result.purgedThumbnails).toBe(1);
    expect(result.expiredThumbnails).toBe(1);
  });

  it("무엇을 지웠는지 공연별로 남긴다", async () => {
    const { admin, recorded } = createAdmin(seed());

    const result = await purgeEndedShowAssets({
      admin,
      now: NOW,
      today: TODAY,
      deadline: Date.now() + 10_000,
    });

    expect(recorded).toContainEqual({
      table: "show_asset_purges",
      action: "insert",
      filters: {},
      values: {
        show_id: "ENDED",
        casting_images: 2,
        poster_thumbnails: 1,
        purged_at: NOW.toISOString(),
      },
    });
    expect(result.purgedShows).toEqual([
      { showId: "ENDED", images: 2, thumbnails: 1 },
    ]);
  });

  it("미리보기는 아무것도 지우지 않는다", async () => {
    const { admin, recorded, removed } = createAdmin(seed());

    const result = await purgeEndedShowAssets({
      admin,
      now: NOW,
      today: TODAY,
      deadline: Date.now() + 10_000,
      dryRun: true,
    });

    expect(removed).toEqual([]);
    expect(
      recorded.some(({ action }) => action === "update" || action === "delete"),
    ).toBe(false);
    expect(result.purgedImages).toBe(2);
  });

  it("폐막이 가까운 공연은 폐막일이 늦춰질 수 있어 다시 확인한다", async () => {
    vi.stubEnv("NEXT_KOPIS_API_URL", "");
    vi.stubEnv("KOPIS_API_KEY", "");

    const { admin } = createAdmin(seed());
    const result = await purgeEndedShowAssets({
      admin,
      now: NOW,
      today: TODAY,
      deadline: Date.now() + 10_000,
    });

    vi.unstubAllEnvs();

    // 이미 아는 기간으로 정리는 하되, KOPIS 재확인은 시도한다
    expect(result.failures).toContainEqual(
      expect.stringContaining("기간 조회 실패(ENDED)"),
    );
    expect(result.unsyncedShows).not.toContain("ENDED");
  });

  it("폐막한 지 오래된 공연은 KOPIS에 다시 묻지 않는다", async () => {
    vi.stubEnv("NEXT_KOPIS_API_URL", "");
    vi.stubEnv("KOPIS_API_KEY", "");

    const { admin, removed } = createAdmin({
      imageRows: [imageRow(7, "OLD", new Date(NOW.getTime() - 30 * 24 * HOUR))],
      thumbnailRows: [],
      periods: [
        {
          show_id: "OLD",
          period_start: "2025-11-01",
          period_end: "2026-01-31",
        },
      ],
      expired: [],
    });
    const result = await purgeEndedShowAssets({
      admin,
      now: NOW,
      today: TODAY,
      deadline: Date.now() + 10_000,
    });

    vi.unstubAllEnvs();

    expect(result.failures).toEqual([]);
    expect(result.unsyncedShows).toEqual([]);
    expect(removed).toContainEqual({
      bucket: "casting-boards",
      paths: ["OLD/7.png"],
    });
  });

  it("기간을 모르는 공연은 지우지 않고 다음 실행으로 넘긴다", async () => {
    const { admin, recorded, removed } = createAdmin({
      ...seed(),
      periods: [],
      imageRows: [
        imageRow(9, "UNKNOWN", new Date(NOW.getTime() - 30 * 24 * HOUR)),
      ],
      thumbnailRows: [],
      expired: [],
    });

    vi.stubEnv("NEXT_KOPIS_API_URL", "");
    vi.stubEnv("KOPIS_API_KEY", "");

    const result = await purgeEndedShowAssets({
      admin: {
        ...admin,
        from: admin.from,
      } as AdminClient,
      now: NOW,
      today: TODAY,
      deadline: Date.now() + 10_000,
    });

    vi.unstubAllEnvs();

    expect(removed).toEqual([]);
    expect(result.unsyncedShows).toEqual(["UNKNOWN"]);

    const saved = recorded.find(
      (row) => row.table === "show_periods" && row.action === "upsert",
    );

    expect(saved).toBeUndefined();
  });
});
