import axios from 'axios';
import { getVisitorId, getSessionId, collectClientDeviceMeta } from './telemetry';

// Generate or retrieve persistent browser workspace ID so public visitors never collide
export function getWorkspaceId() {
  let wsId = localStorage.getItem('sp_workspace_id');
  if (!wsId) {
    wsId = 'ws_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    try {
      localStorage.setItem('sp_workspace_id', wsId);
    } catch (e) {
      // ignore storage failure
    }
  }
  return wsId;
}

let inMemorySnapshot = null;
let activeDatasetMeta = {
  id: (() => {
    try {
      return sessionStorage.getItem('sp_active_dataset_id') || null;
    } catch {
      return null;
    }
  })(),
  version: (() => {
    try {
      return sessionStorage.getItem('sp_active_dataset_ver') || null;
    } catch {
      return null;
    }
  })()
};

try {
  const cachedSnap = sessionStorage.getItem('sp_active_snapshot');
  if (cachedSnap) inMemorySnapshot = JSON.parse(cachedSnap);
} catch {
  inMemorySnapshot = null;
}

export function recordActiveDatasetSelection(datasetId, datasetVersion, snapshot = null) {
  const nextId = datasetId || activeDatasetMeta.id;
  const nextVer = datasetVersion || (nextId === activeDatasetMeta.id ? activeDatasetMeta.version : null);
  activeDatasetMeta = {
    id: nextId,
    version: nextVer
  };
  try {
    if (activeDatasetMeta.id) sessionStorage.setItem('sp_active_dataset_id', activeDatasetMeta.id);
    if (activeDatasetMeta.version) sessionStorage.setItem('sp_active_dataset_ver', activeDatasetMeta.version);
    else sessionStorage.removeItem('sp_active_dataset_ver');
  } catch {
    // ignore
  }
  if (snapshot) {
    inMemorySnapshot = snapshot;
    try {
      if ((snapshot.csv_text || '').length <= 2_500_000) {
        sessionStorage.setItem('sp_active_snapshot', JSON.stringify(snapshot));
      }
    } catch {
      // fallback safely to in-memory snapshot only
    }
  } else if (datasetVersion && String(datasetVersion).startsWith('preset:')) {
    inMemorySnapshot = { dataset_id: nextId, version: datasetVersion };
    try {
      sessionStorage.removeItem('sp_active_snapshot');
    } catch {
      // ignore
    }
  } else if (datasetId && inMemorySnapshot?.dataset_id && inMemorySnapshot.dataset_id !== datasetId) {
    inMemorySnapshot = null;
    try {
      sessionStorage.removeItem('sp_active_snapshot');
    } catch {
      // ignore
    }
  }
}

function captureSnapshotPayload(resData) {
  const body = resData?.data || resData;
  if (!body) return;
  if (body.workspace_snapshot) {
    recordActiveDatasetSelection(
      body.workspace_snapshot.dataset_id,
      body.workspace_snapshot.version,
      body.workspace_snapshot
    );
  } else if (body.active_dataset_id) {
    recordActiveDatasetSelection(
      body.active_dataset_id,
      body.dataset_version || body.version || null,
      null
    );
  }
}

const api = axios.create({
  baseURL: '/api',
  timeout: 55000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Attach workspace + active dataset + visitor/session telemetry headers on every request
// (Authentication JWT lives strictly inside the HttpOnly SameSite=Lax sp_session cookie.)
api.interceptors.request.use((config) => {
  config.headers = config.headers || {};
  config.headers['X-Workspace-Id'] = getWorkspaceId();
  config.headers['x-sp-visitor-id'] = getVisitorId();
  config.headers['x-sp-session-id'] = getSessionId();
  if (activeDatasetMeta.id) config.headers['X-Dataset-Id'] = activeDatasetMeta.id;
  if (activeDatasetMeta.version) config.headers['X-Dataset-Version'] = activeDatasetMeta.version;
  return config;
});

let pendingSyncPromise = null;

// Handle Vercel serverless cold container re-hydration & expired auth transparently
api.interceptors.response.use(
  (response) => {
    if (
      response.config?.url?.includes('/ml/dataset/upload') ||
      response.config?.url?.includes('/ml/cleaning/run') ||
      response.config?.url?.includes('/ml/cleaning/reset') ||
      response.config?.url?.includes('/ml/dataset/configure') ||
      response.config?.url?.includes('/ml/cohort/switch') ||
      response.config?.url?.includes('/ml/dataset/random') ||
      response.config?.url?.includes('/ml/models/load') ||
      response.config?.url?.includes('/ml/models/live-train') ||
      response.config?.url?.includes('/ml/workspace/sync')
    ) {
      captureSnapshotPayload(response.data);
    }
    return response;
  },
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    if (status === 401 && !original?.url?.includes('/auth/')) {
      try {
        localStorage.removeItem('campus_token');
        localStorage.removeItem('campus_user');
        window.dispatchEvent(new CustomEvent('sp-auth-expired'));
      } catch {
        // ignore
      }
      return Promise.reject(error);
    }
    let errCode = error.response?.data?.code;
    if (!errCode && status === 409 && error.response?.data instanceof Blob) {
      try {
        const txt = await error.response.data.text();
        errCode = JSON.parse(txt)?.code;
      } catch {
        errCode = null;
      }
    }
    if (
      status === 409 &&
      errCode === 'WORKSPACE_SYNC_REQUIRED' &&
      original &&
      !original._retriedWorkspaceSync
    ) {
      original._retriedWorkspaceSync = true;
      const snap =
        inMemorySnapshot && (!activeDatasetMeta.id || inMemorySnapshot.dataset_id === activeDatasetMeta.id)
          ? inMemorySnapshot
          : (activeDatasetMeta.id ? { dataset_id: activeDatasetMeta.id } : null);
      if (snap) {
        if (!pendingSyncPromise) {
          pendingSyncPromise = axios
            .post('/api/ml/workspace/sync', snap, {
              withCredentials: true,
              headers: {
                'Content-Type': 'application/json',
                'X-Workspace-Id': getWorkspaceId(),
                ...(activeDatasetMeta.id ? { 'X-Dataset-Id': activeDatasetMeta.id } : {}),
                ...(activeDatasetMeta.version ? { 'X-Dataset-Version': activeDatasetMeta.version } : {})
              }
            })
            .then((syncRes) => {
              captureSnapshotPayload(syncRes.data);
              return syncRes;
            })
            .finally(() => {
              pendingSyncPromise = null;
            });
        }
        await pendingSyncPromise;
        original.headers = original.headers || {};
        if (activeDatasetMeta.id) original.headers['X-Dataset-Id'] = activeDatasetMeta.id;
        if (activeDatasetMeta.version) original.headers['X-Dataset-Version'] = activeDatasetMeta.version;
        else delete original.headers['X-Dataset-Version'];
        return api(original);
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Authenticated / workspace-synced file download via Blob so Vercel cold starts retry seamlessly.
 */
export async function downloadFileWithWorkspace(apiSubPath, filename) {
  const cleanPath = apiSubPath.startsWith('/api/') ? apiSubPath.slice(4) : apiSubPath;
  const response = await api.get(cleanPath, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

// Core Telemetry & Auth
export const getStats = () => api.get('/stats').then(res => res.data);
export const getHealth = () => api.get('/health').then(res => res.data);

function withClientMeta(payload) {
  return {
    ...(payload || {}),
    visitor_id: getVisitorId(),
    session_id: getSessionId(),
    client_meta: collectClientDeviceMeta()
  };
}

export const loginAccount = (payload) => api.post('/auth/login', withClientMeta(payload)).then(res => res.data);
export const registerAccount = (payload) => api.post('/auth/register', withClientMeta(payload)).then(res => res.data);
export const getAuthProviders = () => api.get('/auth/providers').then(res => res.data);
export const getGoogleAuthConfig = () => api.get('/auth/google/config').then(res => res.data);
export const saveGoogleAuthConfig = (clientId) => api.post('/auth/google/config', { clientId }).then(res => res.data);
export const loginWithGoogleToken = (payload) => api.post('/auth/google', withClientMeta(payload)).then(res => res.data);
export const requestGoogleOtp = (payload) => api.post('/auth/google/send-otp', withClientMeta(payload)).then(res => res.data);
export const verifyGoogleOtp = (payload) => api.post('/auth/google/verify-otp', withClientMeta(payload)).then(res => res.data);
export const requestEmailOtp = (payload) => api.post('/auth/email/send-otp', withClientMeta(payload)).then(res => res.data);
export const verifyEmailOtp = (payload) => api.post('/auth/email/verify-otp', withClientMeta(payload)).then(res => res.data);
export const requestPhoneOtp = (payload) => api.post('/auth/phone/send-otp', withClientMeta(payload)).then(res => res.data);
export const verifyPhoneOtp = (payload) => api.post('/auth/phone/verify-otp', withClientMeta(payload)).then(res => res.data);
export const checkAuthSession = () => api.get('/auth/me').then(res => res.data);
export const logoutAccount = () => api.post('/auth/logout').then(res => res.data);
export const getUserProfile = () => api.get('/auth/profile').then(res => res.data);
export const updateUserProfile = (payload) => api.put('/auth/profile', withClientMeta(payload)).then(res => res.data);

export const isPortalAdmin = (user) => Boolean(
  user &&
  user.role === 'admin' &&
  String(user.email || '').trim().toLowerCase() === 'shreyasgoyal2007work@gmail.com' &&
  ['email', 'google'].includes(String(user.authProvider || '').trim().toLowerCase())
);

// Owner Admin Visitor, Location, Device & Activity Telemetry
export const getTelemetrySummary = (params) => api.get('/telemetry/summary', { params }).then(res => res.data);
export const sendTelemetryDigestNow = (date) => api.post('/telemetry/send-digest', { date }).then(res => res.data);
export const clearTelemetryLogs = (date) => api.delete('/telemetry/logs', { params: { date } }).then(res => res.data);
export const downloadTelemetryCsv = (date) => downloadFileWithWorkspace(
  `/api/telemetry/export${date ? `?date=${encodeURIComponent(date)}` : ''}`,
  `visitor_activity_${date || 'today'}.csv`
);

// Students CRUD (built-in Document Store / fallback)
export const getStudents = (params) => api.get('/students', { params }).then(res => res.data);
export const createStudent = (data) => api.post('/students', data).then(res => res.data);
export const deleteStudent = (id) => api.delete(`/students/${id}`).then(res => res.data);
export const predictStudent = (id, mode = 'early_warning') => api.post(`/students/${id}/predict`, { mode }).then(res => res.data);

// Prediction History
export const getPredictions = (params) => api.get('/predictions', { params }).then(res => res.data);
export const makePrediction = (data) => api.post('/predictions', data).then(res => res.data);
export const deletePrediction = (id) => api.delete(`/predictions/${id}`).then(res => res.data);

// Multi-Format Dataset Management & Cleaning
export const getMLState = () => api.get('/ml/state').then(res => {
  if (res.data?.success && res.data?.data?.active_dataset_id) {
    recordActiveDatasetSelection(res.data.data.active_dataset_id, res.data.data.dataset_version, null);
  }
  return res.data;
});
export const getDatasetsCatalog = () => api.get('/ml/datasets/list').then(res => res.data);
export const getDatasetRecords = (params) => api.get('/ml/dataset/records', { params }).then(res => res.data);
export const getDashboardSummary = () => api.get('/ml/dashboard-summary').then(res => res.data);
export const getMLDatasets = () => api.get('/ml/datasets').then(res => res.data);
export const switchCohort = (dataset_id) => api.post('/ml/cohort/switch', { dataset_id }).then(res => res.data);
export const selectRandomDataset = (params) => api.post('/ml/dataset/random', params || {}).then(res => res.data);
export const configureDataset = (params) => api.post('/ml/dataset/configure', params).then(res => res.data);
export const deleteDatasetById = (id) => api.delete(`/ml/dataset/${encodeURIComponent(id)}`).then(res => res.data);

// Live Training & Saved Model Folder Management (Trained_Models/)
export const liveTrainSelectedModel = (params) => api.post('/ml/models/live-train', params || {}).then(res => res.data);
export const getSavedModelsList = () => api.get('/ml/models/saved').then(res => res.data);
export const loadSavedModelById = (dataset_id) => api.post('/ml/models/load', { dataset_id }).then(res => res.data);
export const deleteSavedModelById = (dataset_id) => api.delete(`/ml/models/saved/${encodeURIComponent(dataset_id)}`).then(res => res.data);

export const uploadDatasetFile = (file, datasetName, sheetName) => {
  const formData = new FormData();
  formData.append('file', file);
  if (datasetName) formData.append('dataset_name', datasetName);
  if (sheetName) formData.append('sheet_name', sheetName);
  return api.post('/ml/dataset/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }).then(res => res.data);
};

// Cleaning & Training
export const runDataCleaning = (params) => api.post('/ml/cleaning/run', params || {}).then(res => res.data);
export const resetDataCleaning = () => api.post('/ml/cleaning/reset').then(res => res.data);
export const trainAllModels = (params) => api.post('/ml/train-all', params || {}).then(res => res.data);

// Analytics, Chart Image Studio & Modeling Endpoints
export const getMLEda = (params) => api.get('/ml/eda', { params }).then(res => res.data);
export const generateChartImageApi = (params) => api.post('/ml/charts/generate', params).then(res => res.data);
export const runSimpleRegression = (params) => api.post('/ml/regression/simple', params).then(res => res.data);
export const runMultipleRegression = (params) => api.post('/ml/regression/multiple', params).then(res => res.data);
export const trainClassifiers = (params) => api.post('/ml/classification/train', params).then(res => res.data);
export const auditFairness = (demographic_col) => api.post('/ml/fairness/audit', { demographic_col }).then(res => res.data);
export const runClustering = (params) => api.post('/ml/clustering/run', params).then(res => res.data);
export const runEnsembleCV = (params) => api.post('/ml/ensemble/cv', params).then(res => res.data);

export default api;
