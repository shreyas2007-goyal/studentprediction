import React, { useState } from 'react';
import { ImageDown } from 'lucide-react';
import { exportElementAsImage } from '../utils/imageExport';

/**
 * Compact PNG / JPEG download controls for any chart card container.
 * Elements with data-no-export="true" are omitted cleanly from the captured image.
 */
export default function ChartExportButtons({ targetRef, filenameBase = 'chart' }) {
  const [busy, setBusy] = useState(null);

  const handleExport = async (fmt) => {
    if (!targetRef?.current || busy) return;
    setBusy(fmt);
    try {
      await exportElementAsImage(targetRef.current, filenameBase, fmt);
    } catch (err) {
      console.error(`Could not export chart as ${fmt}:`, err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-no-export="true" className="inline-flex items-center gap-1 flex-shrink-0">
      <button
        type="button"
        onClick={() => handleExport('png')}
        disabled={Boolean(busy)}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F6FA] hover:bg-[#E8ECFE] text-[#5267F2] border border-[#E5EAF3] text-[10px] font-bold transition-colors disabled:opacity-50"
        title="Download chart image as PNG"
      >
        <ImageDown className="w-3 h-3" />
        {busy === 'png' ? '...' : 'PNG'}
      </button>
      <button
        type="button"
        onClick={() => handleExport('jpeg')}
        disabled={Boolean(busy)}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F6FA] hover:bg-[#FCEEEB] text-[#D95344] border border-[#E5EAF3] text-[10px] font-bold transition-colors disabled:opacity-50"
        title="Download chart image as JPEG"
      >
        <ImageDown className="w-3 h-3" />
        {busy === 'jpeg' ? '...' : 'JPEG'}
      </button>
    </div>
  );
}
