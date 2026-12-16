import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json'
  }
});

// Core Telemetry & Auth
export const getStats = () => api.get('/stats').then(res => res.data);
export const getHealth = () => api.get('/health').then(res => res.data);

export const getCaptchaChallenge = () => api.get('/auth/captcha').then(res => res.data);
export const loginAccount = (payload) => api.post('/auth/login', payload).then(res => res.data);
export const registerAccount = (payload) => api.post('/auth/register', payload).then(res => res.data);
export const googleSsoLogin = (email) => api.post('/auth/google', { email }).then(res => res.data);
export const checkAuthSession = (token) => api.get('/auth/me', {
  headers: { Authorization: `Bearer ${token}` }
}).then(res => res.data);

// Students CRUD (built-in MongoDB / Document Store)
export const getStudents = (params) => api.get('/students', { params }).then(res => res.data);
export const createStudent = (data) => api.post('/students', data).then(res => res.data);
export const deleteStudent = (id) => api.delete(`/students/${id}`).then(res => res.data);
export const predictStudent = (id, mode = 'early_warning') => api.post(`/students/${id}/predict`, { mode }).then(res => res.data);

// Prediction History
export const getPredictions = (params) => api.get('/predictions', { params }).then(res => res.data);
export const makePrediction = (data) => api.post('/predictions', data).then(res => res.data);
export const deletePrediction = (id) => api.delete(`/predictions/${id}`).then(res => res.data);

// Multi-Format Dataset Management & Cleaning
export const getMLState = () => api.get('/ml/state').then(res => res.data);
export const getDatasetsCatalog = () => api.get('/ml/datasets/list').then(res => res.data);
export const getDatasetRecords = (params) => api.get('/ml/dataset/records', { params }).then(res => res.data);
export const getDashboardSummary = () => api.get('/ml/dashboard-summary').then(res => res.data);
export const getMLDatasets = () => api.get('/ml/datasets').then(res => res.data);
export const switchCohort = (dataset_id) => api.post('/ml/cohort/switch', { dataset_id }).then(res => res.data);
export const configureDataset = (params) => api.post('/ml/dataset/configure', params).then(res => res.data);
export const deleteDatasetById = (id) => api.delete(`/ml/dataset/${encodeURIComponent(id)}`).then(res => res.data);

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

// Analytics & Modeling Endpoints
export const getMLEda = () => api.get('/ml/eda').then(res => res.data);
export const runSimpleRegression = (params) => api.post('/ml/regression/simple', params).then(res => res.data);
export const runMultipleRegression = (params) => api.post('/ml/regression/multiple', params).then(res => res.data);
export const trainClassifiers = (params) => api.post('/ml/classification/train', params).then(res => res.data);
export const auditFairness = (demographic_col) => api.post('/ml/fairness/audit', { demographic_col }).then(res => res.data);
export const runClustering = (params) => api.post('/ml/clustering/run', params).then(res => res.data);
export const runEnsembleCV = (params) => api.post('/ml/ensemble/cv', params).then(res => res.data);

export default api;
