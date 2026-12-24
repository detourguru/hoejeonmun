// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { MyBugReport } from "@/lib/my-bug-report";

import { BugReportList } from "./bug-report-list";

afterEach(cleanup);

const report = (extra: Partial<MyBugReport>): MyBugReport => ({
  id: 1,
  message: "문의 내용",
  createdAt: "2026-12-24 10:00",
  resolved: false,
  issueNumber: null,
  issueUrl: null,
  ...extra,
});

describe("BugReportList", () => {
  it("보낸 문의가 없으면 문의 버튼을 안내한다", () => {
    render(<BugReportList reports={[]} />);

    expect(screen.getByText("아직 보낸 문의가 없어요")).toBeTruthy();
  });

  it("내용, 작성일, 처리 여부와 연결된 GitHub 이슈 링크를 보여 준다", () => {
    render(
      <BugReportList
        reports={[
          report({
            id: 2,
            message: "처리된 문의",
            resolved: true,
            issueNumber: 181,
            issueUrl: "https://github.com/owner/repo/issues/181",
          }),
          report({ id: 1, message: "확인 중인 문의" }),
        ]}
      />,
    );

    expect(screen.getByText("처리된 문의")).toBeTruthy();
    expect(screen.getByText("확인 중인 문의")).toBeTruthy();
    expect(screen.getAllByText("2026-12-24 10:00")).toHaveLength(2);
    expect(screen.getByText("처리 완료")).toBeTruthy();
    expect(screen.getByText("확인 중")).toBeTruthy();

    const link = screen.getByRole("link", { name: "GitHub 이슈 #181" });

    expect(link.getAttribute("href")).toBe(
      "https://github.com/owner/repo/issues/181",
    );
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("이슈 번호는 있는데 링크를 만들 수 없으면 번호만 보여 준다", () => {
    render(
      <BugReportList reports={[report({ issueNumber: 7, issueUrl: null })]} />,
    );

    expect(screen.getByText("GitHub 이슈 #7")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
