'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

/** Appears on connection loss and clears on recovery, since an installed PWA has no browser chrome. */
export function OfflineBanner() {
  const [isOffline, setOffline] = useState(false);

  useEffect(() => {
    setOffline(!navigator.onLine);

    const goOffline = (): void => setOffline(true);
    const goOnline = (): void => setOffline(false);

    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);

    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-warning px-4 py-2 text-xs font-semibold text-white"
    >
      <WifiOff aria-hidden className="h-3.5 w-3.5" />
      No connection. Wait until you are back online before recording, so nothing is lost.
    </div>
  );
}
