/**
 * Client-side visitor, browser/device metadata, and activity beacon.
 * Only sends standard browser-permitted properties (screen size, language, timezone, platform)
 * alongside pseudonymous session/visitor IDs. Hardware MAC addresses are never accessible in browsers.
 */

const VISITOR_KEY = 'sp_telemetry_visitor_id';
const SESSION_KEY = 'sp_telemetry_session_id';

function randomToken(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getVisitorId() {
  try {
    let vid = localStorage.getItem(VISITOR_KEY);
    if (!vid) {
      vid = randomToken('vis');
      localStorage.setItem(VISITOR_KEY, vid);
    }
    return vid;
  } catch {
    return randomToken('vis');
  }
}

export function getSessionId() {
  try {
    let sid = sessionStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid = randomToken('ses');
      sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return randomToken('ses');
  }
}

export function collectClientDeviceMeta() {
  if (typeof window === 'undefined') return {};
  let tz = '';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    tz = '';
  }
  return {
    screen: window.screen ? `${window.screen.width}x${window.screen.height}` : '',
    language: navigator.language || '',
    timezone: tz,
    platform: navigator.platform || ''
  };
}

export function getTelemetryHeaders() {
  return {
    'x-sp-visitor-id': getVisitorId(),
    'x-sp-session-id': getSessionId()
  };
}

export function trackTelemetryEvent({
  eventType = 'page_visit',
  pageOrTab = '/',
  actionDetail = '',
  datasetName = ''
} = {}) {
  try {
    const token = localStorage.getItem('campus_token');
    const payload = {
      event_type: eventType,
      page_or_tab: pageOrTab,
      action_detail: actionDetail,
      dataset_name: datasetName,
      visitor_id: getVisitorId(),
      session_id: getSessionId(),
      client_meta: collectClientDeviceMeta()
    };

    const headers = {
      'Content-Type': 'application/json',
      ...getTelemetryHeaders()
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    fetch('/api/telemetry/track', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  } catch {
    // non-blocking telemetry
  }
}
