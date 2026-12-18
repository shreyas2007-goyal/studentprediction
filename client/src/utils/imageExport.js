import { toPng, toJpeg } from 'html-to-image';

/**
 * Triggers browser file download from any Data URL or Blob URL.
 */
export function triggerDownload(url, filename) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Converts any live DOM/SVG chart element into crisp high-DPI PNG or JPEG and downloads it.
 */
export async function exportElementAsImage(node, filenameBase = 'chart', format = 'png') {
  if (!node) return;
  const isJpg = format === 'jpeg' || format === 'jpg';
  const ext = isJpg ? 'jpg' : 'png';
  const safeName = String(filenameBase)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'chart';

  const options = {
    backgroundColor: '#FFFFFF',
    pixelRatio: 2.5,
    cacheBust: true,
    filter: (domNode) => !(domNode?.dataset && domNode.dataset.noExport === 'true')
  };

  const dataUrl = isJpg
    ? await toJpeg(node, { ...options, quality: 0.95 })
    : await toPng(node, options);

  triggerDownload(dataUrl, `${safeName}.${ext}`);
}
