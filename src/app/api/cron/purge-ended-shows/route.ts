import { isCronAuthorized } from "@/lib/cron";
import { purgeEndedShowAssets } from "@/service/ended-show-cleanup";

export const maxDuration = 60;

const BUDGET_MS = 45_000;

// 끝난 공연의 캐스팅보드 원본과 포스터 썸네일을 지운다
export async function GET(request: Request) {
  if (!isCronAuthorized(request)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const startedAt = Date.now();
  const deadline = startedAt + BUDGET_MS;

  try {
    const result = await purgeEndedShowAssets({ deadline });

    if (result.failures.length > 0) {
      console.error("종료 공연 정리 실패", result.failures);
    }

    return Response.json({ ...result, elapsedMs: Date.now() - startedAt });
  } catch (error) {
    console.error("종료 공연 정리 중단", error);

    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
