import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
export const WS_BASE_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:8000';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

export async function fetchHealth() {
  const { data } = await api.get('/health');
  return data;
}

export async function simulateCurve(payload) {
  const { data } = await api.post('/simulate', payload);
  return data;
}

export async function diagnoseCurve(payload) {
  const { data } = await api.post('/diagnose', payload);
  return data;
}

export async function fetchBenchmark() {
  const { data } = await api.get('/benchmark');
  return data;
}

export async function fetchRul() {
  const { data } = await api.get('/rul');
  return data;
}

export function createTelemetrySocket(onMessage, onStatus) {
  const ws = new WebSocket(`${WS_BASE_URL}/stream`);
  ws.onopen = () => onStatus?.('connected');
  ws.onclose = () => onStatus?.('disconnected');
  ws.onerror = () => onStatus?.('error');
  ws.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data);
      onMessage?.(parsed);
    } catch {
      // ignore malformed frames
    }
  };
  return ws;
}

export default api;
