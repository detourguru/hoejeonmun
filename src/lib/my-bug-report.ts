// 마이페이지 "내 문의 내역"에 보여 줄 문의 한 건
export type MyBugReport = {
  id: number;
  message: string;
  // 서울 기준 YYYY-MM-DD HH:mm
  createdAt: string;
  resolved: boolean;
  // 연결된 GitHub 이슈가 있을 때만 값이 있다
  issueNumber: number | null;
  issueUrl: string | null;
};

export type MyBugReportRow = {
  id: number;
  message: string;
  created_at: string;
  resolved_at: string | null;
  github_issue_number: number | null;
};

export const MY_BUG_REPORT_COLUMNS =
  "id, message, created_at, resolved_at, github_issue_number";

// owner/repo 형태일 때만 링크를 만든다. 환경 변수가 없거나 이상하면 링크 없이 번호만 보여 준다
const GITHUB_REPOSITORY = /^[\w.-]+\/[\w.-]+$/;

export function toGithubIssueUrl(
  repository: string | undefined,
  issueNumber: number | null,
): string | null {
  if (issueNumber == null || !Number.isInteger(issueNumber) || issueNumber < 1)
    return null;

  if (!repository || !GITHUB_REPOSITORY.test(repository)) return null;

  return `https://github.com/${repository}/issues/${issueNumber}`;
}

const createdAtFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatBugReportCreatedAt(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value.slice(0, 10);

  const parts = Object.fromEntries(
    createdAtFormatter
      .formatToParts(date)
      .map(({ type, value: part }) => [type, part]),
  );

  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export function toMyBugReports(
  rows: MyBugReportRow[],
  repository: string | undefined,
): MyBugReport[] {
  return [...rows]
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime() ||
        b.id - a.id,
    )
    .map((row) => ({
      id: row.id,
      message: row.message,
      createdAt: formatBugReportCreatedAt(row.created_at),
      resolved: row.resolved_at != null,
      issueNumber: row.github_issue_number,
      issueUrl: toGithubIssueUrl(repository, row.github_issue_number),
    }));
}
