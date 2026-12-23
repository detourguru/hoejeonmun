import { normalizeActorName } from "@/lib/actor-name";
import { ParsedCastingChange } from "@/type/casting";

// 캐스팅 변경 공지 한 건이 현재 캐스팅의 어느 assignment 행을 바꿀지 판정한다.
// 확인 화면과 저장 대상 계산이 같은 규칙을 쓰도록 순수 함수로 둔다

export type CastingRow = {
  date: string;
  // HH:mm 또는 HH:mm:ss
  time: string;
  role: string;
  actor: string;
};

export type CastingChangeStatus =
  // 교체 대상 행이 하나로 정해졌다
  | "apply"
  // 배역 행이 하나뿐인데 공지의 기존 배우와 현재 배우가 다르다. 포함하면 그 행을 바꾼다
  | "apply_name_mismatch"
  // 공지의 배역 이름과 맞는 행은 없지만 같은 회차에서 기존 배우의 행이 하나뿐이다.
  // 포함하면 그 행의 실제 배역으로 바꾼다
  | "apply_role_mismatch"
  // 기존 배우 행은 없고 새 배우가 이미 있다
  | "already_applied"
  // 배역 행이 여럿인데 공지에 기존 배우가 없거나, 배역 이름이 모호하다
  | "ambiguous"
  // 기존 배우도 새 배우도 현재 캐스팅에 없다
  | "mismatch"
  // 같은 요청 안의 다른 변경이나 현재 캐스팅과 부딪힌다
  | "conflict";

export type CastingChangeMatch<Row extends CastingRow = CastingRow> = {
  status: CastingChangeStatus;
  // 적용 대상 행. status가 적용 가능한 상태일 때만 있다
  row?: Row;
};

export const isApplicableCastingChange = (status: CastingChangeStatus) =>
  status === "apply" ||
  status === "apply_name_mismatch" ||
  status === "apply_role_mismatch";

type MatchableChange = Pick<
  ParsedCastingChange,
  "date" | "time" | "role" | "previousActor" | "actor"
>;

const toSlotKey = (date: string, time: string) => `${date} ${time.slice(0, 5)}`;

const toRoleKey = (role: string) => role.trim().replace(/\s+/g, " ");

const toGroupKey = (date: string, time: string, role: string) =>
  `${toSlotKey(date, time)}\u0000${toRoleKey(role)}`;

export function matchCastingChanges<Row extends CastingRow>(
  changes: MatchableChange[],
  rows: Row[],
): CastingChangeMatch<Row>[] {
  const rowsByGroup = new Map<string, Row[]>();
  const rowsBySlot = new Map<string, Row[]>();

  for (const row of rows) {
    const key = toGroupKey(row.date, row.time, row.role);
    rowsByGroup.set(key, [...(rowsByGroup.get(key) ?? []), row]);

    const slot = toSlotKey(row.date, row.time);
    rowsBySlot.set(slot, [...(rowsBySlot.get(slot) ?? []), row]);
  }

  const prepared = changes.map((change) => {
    const noticeKey = toGroupKey(change.date, change.time, change.role);
    const previousKey = normalizeActorName(change.previousActor ?? "");
    const actorKey = normalizeActorName(change.actor);
    const noticeRows = rowsByGroup.get(noticeKey) ?? [];

    // 배역 이름을 잘못 읽어 맞는 행이 없을 때, 같은 회차에서 기존 배우의 행이
    // 하나뿐이면 그 행의 실제 배역으로 본다. 이후 충돌 검사도 실제 배역 기준으로 한다
    if (noticeRows.length === 0 && previousKey) {
      const previousRows = (
        rowsBySlot.get(toSlotKey(change.date, change.time)) ?? []
      ).filter((row) => normalizeActorName(row.actor) === previousKey);

      if (previousRows.length === 1) {
        const [fallbackRow] = previousRows;
        const key = toGroupKey(
          fallbackRow.date,
          fallbackRow.time,
          fallbackRow.role,
        );

        return {
          key,
          previousKey,
          actorKey,
          roleRows: rowsByGroup.get(key) ?? [],
          fallbackRow,
        };
      }
    }

    return {
      key: noticeKey,
      previousKey,
      actorKey,
      roleRows: noticeRows,
      fallbackRow: undefined,
    };
  });

  // 같은 기존 배우에 새 배우가 서로 다르게 읽힌 공지는 어느 쪽이 맞는지 알 수 없다
  const actorsByPrevious = new Map<string, Set<string>>();

  for (const { key, previousKey, actorKey } of prepared) {
    if (!previousKey) continue;

    const previousGroup = `${key}\u0000${previousKey}`;
    const actors = actorsByPrevious.get(previousGroup) ?? new Set<string>();
    actors.add(actorKey);
    actorsByPrevious.set(previousGroup, actors);
  }

  const hasActor = (row: CastingRow, actorKey: string) =>
    normalizeActorName(row.actor) === actorKey;

  const matches = prepared.map(
    ({
      key,
      previousKey,
      actorKey,
      roleRows,
      fallbackRow,
    }): CastingChangeMatch<Row> => {
      if (roleRows.length === 0) return { status: "mismatch" };

      // 공백만 다른 배역 이름이 하나로 합쳐지면 어느 배역인지 알 수 없다
      if (new Set(roleRows.map(({ role }) => role)).size > 1) {
        return { status: "ambiguous" };
      }

      if (
        previousKey &&
        (actorsByPrevious.get(`${key}\u0000${previousKey}`)?.size ?? 0) > 1
      ) {
        return { status: "conflict" };
      }

      if (fallbackRow) {
        return { status: "apply_role_mismatch", row: fallbackRow };
      }

      const newActorPresent = roleRows.some((row) => hasActor(row, actorKey));

      if (previousKey) {
        const previousRows = roleRows.filter((row) =>
          hasActor(row, previousKey),
        );

        if (previousRows.length === 1) {
          return { status: "apply", row: previousRows[0] };
        }

        if (previousRows.length > 1) return { status: "ambiguous" };

        if (newActorPresent) return { status: "already_applied" };

        if (roleRows.length === 1) {
          return { status: "apply_name_mismatch", row: roleRows[0] };
        }

        return { status: "mismatch" };
      }

      if (newActorPresent) return { status: "already_applied" };

      if (roleRows.length === 1) return { status: "apply", row: roleRows[0] };

      return { status: "ambiguous" };
    },
  );

  const targeted = matches.flatMap(({ row }, index) =>
    row ? [{ index, row, ...prepared[index] }] : [],
  );
  const conflicted = new Set<number>();

  for (const current of targeted) {
    // 같은 행을 두 변경이 가리키거나, 서로 다른 행이 같은 새 배우로 바뀐다
    for (const other of targeted) {
      if (other.index === current.index || other.key !== current.key) {
        continue;
      }

      if (other.row === current.row || other.actorKey === current.actorKey) {
        conflicted.add(current.index);
        conflicted.add(other.index);
      }
    }

    // 연쇄 교체: 한 변경이 비우는 배우를 다른 변경이 새 배우로 넣거나 기존 배우로 가리킨다.
    // 대상이 없는 변경도 함께 본다. 예를 들어 A에서 B로 바꾸는 변경이 B가 이미 있어
    // 빠지더라도, 같은 요청에서 B를 C로 바꾸면 앞의 변경과 의도가 어긋난다
    for (const [index, other] of prepared.entries()) {
      if (index === current.index || other.key !== current.key) continue;

      if (
        hasActor(current.row, other.actorKey) ||
        (other.previousKey !== "" && other.previousKey === current.actorKey)
      ) {
        conflicted.add(current.index);
        conflicted.add(index);
      }
    }
  }

  return matches.map((match, index) => {
    if (conflicted.has(index)) return { status: "conflict" };

    // 새 배우가 같은 배역의 다른 행에 이미 있으면 unique 제약에 걸린다
    if (
      match.row &&
      prepared[index].roleRows.some(
        (row) => row !== match.row && hasActor(row, prepared[index].actorKey),
      )
    ) {
      return { status: "conflict" };
    }

    return match;
  });
}
