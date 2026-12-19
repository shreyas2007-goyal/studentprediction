import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserCheck,
  ShieldAlert,
  Activity,
  Mail,
  Download,
  RefreshCw,
  Trash2,
  Globe,
  Monitor,
  Clock,
  Info,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import {
  getTelemetrySummary,
  sendTelemetryDigestNow,
  downloadTelemetryCsv,
  clearTelemetryLogs,
  isPortalAdmin
} from '../services/api';

function formatIstToday() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function AdminActivity({ currentUser }) {
  const [selectedDate, setSelectedDate] = useState(formatIstToday);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'signed_in' | 'guest'

  const loadSummary = useCallback(async (dateVal = selectedDate) => {
    setLoading(true);
    try {
      const res = await getTelemetrySummary({ date: dateVal, limit: 150 });
      if (res?.success) {
        setSummary(res.data);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.error || err.message || 'Could not load visitor audit log.'
      });
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    loadSummary(selectedDate);
  }, [selectedDate, loadSummary]);

  const handleSendDigest = async () => {
    setSendingDigest(true);
    setFeedback(null);
    try {
      const res = await sendTelemetryDigestNow(selectedDate);
      if (res?.success) {
        setFeedback({
          type: 'success',
          text: `Daily visitor & activity report (HTML + CSV) sent to ${res.data?.recipient || 'owner email'}!`
        });
        await loadSummary(selectedDate);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.error || err.message || 'Failed to dispatch digest email.'
      });
    } finally {
      setSendingDigest(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadTelemetryCsv(selectedDate);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.error || err.message || 'CSV export failed.'
      });
    }
  };

  const handleClear = async () => {
    if (!window.confirm(`Clear visitor & activity logs stored for ${selectedDate}?`)) return;
    try {
      const res = await clearTelemetryLogs(selectedDate);
      setFeedback({ type: 'success', text: `Cleared ${res?.removed ?? 0} log records for ${selectedDate}.` });
      await loadSummary(selectedDate);
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.error || err.message || 'Clear failed.' });
    }
  };

  if (!isPortalAdmin(currentUser)) {
    return (
      <div className="sa-card p-6 text-center text-sm text-[#64748B]">
        Restricted: Only the authorized administrator account (<code>shreyasgoyal2007work@gmail.com</code>) can access the Admin Portal.
      </div>
    );
  }

  const kpis = summary?.kpis || {
    visitors_checking_app: 0,
    total_sessions: 0,
    signed_in_users: 0,
    total_signins: 0,
    failed_logins: 0,
    tracked_actions: 0
  };

  const sessions = (summary?.sessions || []).filter((s) => {
    if (filterMode === 'signed_in') return Boolean(s.signed_in);
    if (filterMode === 'guest') return !s.signed_in;
    return true;
  });

  const events = summary?.events || [];
  const devicesMix = summary?.breakdowns?.devices || [];
  const locationsMix = summary?.breakdowns?.locations || [];
  const tabsMix = summary?.breakdowns?.tabs || [];
  const digestRuns = summary?.digest_runs || [];

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="sa-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-[#EEF0FE] text-[#5267F2] text-[10px] font-bold uppercase tracking-wider mb-1.5">
            Admin Portal Access · {summary?.admin_email || currentUser?.email}
          </div>
          <h2 className="text-lg font-extrabold text-[#1D2433]">Visitor, Device & Sign-In Activity Monitor</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Scheduled daily 11:30 PM IST digest emails to <strong>{summary?.owner_email || 'configured report inbox'}</strong> ({summary?.storage_mode || 'SQLite'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Filter telemetry by date"
            className="px-3 py-2 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-xs font-semibold text-[#1D2433]"
          />
          <button
            type="button"
            onClick={() => loadSummary(selectedDate)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F6FA] hover:bg-[#E8ECF5] border border-[#E5EAF3] text-xs font-bold text-[#1D2433] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EAF8F1] hover:bg-[#D5F2E3] border border-[#CAEDDC] text-xs font-bold text-[#289E68]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await downloadTelemetryCsv('all');
              } catch (err) {
                setFeedback({ type: 'error', text: err.response?.data?.error || err.message || 'All-dates CSV export failed.' });
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EEF0FE] hover:bg-[#DFE4FD] border border-[#D4DBFD] text-xs font-bold text-[#5267F2]"
            title="Download visitor and activity logs across all dates"
          >
            <Download className="w-3.5 h-3.5" />
            All Dates CSV
          </button>
          <button
            type="button"
            onClick={handleSendDigest}
            disabled={sendingDigest}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white text-xs font-bold shadow-sm disabled:opacity-60"
          >
            <Mail className="w-3.5 h-3.5" />
            {sendingDigest ? 'Sending Digest...' : 'Send Digest to Mail'}
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[#FCEFEB] hover:bg-[#F9DFD8] border border-[#F8D4CD] text-xs font-bold text-[#D95344]"
            title="Clear selected date logs"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#EAF8F1] border-[#B6E8CF] text-[#1E7C50]'
              : 'bg-[#FCEFEB] border-[#F8D4CD] text-[#C84333]'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Technical Boundary Banner */}
      <div className="px-4 py-3 rounded-2xl bg-[#F7F9FC] border border-[#E5EAF3] text-[11px] text-[#525E75] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#5267F2] flex-shrink-0 mt-0.5" />
        <div>
          <strong>Storage &amp; Browser Boundary:</strong> Active Backend: <strong>{summary?.storage_mode || 'SQLite'}</strong>. Captures IP address, approximate Vercel Edge city/region/country, OS, browser, device type, screen resolution, timezone, and full session activity.
          Hardware <strong>MAC addresses are not exposed</strong> over HTTPS or browser APIs and are never fabricated.
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="pastel-kpi-lavender rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#8574F7] flex items-center justify-center text-white flex-shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#1D2433] tabular-nums">{kpis.visitors_checking_app}</p>
            <p className="text-[11px] font-medium text-[#525E75]">
              Visitors Checking App ({kpis.total_sessions} sessions)
            </p>
          </div>
        </div>

        <div className="pastel-kpi-mint rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#41C787] flex items-center justify-center text-white flex-shrink-0">
            <UserCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#1D2433] tabular-nums">{kpis.signed_in_users}</p>
            <p className="text-[11px] font-medium text-[#525E75]">
              Signed-In Users ({kpis.total_signins} logins)
            </p>
          </div>
        </div>

        <div className="pastel-kpi-coral rounded-2xl p-4 flex items-center gap-3.5 shadow-soft">
          <div className="w-10 h-10 rounded-full bg-[#EE786A] flex items-center justify-center text-white flex-shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#1D2433] tabular-nums">{kpis.failed_logins}</p>
            <p className="text-[11px] font-medium text-[#525E75]">Failed Login / OTP Attempts</p>
          </div>
        </div>

        <div className="sa-card rounded-2xl p-4 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-full bg-[#5267F2] flex items-center justify-center text-white flex-shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <p className="text-2xl font-extrabold text-[#1D2433] tabular-nums">{kpis.tracked_actions}</p>
            <p className="text-[11px] font-medium text-[#525E75]">Tracked User Actions Today</p>
          </div>
        </div>
      </div>

      {/* Breakdown Mini-Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="sa-card p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#525E75] flex items-center gap-1.5">
            <Monitor className="w-3.5 h-3.5 text-[#5267F2]" /> Device & OS Mix
          </h3>
          {devicesMix.length === 0 ? (
            <p className="text-xs text-[#8A94A6]">No sessions yet.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {devicesMix.slice(0, 6).map((d) => (
                <li key={d.label} className="flex items-center justify-between">
                  <span className="text-[#1D2433] truncate pr-2">{d.label}</span>
                  <span className="font-bold text-[#5267F2] tabular-nums">{d.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="sa-card p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#525E75] flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#41C787]" /> Locations Seen
          </h3>
          {locationsMix.length === 0 ? (
            <p className="text-xs text-[#8A94A6]">No location data yet.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {locationsMix.slice(0, 6).map((loc) => (
                <li key={loc.label} className="flex items-center justify-between">
                  <span className="text-[#1D2433] truncate pr-2">{loc.label}</span>
                  <span className="font-bold text-[#289E68] tabular-nums">{loc.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="sa-card p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#525E75] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#8574F7]" /> Top Features / Tabs Used
          </h3>
          {tabsMix.length === 0 ? (
            <p className="text-xs text-[#8A94A6]">No feature events yet.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {tabsMix.slice(0, 6).map((t) => (
                <li key={t.label} className="flex items-center justify-between">
                  <span className="text-[#1D2433] truncate pr-2">{t.label}</span>
                  <span className="font-bold text-[#8574F7] tabular-nums">{t.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Visitors & Devices Table */}
      <div className="sa-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-[#1D2433]">
            Visitor Sessions, Locations, IP Addresses & Devices ({sessions.length})
          </h3>
          <div className="inline-flex p-1 rounded-xl bg-[#F4F6FA] border border-[#E5EAF3] text-[11px] font-bold">
            {[
              { id: 'all', label: 'All Visitors' },
              { id: 'signed_in', label: 'Signed-In Only' },
              { id: 'guest', label: 'Guests' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  filterMode === f.id ? 'bg-[#5267F2] text-white' : 'text-[#525E75] hover:text-[#1D2433]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E5EAF3] text-[#8A94A6] uppercase text-[10px]">
                <th className="py-2 pr-3">Visitor / Signed-In User</th>
                <th className="py-2 pr-3">Auth Method</th>
                <th className="py-2 pr-3">IP Address</th>
                <th className="py-2 pr-3">Location</th>
                <th className="py-2 pr-3">Device / OS / Browser</th>
                <th className="py-2 pr-3">Screen · TZ</th>
                <th className="py-2 pr-3">What They Were Doing</th>
                <th className="py-2">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F7]">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-[#8A94A6]">
                    No sessions logged for {selectedDate}.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.session_id} className="hover:bg-[#F9FAFD]">
                    <td className="py-2.5 pr-3">
                      {s.signed_in ? (
                        <div>
                          <p className="font-bold text-[#1D2433]">{s.user_name || s.user_id}</p>
                          <p className="text-[10px] text-[#5267F2]">{s.user_email}</p>
                        </div>
                      ) : (
                        <div>
                          <p className="font-semibold text-[#64748B]">Guest (Not Signed In)</p>
                          <p className="text-[10px] text-[#94A3B8] font-mono">{s.visitor_id}</p>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="px-2 py-0.5 rounded-full bg-[#EEF0FE] text-[#5267F2] font-semibold text-[10px] capitalize">
                        {s.auth_provider || 'visitor'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[#1D2433]">{s.ip_address}</td>
                    <td className="py-2.5 pr-3 text-[#525E75]">{s.location_label || '-'}</td>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-[#1D2433]">
                        {s.device_type} · {s.os_name}
                      </p>
                      <p className="text-[10px] text-[#64748B]">{s.browser_name}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] text-[#525E75]">
                      {s.screen_resolution || '-'}
                      {s.client_timezone ? ` · ${s.client_timezone}` : ''}
                    </td>
                    <td className="py-2.5 pr-3 text-[#1D2433] max-w-[210px] truncate" title={s.last_action}>
                      {s.last_action || '-'} ({s.event_count} events)
                    </td>
                    <td className="py-2.5 text-[10px] text-[#64748B] whitespace-nowrap">{s.last_seen_at}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Activity Timeline + Digest History */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="sa-card p-5 xl:col-span-2 space-y-3">
          <h3 className="text-sm font-extrabold text-[#1D2433]">Detailed Activity Timeline ({events.length})</h3>
          <div className="overflow-x-auto max-h-[360px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-[#E5EAF3] text-[#8A94A6] uppercase text-[10px]">
                  <th className="py-2 pr-3">Time (IST)</th>
                  <th className="py-2 pr-3">User / Guest</th>
                  <th className="py-2 pr-3">Event</th>
                  <th className="py-2 pr-3">Tab / Action</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F7]">
                {events.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#8A94A6]">
                      No activity events captured for {selectedDate}.
                    </td>
                  </tr>
                ) : (
                  events.slice(0, 100).map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#F9FAFD]">
                      <td className="py-2 pr-3 text-[10px] text-[#64748B] whitespace-nowrap">{ev.timestamp}</td>
                      <td className="py-2 pr-3 text-[#1D2433]">
                        {ev.user_email || ev.user_name || (
                          <span className="text-[#94A3B8] font-mono">{ev.visitor_id}</span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="px-2 py-0.5 rounded-full bg-[#F4F6FA] border border-[#E5EAF3] font-semibold text-[10px]">
                          {ev.event_type}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-semibold text-[#5267F2]">{ev.page_or_tab}</td>
                      <td className="py-2 text-[#525E75] max-w-[260px] truncate" title={ev.action_detail}>
                        {ev.action_detail}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sa-card p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#1D2433]">Daily Email Digest Runs</h3>
          {digestRuns.length === 0 ? (
            <p className="text-xs text-[#8A94A6]">
              No daily digest emails sent yet. Click <strong>Send Digest to Mail</strong> above to test immediate delivery, or wait for the 11:30 PM IST Cron run.
            </p>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {digestRuns.map((run) => (
                <div key={run.id} className="p-3 rounded-xl bg-[#F7F9FC] border border-[#E5EAF3] text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1D2433]">{run.ist_date}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        run.status === 'sent'
                          ? 'bg-[#EAF8F1] text-[#289E68]'
                          : 'bg-[#FCEFEB] text-[#D95344]'
                      }`}
                    >
                      {run.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#525E75]">
                    {run.unique_visitors} visitors · {run.signed_in_users} signed in · {run.total_events} events
                  </p>
                  <p className="text-[10px] text-[#8A94A6]">
                    {run.trigger_source} &rarr; {run.sent_at}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
