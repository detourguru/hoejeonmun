"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { getAppScrollContainer } from "@/lib/scroll";
import {
  DEFAULT_TODAY_SHOW_FILTER,
  readTodayShowFilter,
  type TodayShowFilter,
  writeTodayShowFilter,
} from "@/lib/today-show-filter";
import type { TodayShowSlot } from "@/service/casting";
import { LARGE_VENUE_SEAT_THRESHOLD } from "@/type/show";

const SCROLL_STORAGE_KEY = "todayShowListScrollY";

const ABOVE_THE_FOLD_POSTERS = 4;

function isDaehakro(slot: TodayShowSlot) {
  return slot.daehakro === "Y";
}

function isLargeVenue(slot: TodayShowSlot) {
  return slot.seatScale != null && slot.seatScale >= LARGE_VENUE_SEAT_THRESHOLD;
}

function groupByTime(slots: TodayShowSlot[]) {
  const grouped = new Map<string, TodayShowSlot[]>();

  for (const slot of slots) {
    grouped.set(slot.time, [...(grouped.get(slot.time) ?? []), slot]);
  }

  return grouped;
}

export function TodayShowList({
  slots,
  now,
  today,
  month,
}: {
  slots: TodayShowSlot[];
  // HH:mm, 이 시각 이전 회차는 기본적으로 숨긴다
  now: string;
  today: string;
  month: string;
}) {
  // 서버와 첫 렌더는 기본값으로 맞추고(null), 저장된 체크 상태는 마운트 후에 복원한다
  const [restoredFilter, setFilter] = useState<TodayShowFilter | null>(null);
  const filterRestored = restoredFilter !== null;
  const filter = restoredFilter ?? DEFAULT_TODAY_SHOW_FILTER;
  const restoredScrollRef = useRef(false);
  const { showAll, showDaehakro, showLargeVenue } = filter;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFilter(readTodayShowFilter(() => sessionStorage));
  }, []);

  const updateFilter = (next: Partial<TodayShowFilter>) => {
    const updated = { ...filter, ...next };

    setFilter(updated);
    writeTodayShowFilter(() => sessionStorage, updated);
  };

  useEffect(() => {
    // 체크 상태가 반영된 목록 높이에서 스크롤을 복원해야 한다
    if (!filterRestored || restoredScrollRef.current) return;

    restoredScrollRef.current = true;

    let saved: string | null = null;

    try {
      saved = sessionStorage.getItem(SCROLL_STORAGE_KEY);
      if (saved) sessionStorage.removeItem(SCROLL_STORAGE_KEY);
    } catch {
      // 사생활 보호 모드 등 sessionStorage를 못 쓰는 환경에서는 그냥 무시
    }

    if (!saved) return;

    // 목록이 실제로 그려진 다음 높이가 반영된 상태에서 복원해야 한다
    requestAnimationFrame(() =>
      getAppScrollContainer()?.scrollTo(0, Number(saved)),
    );
  }, [filterRestored]);

  const saveScrollPosition = () => {
    try {
      sessionStorage.setItem(
        SCROLL_STORAGE_KEY,
        String(getAppScrollContainer()?.scrollTop ?? 0),
      );
    } catch {
      // 사생활 보호 모드 등 sessionStorage를 못 쓰는 환경에서는 그냥 무시
    }
  };

  const noVenueFilter = !showDaehakro && !showLargeVenue;

  const visibleSlots = slots
    .filter((slot) => showAll || slot.time >= now)
    .filter(
      (slot) =>
        noVenueFilter ||
        // 정보를 못 받아 분류할 수 없는 공연은 필터로 숨기지 않는다
        slot.lookupFailed ||
        (showDaehakro && isDaehakro(slot)) ||
        (showLargeVenue && isLargeVenue(slot)),
    );
  const groupedByTime = groupByTime(visibleSlots);
  const preloadSlotIds = new Set(
    [...groupedByTime.values()]
      .flat()
      .slice(0, ABOVE_THE_FOLD_POSTERS)
      .map(({ id }) => id),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label className="text-text-muted flex w-fit items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={showAll}
            onChange={({ target }) => updateFilter({ showAll: target.checked })}
          />
          지난 공연도 모두 보기
        </label>

        <div className="flex items-center gap-3">
          <label className="text-text-muted flex w-fit items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={showDaehakro}
              onChange={({ target }) =>
                updateFilter({ showDaehakro: target.checked })
              }
            />
            대학로
          </label>

          <label className="text-text-muted flex w-fit items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={showLargeVenue}
              onChange={({ target }) =>
                updateFilter({ showLargeVenue: target.checked })
              }
            />
            대극장
          </label>
        </div>
      </div>

      {visibleSlots.length === 0 ? (
        <p className="text-text-muted py-8 text-center text-sm">
          오늘 남은 공연이 없어요
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {[...groupedByTime.entries()].map(([time, shows]) => (
            <div key={time} className="flex flex-col gap-2">
              <h3 className="text-primary text-sm font-bold">{time}</h3>

              <div className="flex flex-col gap-2">
                {shows.map((slot) => (
                  <Link
                    key={slot.id}
                    href={`/show/${slot.showId}/castings?month=${month}&date=${today}`}
                    onClick={saveScrollPosition}
                    className="border-border bg-surface hover:border-primary/40 flex items-stretch gap-3 overflow-hidden rounded-xl border transition-colors"
                  >
                    <div className="bg-point/40 w-14 shrink-0">
                      {slot.poster && (
                        <Image
                          src={slot.poster}
                          alt={slot.showName}
                          width={56}
                          height={80}
                          sizes="56px"
                          preload={preloadSlotIds.has(slot.id)}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>

                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 py-3 pr-3">
                      <span className="text-text min-w-0 truncate font-medium">
                        {slot.showName}
                      </span>

                      {slot.events.length > 0 && (
                        <span className="text-text-muted max-w-[45%] shrink-0 truncate text-xs">
                          {slot.events[0].title}
                          {slot.events.length > 1
                            ? ` 외 ${slot.events.length - 1}건`
                            : ""}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
