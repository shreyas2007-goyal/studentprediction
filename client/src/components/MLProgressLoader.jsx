import React, { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, Loader2 } from 'lucide-react';

/**
 * Reusable animated progress indicator for ML predictions, training, and cross-validation.
 * Shows live elapsed timer, rotating ring, animated bar, and progressing workflow stages.
 */
export default function MLProgressLoader({
  title = 'Predicting...',
  subtitle = 'Running machine learning pipeline',
  steps = [
    'Validating inputs',
    'Preparing features',
    'Running ML inference',
    'Saving to audit log'
  ],
  compact = false
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const start = Date.now();
    setElapsedMs(0);
    const id = setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => clearInterval(id);
  }, [title]);

  const elapsedSec = (elapsedMs / 1000).toFixed(1);
  const activeIdx = Math.min(steps.length - 1, Math.floor(elapsedMs / 750));

  return (
    <div
      role="status"
      aria-live="polite"
      className={`sa-card ${compact ? 'p-5' : 'p-7'} flex flex-col items-center justify-center text-center space-y-4 border border-[#D4DBFB] bg-gradient-to-br from-white via-[#F9FAFE] to-[#EEF0FE]/70`}
    >
      {/* Dual-ring animated loader */}
      <div className="relative w-16 h-16 flex items-center justify-center">
        <div className="absolute inset-0 rounded-full border-4 border-[#E5EAF3]" />
        <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#5267F2] border-r-[#8574F7] animate-spin" />
        <div className="w-10 h-10 rounded-full bg-[#EEF0FE] flex items-center justify-center text-[#5267F2] animate-pulse">
          <Sparkles className="w-5 h-5" />
        </div>
      </div>

      <div className="space-y-1">
        <h4 className="text-sm font-extrabold text-[#1D2433] flex items-center justify-center gap-1.5">
          {title}
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#EEF0FE] text-[#5267F2] text-[10px] font-bold tabular-nums">
            {elapsedSec}s
          </span>
        </h4>
        <p className="text-xs text-[#64748B]">{subtitle}</p>
      </div>

      {/* Smooth sliding progress bar */}
      <div className="w-full max-w-xs h-2 rounded-full bg-[#E5EAF3] overflow-hidden relative">
        <div className="sp-progress-bar h-full rounded-full bg-gradient-to-r from-[#5267F2] via-[#8574F7] to-[#49C98E]" />
      </div>

      {/* Step progress list */}
      <div className="w-full max-w-xs grid grid-cols-1 gap-1.5 text-left pt-1">
        {steps.map((label, idx) => {
          const isDone = idx < activeIdx;
          const isActive = idx === activeIdx;
          return (
            <div
              key={label}
              className={`flex items-center gap-2 text-[11px] px-2.5 py-1.5 rounded-lg transition-all ${
                isDone
                  ? 'bg-[#EAF8F1] text-[#1E7C50] font-semibold'
                  : isActive
                  ? 'bg-[#EEF0FE] text-[#5267F2] font-bold'
                  : 'text-[#94A3B8]'
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#289E68] flex-shrink-0" />
              ) : isActive ? (
                <Loader2 className="w-3.5 h-3.5 text-[#5267F2] animate-spin flex-shrink-0" />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-[#CBD5E1] flex-shrink-0" />
              )}
              <span>{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
