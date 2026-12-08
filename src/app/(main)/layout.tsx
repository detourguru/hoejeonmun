import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { BugReportButton } from "@/components/bug-report-button";
import { FooterNav } from "@/components/footer-nav";
import { SearchBar } from "@/components/search/search-bar";
import { ThemeToggle } from "@/components/theme-toggle";
import { APP_SCROLL_CONTAINER_ID } from "@/lib/scroll";

export default function MainLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div
      className="bg-sub dark:bg-bg mx-auto flex flex-col overflow-hidden sm:max-w-md"
      style={{ height: "var(--app-height, 100dvh)" }}
    >
      <div
        id={APP_SCROLL_CONTAINER_ID}
        className="flex flex-1 flex-col overflow-y-auto"
      >
        <header className="bg-point border-border flex w-full items-center gap-3 border-b p-4 dark:bg-[#14161d]">
          <h1 className="text-lg font-bold">
            <Link className="flex items-center gap-2" href="/show">
              <Image
                preload
                width={28}
                height={28}
                src="/logo.webp"
                className="size-7 dark:rounded-md dark:bg-[#f2f4f8] dark:p-[3px]"
                alt="회전문 로고"
              />
              <span className="font-wordmark text-primary dark:text-point">
                회전문
              </span>
            </Link>
          </h1>

          <Suspense fallback={<div className="h-10" />}>
            <SearchBar />
          </Suspense>
          <ThemeToggle />
        </header>

        <main className="flex w-full max-w-4xl flex-1 flex-col p-4">
          {children}
        </main>

        <p className="text-text-muted px-4 py-3 text-center text-[10px]">
          (재)예술경영지원센터 공연예술통합전산망(www.kopis.or.kr) 데이터를
          이용중인 서비스입니다.
        </p>
      </div>

      <Suspense fallback={null}>
        <BugReportButton />
      </Suspense>

      <footer className="w-full">
        <FooterNav />
      </footer>
    </div>
  );
}
