'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

/** How far a pull must travel, after resistance, before letting go refreshes. */
export const PULL_THRESHOLD = 70;
const MAX_PULL = 110;
/** The finger travels twice as far as the indicator, which is what makes a pull feel deliberate. */
const RESISTANCE = 0.5;

export interface PullState {
  distance: number;
  isRefreshing: boolean;
}

/**
 * Pull down from the top of the page to reload it, on touch screens.
 *
 * The browser's own gesture never fires here. The app shell locks the page and scrolls an inner
 * pane, so the sidebar stays put — and a phone only offers pull-to-refresh when the page itself is
 * scrolled. An installed app on an iPhone has no such gesture at all. This puts it back on the pane
 * that actually scrolls.
 *
 * Takes the element rather than a ref so it attaches once the pane exists: the shell first renders
 * a loading state that has none.
 */
export function usePullToRefresh(scroller: HTMLElement | null, onRefresh: () => void): PullState {
  const [distance, setDistance] = useState(0);
  const [isRefreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (scroller === null) return;
    const pane = scroller;

    let startX = 0;
    let startY = 0;
    let pull = 0;
    let isTracking = false;
    let isPulling = false;

    function onStart(event: TouchEvent): void {
      const touch = event.touches[0];
      const target = event.target instanceof Element ? event.target : null;

      // Only from the very top, one finger, and never from inside a dialog — a reload there would
      // throw away whatever was being typed into it.
      isTracking =
        touch !== undefined &&
        event.touches.length === 1 &&
        pane.scrollTop <= 0 &&
        (target === null || target.closest('[role="dialog"]') === null);
      isPulling = false;
      pull = 0;

      if (isTracking && touch !== undefined) {
        startX = touch.clientX;
        startY = touch.clientY;
      }
    }

    function onMove(event: TouchEvent): void {
      if (!isTracking) return;
      const touch = event.touches[0];
      if (touch === undefined) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!isPulling) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        // Upwards is ordinary scrolling, and sideways is a wide table being swiped across.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || pane.scrollTop > 0) {
          isTracking = false;
          return;
        }
        isPulling = true;
      }

      pull = Math.min(MAX_PULL, Math.max(0, dy * RESISTANCE));
      // Holds the pane still while pulling, instead of letting it bounce under the indicator.
      if (event.cancelable) event.preventDefault();
      setDistance(pull);
    }

    function onEnd(): void {
      if (!isTracking) return;
      isTracking = false;

      if (isPulling && pull >= PULL_THRESHOLD) {
        setRefreshing(true);
        setDistance(PULL_THRESHOLD);
        onRefresh();
      } else {
        setDistance(0);
      }
      pull = 0;
    }

    pane.addEventListener('touchstart', onStart, { passive: true });
    // Not passive, so the pane can be held still while pulling.
    pane.addEventListener('touchmove', onMove, { passive: false });
    pane.addEventListener('touchend', onEnd);
    pane.addEventListener('touchcancel', onEnd);

    return () => {
      pane.removeEventListener('touchstart', onStart);
      pane.removeEventListener('touchmove', onMove);
      pane.removeEventListener('touchend', onEnd);
      pane.removeEventListener('touchcancel', onEnd);
    };
  }, [scroller, onRefresh]);

  return { distance, isRefreshing };
}

/** The spinner that follows the finger down, then turns while the page reloads. */
export function PullIndicator({ distance, isRefreshing }: PullState) {
  const isReady = distance >= PULL_THRESHOLD;

  return (
    // Sticky and zero-height, so it floats over the top of the pane without taking space.
    <div className="pointer-events-none sticky top-0 z-30 flex h-0 justify-center">
      <div
        className={cn(
          'mt-2 flex h-10 w-10 items-center justify-center rounded-full border border-slate-100 bg-white shadow-raised',
          isReady || isRefreshing ? 'text-primary' : 'text-slate-400',
          distance === 0 && !isRefreshing ? 'opacity-0' : 'opacity-100',
        )}
        style={{ transform: `translateY(${Math.max(0, distance - 24)}px)` }}
      >
        <RefreshCw
          aria-hidden
          className={cn('h-4 w-4', isRefreshing && 'animate-spin')}
          style={isRefreshing ? undefined : { transform: `rotate(${distance * 3}deg)` }}
        />
      </div>
      {isRefreshing ? (
        <span role="status" className="sr-only">
          Refreshing
        </span>
      ) : null}
    </div>
  );
}
