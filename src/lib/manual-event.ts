// 이벤트 직접 등록 폼 입력. 확인 창의 "이벤트 직접 추가"와 같은 항목만 받는다
export type ManualEventInput = {
  title: string;
  description: string;
  periodStart: string;
  periodEnd: string;
};

export type ManualEventValue = {
  title: string;
  description: string | null;
  periodStart: string;
  periodEnd: string;
};

export type ManualEventValidation =
  { ok: true; value: ManualEventValue } | { ok: false; message: string };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const MANUAL_EVENT_REQUIRED_MESSAGE =
  "이벤트 이름과 시작일, 종료일을 입력해 주세요.";

// 폼과 서버 액션이 같은 규칙으로 검사하도록 한 곳에 둔다
export function validateManualEvent({
  title,
  description,
  periodStart,
  periodEnd,
}: ManualEventInput): ManualEventValidation {
  const trimmedTitle = title.trim();

  if (!trimmedTitle || !periodStart || !periodEnd) {
    return { ok: false, message: MANUAL_EVENT_REQUIRED_MESSAGE };
  }

  if (!ISO_DATE.test(periodStart) || !ISO_DATE.test(periodEnd)) {
    return { ok: false, message: "기간을 확인해 주세요." };
  }

  if (periodStart > periodEnd) {
    return { ok: false, message: "시작일이 종료일보다 늦어요." };
  }

  return {
    ok: true,
    value: {
      title: trimmedTitle,
      description: description.trim() || null,
      periodStart,
      periodEnd,
    },
  };
}
