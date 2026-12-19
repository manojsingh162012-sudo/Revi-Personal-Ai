import React from 'react';

interface ReviLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const ReviLogo: React.FC<ReviLogoProps> = ({ size = 'md', className = '' }) => {
  const iconSize = size === 'lg' ? 40 : size === 'sm' ? 28 : 34;
  const textClass =
    size === 'lg' ? 'text-3xl sm:text-4xl' : size === 'sm' ? 'text-lg' : 'text-2xl';
  const gradId = `reviWaveGrad-${size}`;

  return (
    <div className={`inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(56,189,248,0.45)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="24" x2="44" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="48%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        <rect x="4" y="19" width="5" height="10" rx="2.5" fill={`url(#${gradId})`} />
        <rect x="13" y="11" width="5" height="26" rx="2.5" fill={`url(#${gradId})`} />
        <rect x="22" y="6" width="5" height="36" rx="2.5" fill={`url(#${gradId})`} />
        <rect x="31" y="13" width="5" height="22" rx="2.5" fill={`url(#${gradId})`} />
        <rect x="40" y="18" width="5" height="12" rx="2.5" fill={`url(#${gradId})`} />
      </svg>
      <span className={`font-display font-bold tracking-tight text-white leading-none ${textClass}`}>
        Revi<span className="text-[#2094FF]">.ai</span>
      </span>
    </div>
  );
};
