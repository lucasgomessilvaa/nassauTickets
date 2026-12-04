import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useWebSocket } from './hooks/useWebSocket';
import { Navbar } from './components/Navbar';
import { HomePage } from './pages/HomePage';
import { TotemPage } from './pages/TotemPage';
import { PanelPage } from './pages/PanelPage';
import { LoginPage } from './pages/LoginPage';
import { AttendantPage } from './pages/AttendantPage';
import { AdminPage } from './pages/AdminPage';

function ProtectedRoute({ children, requireManager = false }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="card">Verificando sessão...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (requireManager && user.role !== 'MANAGER') {
    return <Navigate to="/atendente" replace />;
  }
  return children;
}

function AppShell() {
  const [lastWsMessage, setLastWsMessage] = useState(null);
  const wsStatus = useWebSocket((msg) => setLastWsMessage(msg));

  return (
    <div className="app-shell">
      <Navbar wsStatus={wsStatus} />
      <main className="container">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/totem" element={<TotemPage />} />
          <Route path="/painel" element={<PanelPage lastWsMessage={lastWsMessage} wsStatus={wsStatus} />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/atendente"
            element={
              <ProtectedRoute>
                <AttendantPage lastWsMessage={lastWsMessage} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/gestor"
            element={
              <ProtectedRoute requireManager>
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
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
