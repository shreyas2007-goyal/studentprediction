import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Plus,
  Trash2,
  Brain,
  ChevronLeft,
  ChevronRight,
  X,
  UserCheck
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import { RadarBenchmarkChart } from '../components/Charts';
import { getStudents, createStudent, deleteStudent, predictStudent } from '../services/api';

export default function Students({ activeCohort, onSelectStudentForProfile }) {
  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [cohortFilter, setCohortFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [predictingId, setPredictingId] = useState(null);

  const [newStudent, setNewStudent] = useState({
    name: '',
    school: 'GP',
    sex: 'F',
    age: 16,
    cohort: 'Mathematics',
    studytime: 2,
    failures: 0,
    absences: 4,
    higher: 'yes'
  });

  const loadStudents = async () => {
    setLoading(true);
    try {
      const res = await getStudents({
        page,
        limit,
        search,
        risk_level: riskFilter || undefined,
        cohort: cohortFilter || undefined
      });
      if (res?.success) {
        setStudents(res.data);
        setTotal(res.total);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, [page, search, riskFilter, cohortFilter]);

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Remove this student profile from database?')) return;
    try {
      await deleteStudent(id);
      loadStudents();
      if (selectedStudent?._id === id || selectedStudent?.student_id === id) {
        setSelectedStudent(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handlePredict = async (id, e) => {
    if (e) e.stopPropagation();
    setPredictingId(id);
    try {
      const res = await predictStudent(id, 'early_warning');
      if (res?.success) {
        loadStudents();
        if (selectedStudent && (selectedStudent._id === id || selectedStudent.student_id === id)) {
          const updated = {
            ...selectedStudent,
            risk_level: res.prediction.risk_tier,
            predicted_g3: res.prediction.predicted_g3
          };
          setSelectedStudent(updated);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setPredictingId(null);
    }
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    if (!newStudent.name.trim()) return;
    try {
      await createStudent(newStudent);
      setShowAddModal(false);
      setNewStudent({
        name: '',
        school: 'GP',
        sex: 'F',
        age: 16,
        cohort: 'Mathematics',
        studytime: 2,
        failures: 0,
        absences: 4,
        higher: 'yes'
      });
      loadStudents();
    } catch (err) {
      console.error(err);
    }
  };

  const totalPages = Math.ceil(total / limit) || 1;
  const clampPct = (v) => Math.max(5, Math.min(100, Math.round(v)));

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="sa-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-[#1D2433] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#5267F2]" />
            Student Cohort Directory
          </h2>
          <p className="text-xs text-[#8A94A6] mt-0.5">
            Active Profiles: <strong className="text-[#5267F2] tabular-nums">{total}</strong> · Click any row to inspect full radar benchmark or re-evaluate risk
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold text-xs transition-all shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Enroll Student
        </button>
      </div>

      {/* Filters */}
      <div className="sa-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#8A94A6] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by student name or ID (e.g. MAT-0005)..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-xs text-[#1D2433] placeholder-[#8A94A6] focus:outline-none focus:border-[#5267F2]"
          />
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          <select
            value={cohortFilter}
            onChange={(e) => { setCohortFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#525E75]"
          >
            <option value="">All Cohorts</option>
            <option value="Mathematics">Mathematics</option>
            <option value="Portuguese">Portuguese</option>
          </select>

          <select
            value={riskFilter}
            onChange={(e) => { setRiskFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] font-semibold text-[#525E75]"
          >
            <option value="">All Risk Tiers</option>
            <option value="High Risk (At-Risk)">High Risk</option>
            <option value="Moderate Risk">Moderate Risk</option>
            <option value="Low Risk">Low Risk</option>
          </select>
        </div>
      </div>

      {/* Peach-Header Table */}
      <div className="sa-card p-5">
        <div className="rounded-xl overflow-hidden border border-[#F5E1DC]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCEEEB] text-[#1D2433] font-bold">
                <tr>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Cohort</th>
                  <th className="py-3 px-4">Study Time</th>
                  <th className="py-3 px-4">Failures</th>
                  <th className="py-3 px-4">Absences</th>
                  <th className="py-3 px-4">Grade (G3)</th>
                  <th className="py-3 px-4">Risk Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F4F9] text-[#525E75] bg-white">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-[#8A94A6]">
                      Loading student records...
                    </td>
                  </tr>
                ) : students.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-[#8A94A6]">
                      No students matched your filter.
                    </td>
                  </tr>
                ) : (
                  students.map((stu) => (
                    <tr
                      key={stu._id || stu.student_id}
                      onClick={() => setSelectedStudent(stu)}
                      className="hover:bg-[#F7F9FC] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-bold text-[#5267F2] tabular-nums">{stu.student_id}</td>
                      <td className="py-3 px-4 font-bold text-[#1D2433]">{stu.name}</td>
                      <td className="py-3 px-4">{stu.cohort}</td>
                      <td className="py-3 px-4">
                        {stu.studytime === 1 ? '< 2 hrs' : stu.studytime === 2 ? '2–5 hrs' : stu.studytime === 3 ? '5–10 hrs' : '> 10 hrs'}
                      </td>
                      <td className="py-3 px-4 font-bold tabular-nums">
                        <span className={stu.failures > 0 ? 'text-[#EE786A]' : 'text-[#49C98E]'}>{stu.failures}</span>
                      </td>
                      <td className="py-3 px-4 tabular-nums">{stu.absences} d</td>
                      <td className="py-3 px-4 font-extrabold text-[#1D2433] tabular-nums">
                        {stu.predicted_g3 ?? stu.G3 ?? '--'} / 20
                      </td>
                      <td className="py-3 px-4">
                        <RiskBadge level={stu.risk_level} />
                      </td>
                      <td className="py-3 px-4 text-right space-x-2" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={(e) => handlePredict(stu._id || stu.student_id, e)}
                          disabled={predictingId === (stu._id || stu.student_id)}
                          className="px-2.5 py-1 rounded-lg bg-[#EEF0FE] hover:bg-[#5267F2] text-[#5267F2] hover:text-white font-bold text-[11px] transition-all"
                        >
                          {predictingId === (stu._id || stu.student_id) ? '...' : 'Predict'}
                        </button>
                        <button
                          onClick={(e) => handleDelete(stu._id || stu.student_id, e)}
                          className="p-1.5 rounded-lg text-[#8A94A6] hover:text-[#EE786A] transition-colors"
                          title="Delete Student"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pagination */}
        <div className="pt-4 flex items-center justify-between text-xs text-[#64748B]">
          <span>
            Page <strong className="text-[#1D2433]">{page}</strong> of <strong className="text-[#1D2433]">{totalPages}</strong> ({total} total)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-1.5 rounded-lg border border-[#E5EAF3] bg-white hover:bg-[#F7F9FC] disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-1.5 rounded-lg border border-[#E5EAF3] bg-white hover:bg-[#F7F9FC] disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Clean White Slide-Over Student Detail Drawer */}
      {selectedStudent && (
        <div className="fixed inset-0 bg-[#1D2433]/30 backdrop-blur-[2px] z-50 flex justify-end" onClick={() => setSelectedStudent(null)}>
          <div className="w-full max-w-md bg-white h-full p-6 overflow-y-auto shadow-2xl space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-[#EDF1F7]">
              <div>
                <h3 className="text-base font-extrabold text-[#1D2433]">{selectedStudent.name}</h3>
                <p className="text-xs font-semibold text-[#5267F2]">{selectedStudent.student_id} · {selectedStudent.cohort}</p>
              </div>
              <button onClick={() => setSelectedStudent(null)} className="p-1.5 rounded-lg text-[#8A94A6] hover:bg-[#F4F6FA]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-[#F9FAFD] border border-[#EDF1F7]">
              <div>
                <p className="text-[10px] font-bold uppercase text-[#8A94A6]">Grade (G3)</p>
                <p className="text-2xl font-extrabold text-[#1D2433] tabular-nums">{selectedStudent.predicted_g3 ?? selectedStudent.G3}/20</p>
              </div>
              <RiskBadge level={selectedStudent.risk_level} />
            </div>

            <RadarBenchmarkChart
              title="Student Vs Benchmark"
              studentLabel={selectedStudent.name}
              benchmarkLabel="Cohort Mean"
              axes={[
                { label: 'G1', benchmark: 55, student: clampPct(((selectedStudent.G1 ?? 11) / 20) * 100) },
                { label: 'G2', benchmark: 54, student: clampPct(((selectedStudent.G2 ?? 11) / 20) * 100) },
                { label: 'G3', benchmark: 52, student: clampPct(((selectedStudent.G3 ?? 11) / 20) * 100) },
                { label: 'Study', benchmark: 51, student: clampPct(((selectedStudent.studytime ?? 2) / 4) * 100) },
                { label: 'Attendance', benchmark: 81, student: clampPct(100 - ((selectedStudent.absences ?? 4) / 30) * 100) }
              ]}
            />

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-[#F7F9FC] border border-[#EDF1F7]">
                <span className="text-[10px] text-[#8A94A6] block">School</span>
                <span className="font-bold text-[#1D2433]">{selectedStudent.school === 'GP' ? 'Gabriel Pereira' : 'Mousinho da Silveira'}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F9FC] border border-[#EDF1F7]">
                <span className="text-[10px] text-[#8A94A6] block">Age / Sex</span>
                <span className="font-bold text-[#1D2433]">{selectedStudent.age} yrs · {selectedStudent.sex}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F9FC] border border-[#EDF1F7]">
                <span className="text-[10px] text-[#8A94A6] block">Prior Failures</span>
                <span className="font-bold text-[#EE786A]">{selectedStudent.failures}</span>
              </div>
              <div className="p-3 rounded-xl bg-[#F7F9FC] border border-[#EDF1F7]">
                <span className="text-[10px] text-[#8A94A6] block">Absences</span>
                <span className="font-bold text-[#1D2433]">{selectedStudent.absences} days</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                onClick={(e) => handlePredict(selectedStudent._id || selectedStudent.student_id, e)}
                className="w-full py-2.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold text-xs flex items-center justify-center gap-2"
              >
                <Brain className="w-4 h-4" />
                Run ML Early Warning Evaluation
              </button>
              {onSelectStudentForProfile && (
                <button
                  onClick={() => { onSelectStudentForProfile(selectedStudent); setSelectedStudent(null); }}
                  className="w-full py-2.5 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] text-[#5267F2] font-bold text-xs flex items-center justify-center gap-2"
                >
                  <UserCheck className="w-4 h-4" />
                  Pin to Left Profile Panel
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Enroll New Student Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-[#1D2433]/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl space-y-5 border border-[#EAEFF6]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#1D2433]">Enroll New Student Profile</h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 text-[#8A94A6] hover:text-[#1D2433]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStudent} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#525E75] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Gabriel Torres"
                  value={newStudent.name}
                  onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Cohort</label>
                  <select
                    value={newStudent.cohort}
                    onChange={(e) => setNewStudent({ ...newStudent, cohort: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
                  >
                    <option value="Mathematics">Mathematics</option>
                    <option value="Portuguese">Portuguese</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">School</label>
                  <select
                    value={newStudent.school}
                    onChange={(e) => setNewStudent({ ...newStudent, school: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
                  >
                    <option value="GP">Gabriel Pereira (GP)</option>
                    <option value="MS">Mousinho da Silveira (MS)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Study Time</label>
                  <select
                    value={newStudent.studytime}
                    onChange={(e) => setNewStudent({ ...newStudent, studytime: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
                  >
                    <option value={1}>&lt; 2 hrs</option>
                    <option value={2}>2–5 hrs</option>
                    <option value={3}>5–10 hrs</option>
                    <option value={4}>&gt; 10 hrs</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Failures</label>
                  <select
                    value={newStudent.failures}
                    onChange={(e) => setNewStudent({ ...newStudent, failures: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
                  >
                    <option value={0}>0 failures</option>
                    <option value={1}>1 failure</option>
                    <option value={2}>2 failures</option>
                    <option value={3}>3+ failures</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#525E75] mb-1">Absences</label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={newStudent.absences}
                    onChange={(e) => setNewStudent({ ...newStudent, absences: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-[#1D2433]"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-[#64748B] font-semibold hover:bg-[#F4F6FA]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold"
                >
                  Save Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
