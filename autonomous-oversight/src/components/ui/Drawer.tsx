"use client";

import type { ReactNode } from "react";
import { Sheet } from "./Modal";

/** Right-hand slide-over (bottom sheet on mobile). Esc / backdrop / Close dismiss it; focus is trapped while open. */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} subtitle={subtitle} side="responsive" closeLabel="Close drawer">
      {children}
    </Sheet>
  );
}
