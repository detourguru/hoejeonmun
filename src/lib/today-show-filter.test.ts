import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_TODAY_SHOW_FILTER,
  parseTodayShowFilter,
  readTodayShowFilter,
  TODAY_SHOW_FILTER_STORAGE_KEY,
  writeTodayShowFilter,
} from "./today-show-filter";

describe("parseTodayShowFilter", () => {
  it("저장값이 없으면 지난 공연은 숨기고 대학로와 대극장은 켠 기본값을 쓴다", () => {
    expect(parseTodayShowFilter(null)).toEqual({
      showAll: false,
      showDaehakro: true,
      showLargeVenue: true,
    });
  });

  it("저장된 세 체크 상태를 그대로 복원한다", () => {
    const saved = { showAll: true, showDaehakro: false, showLargeVenue: false };

    expect(parseTodayShowFilter(JSON.stringify(saved))).toEqual(saved);
  });

  it("깨진 저장값은 기본값으로 되돌린다", () => {
    expect(parseTodayShowFilter("{")).toEqual(DEFAULT_TODAY_SHOW_FILTER);
    expect(parseTodayShowFilter("null")).toEqual(DEFAULT_TODAY_SHOW_FILTER);
    expect(parseTodayShowFilter("1")).toEqual(DEFAULT_TODAY_SHOW_FILTER);
  });

  it("boolean이 아닌 항목만 기본값으로 채운다", () => {
    expect(
      parseTodayShowFilter(
        JSON.stringify({ showDaehakro: false, showLargeVenue: "no" }),
      ),
    ).toEqual({ showAll: false, showDaehakro: false, showLargeVenue: true });
  });
});

describe("readTodayShowFilter / writeTodayShowFilter", () => {
  it("쓴 값을 같은 키로 다시 읽는다", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    const filter = { showAll: true, showDaehakro: false, showLargeVenue: true };

    writeTodayShowFilter(() => storage, filter);

    expect(store.has(TODAY_SHOW_FILTER_STORAGE_KEY)).toBe(true);
    expect(readTodayShowFilter(() => storage)).toEqual(filter);
  });

  it("sessionStorage를 못 쓰는 환경이면 읽기는 기본값, 쓰기는 조용히 무시한다", () => {
    const denied = () => {
      throw new Error("SecurityError");
    };
    const throwingStorage = { getItem: vi.fn(denied), setItem: vi.fn(denied) };

    expect(readTodayShowFilter(denied)).toEqual(DEFAULT_TODAY_SHOW_FILTER);
    expect(readTodayShowFilter(() => throwingStorage)).toEqual(
      DEFAULT_TODAY_SHOW_FILTER,
    );
    expect(() =>
      writeTodayShowFilter(() => throwingStorage, DEFAULT_TODAY_SHOW_FILTER),
    ).not.toThrow();
    expect(() =>
      writeTodayShowFilter(denied, DEFAULT_TODAY_SHOW_FILTER),
    ).not.toThrow();
  });
});
