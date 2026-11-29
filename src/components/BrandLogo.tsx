import React from 'react';

export const OFFICIAL_LOGO_SRC =
  '/assets/aistudio/Copy_of_BMED_20261115_115109_0000_5e7dab6b.jpg';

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
          className={`block object-contain mix-blend-multiply ${imgClassName}`}
        />
      </span>
    );
  }

  return (
    <img
      src={OFFICIAL_LOGO_SRC}
      alt={alt}
      referrerPolicy="no-referrer"
      className={`block object-contain select-none mix-blend-multiply ${imgClassName} ${className}`}
    />
  );
};
