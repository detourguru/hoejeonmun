import { isOpeningOrClosingEvent, isPreviewEvent } from "@/lib/event-slots";

type EventKind = "opening" | "preview" | "normal";

const getEventKind = (title: string): EventKind =>
  isOpeningOrClosingEvent(title)
    ? "opening"
    : isPreviewEvent(title)
      ? "preview"
      : "normal";

// 브랜드 토큰만 쓴다. 일반 이벤트는 point, 첫공/막공은 point를 진하게, 프리뷰는 primary로 구분한다
// 다크 모드에서는 point가 밝은 금색이라 바를 반투명으로 눌러야 그 위 작은 글씨가 읽힌다
const BAR_COLORS: Record<EventKind, string> = {
  opening: "bg-point dark:bg-point/30",
  preview: "bg-primary/25 dark:bg-primary/35",
  normal: "bg-point/50 dark:bg-point/15",
};

const CARD_COLORS: Record<EventKind, string> = {
  opening: "bg-point/35",
  preview: "bg-primary/10",
  normal: "bg-point/10",
};

export const getEventBarColor = (title: string) =>
  BAR_COLORS[getEventKind(title)];

export const getEventCardColor = (title: string) =>
  CARD_COLORS[getEventKind(title)];
