"use client";

import { useEffect, useId, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type SyntheticEvent } from "react";
import { X } from "lucide-react";
import { cn } from "./cn";

/**
 * Native <dialog> + showModal(): the browser traps focus (the rest of the page is inert),
 * closes on Escape, and restores focus on close. No dependency needed.
 */
function useModalDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return ref;
}

/**
 * React propagates a nested dialog's "close" event through its parents' onClose handlers,
 * so only act when the event belongs to this dialog (e.g. Esc in Raw JSON must not close the sheet behind it).
 */
function ownClose(onClose: () => void) {
  return (e: SyntheticEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) onClose();
  };
}

/** Close when the press starts and ends on the backdrop (not on a text-selection drag out of the panel). */
function useBackdropClose(onClose: () => void) {
  const downOnBackdrop = useRef(false);
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLDialogElement>) => {
      downOnBackdrop.current = e.target === e.currentTarget;
    },
    onClick: (e: ReactMouseEvent<HTMLDialogElement>) => {
      if (downOnBackdrop.current && e.target === e.currentTarget) onClose();
      downOnBackdrop.current = false;
    },
  };
}

function CloseButton({ onClose, label }: { onClose: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={label}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-line-strong bg-panel-2 px-3 text-[13px] font-semibold text-ink hover:bg-panel-3"
    >
      <X aria-hidden className="size-4" />
      Close
    </button>
  );
}

function ModalHeader({
  titleId,
  title,
  subtitle,
  eyebrow,
  onClose,
  closeLabel,
}: {
  titleId: string;
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  onClose: () => void;
  closeLabel: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
      <div className="min-w-0 pt-1">
        {eyebrow ? <div className="mb-1 text-eyebrow uppercase text-ink-3">{eyebrow}</div> : null}
        <h2 id={titleId} className="text-h2 text-ink">
          {title}
        </h2>
        {subtitle ? <div className="mt-1 text-[13px] text-ink-3">{subtitle}</div> : null}
      </div>
      <CloseButton onClose={onClose} label={closeLabel} />
    </div>
  );
}

const SHEET_SIDE = {
  right:
    "inset-y-0 right-0 left-auto h-dvh max-h-none w-full max-w-[40rem] border-l animate-drawer",
  bottom:
    "inset-x-0 bottom-0 top-auto h-[calc(100dvh-0.75rem)] max-h-none w-full max-w-none rounded-t-[12px] border-t animate-sheet-up",
  /** Full-height bottom sheet on mobile, right-hand panel from lg. */
  responsive:
    "inset-x-0 bottom-0 top-auto h-[calc(100dvh-0.75rem)] max-h-none w-full max-w-none rounded-t-[12px] border-t animate-sheet-up " +
    "lg:inset-x-auto lg:inset-y-0 lg:right-0 lg:left-auto lg:h-dvh lg:max-w-[40rem] lg:rounded-none lg:border-t-0 lg:border-l lg:animate-drawer",
  left: "inset-y-0 left-0 right-auto h-dvh max-h-none w-[min(20rem,calc(100%-3rem))] max-w-none border-r animate-fade",
} as const;

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  side = "right",
  closeLabel = "Close panel",
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  side?: keyof typeof SHEET_SIDE;
  closeLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useModalDialog(open);
  const titleId = useId();
  const backdrop = useBackdropClose(onClose);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={ownClose(onClose)}
      {...backdrop}
      className={cn("fixed m-0 border-line-strong bg-panel p-0 text-ink shadow-[0_24px_80px_rgb(0_0_0/0.6)] backdrop:animate-fade", SHEET_SIDE[side])}
    >
      {open ? (
        <div className="flex h-full flex-col">
          <ModalHeader titleId={titleId} title={title} subtitle={subtitle} eyebrow={eyebrow} onClose={onClose} closeLabel={closeLabel} />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">{children}</div>
          {footer ? <div className="border-t border-line px-4 py-3 sm:px-6">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  closeLabel = "Close dialog",
  children,
  widthClass = "max-w-[48rem]",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  closeLabel?: string;
  children: ReactNode;
  widthClass?: string;
}) {
  const ref = useModalDialog(open);
  const titleId = useId();
  const backdrop = useBackdropClose(onClose);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={ownClose(onClose)}
      {...backdrop}
      className={cn(
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-[12px] border border-line-strong bg-panel p-0 text-ink shadow-[0_24px_80px_rgb(0_0_0/0.6)] animate-fade",
        widthClass,
      )}
    >
      {open ? (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <ModalHeader titleId={titleId} title={title} subtitle={subtitle} eyebrow={eyebrow} onClose={onClose} closeLabel={closeLabel} />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
