import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (!isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          title={isIOS ? 'Install lipe on iOS for offline use' : 'Install lipe for offline use'}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full lg-glass-control text-[#31b5ff] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 shrink-0 text-[#31b5ff]" />
          <span className="hidden sm:inline">{isIOS ? 'Install' : 'Install app'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          className="inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-full lg-btn-primary font-semibold text-sm cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{isIOS ? 'Install on iOS' : 'Install app'}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-guide-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl lg-sheet text-[#808796] p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[rgba(49,181,255,0.12)] text-[#31b5ff] flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" />
                </span>
                <h3
                  id="ios-install-guide-title"
                  className="text-base font-semibold tracking-[-0.02em] text-[#525866]"
                >
                  Install on iPhone / iPad
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setShowIOSGuide(false)}
                className="w-9 h-9 rounded-full lg-glass-control flex items-center justify-center text-[#808796] hover:text-[#525866] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2 text-sm text-[#808796] list-decimal list-inside">
              <li>
                Tap the <strong className="text-[#525866] font-semibold">Share</strong> button in the Safari
                toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-[#525866] font-semibold">Add to Home Screen</strong>.
              </li>
              <li>
                Launch <strong className="text-[#525866] font-semibold">lipe</strong> anytime — even without an
                internet connection.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] px-6 py-3 rounded-full lg-btn-primary text-sm font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
