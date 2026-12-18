import React, { useState } from 'react';

/**
 * Reusable portal brand mark rendering the custom ScholarPulse Analytics
 * logo (/app-logo.png) cleanly with inline SVG fallback.
 */
export default function BrandLogo({
  size = 'md',
  variant = 'light',
  showSubtitle = false,
  className = ''
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'lg'
      ? 'w-12 h-12 rounded-2xl'
      : size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : 'w-9 h-9 rounded-xl';

  const titleColor = variant === 'dark' ? 'text-white' : 'text-[#1D2433]';
  const subColor = variant === 'dark' ? 'text-blue-200/80' : 'text-[#8A94A6]';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div className={`${dims} overflow-hidden shadow-md flex-shrink-0 ring-1 ring-white/25 bg-[#192244]`}>
        {!imgFailed ? (
          <img
            src="/app-logo.png"
            alt="ScholarPulse Analytics Logo"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
            <rect width="64" height="64" rx="16" fill="#5267F2" />
            <rect x="14" y="34" width="7" height="14" rx="3.5" fill="#E0E7FF" />
            <rect x="24.5" y="26" width="7" height="22" rx="3.5" fill="#C7D2FE" />
            <rect x="35" y="20" width="7" height="28" rx="3.5" fill="#FFFFFF" />
            <path d="M16 24L28 17L39 14L49 20" stroke="#49C98E" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
        )}
      </div>
      <div className="leading-tight">
        <p className={`text-xs font-extrabold tracking-tight ${titleColor}`}>
          ScholarPulse Analytics
        </p>
        {showSubtitle && (
          <p className={`text-[10px] font-semibold uppercase tracking-widest ${subColor}`}>
            Student Insights Portal
          </p>
        )}
      </div>
    </div>
  );
}
