"use client";

import { domMax, LazyMotion, MotionConfig } from "motion/react";

/** Loads the motion features once, and follows the phone's reduced-motion setting. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={domMax} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
