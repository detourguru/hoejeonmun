// 오늘 공연 목록의 체크박스 상태. 공연에 들어갔다 돌아와도 유지되도록 sessionStorage에 둔다
export type TodayShowFilter = {
  showAll: boolean;
  showDaehakro: boolean;
  showLargeVenue: boolean;
};

export const TODAY_SHOW_FILTER_STORAGE_KEY = "todayShowListFilter";

export const DEFAULT_TODAY_SHOW_FILTER: TodayShowFilter = {
  showAll: false,
  showDaehakro: true,
  showLargeVenue: true,
};

const FILTER_KEYS = Object.keys(
  DEFAULT_TODAY_SHOW_FILTER,
) as (keyof TodayShowFilter)[];

// 저장값이 없거나 깨졌으면 기본값을 쓰고, 항목별로 boolean일 때만 덮어쓴다
export function parseTodayShowFilter(saved: string | null): TodayShowFilter {
  if (!saved) return DEFAULT_TODAY_SHOW_FILTER;

  let parsed: unknown;

  try {
    parsed = JSON.parse(saved);
  } catch {
    return DEFAULT_TODAY_SHOW_FILTER;
  }

  if (typeof parsed !== "object" || parsed === null) {
    return DEFAULT_TODAY_SHOW_FILTER;
  }

  const record = parsed as Record<string, unknown>;

  return Object.fromEntries(
    FILTER_KEYS.map((key) => [
      key,
      typeof record[key] === "boolean"
        ? record[key]
        : DEFAULT_TODAY_SHOW_FILTER[key],
    ]),
  ) as TodayShowFilter;
}

// sessionStorage는 접근하는 것만으로 예외가 날 수 있어 꺼내는 함수째 받는다
export function readTodayShowFilter(
  getStorage: () => Pick<Storage, "getItem">,
): TodayShowFilter {
  try {
    return parseTodayShowFilter(
      getStorage().getItem(TODAY_SHOW_FILTER_STORAGE_KEY),
    );
  } catch {
    // 사생활 보호 모드 등 sessionStorage를 못 쓰는 환경에서는 그냥 무시
    return DEFAULT_TODAY_SHOW_FILTER;
  }
}

export function writeTodayShowFilter(
  getStorage: () => Pick<Storage, "setItem">,
  filter: TodayShowFilter,
) {
  try {
    getStorage().setItem(TODAY_SHOW_FILTER_STORAGE_KEY, JSON.stringify(filter));
  } catch {
    // 사생활 보호 모드 등 sessionStorage를 못 쓰는 환경에서는 그냥 무시
  }
}
