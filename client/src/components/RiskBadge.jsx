import React from 'react';

export default function RiskBadge({ level }) {
  if (!level) return null;

  if (level.includes('High') || level.includes('At-Risk')) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FCEFEB] text-[#D95344] border border-[#F8D4CD]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#EE786A] animate-pulse"></span>
        High Risk
      </span>
    );
  }

  if (level.includes('Moderate')) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FDF2EB] text-[#D9773E] border border-[#FADCC8]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#F5A479]"></span>
        Moderate Risk
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#EAF8F1] text-[#289E68] border border-[#CAEDDC]">
      <span className="w-1.5 h-1.5 rounded-full bg-[#49C98E]"></span>
      Low Risk
    </span>
  );
}
