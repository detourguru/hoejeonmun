// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { OriginalImages } from "./original-images";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

afterEach(cleanup);

it("공연이 끝나 원본을 지웠으면 지웠다고 알려 준다", () => {
  render(<OriginalImages images={[]} purgedCount={2} />);

  expect(
    screen.getByText("공연이 끝나서 원본 이미지 2장을 삭제했어요"),
  ).toBeTruthy();
  expect(screen.queryByText("원본 보기")).toBeNull();
});

it("남은 원본과 지운 원본을 함께 보여 준다", async () => {
  const user = userEvent.setup();

  render(
    <OriginalImages images={["https://example.com/1.png"]} purgedCount={1} />,
  );

  await user.click(screen.getByText("원본 보기"));

  expect(screen.getByAltText("원본 캐스팅보드 1")).toBeTruthy();
  expect(
    screen.getByText("공연이 끝나서 원본 이미지 1장을 삭제했어요"),
  ).toBeTruthy();
});

it("지운 원본도 남은 원본도 없으면 아무것도 그리지 않는다", () => {
  const { container } = render(<OriginalImages images={[]} />);

  expect(container.innerHTML).toBe("");
});
