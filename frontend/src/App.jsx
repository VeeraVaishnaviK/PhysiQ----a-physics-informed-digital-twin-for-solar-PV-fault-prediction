import React, { useEffect, useState } from 'react';
import Layout from './components/Layout';
import LiveMonitor from './pages/LiveMonitor';
import WhatIfLab from './pages/WhatIfLab';
import DiagnosisPanel from './pages/DiagnosisPanel';
import BenchmarkPage from './pages/BenchmarkPage';
import RulPage from './pages/RulPage';
import PhysicsExplained from './pages/PhysicsExplained';
import { fetchHealth } from './api/client';

export default function App() {
  const [activePage, setActivePage] = useState('live');
  const [backendStatus, setBackendStatus] = useState('checking');
  const [curveForDiagnosis, setCurveForDiagnosis] = useState(null);

  useEffect(() => {
    const check = () => {
      fetchHealth()
        .then((res) => setBackendStatus(res.status === 'ok' ? 'ok' : 'offline'))
        .catch(() => setBackendStatus('offline'));
    };
    check();
    const id = setInterval(check, 10000);
    return () => clearInterval(id);
  }, []);

  const handleSendToDiagnose = (curvePayload) => {
    setCurveForDiagnosis(curvePayload);
    setActivePage('diagnose');
  };

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      backendStatus={backendStatus}
    >
      {activePage === 'live' && <LiveMonitor />}
      {activePage === 'whatif' && <WhatIfLab onSendToDiagnose={handleSendToDiagnose} />}
      {activePage === 'diagnose' && <DiagnosisPanel initialCurve={curveForDiagnosis} />}
      {activePage === 'benchmark' && <BenchmarkPage />}
      {activePage === 'rul' && <RulPage />}
      {activePage === 'physics' && <PhysicsExplained />}
    </Layout>
  );
}
