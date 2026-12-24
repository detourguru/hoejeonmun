import { describe, expect, it } from "vitest";

import {
  formatBugReportCreatedAt,
  toGithubIssueUrl,
  toMyBugReports,
} from "./my-bug-report";

describe("toGithubIssueUrl", () => {
  it("저장소와 이슈 번호가 있으면 이슈 링크를 만든다", () => {
    expect(toGithubIssueUrl("owner/repo", 181)).toBe(
      "https://github.com/owner/repo/issues/181",
    );
  });

  it("이슈가 연결되지 않았으면 링크가 없다", () => {
    expect(toGithubIssueUrl("owner/repo", null)).toBeNull();
  });

  it("저장소 설정이 없거나 owner/repo 형태가 아니면 링크를 만들지 않는다", () => {
    expect(toGithubIssueUrl(undefined, 1)).toBeNull();
    expect(toGithubIssueUrl("", 1)).toBeNull();
    expect(toGithubIssueUrl("repo", 1)).toBeNull();
    expect(toGithubIssueUrl("evil.com/a/b", 1)).toBeNull();
  });

  it("이상한 이슈 번호는 링크로 만들지 않는다", () => {
    expect(toGithubIssueUrl("owner/repo", 0)).toBeNull();
    expect(toGithubIssueUrl("owner/repo", 1.5)).toBeNull();
  });
});

describe("formatBugReportCreatedAt", () => {
  it("서울 기준 날짜와 시각으로 보여 준다", () => {
    // UTC 15:30은 서울 다음 날 00:30
    expect(formatBugReportCreatedAt("2026-12-23T15:30:00+00:00")).toBe(
      "2026-12-24 00:30",
    );
  });

  it("날짜로 읽을 수 없는 값은 앞 10자리만 보여 준다", () => {
    expect(formatBugReportCreatedAt("2026-12-24 깨진 값")).toBe("2026-12-24");
  });
});

describe("toMyBugReports", () => {
  it("최근 문의부터 내용, 작성일, 처리 여부, 이슈 링크를 만든다", () => {
    const reports = toMyBugReports(
      [
        {
          id: 1,
          message: "예전 문의",
          created_at: "2026-12-01T01:00:00Z",
          resolved_at: "2026-12-02T01:00:00Z",
          github_issue_number: 170,
        },
        {
          id: 2,
          message: "새 문의",
          created_at: "2026-12-23T01:00:00Z",
          resolved_at: null,
          github_issue_number: null,
        },
      ],
      "owner/repo",
    );

    expect(reports).toEqual([
      {
        id: 2,
        message: "새 문의",
        createdAt: "2026-12-23 10:00",
        resolved: false,
        issueNumber: null,
        issueUrl: null,
      },
      {
        id: 1,
        message: "예전 문의",
        createdAt: "2026-12-01 10:00",
        resolved: true,
        issueNumber: 170,
        issueUrl: "https://github.com/owner/repo/issues/170",
      },
    ]);
  });

  it("작성 시각이 같으면 나중에 들어온 문의를 먼저 보여 준다", () => {
    const row = {
      message: "",
      created_at: "2026-12-23T01:00:00Z",
      resolved_at: null,
      github_issue_number: null,
    };

    expect(
      toMyBugReports(
        [
          { ...row, id: 3 },
          { ...row, id: 5 },
        ],
        undefined,
      ).map(({ id }) => id),
    ).toEqual([5, 3]);
  });
});
