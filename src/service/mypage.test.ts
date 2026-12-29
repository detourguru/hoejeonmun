import { beforeEach, describe, expect, it, vi } from "vitest";

import { getShowNames } from "@/service/show";

import { getMySlots } from "./mypage";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/service/casting", () => ({
  getEventsWithReportStatus: vi.fn(),
  getSlotIdsByEvent: vi.fn(),
  getUploadImagesByUploadIds: vi.fn(),
}));
vi.mock("@/service/show", () => ({ getShowNames: vi.fn() }));

type Client = Parameters<typeof getMySlots>[3];
type Call = { table: string; method: string; args: unknown[] };

const CANCELLED_AT = "2026-12-10T00:00:00Z";

// 테이블별로 돌려줄 행을 정해 두고 호출된 필터를 기록하는 가짜 클라이언트
function createFakeClient(rowsByTable: Record<string, unknown[]>) {
  const calls: Call[] = [];

  const client = {
    from(table: string) {
      const builder: Record<string, unknown> = {
        then(resolve: (value: { data: unknown[]; error: null }) => unknown) {
          return Promise.resolve({
            data: rowsByTable[table] ?? [],
            error: null,
          }).then(resolve);
        },
      };

      for (const method of ["select", "eq", "in", "gte", "lte", "order"]) {
        builder[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });

          return builder;
        };
      }

      return builder;
    },
  };

  return { client: client as unknown as Client, calls };
}

const load = (client: Client) =>
  getMySlots("user-1", "2026-12-01", "2026-12-31", client);

type SlotRow = {
  id: number;
  show_id: string;
  date: string;
  time: string;
  cancelled_at: string | null;
};

const slotRow = (id: number, overrides: Partial<SlotRow> = {}): SlotRow => ({
  id,
  show_id: "PF000001",
  date: "2026-12-20",
  time: "19:30:00",
  cancelled_at: null,
  ...overrides,
});

const castingRow = (slotId: number, role: string, actor: string) => ({
  slot_id: slotId,
  role_name_raw: role,
  actor_name_raw: actor,
  actor_id: null,
});

describe("getMySlots", () => {
  beforeEach(() => {
    vi.mocked(getShowNames).mockImplementation(
      async (ids) => new Map(ids.map((id) => [id, `공연 ${id}`])),
    );
  });

  it("담아둔 회차가 없으면 회차를 조회하지 않는다", async () => {
    const { client, calls } = createFakeClient({ my_slots: [] });

    expect(await load(client)).toEqual([]);
    expect(calls.some(({ table }) => table === "slots")).toBe(false);
  });

  it("취소된 회차도 결과에 남기고 취소 여부를 표시한다", async () => {
    const { client } = createFakeClient({
      my_slots: [{ slot_id: 1 }, { slot_id: 2 }],
      slots: [
        slotRow(1),
        slotRow(2, { time: "14:00:00", cancelled_at: CANCELLED_AT }),
      ],
      slot_castings: [castingRow(1, "햄릿", "배우A")],
    });

    expect(await load(client)).toEqual([
      {
        id: 1,
        showId: "PF000001",
        showName: "공연 PF000001",
        date: "2026-12-20",
        time: "19:30",
        cancelled: false,
        casting: [{ role: "햄릿", actor: "배우A", actorId: null }],
      },
      {
        id: 2,
        showId: "PF000001",
        showName: "공연 PF000001",
        date: "2026-12-20",
        time: "14:00",
        cancelled: true,
        casting: [],
      },
    ]);
  });

  it("캐스팅 정보가 없는 취소 회차도 사라지지 않는다", async () => {
    const { client, calls } = createFakeClient({
      my_slots: [{ slot_id: 3 }],
      slots: [slotRow(3, { cancelled_at: CANCELLED_AT })],
      slot_castings: [],
    });

    const slots = await load(client);

    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatchObject({ id: 3, cancelled: true, casting: [] });
    // 취소 회차만 있으면 slot_castings는 조회하지 않는다
    expect(calls.some(({ table }) => table === "slot_castings")).toBe(false);
  });

  it("취소되지 않은 회차는 이전처럼 캐스팅이 있는 것만 보여 준다", async () => {
    const { client } = createFakeClient({
      my_slots: [{ slot_id: 4 }, { slot_id: 5 }],
      slots: [slotRow(4), slotRow(5)],
      slot_castings: [castingRow(4, "햄릿", "배우A")],
    });

    expect((await load(client)).map(({ id }) => id)).toEqual([4]);
  });

  it("slots를 담아둔 회차와 보고 있는 달로 거르고, 캐스팅은 취소되지 않은 회차만 조회한다", async () => {
    const { client, calls } = createFakeClient({
      my_slots: [{ slot_id: 1 }, { slot_id: 2 }],
      slots: [slotRow(1), slotRow(2, { cancelled_at: CANCELLED_AT })],
      slot_castings: [castingRow(1, "햄릿", "배우A")],
    });

    await load(client);

    expect(calls).toEqual(
      expect.arrayContaining([
        { table: "my_slots", method: "eq", args: ["user_id", "user-1"] },
        { table: "slots", method: "in", args: ["id", [1, 2]] },
        { table: "slots", method: "gte", args: ["date", "2026-12-01"] },
        { table: "slots", method: "lte", args: ["date", "2026-12-31"] },
        { table: "slot_castings", method: "in", args: ["slot_id", [1]] },
      ]),
    );
  });

  it("같은 회차의 캐스팅은 조회된 순서대로 모은다", async () => {
    const { client } = createFakeClient({
      my_slots: [{ slot_id: 1 }],
      slots: [slotRow(1)],
      slot_castings: [
        castingRow(1, "햄릿", "배우A"),
        castingRow(1, "오필리어", "배우B"),
      ],
    });

    const [slot] = await load(client);

    expect(slot.casting.map(({ role }) => role)).toEqual(["햄릿", "오필리어"]);
  });
});
