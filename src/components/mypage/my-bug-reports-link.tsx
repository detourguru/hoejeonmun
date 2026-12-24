import { ChevronRight, MessageSquareWarning } from "lucide-react";
import Link from "next/link";

export const MY_BUG_REPORTS_PATH = "/mypage/bug-reports";

export const MyBugReportsLink = () => (
  <Link
    href={MY_BUG_REPORTS_PATH}
    className="hover:bg-sub flex items-center gap-3 p-3 transition-colors"
  >
    <span className="bg-text-muted/10 flex size-9 shrink-0 items-center justify-center rounded-full">
      <MessageSquareWarning className="text-text-muted size-4" />
    </span>
    <span className="flex flex-1 flex-col">
      <span className="text-text text-sm font-bold">내 문의 내역</span>
      <span className="text-text-muted text-[11px]">
        보낸 문의와 처리 여부를 확인할 수 있어요
      </span>
    </span>
    <ChevronRight className="text-text-muted size-4 shrink-0" />
  </Link>
);
