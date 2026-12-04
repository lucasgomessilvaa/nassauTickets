import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { StatusBanner } from './StatusBanner';

export function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="card">Validando sessão...</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="card" style={{ maxWidth: 560, margin: '2rem auto' }}>
        <StatusBanner
          type="error"
          message="Acesso negado: seu perfil não possui permissão para acessar esta área."
        />
        <Link to="/atendente" className="btn btn-primary">
          Ir para Atendimento
        </Link>
      </div>
    );
  }

  return children;
}
