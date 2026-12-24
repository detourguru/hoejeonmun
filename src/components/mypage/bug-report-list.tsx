import { MessageSquareWarning } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import type { MyBugReport } from "@/lib/my-bug-report";
import { cn } from "@/lib/utils";

export const BugReportList = ({ reports }: { reports: MyBugReport[] }) => {
  if (reports.length === 0) {
    return (
      <EmptyState
        icon={MessageSquareWarning}
        title="아직 보낸 문의가 없어요"
        description="화면 오른쪽 아래 문의 버튼으로 궁금한 점이나 버그를 알려 주세요."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {reports.map((report) => (
        <li
          key={report.id}
          className="border-border bg-surface flex flex-col gap-2 rounded-xl border p-3 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-muted text-[11px]">
              {report.createdAt}
            </span>
            <span
              className={cn(
                "shrink-0 rounded-4xl px-2 py-0.5 text-[11px] font-bold",
                report.resolved
                  ? "bg-primary/10 text-primary"
                  : "bg-text-muted/10 text-text-muted",
              )}
            >
              {report.resolved ? "처리 완료" : "확인 중"}
            </span>
          </div>

          <p className="text-text text-sm break-words whitespace-pre-wrap">
            {report.message}
          </p>

          {report.issueNumber != null &&
            (report.issueUrl ? (
              <a
                href={report.issueUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary w-fit text-xs underline underline-offset-2"
              >
                GitHub 이슈 #{report.issueNumber}
              </a>
            ) : (
              <span className="text-text-muted text-xs">
                GitHub 이슈 #{report.issueNumber}
              </span>
            ))}
        </li>
      ))}
    </ul>
  );
};
