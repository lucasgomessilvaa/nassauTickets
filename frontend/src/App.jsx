import { useCallback, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { useWebSocket } from './hooks/useWebSocket';
import { Navbar } from './components/Navbar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { HomePage } from './pages/HomePage';
import { TotemPage } from './pages/TotemPage';
import { PanelPage } from './pages/PanelPage';
import { LoginPage } from './pages/LoginPage';
import { AttendantPage } from './pages/AttendantPage';
import { AdminPage } from './pages/AdminPage';

function AppShell() {
  const listenersRef = useRef(new Set());

  const handleWsMessage = useCallback((message) => {
    for (const listener of listenersRef.current) {
      listener(message);
    }
  }, []);

  const subscribeWs = useCallback((listener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const wsStatus = useWebSocket(handleWsMessage);

  return (
    <div className="app-shell">
      <Navbar wsStatus={wsStatus} />
      <main className="container">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/totem" element={<TotemPage />} />
          <Route
            path="/painel"
            element={<PanelPage subscribeWs={subscribeWs} wsStatus={wsStatus} />}
          />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/atendente"
            element={
              <ProtectedRoute allowedRoles={['ATTENDANT', 'MANAGER']}>
                <AttendantPage subscribeWs={subscribeWs} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/gestor"
            element={
              <ProtectedRoute allowedRoles={['MANAGER']}>
                <AdminPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
