import React, { useState, useEffect } from 'react';
import {
  Table2,
  Search,
  ChevronLeft,
  ChevronRight,
  UserCheck
} from 'lucide-react';
import { getDatasetRecords } from '../services/api';
import StudentAvatar from '../components/StudentAvatar';
import { resolveStudentProfile } from '../utils/studentProfile';

export default function Students({ mlState, onSelectRecordForProfile }) {
  const [records, setRecords] = useState([]);
  const [columns, setColumns] = useState([]);
  const [targetCol, setTargetCol] = useState(mlState?.target_col || 'G3');
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadRecords = async () => {
    setLoading(true);
    try {
      const res = await getDatasetRecords({ page, limit, search });
      if (res?.success && res.data) {
        setRecords(res.data.records || []);
        setColumns(res.data.columns || []);
        setTargetCol(res.data.target_col || 'G3');
        setTotal(res.data.total || 0);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [mlState?.active_dataset_id]);

  useEffect(() => {
    loadRecords();
  }, [page, search, mlState?.active_dataset_id, mlState?.is_cleaned]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const visibleCols = columns.slice(0, 9); // Clean readable preview columns, with target pinned

  if (targetCol && !visibleCols.includes(targetCol) && columns.includes(targetCol)) {
    visibleCols[visibleCols.length - 1] = targetCol;
  }

  return (
    <div className="space-y-5">
      <div className="sa-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <Table2 className="w-5 h-5 text-[#5267F2]" />
            Dataset Records ({mlState?.active_dataset_name || 'Active Database'})
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Total Rows: <strong className="text-[#5267F2] tabular-nums">{total}</strong> · Target Column: <strong>{targetCol}</strong> · Click "Inspect" to pin record to profile & radar charts
          </p>
        </div>
      </div>

      <div className="sa-card p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8A94A6] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search across all columns..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-xs text-[#1D2433] placeholder-[#8A94A6] focus:outline-none focus:border-[#5267F2]"
          />
        </div>
      </div>

      <div className="sa-card p-5">
        <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Student Profile</th>
                  {visibleCols.map(c => (
                    <th key={c} className={`py-3 px-3 ${c === targetCol ? 'text-[#5267F2]' : ''}`}>
                      {c}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                {loading ? (
                  <tr>
                    <td colSpan={visibleCols.length + 3} className="py-12 text-center text-[#8A94A6]">
                      Loading dataset records...
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan={visibleCols.length + 3} className="py-12 text-center text-[#8A94A6]">
                      No matching records found.
                    </td>
                  </tr>
                ) : (
                  records.map((row, idx) => {
                    const globalIdx = (page - 1) * limit + idx;
                    const prof = resolveStudentProfile(row, globalIdx, mlState);
                    const tVal = row[targetCol];
                    const isPos = mlState?.target_type === 'categorical'
                      ? String(tVal) === String(mlState?.positive_label)
                      : Number(tVal) >= Number(mlState?.cutoff ?? 10);
                    return (
                      <tr key={idx} className="hover:bg-[#F7F9FC] transition-colors">
                        <td className="py-2.5 px-3 font-mono text-[#8A94A6]">{globalIdx + 1}</td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2 min-w-[140px]">
                            <StudentAvatar
                              gender={prof.gender}
                              seed={prof.seed}
                              isPositive={isPos}
                              size="sm"
                              showStatusDot={false}
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-[#1D2433] text-[11px] truncate">{prof.displayName}</p>
                              <p className="text-[10px] text-[#8A94A6] truncate">{prof.refId}</p>
                            </div>
                          </div>
                        </td>
                        {visibleCols.map(c => (
                          <td key={c} className={`py-2.5 px-3 tabular-nums ${c === targetCol ? 'font-extrabold text-[#1D2433]' : ''}`}>
                            {String(row[c] ?? '')}
                          </td>
                        ))}
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => onSelectRecordForProfile && onSelectRecordForProfile({ ...row, _rowIdx: globalIdx })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF0FE] hover:bg-[#5267F2] text-[#5267F2] hover:text-white font-bold text-[11px] transition-all"
                          >
                            <UserCheck className="w-3 h-3" />
                            Inspect
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="pt-4 flex items-center justify-between text-xs text-[#64748B]">
          <span>
            Page <strong className="text-[#1D2433]">{page}</strong> of <strong className="text-[#1D2433]">{totalPages}</strong> ({total} records)
          </span>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="p-1.5 rounded-lg border border-[#E5EAF3] bg-white disabled:opacity-40">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="p-1.5 rounded-lg border border-[#E5EAF3] bg-white disabled:opacity-40">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
