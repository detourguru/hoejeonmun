import { addDays, toInputDate } from "@/lib/date";

// 커스텀 도메인 연결 전까지는 Vercel 프로덕션 도메인을 그대로 사용한다.
// 도메인을 연결하면 VERCEL_PROJECT_PRODUCTION_URL 값이 그 도메인으로 바뀌므로 코드 변경 없이 반영된다.
const PRODUCTION_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const SITE_NAME = "회전문";
export const SITE_URL = PRODUCTION_URL
  ? `https://${PRODUCTION_URL}`
  : "http://localhost:3000";
export const SITE_DESCRIPTION =
  "놓치기 아까운 공연 이벤트부터 회차 관리까지 회전문에서 한번에";

export const GA_MEASUREMENT_ID = "G-4LSMECET6C";

export const CURRENT_UPDATE_ID = "2026-12-24";
export const UPDATE_NOTICE_MESSAGE = `🎉 [업데이트 안내 (12/24)]
- 오늘 공연 필터 유지: 대학로, 대극장, 지난 공연 체크를 바꾼 뒤 공연에 들어갔다 나와도 그대로 남아요
- 창 내려 두기: 문의 창과 제보 확인 창도 손잡이를 끌어 내려 뒤 화면을 보고 다시 올려 이어서 입력할 수 있어요
- 내 문의 내역: 마이페이지와 문의 창에서 내가 보낸 문의와 처리 여부를 볼 수 있어요
- 이벤트 직접 등록: 이벤트 안내 이미지가 없어도 캐스팅 화면에서 이벤트 이름과 기간을 직접 입력해 등록할 수 있어요`;

const UPDATE_NOTICE_DAYS = 3;

export function isUpdateNoticeActive(updateId: string, today: string): boolean {
  const expiresOn = toInputDate(
    addDays(new Date(`${updateId}T00:00:00Z`), UPDATE_NOTICE_DAYS),
  );

  return today < expiresOn;
}
