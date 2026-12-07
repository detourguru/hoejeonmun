"use client";

import Image from "next/image";
import { useState } from "react";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const OriginalImages = ({
  images,
  purgedCount = 0,
  emphasize = false,
}: {
  images: string[];
  // 공연이 끝나 지운 원본 수. 남은 이미지가 없어도 지웠다는 사실은 보여 준다
  purgedCount?: number;
  emphasize?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [zoomed, setZoomed] = useState<string | null>(null);

  if (images.length === 0 && purgedCount === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      {images.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            "w-fit text-[10px] underline underline-offset-2",
            emphasize ? "text-destructive font-bold" : "text-text-muted",
          )}
        >
          {open ? "원본 접기" : "원본 보기"}
        </button>
      )}

      {open && images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((url, index) => (
            <button
              key={url}
              type="button"
              onClick={() => setZoomed(url)}
              className="border-border overflow-hidden rounded border"
            >
              <Image
                src={url}
                alt={`원본 캐스팅보드 ${index + 1}`}
                width={80}
                height={80}
                className="h-20 w-20 object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {purgedCount > 0 && (
        <p className="text-text-muted text-[10px]">
          공연이 끝나서 원본 이미지 {purgedCount}장을 삭제했어요
        </p>
      )}

      <Dialog
        open={zoomed !== null}
        onOpenChange={(next) => !next && setZoomed(null)}
      >
        <DialogContent className="bg-surface max-w-[calc(100%-2rem)] p-2 sm:max-w-2xl">
          {zoomed && (
            <Image
              src={zoomed}
              alt="원본 캐스팅보드 확대"
              width={1200}
              height={1600}
              className="h-auto max-h-[80vh] w-full object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
