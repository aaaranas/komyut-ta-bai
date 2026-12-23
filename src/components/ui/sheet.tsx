"use client";

import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * A modal that slides up on phones and centers on wider screens. Built on
 * <dialog>, so focus stays inside and Escape closes it when `onClose` is given.
 */
export function Sheet({
  title,
  children,
  onClose,
  className,
}: {
  title: string;
  children: React.ReactNode;
  /** Omit when the person has to choose one of the buttons. */
  onClose?: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      // Start at the title, so a link isn't focused and the message is read first.
      dialog.querySelector("h2")?.focus();
    }
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      className={cn(
        "m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-background p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-foreground shadow-xl backdrop:bg-black/50",
        "sm:m-auto sm:max-w-md sm:rounded-2xl sm:p-6",
        className
      )}
    >
      <h2 id={id} tabIndex={-1} className="outline-none text-lg font-extrabold leading-tight">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
