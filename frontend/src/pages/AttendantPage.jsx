import { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle, Play, RefreshCw, UserX } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../services/api';
import { StatusBanner } from '../components/StatusBanner';
import { TicketBadge } from '../components/TicketBadge';
import {
  STATUS_LABELS,
  formatDurationSeconds,
  formatTime,
  shortTicketCode,
} from '../utils/formatters';

export function AttendantPage({ subscribeWs }) {
  const { token, user } = useAuth();
  const [workspace, setWorkspace] = useState(null);
  const [selectedCounterId, setSelectedCounterId] = useState(() => localStorage.getItem('nassau_counter_id') || '');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadWorkspace = useCallback(async () => {
    try {
      const data = await apiRequest('/attendant/workspace', { token });
      setWorkspace(data);
      if (data.activeTicket?.counter_id) {
        setSelectedCounterId(String(data.activeTicket.counter_id));
      } else if (data.counters?.length > 0) {
        setSelectedCounterId((prev) => {
          if (prev && data.counters.some((c) => String(c.id) === prev)) {
            return prev;
          }
          const firstId = String(data.counters[0].id);
          localStorage.setItem('nassau_counter_id', firstId);
          return firstId;
        });
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) return loadWorkspace();
      return undefined;
    });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace]);

  useEffect(() => {
    if (!subscribeWs) return undefined;
    return subscribeWs((message) => {
      if (message && ['queue:update', 'ticket:called', 'panel:update'].includes(message.event)) {
        loadWorkspace();
      }
    });
  }, [subscribeWs, loadWorkspace]);

  const activeTicket = workspace?.activeTicket || null;

  useEffect(() => {
    if (activeTicket?.status !== 'EM_ATENDIMENTO' || !activeTicket?.service_started_at) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTicket?.status, activeTicket?.service_started_at]);

  const elapsedSeconds =
    activeTicket?.status === 'EM_ATENDIMENTO' && activeTicket?.service_started_at
      ? Math.max(0, Math.floor((nowMs - new Date(activeTicket.service_started_at).getTime()) / 1000))
      : 0;

  async function runAction(actionName, endpoint, body) {
    setBusyAction(actionName);
    setFeedback({ type: '', message: '' });
    try {
      const res = await apiRequest(endpoint, { method: 'POST', token, body });
      if (res.message && !res.ticket) {
        setFeedback({ type: 'warn', message: res.message });
      } else if (res.ticket) {
        setFeedback({
          type: 'success',
          message: `Senha ${res.ticket.code} atualizada para: ${STATUS_LABELS[res.ticket.status] || res.ticket.status}.`,
        });
      }
      await loadWorkspace();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setBusyAction('');
    }
  }

  if (loading) {
    return <div className="card">Carregando área de atendimento...</div>;
  }

  const queue = workspace?.queue || { SP: 0, SE: 0, SG: 0 };
  const counters = workspace?.counters || [];
  const recentCalls = workspace?.recentCalls || [];
  const isOutsideHours = workspace?.operatingHours && workspace.operatingHours.open === false;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--navy)' }}>Atendimento</h1>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Atendente: <strong>{user?.name}</strong> ({user?.role === 'MANAGER' ? 'Gestor' : 'Atendente'})
          </p>
        </div>

        <button type="button" className="btn btn-outline" onClick={loadWorkspace}>
          <RefreshCw size={16} />
          Atualizar
        </button>
      </div>

      {isOutsideHours && (
        <StatusBanner
          type="warn"
          message={`Fora do expediente (${workspace.operatingHours.startHour ?? 7}h às ${workspace.operatingHours.endHour ?? 17}h): novas chamadas bloqueadas. Você ainda pode concluir atendimentos já iniciados.`}
        />
      )}

      <StatusBanner type={feedback.type || 'error'} message={feedback.message} />

      <div className="grid-2" style={{ marginBottom: '1.25rem' }}>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.1rem', color: 'var(--navy)' }}>Seu guichê</h2>
          <div className="form-field">
            <label htmlFor="counter-select">Guichê de atendimento</label>
            <select
              id="counter-select"
              value={selectedCounterId}
              disabled={Boolean(activeTicket)}
              onChange={(e) => {
                setSelectedCounterId(e.target.value);
                localStorage.setItem('nassau_counter_id', e.target.value);
              }}
            >
              <option value="">Selecione...</option>
              {counters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <h3 style={{ margin: '1rem 0 0.6rem', fontSize: '0.98rem', color: 'var(--navy)' }}>Fila de espera</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {(['SP', 'SE', 'SG']).map((type) => (
              <div
                key={type}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.55rem 0.75rem',
                  borderRadius: 8,
                  background: 'var(--surface-alt)',
                }}
              >
                <TicketBadge type={type} />
                <strong className="mono" style={{ fontSize: '1.15rem' }}>
                  {queue[type] ?? 0}
                </strong>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.1rem', color: 'var(--navy)' }}>Senha em atendimento</h2>

          {!activeTicket ? (
            <div style={{ padding: '1rem 0' }}>
              <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
                Nenhuma senha ativa no seu guichê neste momento.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!selectedCounterId || Boolean(busyAction) || Boolean(isOutsideHours)}
                onClick={() =>
                  runAction('call-next', '/tickets/call-next', { counterId: Number(selectedCounterId) })
                }
              >
                <BellRing size={18} />
                {busyAction === 'call-next' ? 'Chamando...' : 'Chamar próxima senha'}
              </button>
            </div>
          ) : (
            <div>
              <div className="mono" style={{ fontSize: '2.6rem', fontWeight: 800, color: 'var(--navy)' }}>
                {shortTicketCode(activeTicket.code)}
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <TicketBadge type={activeTicket.type} />
                <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                  {activeTicket.counter_name} · Chamadas: {activeTicket.call_count}
                </span>
              </div>

              <p style={{ margin: '0.25rem 0 1rem', fontWeight: 600 }}>
                Estado atual: <span style={{ color: 'var(--teal)' }}>{STATUS_LABELS[activeTicket.status] || activeTicket.status}</span>
                {activeTicket.status === 'EM_ATENDIMENTO' && (
                  <span className="mono" style={{ marginLeft: '0.75rem', color: 'var(--navy)' }}>
                    · Tempo: {formatDurationSeconds(elapsedSeconds)}
                  </span>
                )}
              </p>

              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                {(activeTicket.status === 'CHAMADA' || activeTicket.status === 'CHAMADA_NOVAMENTE') && (
                  <button
                    type="button"
                    className="btn btn-teal"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAction('start', `/tickets/${activeTicket.id}/start`)}
                  >
                    <Play size={16} />
                    Iniciar atendimento
                  </button>
                )}

                {activeTicket.status === 'CHAMADA' && (
                  <button
                    type="button"
                    className="btn btn-warn"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAction('recall', `/tickets/${activeTicket.id}/recall`)}
                  >
                    <BellRing size={16} />
                    Chamar novamente
                  </button>
                )}

                {activeTicket.status === 'CHAMADA_NOVAMENTE' && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAction('no-show', `/tickets/${activeTicket.id}/no-show`)}
                  >
                    <UserX size={16} />
                    Marcar não compareceu
                  </button>
                )}

                {activeTicket.status === 'EM_ATENDIMENTO' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={Boolean(busyAction)}
                    onClick={() => runAction('finish', `/tickets/${activeTicket.id}/finish`)}
                  >
                    <CheckCircle size={16} />
                    Finalizar atendimento
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: '1.1rem', color: 'var(--navy)' }}>Histórico recente de chamadas</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Senha</th>
                <th>Tipo</th>
                <th>Guichê</th>
                <th>Estado</th>
                <th>Última chamada</th>
              </tr>
            </thead>
            <tbody>
              {recentCalls.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ color: 'var(--text-muted)' }}>
                    Nenhuma chamada registrada ainda.
                  </td>
                </tr>
              ) : (
                recentCalls.map((item) => (
                  <tr key={item.id}>
                    <td className="mono"><strong>{item.code}</strong></td>
                    <td><TicketBadge type={item.type} /></td>
                    <td>{item.counter_name || `Guichê ${item.counter_number}`}</td>
                    <td>{STATUS_LABELS[item.status] || item.status}</td>
                    <td>{formatTime(item.last_called_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
