import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-50 flex items-center gap-2 rounded-full lg-glass-control text-[#525866] px-4 py-2 text-xs font-semibold"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />
      <span>Offline mode — changes saved locally</span>
    </div>
  );
};
