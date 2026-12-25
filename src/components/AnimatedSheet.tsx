import {useEffect, useRef, useState, type ReactNode} from 'react';

const SHEET_EXIT_MS = 240;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface SheetAnimationState {
  isClosing: boolean;
  backdropClass: string;
  panelClass: string;
}

export function useAnimatedSheetPresence(open: boolean, durationMs = SHEET_EXIT_MS) {
  const [mounted, setMounted] = useState(open);
  const [isClosing, setIsClosing] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (open) {
      setMounted(true);
      setIsClosing(false);
      return;
    }

    if (!mounted) return;

    if (prefersReducedMotion()) {
      setIsClosing(false);
      setMounted(false);
      return;
    }

    setIsClosing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setIsClosing(false);
      setMounted(false);
    }, durationMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open, durationMs, mounted]);

  return {
    mounted: open || mounted,
    isClosing: !open && isClosing,
    backdropClass: !open && isClosing ? 'animate-sheet-backdrop-exit' : 'animate-sheet-backdrop',
    panelClass: !open && isClosing ? 'animate-sheet-panel-exit' : 'animate-sheet-panel',
  };
}

export function AnimatedSheet({
  open,
  durationMs = SHEET_EXIT_MS,
  children,
}: {
  open: boolean;
  durationMs?: number;
  children: (anim: SheetAnimationState) => ReactNode;
}) {
  const {mounted, isClosing, backdropClass, panelClass} = useAnimatedSheetPresence(
    open,
    durationMs,
  );
  if (!mounted) return null;
  return <>{children({isClosing, backdropClass, panelClass})}</>;
}

export function AnimatedDataSheet<T>({
  data,
  durationMs = SHEET_EXIT_MS,
  children,
}: {
  data: T | null | undefined;
  durationMs?: number;
  children: (activeData: T, anim: SheetAnimationState) => ReactNode;
}) {
  const isOpen = data !== null && data !== undefined && data !== false;
  const lastDataRef = useRef<T | null>(null);
  if (isOpen) {
    lastDataRef.current = data as T;
  }
  const {mounted, isClosing, backdropClass, panelClass} = useAnimatedSheetPresence(
    isOpen,
    durationMs,
  );
  const effectiveData = isOpen ? (data as T) : lastDataRef.current;
  if (!mounted || effectiveData === null || effectiveData === undefined) return null;
  return <>{children(effectiveData, {isClosing, backdropClass, panelClass})}</>;
}
