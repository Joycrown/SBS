'use client';

import { useCallback, useEffect, useState } from 'react';
import { getRepository } from '@/lib/data/provider';
import { browserClient } from '@/lib/supabase/clients';
import { today } from '@/lib/domain/clock';

/**
 * How many pass requests are waiting on the Super Admin, kept current as they arrive.
 *
 * Subscribed rather than polled: the queue fills on the Wednesday before prep and sits empty the
 * rest of the week, so a timer would spend six days asking a question whose answer is zero.
 *
 * A realtime failure is silent by design. The badge is a prompt, not the record — the screen it
 * points at loads the queue properly — so a dropped socket should cost the count its freshness,
 * never put an error in front of someone doing something else.
 */
export function usePendingPassRequests(schoolYearId: string, enabled: boolean): number {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!enabled || schoolYearId === '') return;

    try {
      setCount(await getRepository().countPendingPassRequests(schoolYearId, today()));
    } catch {
      // Left as it was rather than zeroed: a failed refresh is not evidence the queue is empty.
    }
  }, [enabled, schoolYearId]);

  useEffect(() => {
    if (!enabled || schoolYearId === '') {
      setCount(0);
      return;
    }

    void refresh();

    /*
     * Every change to the table, not just inserts. A request arriving raises the count, and one
     * approved or declined — here or in another tab — lowers it, so the badge settles on nothing
     * once the queue is worked through.
     */
    const channel = browserClient()
      .channel('pass-requests-badge')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pass_requests' }, () => {
        void refresh();
      })
      .subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, [enabled, schoolYearId, refresh]);

  return count;
}
