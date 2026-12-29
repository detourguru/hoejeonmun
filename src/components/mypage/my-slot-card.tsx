import Link from "next/link";

import { MySlotButton } from "@/components/casting/my-slot-button";
import { getWeekday } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { MySlot } from "@/service/mypage";

export const MySlotCard = ({
  slot,
  showDate = false,
  readOnly = false,
}: {
  slot: MySlot;
  showDate?: boolean;
  readOnly?: boolean;
}) => (
  <li
    className={cn(
      "border-border relative flex flex-col gap-2 rounded-lg border p-3",
      slot.cancelled ? "bg-sub border-dashed" : "bg-surface",
    )}
  >
    <Link
      href={`/show/${slot.showId}/castings`}
      className="absolute inset-0"
      aria-label={`${slot.cancelled ? "취소된 회차 " : ""}${slot.showName} ${slot.time}`}
    />

    <div className="flex items-start justify-between gap-2">
      <div>
        {slot.cancelled && (
          <span className="border-border text-text-muted mb-1 inline-block rounded border px-1 text-[10px] font-bold">
            취소된 회차
          </span>
        )}

        <p
          className={cn(
            "text-xs font-bold",
            slot.cancelled ? "text-text-muted" : "text-text",
          )}
        >
          {showDate && (
            <span className="text-text-muted">
              {slot.date.slice(5).replace("-", ".")}({getWeekday(slot.date)}
              ){" "}
            </span>
          )}
          {slot.time}
        </p>

        <p
          className={cn(
            "text-sm",
            slot.cancelled ? "text-text-muted line-through" : "text-text",
          )}
        >
          {slot.showName}
        </p>
      </div>

      {!readOnly && (
        <div className="relative z-10">
          <MySlotButton slotId={slot.id} bookmarked />
        </div>
      )}
    </div>

    <dl className="flex flex-col gap-0.5">
      {slot.casting.map(({ role, actor, actorId }) => (
        <div key={`${role}-${actor}`} className="flex gap-2 text-xs">
          <dt className="text-text-muted w-16 shrink-0">{role}</dt>
          <dd className="text-text">
            {actorId === null ? (
              actor
            ) : (
              <Link
                href={`/actor/${actorId}`}
                className="relative z-10 underline underline-offset-2"
              >
                {actor}
              </Link>
            )}
          </dd>
        </div>
      ))}
    </dl>
  </li>
);
