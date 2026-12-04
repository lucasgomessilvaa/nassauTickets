import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Monitor, ShieldCheck, Ticket, Clock } from 'lucide-react';
import { apiRequest } from '../services/api';
import { StatusBanner } from '../components/StatusBanner';

export function HomePage() {
  const [health, setHealth] = useState(null);
  const [offlineError, setOfflineError] = useState('');

  useEffect(() => {
    apiRequest('/health')
      .then((data) => {
        setHealth(data);
        setOfflineError('');
      })
      .catch((err) => {
        setOfflineError(err.message);
      });
  }, []);

  return (
    <div>
      <section className="card" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ margin: '0 0 0.35rem', color: 'var(--navy)' }}>nassauTickets</h1>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Controle de atendimento do Laboratório de Análises Clínicas · Expediente das 07h às 17h
          </p>
        </div>
        {health && (
          <div className="badge SG" style={{ fontSize: '0.85rem', padding: '0.45rem 0.9rem' }}>
            <Clock size={16} />
            {health.operatingHours?.open
              ? 'Expediente em andamento (07h–17h)'
              : 'Fora do expediente (07h–17h)'}
          </div>
        )}
      </section>

      {offlineError && <StatusBanner type="error" message={offlineError} />}

      <div className="grid-3">
        <Link to="/totem" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Ticket size={32} color="var(--teal)" />
          <h2 style={{ margin: '0.75rem 0 0.35rem', color: 'var(--navy)' }}>Totem de Senhas</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Retire sua senha Prioritária (SP), Geral (SG) ou Retirada de Exames (SE) sem necessidade de cadastro.
          </p>
        </Link>

        <Link to="/painel" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Monitor size={32} color="var(--navy)" />
          <h2 style={{ margin: '0.75rem 0 0.35rem', color: 'var(--navy)' }}>Painel de Chamadas</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Acompanhe em tempo real a senha chamada, guichê correspondente, áudio e as 5 últimas chamadas.
          </p>
        </Link>

        <Link to="/login" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
          <ShieldCheck size={32} color="var(--se)" />
          <h2 style={{ margin: '0.75rem 0 0.35rem', color: 'var(--navy)' }}>Atendente / Gestor</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Acesso restrito para chamar senhas no guichê, gerenciar atendimentos, guichês, usuários e relatórios.
          </p>
        </Link>
      </div>
    </div>
  );
}
