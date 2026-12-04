import { NavLink, useNavigate } from 'react-router-dom';
import { Activity, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function Navbar({ wsStatus }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <header className="topbar no-print">
      <NavLink to="/" className="brand">
        <span className="brand-mark">
          <Activity size={20} />
        </span>
        <div>
          <div>nassauTickets</div>
          <div style={{ fontSize: '0.72rem', fontWeight: 400, opacity: 0.8 }}>
            Laboratório de Análises Clínicas
          </div>
        </div>
      </NavLink>

      <nav className="nav-links" aria-label="Navegação principal">
        <NavLink to="/totem" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Totem
        </NavLink>
        <NavLink to="/painel" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Painel
        </NavLink>
        {user ? (
          <>
            <NavLink to="/atendente" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Atendimento
            </NavLink>
            {user.role === 'MANAGER' && (
              <NavLink to="/gestor" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                Gestão
              </NavLink>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="nav-link"
              style={{ background: 'transparent', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <LogOut size={15} />
              Sair ({user.username})
            </button>
          </>
        ) : (
          <NavLink to="/login" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Área do Atendente
          </NavLink>
        )}

        {wsStatus && (
          <span
            title={`Conexão em tempo real: ${wsStatus}`}
            style={{
              fontSize: '0.75rem',
              padding: '0.25rem 0.6rem',
              borderRadius: '999px',
              background: wsStatus === 'connected' ? 'rgba(16,185,129,0.22)' : 'rgba(245,158,11,0.25)',
              color: '#ffffff',
            }}
          >
            {wsStatus === 'connected' ? '● Tempo real' : '○ Reconectando'}
          </span>
        )}
      </nav>
    </header>
  );
}
