// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TODAY_SHOW_FILTER_STORAGE_KEY } from "@/lib/today-show-filter";
import type { TodayShowSlot } from "@/service/casting";

import { TodayShowList } from "./today-show-list";

vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

const slot = (
  id: number,
  showName: string,
  extra: Partial<TodayShowSlot>,
): TodayShowSlot => ({
  id,
  showId: `show-${id}`,
  showName,
  poster: "",
  time: "19:30",
  events: [],
  lookupFailed: false,
  ...extra,
});

const slots = [
  slot(1, "대학로 공연", { daehakro: "Y", seatScale: 200 }),
  slot(2, "대극장 공연", { daehakro: "N", seatScale: 1500 }),
];

const renderList = () =>
  render(
    <TodayShowList
      slots={slots}
      now="10:00"
      today="2026-12-24"
      month="2026-12"
    />,
  );

const isChecked = (label: string) =>
  (screen.getByLabelText(label) as HTMLInputElement).checked;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("TodayShowList 체크 상태 유지", () => {
  it("체크를 해제하고 공연에 들어갔다 돌아오면 해제한 상태가 남아 있다", async () => {
    const user = userEvent.setup();
    const { unmount } = renderList();

    await user.click(screen.getByLabelText("대학로"));
    await user.click(screen.getByLabelText("지난 공연도 모두 보기"));
    unmount();

    renderList();

    expect(isChecked("대학로")).toBe(false);
    expect(isChecked("대극장")).toBe(true);
    expect(isChecked("지난 공연도 모두 보기")).toBe(true);
    expect(screen.queryByText("대학로 공연")).toBeNull();
    expect(screen.getByText("대극장 공연")).toBeTruthy();
  });

  it("서버 렌더는 저장값과 상관없이 기본값으로 그려 하이드레이션이 어긋나지 않는다", () => {
    sessionStorage.setItem(
      TODAY_SHOW_FILTER_STORAGE_KEY,
      JSON.stringify({
        showAll: true,
        showDaehakro: false,
        showLargeVenue: false,
      }),
    );

    const html = renderToString(
      <TodayShowList
        slots={slots}
        now="10:00"
        today="2026-12-24"
        month="2026-12"
      />,
    );
    const container = document.createElement("div");

    container.innerHTML = html;

    const checkbox = (label: string) =>
      [...container.querySelectorAll("label")]
        .find((element) => element.textContent?.includes(label))!
        .querySelector("input")!;

    expect(checkbox("대학로").checked).toBe(true);
    expect(checkbox("대극장").checked).toBe(true);
    expect(checkbox("지난 공연도 모두 보기").checked).toBe(false);
  });

  it("sessionStorage를 못 써도 기본값으로 그리고 체크를 바꿀 수 있다", async () => {
    const denied = () => {
      throw new Error("SecurityError");
    };
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    getItem.mockImplementation(denied);
    setItem.mockImplementation(denied);

    try {
      renderList();

      expect(isChecked("대학로")).toBe(true);

      await userEvent.setup().click(screen.getByLabelText("대학로"));

      expect(isChecked("대학로")).toBe(false);
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });
});
