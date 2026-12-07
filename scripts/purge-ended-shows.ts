import { parseArgs } from "node:util";

import { config } from "dotenv";

config({ path: ".env.local" });

import { purgeEndedShowAssets } from "@/service/ended-show-cleanup";

const HELP = `끝난 공연의 캐스팅보드 원본과 포스터 썸네일을 지운다.

npm run purge-ended-shows -- [--dry-run] [--budget=초] [--sync=개수]

  --dry-run     지우지 않고 대상만 확인
  --budget=초   이 시간 안에 끝냄 (크론 마감 동작 확인용)
  --sync=개수   이번에 KOPIS에 기간을 물어볼 공연 수 (기본 40)`;

function parseOptions() {
  const { values, positionals } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      budget: { type: "string" },
      sync: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    allowPositionals: false,
  });

  const budgetSeconds = values.budget ? Number(values.budget) : null;
  const syncLimit = values.sync ? Number(values.sync) : undefined;

  if (
    values.help ||
    (budgetSeconds !== null && !(budgetSeconds > 0)) ||
    (syncLimit !== undefined && !(syncLimit >= 0)) ||
    positionals.length > 0
  ) {
    return null;
  }

  return { dryRun: values["dry-run"], budgetSeconds, syncLimit };
}

async function main() {
  let options;

  try {
    options = parseOptions();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
  }

  if (!options) {
    console.log(HELP);

    return;
  }

  const { dryRun, budgetSeconds, syncLimit } = options;
  const startedAt = Date.now();
  const deadline = budgetSeconds ? startedAt + budgetSeconds * 1000 : Infinity;

  const result = await purgeEndedShowAssets({
    deadline,
    syncLimit: syncLimit ?? undefined,
    dryRun,
  });
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log(
    `${dryRun ? "[미리보기] " : ""}완료(${seconds}초): ` +
      `대상 공연 ${result.candidateShows}건, 기간 확인 ${result.knownPeriods}건 ` +
      `(이번에 ${result.syncedPeriods}건), 종료 ${result.endedShows}건`,
  );
  console.log(
    `캐스팅보드 원본 ${result.purgedImages}개, 포스터 썸네일 ${result.purgedThumbnails}개, ` +
      `수명 지난 썸네일 ${result.expiredThumbnails}개`,
  );

  for (const { showId, images, thumbnails } of result.purgedShows) {
    console.log(`  ${showId}: 원본 ${images}개, 썸네일 ${thumbnails}개`);
  }

  if (result.deferredShows > 0) {
    console.log(
      `시간이 모자라 다음 실행으로 넘긴 공연 ${result.deferredShows}건`,
    );
  }

  if (result.unsyncedShows.length > 0) {
    console.log(
      `기간을 아직 모르는 공연 ${result.unsyncedShows.length}건: ${result.unsyncedShows
        .slice(0, 10)
        .join(", ")}`,
    );
  }

  for (const failure of result.failures) {
    console.error(`  실패: ${failure}`);
  }
}

// 남은 연결이 있어도 작업이 끝나면 바로 종료한다
main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
