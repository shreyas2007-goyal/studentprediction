import React, { useState, useEffect } from 'react';
import { Download, BarChart2, RefreshCw } from 'lucide-react';
import { generateChartImageApi, downloadFileWithWorkspace } from '../services/api';

const SEABORN_VIEWS = [
  { id: 'seaborn_violin_swarm', label: 'Violin + Swarm' },
  { id: 'seaborn_kde_split', label: 'Pass vs At-Risk KDE' },
  { id: 'seaborn_joint_reg', label: 'Marginal Reg + CI' },
  { id: 'correlation_heatmap', label: 'Seaborn Heatmap' },
  { id: 'seaborn_pairplot_grid', label: 'Multi-Feature Pair Grid' },
  { id: 'summary_poster', label: '4-Panel Summary' }
];

/**
 * Interactive Python Seaborn + Matplotlib chart gallery card usable on both
 * Dashboard and Exploratory Analysis, complete with PNG & JPEG downloads.
 */
export default function SeabornGalleryCard({ mlState, title = 'Seaborn Statistical Visualizations', defaultChart = 'seaborn_violin_swarm' }) {
  const activeName = mlState?.active_dataset_name || 'Mathematics';
  const targetCol = mlState?.target_col || 'G3';

  const [chartType, setChartType] = useState(defaultChart);
  const [xCol, setXCol] = useState('');
  const [catCol, setCatCol] = useState('');
  const [availableX, setAvailableX] = useState([]);
  const [availableCats, setAvailableCats] = useState([]);
  const [imgSrc, setImgSrc] = useState('');
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState('');

  const renderPlot = async (nextType = chartType, nextX = xCol, nextCat = catCol) => {
    setLoading(true);
    setErrMsg('');
    try {
      const res = await generateChartImageApi({
        chart_type: nextType,
        format: 'png',
        x_col: nextX || undefined,
        cat_col: nextCat || undefined
      });
      if (res?.success && res.data?.image_base64) {
        setImgSrc(res.data.image_base64);
        if (res.data.available_x) setAvailableX(res.data.available_x);
        if (res.data.available_cats) setAvailableCats(res.data.available_cats);
        if (!nextX && res.data.x_col) setXCol(res.data.x_col);
        if (!nextCat && res.data.cat_col) setCatCol(res.data.cat_col);
      } else {
        setErrMsg('Could not render Seaborn graphic.');
      }
    } catch (e) {
      setErrMsg(e.response?.data?.error || 'Could not load Seaborn visualization.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setXCol('');
    setCatCol('');
    renderPlot(chartType, '', '');
  }, [mlState?.active_dataset_id, mlState?.target_col, mlState?.is_cleaned]);

  const buildDownloadPath = (fmt) => {
    const qs = new URLSearchParams({
      chart_type: chartType,
      format: fmt,
      ...(xCol ? { x_col: xCol } : {}),
      ...(catCol ? { cat_col: catCol } : {})
    }).toString();
    return `/api/ml/charts/download?${qs}`;
  };

  return (
    <div className="sa-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#1D2433] flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-[#5267F2]" />
            {title} ({activeName} · {targetCol})
          </h3>
          <p className="text-[11px] text-[#8A94A6] mt-0.5">
            Live Python Seaborn + Matplotlib 200 DPI statistical figures computed from your active dataset
          </p>
        </div>

        <div data-no-export="true" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadFileWithWorkspace(buildDownloadPath('png'), `${chartType}_${activeName}.png`)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] border border-[#D4DBFD] text-[11px] font-bold transition-colors"
          >
            <Download className="w-3 h-3" />
            PNG
          </button>
          <button
            type="button"
            onClick={() => downloadFileWithWorkspace(buildDownloadPath('jpeg'), `${chartType}_${activeName}.jpg`)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FCEFEB] hover:bg-[#F9DFD8] text-[#D95344] border border-[#F8D4CD] text-[11px] font-bold transition-colors"
          >
            <Download className="w-3 h-3" />
            JPEG
          </button>
        </div>
      </div>

      {/* Seaborn Plot Switcher + Axis Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#EDF1F7]">
        <div className="flex flex-wrap gap-1.5">
          {SEABORN_VIEWS.map((view) => {
            const active = chartType === view.id;
            return (
              <button
                key={view.id}
                type="button"
                onClick={() => {
                  setChartType(view.id);
                  renderPlot(view.id, xCol, catCol);
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                  active
                    ? 'bg-[#5267F2] text-white shadow-sm'
                    : 'bg-[#F5F7FB] text-[#525E75] hover:bg-[#E8ECFE] hover:text-[#5267F2]'
                }`}
              >
                {view.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {availableX.length > 0 && (
            <select
              aria-label="Seaborn X Feature"
              value={xCol}
              onChange={(e) => {
                setXCol(e.target.value);
                renderPlot(chartType, e.target.value, catCol);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
            >
              {availableX.map(col => (
                <option key={col} value={col}>X: {col}</option>
              ))}
            </select>
          )}
          {availableCats.length > 0 && (
            <select
              aria-label="Seaborn Group Feature"
              value={catCol}
              onChange={(e) => {
                setCatCol(e.target.value);
                renderPlot(chartType, xCol, e.target.value);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#1D2433]"
            >
              {availableCats.map(col => (
                <option key={col} value={col}>Group: {col}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => renderPlot(chartType, xCol, catCol)}
            disabled={loading}
            className="p-1.5 rounded-lg bg-[#F5F7FB] hover:bg-[#E8ECFE] text-[#5267F2] border border-[#E5EAF3] disabled:opacity-50"
            title="Refresh Seaborn Chart"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Rendered Plot Canvas */}
      <div className="rounded-2xl border border-[#EDF1F7] bg-[#FAFBFD] p-2.5 flex items-center justify-center min-h-[220px]">
        {loading ? (
          <span className="text-xs font-semibold text-[#5267F2]">Rendering Seaborn visualization...</span>
        ) : errMsg ? (
          <span className="text-xs text-[#D95344] font-semibold">{errMsg}</span>
        ) : imgSrc ? (
          <img
            src={imgSrc}
            alt={`Seaborn ${chartType}`}
            className="max-w-full max-h-[380px] rounded-xl object-contain bg-white shadow-sm"
          />
        ) : null}
      </div>
    </div>
  );
}
