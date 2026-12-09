import React from 'react';

export const OFFICIAL_LOGO_SRC = '/lipe-logo-transparent.png';

interface BrandLogoProps {
  variant?: 'bare' | 'badge';
  className?: string;
  imgClassName?: string;
  alt?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'bare',
  className = '',
  imgClassName = 'h-10 w-auto',
  alt = 'lipe official logo',
}) => {
  if (variant === 'badge') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full lg-glass-control px-3.5 py-1.5 select-none shrink-0 ${className}`}
      >
        <img
          src={OFFICIAL_LOGO_SRC}
          alt={alt}
          referrerPolicy="no-referrer"
          className={`block object-contain ${imgClassName}`}
        />
      </span>
    );
  }

  return (
    <img
      src={OFFICIAL_LOGO_SRC}
      alt={alt}
      referrerPolicy="no-referrer"
      className={`block object-contain select-none ${imgClassName} ${className}`}
    />
  );
};
