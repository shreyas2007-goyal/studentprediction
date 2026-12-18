import React, { useState, useEffect } from 'react';
import { Image, Download, RefreshCw, Sparkles, CheckCircle2 } from 'lucide-react';
import { generateChartImageApi, downloadFileWithWorkspace } from '../services/api';
import { triggerDownload } from '../utils/imageExport';
import { resolveStudentProfile } from '../utils/studentProfile';

const CHART_TEMPLATES = [
  { id: 'summary_poster', label: '4-Panel Chart Summary', desc: 'Distribution, OLS Scatter, Group Bars & Correlations' },
  { id: 'seaborn_violin_swarm', label: 'Seaborn Violin + Swarm', desc: 'Quartile density violins overlaid with student scatter points' },
  { id: 'seaborn_kde_split', label: 'Seaborn Pass vs At-Risk KDE', desc: 'Probability density curves & rug ticks by outcome class' },
  { id: 'seaborn_joint_reg', label: 'Seaborn Marginal Reg + CI', desc: 'Scatter regression fit, 95% confidence band & marginal KDEs' },
  { id: 'seaborn_pairplot_grid', label: 'Seaborn Multi-Feature Pair Grid', desc: 'Pairwise scatter fits, KDE diagonals & correlation tiles' },
  { id: 'score_distribution', label: 'Target Distribution', desc: 'Seaborn histogram with KDE curve & cutoff marker' },
  { id: 'scatter_trend', label: 'Scatter Plot + OLS Fit', desc: 'Numeric feature vs Target regression' },
  { id: 'correlation_heatmap', label: 'Correlation Heatmap', desc: 'Seaborn annotated Pearson correlation matrix grid' },
  { id: 'categorical_breakdown', label: 'Group Boxplot Comparison', desc: 'Seaborn distribution segmented by category' },
  { id: 'student_scorecard', label: 'Student Profile Scorecard', desc: 'Profile metrics vs dataset mean percentiles' },
];

export default function ImageStudio({ mlState, recordsList = [] }) {
  const activeName = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';

  const [chartType, setChartType] = useState('summary_poster');
  const [imgFormat, setImgFormat] = useState('png');
  const [xCol, setXCol] = useState('');
  const [catCol, setCatCol] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [recordIndex, setRecordIndex] = useState(0);

  const [availableX, setAvailableX] = useState([]);
  const [availableCats, setAvailableCats] = useState([]);
  const [previewData, setPreviewData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleGenerate = async (overrideFmt = imgFormat, overrideType = chartType) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await generateChartImageApi({
        chart_type: overrideType,
        format: overrideFmt,
        x_col: xCol || undefined,
        cat_col: catCol || undefined,
        custom_title: customTitle.trim() || undefined,
        record_index: Number(recordIndex) || 0
      });
      if (res?.success) {
        setPreviewData(res.data);
        if (res.data.available_x?.length) setAvailableX(res.data.available_x);
        if (res.data.available_cats?.length) setAvailableCats(res.data.available_cats);
        if (!xCol && res.data.x_col) setXCol(res.data.x_col);
        if (!catCol && res.data.cat_col) setCatCol(res.data.cat_col);
      } else {
        setErrorMsg(res?.error || 'Could not generate chart image.');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Image generation failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setXCol('');
    setCatCol('');
    handleGenerate(imgFormat, chartType);
  }, [mlState?.active_dataset_id, mlState?.target_col, mlState?.is_cleaned]);

  const buildDownloadHref = (fmt) => {
    const qs = new URLSearchParams({
      chart_type: chartType,
      format: fmt,
      ...(xCol ? { x_col: xCol } : {}),
      ...(catCol ? { cat_col: catCol } : {}),
      ...(customTitle.trim() ? { custom_title: customTitle.trim() } : {}),
      record_index: String(recordIndex || 0)
    }).toString();
    return `/api/ml/charts/download?${qs}`;
  };

  return (
    <div className="space-y-5">
      {/* Controls Card */}
      <div className="sa-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
              <Image className="w-5 h-5 text-[#5267F2]" />
              Chart Image Generator ({activeName} · Target: {targetCol})
            </h2>
            <p className="text-xs text-[#8A94A6] mt-0.5">
              Render high-resolution 200 DPI chart graphics and download directly in PNG or JPEG format
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadFileWithWorkspace(buildDownloadHref('png'), `${chartType}_${activeName}.png`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] border border-[#D4DBFD] text-xs font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download PNG
            </button>
            <button
              type="button"
              onClick={() => downloadFileWithWorkspace(buildDownloadHref('jpeg'), `${chartType}_${activeName}.jpg`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FCEFEB] hover:bg-[#F9DFD8] text-[#D95344] border border-[#F8D4CD] text-xs font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download JPEG
            </button>
          </div>
        </div>

        {/* Template Selector Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-[#EDF1F7]">
          {CHART_TEMPLATES.map((tpl) => {
            const isSel = chartType === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setChartType(tpl.id);
                  handleGenerate(imgFormat, tpl.id);
                }}
                className={`p-3 rounded-xl border text-left transition-all ${
                  isSel
                    ? 'bg-[#EEF0FE] border-[#5267F2] shadow-sm'
                    : 'bg-[#FAFBFD] border-[#E5EAF3] hover:border-[#C5D0E6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${isSel ? 'text-[#5267F2]' : 'text-[#1D2433]'}`}>
                    {tpl.label}
                  </span>
                  {isSel && <CheckCircle2 className="w-3.5 h-3.5 text-[#5267F2] flex-shrink-0" />}
                </div>
                <p className="text-[11px] text-[#8A94A6] mt-0.5 leading-snug">{tpl.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Customization Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs pt-2 border-t border-[#EDF1F7] items-end">
          <div className="md:col-span-2">
            <label className="block font-semibold text-[#525E75] mb-1">Custom Title (Optional)</label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={`e.g. ${activeName} Visual Summary`}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#525E75] mb-1">Numeric Factor (X)</label>
            <select
              value={xCol}
              onChange={(e) => setXCol(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
            >
              {availableX.map(col => (
                <option key={col} value={col}>{col}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#525E75] mb-1">Category Group</label>
            <select
              value={catCol}
              onChange={(e) => setCatCol(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
            >
              {availableCats.length > 0 ? (
                availableCats.map(col => (
                  <option key={col} value={col}>{col}</option>
                ))
              ) : (
                <option value="">None available</option>
              )}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={imgFormat}
              onChange={(e) => {
                setImgFormat(e.target.value);
                handleGenerate(e.target.value, chartType);
              }}
              aria-label="Preview Image Format"
              className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-bold text-[#1D2433]"
            >
              <option value="png">PNG</option>
              <option value="jpeg">JPEG</option>
            </select>

            <button
              type="button"
              onClick={() => handleGenerate(imgFormat, chartType)}
              disabled={loading}
              className="flex-1 py-2 px-3 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Rendering' : 'Generate'}
            </button>
          </div>
        </div>

        {chartType === 'student_scorecard' && recordsList.length > 0 && (
          <div className="pt-2 flex items-center gap-3 text-xs">
            <label className="font-semibold text-[#525E75]">Select Student / Record:</label>
            <select
              value={recordIndex}
              onChange={(e) => setRecordIndex(Number(e.target.value))}
              className="px-3 py-1.5 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
            >
              {recordsList.slice(0, 40).map((r, i) => {
                const prof = resolveStudentProfile(r, i, mlState);
                return (
                  <option key={i} value={i}>
                    #{i + 1} · {prof.displayName} ({prof.refId} · {targetCol}: {r[targetCol] ?? '--'})
                  </option>
                );
              })}
            </select>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FCEFEB] border border-[#F8D4CD] text-[#D95344] text-xs font-semibold">
          {errorMsg}
        </div>
      )}

      {/* Live Preview Canvas */}
      <div className="sa-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#8574F7]" />
            <h3 className="text-sm font-bold text-[#1D2433]">
              Generated Preview {previewData ? `(${previewData.format.toUpperCase()})` : ''}
            </h3>
          </div>

          {previewData?.image_base64 && (
            <button
              type="button"
              onClick={() => triggerDownload(previewData.image_base64, previewData.filename)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] text-[#289E68] border border-[#CAEDDC] text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              Save {previewData.filename}
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-[#EDF1F7] bg-[#FAFBFD] p-4 flex items-center justify-center min-h-[340px]">
          {loading ? (
            <span className="text-xs font-semibold text-[#5267F2]">Rendering high-resolution chart graphic...</span>
          ) : previewData?.image_base64 ? (
            <img
              src={previewData.image_base64}
              alt={previewData.filename || 'Generated Chart'}
              className="max-w-full max-h-[620px] rounded-xl shadow-sm object-contain bg-white"
            />
          ) : (
            <span className="text-xs text-[#8A94A6]">Click Generate to render chart preview.</span>
          )}
        </div>
      </div>
    </div>
  );
}
