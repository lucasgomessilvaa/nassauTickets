import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { StatusBanner } from '../components/StatusBanner';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (user) {
    const target = user.role === 'MANAGER' ? '/gestor' : '/atendente';
    return <Navigate to={target} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const loggedUser = await login(username, password);
      const fromPath = location.state?.from?.pathname;
      const defaultPath = loggedUser.role === 'MANAGER' ? '/gestor' : '/atendente';
      navigate(fromPath || defaultPath, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 420, margin: '2rem auto' }}>
      <h1 style={{ margin: '0 0 0.35rem', color: 'var(--navy)' }}>Entrar no sistema</h1>
      <p style={{ margin: '0 0 1.25rem', color: 'var(--text-muted)' }}>
        Acesso exclusivo para atendentes e gestor do laboratório.
      </p>

      <StatusBanner type="error" message={error} />

      <form onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor="username">Usuário</label>
          <input
            id="username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            autoComplete="username"
            placeholder="Ex.: atendente1 ou gestor"
          />
        </div>

        <div className="form-field">
          <label htmlFor="password">Senha</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </div>

        <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
          <LogIn size={18} />
          {submitting ? 'Autenticando...' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
