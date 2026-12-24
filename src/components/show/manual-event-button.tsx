"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { submitManualEvent } from "@/app/(main)/show/[id]/actions";
import { BottomSheet, INPUT_SHEET_SNAP } from "@/components/bottom-sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useLoginRedirect } from "@/hook/useLoginRedirect";
import { ManualEventInput, validateManualEvent } from "@/lib/manual-event";
import { ExistingEvent } from "@/type/casting";

const EMPTY_EVENT: ManualEventInput = {
  title: "",
  description: "",
  periodStart: "",
  periodEnd: "",
};

export const ManualEventButton = ({
  showId,
  isLoggedIn,
}: {
  showId: string;
  isLoggedIn: boolean;
}) => {
  const router = useRouter();
  const loginRedirect = useLoginRedirect(`/show/${showId}/castings`);

  const [open, setOpen] = useState(false);
  const [event, setEvent] = useState<ManualEventInput>(EMPTY_EVENT);
  // 기간이 겹치는 기존 이벤트. 서버가 확인을 요청했을 때만 채워진다
  const [overlapping, setOverlapping] = useState<ExistingEvent[]>([]);
  const [replacesGroupId, setReplacesGroupId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const openSheet = () => {
    if (!isLoggedIn) {
      loginRedirect("로그인이 필요해요.");
      return;
    }

    setEvent(EMPTY_EVENT);
    setOverlapping([]);
    setReplacesGroupId(null);
    setError(null);
    setOpen(true);
  };

  // 기간을 바꾸면 겹치는 이벤트가 달라지므로 다시 확인받는다
  const updateEvent = (next: Partial<ManualEventInput>) => {
    setEvent((current) => ({ ...current, ...next }));

    if (next.periodStart !== undefined || next.periodEnd !== undefined) {
      setOverlapping([]);
      setReplacesGroupId(null);
    }
  };

  const handleSubmit = () => {
    setError(null);

    const validated = validateManualEvent(event);

    if (!validated.ok) {
      setError(validated.message);
      return;
    }

    startTransition(async () => {
      const result = await submitManualEvent(
        showId,
        event,
        overlapping.length > 0 ? replacesGroupId : undefined,
      );

      if (!result.ok) {
        if (loginRedirect(result.message)) return;

        if (result.overlapping) {
          setOverlapping(result.overlapping);
          setReplacesGroupId(null);
        }

        setError(result.message);
        return;
      }

      setOpen(false);
      toast.success("이벤트를 등록했어요.");
      router.refresh();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        className="border-border text-text inline-flex w-fit rounded-lg border px-3 py-1 text-xs"
      >
        이벤트 직접 등록
      </button>

      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title="이벤트 직접 등록"
        {...INPUT_SHEET_SNAP}
      >
        <div className="flex flex-col gap-4">
          <p className="text-text-muted text-xs">
            이벤트 안내 이미지가 없어도 이벤트 이름과 기간을 직접 입력해서
            등록할 수 있어요. 기간 안의 회차에 이벤트가 표시돼요.
          </p>

          <label className="flex flex-col gap-1">
            <span className="text-text-muted text-xs font-bold">
              이벤트 이름
            </span>
            <Input
              value={event.title}
              onChange={({ target }) => updateEvent({ title: target.value })}
              placeholder="예: 스페셜 커튼콜"
              disabled={pending}
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-text-muted text-xs font-bold">기간</span>
            <div className="flex items-center gap-1">
              <Input
                type="date"
                value={event.periodStart}
                aria-label="시작일"
                onChange={({ target }) =>
                  updateEvent({ periodStart: target.value })
                }
                disabled={pending}
              />
              <span className="text-text-muted text-xs">~</span>
              <Input
                type="date"
                value={event.periodEnd}
                aria-label="종료일"
                onChange={({ target }) =>
                  updateEvent({ periodEnd: target.value })
                }
                disabled={pending}
              />
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-text-muted text-xs font-bold">
              설명 (선택)
            </span>
            <Textarea
              value={event.description}
              rows={3}
              onChange={({ target }) =>
                updateEvent({ description: target.value })
              }
              disabled={pending}
            />
          </label>

          {overlapping.length > 0 && (
            <label className="flex flex-col gap-1">
              <span className="text-text-muted text-xs">
                이미 등록된 이벤트와의 관계
              </span>
              <select
                value={replacesGroupId ?? ""}
                disabled={pending}
                className="border-input text-text rounded-control h-10 border bg-transparent px-2 text-base disabled:opacity-50 md:text-sm"
                onChange={({ target }) =>
                  setReplacesGroupId(target.value ? Number(target.value) : null)
                }
              >
                <option value="">따로 있는 이벤트예요</option>
                {overlapping.map((existing) => (
                  <option key={existing.id} value={existing.groupId}>
                    {existing.title} ({existing.periodStart} ~{" "}
                    {existing.periodEnd})와 같은 이벤트예요
                  </option>
                ))}
              </select>
            </label>
          )}

          {error && <p className="text-destructive text-xs">{error}</p>}

          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={pending}
              className="border-border text-text hover:bg-point dark:hover:bg-point/15 inline-flex rounded-4xl border px-3 py-1 text-xs transition-colors disabled:opacity-60"
            >
              {pending ? "등록하는 중…" : "등록하기"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={pending}
              className="text-text-muted inline-flex rounded-4xl px-3 py-1 text-xs underline underline-offset-2 disabled:opacity-60"
            >
              취소
            </button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
};
