import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Filter,
  Plus,
  Trash2,
  Brain,
  ChevronLeft,
  ChevronRight,
  Eye,
  Check,
  X,
  Sparkles
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import { getStudents, createStudent, deleteStudent, predictStudent } from '../services/api';

export default function Students({ activeCohort }) {
  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [cohortFilter, setCohortFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [predictingId, setPredictingId] = useState(null);

  // New Student Form State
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
    if (!window.confirm('Are you sure you want to remove this student record?')) return;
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
    e.stopPropagation();
    setPredictingId(id);
    try {
      const res = await predictStudent(id, 'early_warning');
      if (res?.success) {
        loadStudents();
        if (selectedStudent && (selectedStudent._id === id || selectedStudent.student_id === id)) {
          setSelectedStudent(prev => ({
            ...prev,
            risk_level: res.prediction.risk_tier,
            predicted_g3: res.prediction.predicted_g3
          }));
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

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6 text-cyan-400" />
            Student Management Directory
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Persisted in MongoDB / Document Store • Total Profiles: <span className="text-cyan-400 font-mono font-bold">{total}</span>
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition-all shadow-md shadow-cyan-500/20"
        >
          <Plus className="w-4 h-4" />
          Enroll New Student
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 rounded-2xl glass-card flex flex-wrap items-center justify-between gap-4">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by student name or identifier (e.g. MAT-0005)..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3">
          <select
            value={cohortFilter}
            onChange={(e) => { setCohortFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-300 focus:outline-none"
          >
            <option value="">All Cohorts</option>
            <option value="Mathematics">Mathematics</option>
            <option value="Portuguese">Portuguese</option>
          </select>

          <select
            value={riskFilter}
            onChange={(e) => { setRiskFilter(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs text-slate-300 focus:outline-none"
          >
            <option value="">All Risk Tiers</option>
            <option value="High Risk (At-Risk)">High Risk</option>
            <option value="Moderate Risk">Moderate Risk</option>
            <option value="Low Risk">Low Risk</option>
          </select>
        </div>
      </div>

      {/* Main Table */}
      <div className="rounded-2xl glass-panel overflow-hidden border border-white/5">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/80 text-slate-400 uppercase font-semibold border-b border-white/5 tracking-wider">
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
            <tbody className="divide-y divide-white/5 text-slate-300">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <span className="w-6 h-6 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin inline-block mb-2"></span>
                    <p>Loading database records...</p>
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    No students matched the query filters.
                  </td>
                </tr>
              ) : (
                students.map((stu) => (
                  <tr
                    key={stu._id || stu.student_id}
                    onClick={() => setSelectedStudent(stu)}
                    className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono font-medium text-cyan-400">{stu.student_id}</td>
                    <td className="py-3 px-4 font-medium text-white">{stu.name}</td>
                    <td className="py-3 px-4 text-slate-400">{stu.cohort}</td>
                    <td className="py-3 px-4 text-slate-300">
                      {stu.studytime === 1 ? '< 2 hrs' : stu.studytime === 2 ? '2-5 hrs' : stu.studytime === 3 ? '5-10 hrs' : '> 10 hrs'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`font-mono ${stu.failures > 0 ? 'text-rose-400 font-bold' : 'text-slate-400'}`}>
                        {stu.failures}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-300">{stu.absences} d</td>
                    <td className="py-3 px-4 font-mono font-bold text-white">
                      {stu.predicted_g3 !== undefined ? `${stu.predicted_g3}/20` : `${stu.G3 || '--'}/20`}
                    </td>
                    <td className="py-3 px-4">
                      <RiskBadge level={stu.risk_level} />
                    </td>
                    <td className="py-3 px-4 text-right space-x-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={(e) => handlePredict(stu._id || stu.student_id, e)}
                        disabled={predictingId === (stu._id || stu.student_id)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-medium transition-all"
                        title="Evaluate Risk via ML Engine"
                      >
                        {predictingId === (stu._id || stu.student_id) ? 'Evaluating...' : 'Predict'}
                      </button>
                      <button
                        onClick={(e) => handleDelete(stu._id || stu.student_id, e)}
                        className="p-1 rounded-lg text-slate-500 hover:text-rose-400 transition-colors"
                        title="Delete Student Record"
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

        {/* Pagination Bar */}
        <div className="p-4 bg-slate-900/60 border-t border-white/5 flex items-center justify-between text-xs text-slate-400">
          <div>
            Showing Page <span className="text-white font-bold">{page}</span> of <span className="text-white font-bold">{totalPages}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed text-slate-300"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-30 disabled:cursor-not-allowed text-slate-300"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Student Detail Drawer */}
      {selectedStudent && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex justify-end" onClick={() => setSelectedStudent(null)}>
          <div className="w-full max-w-md bg-[#0d131f] border-l border-white/10 h-full p-6 overflow-y-auto space-y-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">{selectedStudent.name}</h3>
                <p className="text-xs text-cyan-400 font-mono">{selectedStudent.student_id} • {selectedStudent.cohort}</p>
              </div>
              <button onClick={() => setSelectedStudent(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/80 border border-white/5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Current Risk Status:</span>
                <RiskBadge level={selectedStudent.risk_level} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Final Grade (G3):</span>
                <span className="text-base font-mono font-bold text-white">{selectedStudent.predicted_g3 || selectedStudent.G3 || '--'}/20</span>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Demographic & Family Profile</h4>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">School</span>
                  <span className="font-semibold text-slate-200">{selectedStudent.school === 'GP' ? 'Gabriel Pereira' : 'Mousinho da Silveira'}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">Age / Sex</span>
                  <span className="font-semibold text-slate-200">{selectedStudent.age} yrs • {selectedStudent.sex === 'F' ? 'Female' : 'Male'}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">Address</span>
                  <span className="font-semibold text-slate-200">{selectedStudent.address === 'U' ? 'Urban' : 'Rural'}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">Higher Ed Goal</span>
                  <span className="font-semibold text-slate-200 uppercase">{selectedStudent.higher}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Academic Factors</h4>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">Prior Failures</span>
                  <span className="font-semibold text-rose-400">{selectedStudent.failures}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">School Absences</span>
                  <span className="font-semibold text-amber-400">{selectedStudent.absences} days</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">Study Time</span>
                  <span className="font-semibold text-cyan-400">Level {selectedStudent.studytime}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <span className="text-slate-500 block text-[10px]">Family Support</span>
                  <span className="font-semibold text-slate-200 uppercase">{selectedStudent.famsup}</span>
                </div>
              </div>
            </div>

            <button
              onClick={(e) => handlePredict(selectedStudent._id || selectedStudent.student_id, e)}
              className="w-full py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition-all flex items-center justify-center gap-2"
            >
              <Brain className="w-4 h-4" />
              Re-Evaluate Early Warning Prediction
            </button>
          </div>
        </div>
      )}

      {/* Add New Student Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0d131f] border border-white/10 rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-400" />
                Enroll New Student Profile
              </h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStudent} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Student Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Gabriel Torres"
                  value={newStudent.name}
                  onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Cohort</label>
                  <select
                    value={newStudent.cohort}
                    onChange={(e) => setNewStudent({ ...newStudent, cohort: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white"
                  >
                    <option value="Mathematics">Mathematics</option>
                    <option value="Portuguese">Portuguese</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">School</label>
                  <select
                    value={newStudent.school}
                    onChange={(e) => setNewStudent({ ...newStudent, school: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white"
                  >
                    <option value="GP">GP (Gabriel Pereira)</option>
                    <option value="MS">MS (Mousinho da Silveira)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Study Time</label>
                  <select
                    value={newStudent.studytime}
                    onChange={(e) => setNewStudent({ ...newStudent, studytime: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-white"
                  >
                    <option value={1}>&lt; 2 hrs</option>
                    <option value={2}>2 - 5 hrs</option>
                    <option value={3}>5 - 10 hrs</option>
                    <option value={4}>&gt; 10 hrs</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Failures</label>
                  <select
                    value={newStudent.failures}
                    onChange={(e) => setNewStudent({ ...newStudent, failures: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-white"
                  >
                    <option value={0}>0 failures</option>
                    <option value={1}>1 failure</option>
                    <option value={2}>2 failures</option>
                    <option value={3}>3+ failures</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Absences</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    value={newStudent.absences}
                    onChange={(e) => setNewStudent({ ...newStudent, absences: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-white"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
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
