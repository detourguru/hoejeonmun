import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addDays, getToday, toInputDate } from "@/lib/date";

import {
  orderPending,
  withSearchPosterThumbnails,
} from "./poster-thumbnail-generator";

vi.mock("server-only", () => ({}));

const POSTER = "http://www.kopis.or.kr/upload/poster/PF1.gif";

const failure = (
  showId: string,
  lastAttemptAt: string,
  sourceUrl = "kopis.or.kr/upload/poster/PF1.gif",
) =>
  [
    showId,
    {
      show_id: showId,
      source_url: sourceUrl,
      attempts: 1,
      last_attempt_at: lastAttemptAt,
    },
  ] as const;

const idsOf = ({ ordered }: ReturnType<typeof orderPending>) =>
  ordered.map(({ showId }) => showId);

describe("orderPending", () => {
  it("실패한 적 없는 포스터를 먼저 만들어서, 계속 실패하는 포스터 때문에 새 공연 썸네일이 밀리지 않게 한다", () => {
    const result = orderPending(
      [
        { showId: "FAILED", poster: POSTER },
        { showId: "NEW", poster: POSTER },
      ],
      new Map([failure("FAILED", "2026-09-28T00:00:00Z")]),
    );

    expect(idsOf(result)).toStrictEqual(["NEW", "FAILED"]);
  });

  it("실패한 포스터끼리는 가장 오래전에 시도한 것부터 다시 만든다", () => {
    const result = orderPending(
      [
        { showId: "RECENT", poster: POSTER },
        { showId: "OLD", poster: POSTER },
      ],
      new Map([
        failure("RECENT", "2026-09-28T12:00:00Z"),
        failure("OLD", "2026-09-27T12:00:00Z"),
      ]),
    );

    expect(idsOf(result)).toStrictEqual(["OLD", "RECENT"]);
  });

  it("실패한 뒤 포스터가 바뀐 공연은 새 포스터로 보고 먼저 만든다", () => {
    const result = orderPending(
      [
        { showId: "FAILED", poster: POSTER },
        {
          showId: "CHANGED",
          poster: "http://www.kopis.or.kr/upload/poster/PF2.gif",
        },
      ],
      new Map([
        failure("FAILED", "2026-09-28T00:00:00Z"),
        failure("CHANGED", "2026-09-27T00:00:00Z"),
      ]),
    );

    expect(idsOf(result)).toStrictEqual(["CHANGED", "FAILED"]);
    expect(
      result.failureOf({
        showId: "CHANGED",
        poster: "http://www.kopis.or.kr/upload/poster/PF2.gif",
      }),
    ).toBeUndefined();
  });

  it("주소 표기만 다른(https, www 유무) 같은 포스터는 실패한 포스터로 본다", () => {
    const result = orderPending(
      [
        {
          showId: "FAILED",
          poster: "https://kopis.or.kr/upload/poster/PF1.gif",
        },
      ],
      new Map([failure("FAILED", "2026-09-28T00:00:00Z")]),
    );

    expect(result.failureOf(result.ordered[0])).toBeDefined();
  });
});

describe("withSearchPosterThumbnails", () => {
  // 공개 URL은 문자열 조합이라 실제 요청은 나가지 않는다
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "test");
  });

  afterEach(() => vi.unstubAllEnvs());

  const now = new Date("2026-12-07T04:00:00Z");
  // 실제 오늘을 기준으로 만들어 오래 지나도 테스트가 깨지지 않게 한다
  const kopisDate = (days: number) =>
    toInputDate(addDays(getToday(), days)).replaceAll("-", ".");
  const ended = kopisDate(-3);
  const running = kopisDate(40);
  const show = (showId: string, periodEnd: string) => ({
    mt20id: showId,
    poster: `http://www.kopis.or.kr/upload/poster/${showId}.gif`,
    prfpdto: periodEnd,
  });
  const deps = (
    rows: Map<string, { show_id: string; source_url: string; path: string }>,
    generated: string[] = [],
  ) => {
    const generate = vi.fn(
      async (
        targets: { showId: string; poster?: string | null }[],
        options?: { expiresAt?: Date },
      ) => {
        generated.push(...targets.map(({ showId }) => showId));

        for (const showId of targets.map(({ showId }) => showId)) {
          rows.set(showId, {
            show_id: showId,
            source_url: `kopis.or.kr/upload/poster/${showId}.gif`,
            path: `${showId}/new.webp`,
          });
        }

        return {
          total: targets.length,
          alreadyDone: 0,
          generated: targets.length,
          retried: 0,
          failed: [],
          bookkeepingErrors: [],
          remaining: 0,
          sourceBytes: 0,
          thumbnailBytes: 0,
          expiresAtOption: options?.expiresAt,
        } as never;
      },
    );

    return {
      loadRows: vi.fn(async () => rows),
      generate,
    };
  };

  it("이미 만든 썸네일이 있으면 그대로 쓴다", async () => {
    const rows = new Map([
      [
        "PF1",
        {
          show_id: "PF1",
          source_url: "kopis.or.kr/upload/poster/PF1.gif",
          path: "PF1/old.webp",
        },
      ],
    ]);
    const fake = deps(rows);

    const [result] = await withSearchPosterThumbnails([show("PF1", ended)], {
      now,
      deps: fake,
    });

    expect(result.poster).toContain("/PF1/old.webp");
    expect(fake.generate).not.toHaveBeenCalled();
  });

  it("끝난 공연은 검색할 때 썸네일을 만들고 하루 뒤 지워지게 기록한다", async () => {
    const rows = new Map<
      string,
      { show_id: string; source_url: string; path: string }
    >();
    const fake = deps(rows);

    const [result] = await withSearchPosterThumbnails([show("PF2", ended)], {
      now,
      deps: fake,
    });

    expect(fake.generate).toHaveBeenCalledTimes(1);

    const [, options] = fake.generate.mock.calls[0];
    const expiresAt = (options as { expiresAt: Date }).expiresAt;

    expect(expiresAt.getTime() - now.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(result.poster).toContain("/PF2/new.webp");
  });

  it("진행 중인 공연은 검색에서 만들지 않고 원본 포스터를 그대로 둔다", async () => {
    const fake = deps(new Map());

    const [result] = await withSearchPosterThumbnails([show("PF3", running)], {
      now,
      deps: fake,
    });

    expect(fake.generate).not.toHaveBeenCalled();
    expect(result.poster).toBe("http://www.kopis.or.kr/upload/poster/PF3.gif");
  });

  it("한 번에 너무 많은 포스터를 받지 않는다", async () => {
    const fake = deps(new Map());
    const shows = Array.from({ length: 9 }, (_, index) =>
      show(`PF${index}`, ended),
    );

    await withSearchPosterThumbnails(shows, { now, deps: fake });

    expect(fake.generate.mock.calls[0][0]).toHaveLength(6);
  });
});
