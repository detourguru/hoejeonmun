import { redirect } from "next/navigation";

import { BackButton } from "@/components/back-button";
import { BugReportList } from "@/components/mypage/bug-report-list";
import { createClient } from "@/lib/supabase/server";
import { getMyBugReports } from "@/service/mypage";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "내 문의 내역 | 회전문",
  robots: { index: false, follow: false },
};

// 비로그인 접근은 proxy에서 /login으로 보낸다
export default async function Page() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  const userId = data?.claims?.sub;

  if (!userId) redirect("/login?next=/mypage/bug-reports");

  const reports = await getMyBugReports(userId);

  return (
    <div className="flex flex-col gap-4">
      <BackButton fallback="/mypage" />
      <h1 className="text-text text-xl font-bold">내 문의 내역</h1>

      <BugReportList reports={reports} />
    </div>
  );
}
