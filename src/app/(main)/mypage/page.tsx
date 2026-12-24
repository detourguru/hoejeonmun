import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { InstallGuideButton } from "@/components/install-guide-button";
import { DonateButton } from "@/components/mypage/donate-button";
import {
  FavoriteActorsPreview,
  FavoriteActorsPreviewLoading,
} from "@/components/mypage/favorite-actors-preview";
import { MyBugReportsLink } from "@/components/mypage/my-bug-reports-link";
import {
  MyUploadsSection,
  MyUploadsSectionLoading,
} from "@/components/mypage/my-uploads-section";
import { ProfileHero } from "@/components/mypage/profile-hero";
import { SignOutButton } from "@/components/mypage/sign-out-button";
import { createClient } from "@/lib/supabase/server";
import { getIsAdmin } from "@/service/admin";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "마이페이지",
  robots: { index: false, follow: false },
};

type KakaoUserMetadata = {
  name?: string;
  full_name?: string;
  preferred_username?: string;
};

// 비로그인 접근은 proxy에서 /login으로 보낸다
export default async function Page() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  const userId = data?.claims?.sub;

  if (!userId) redirect("/login?next=/mypage");

  const metadata = data?.claims?.user_metadata as KakaoUserMetadata | undefined;
  const displayName =
    metadata?.name ??
    metadata?.full_name ??
    metadata?.preferred_username ??
    null;

  return (
    <div className="flex flex-col gap-6 pb-4">
      <h1 className="sr-only">마이페이지</h1>

      <ProfileHero userId={userId} displayName={displayName} />
      {(await getIsAdmin(supabase)) && (
        <Link href="/mypage/moderation" className="text-sm underline">
          업로드 운영 이력·차단 관리
        </Link>
      )}

      <Suspense fallback={<FavoriteActorsPreviewLoading />}>
        <FavoriteActorsPreview />
      </Suspense>

      <Suspense fallback={<MyUploadsSectionLoading />}>
        <MyUploadsSection userId={userId} />
      </Suspense>

      <div className="border-border bg-surface divide-border divide-y overflow-hidden rounded-xl border">
        <MyBugReportsLink />
        <DonateButton />
        <InstallGuideButton />
        <SignOutButton />
      </div>
    </div>
  );
}
