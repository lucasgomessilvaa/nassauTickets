import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { apiRequest } from '../services/api';
import { announceTicketCall } from '../utils/speech';
import { STATUS_LABELS, formatTime, shortTicketCode, TICKET_TYPE_META } from '../utils/formatters';
import { TicketBadge } from '../components/TicketBadge';

export function PanelPage({ subscribeWs, wsStatus }) {
  const [panel, setPanel] = useState(null);
  const [clock, setClock] = useState(() => new Date());
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [isLastCall, setIsLastCall] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const [error, setError] = useState('');
  const audioRef = useRef(audioEnabled);
  const lastAnnouncedKeyRef = useRef('');

  useEffect(() => {
    audioRef.current = audioEnabled;
  }, [audioEnabled]);

  const triggerAudioIfNew = useCallback((ticket, lastCallFlag) => {
    if (!ticket) return;
    const key = `${ticket.id}:${ticket.call_count || 1}`;
    if (key === lastAnnouncedKeyRef.current) return;
    lastAnnouncedKeyRef.current = key;
    if (audioRef.current) {
      announceTicketCall(ticket, { isLastCall: lastCallFlag });
    }
  }, []);

  const loadPanel = useCallback(async () => {
    try {
      const data = await apiRequest('/panel');
      setPanel(data);
      setError('');
      if (data?.currentCall) {
        const lastCallFlag = data.currentCall.status === 'CHAMADA_NOVAMENTE';
        setIsLastCall(lastCallFlag);
        triggerAudioIfNew(data.currentCall, lastCallFlag);
      }
    } catch (err) {
      setError(err.message);
    }
  }, [triggerAudioIfNew]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) return loadPanel();
      return undefined;
    });
    const clockTimer = setInterval(() => setClock(new Date()), 1000);
    // Fallback de polling caso WebSocket oscile
    const pollTimer = setInterval(loadPanel, 15000);
    return () => {
      cancelled = true;
      clearInterval(clockTimer);
      clearInterval(pollTimer);
    };
  }, [loadPanel]);

  useEffect(() => {
    if (!subscribeWs) return undefined;
    return subscribeWs((message) => {
      const { event, payload } = message || {};
      if (event === 'ticket:called' && payload?.panel) {
        const lastCallFlag = Boolean(payload.isLastCall || payload.ticket?.status === 'CHAMADA_NOVAMENTE');
        setPanel(payload.panel);
        setIsLastCall(lastCallFlag);
        setPulseKey((k) => k + 1);
        setError('');
        if (payload.ticket) {
          triggerAudioIfNew(payload.ticket, lastCallFlag);
        }
      } else if (event === 'panel:update' && payload?.panel) {
        setPanel(payload.panel);
        setError('');
      }
    });
  }, [subscribeWs, triggerAudioIfNew]);

  const current = panel?.currentCall;
  const recentCalls = panel?.recentCalls || [];
  const effectiveLastCall = Boolean(isLastCall || current?.status === 'CHAMADA_NOVAMENTE');

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--navy)' }}>Painel de Chamadas</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>
              {clock.toLocaleTimeString('pt-BR')}
            </span>
            {panel?.operatingHours && (
              <span className={`badge ${panel.operatingHours.open ? 'SG' : 'SP'}`}>
                <Clock size={13} />
                {panel.operatingHours.open ? 'Expediente aberto (07h–17h)' : 'Fora do expediente (07h–17h)'}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          className={`btn ${audioEnabled ? 'btn-teal' : 'btn-primary'}`}
          onClick={() => {
            const next = !audioEnabled;
            setAudioEnabled(next);
            if (next && current) {
              announceTicketCall(current, { isLastCall: effectiveLastCall });
            }
          }}
        >
          {audioEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          {audioEnabled ? 'Áudio ativado' : 'Ativar áudio das chamadas'}
        </button>
      </div>

      {(error || wsStatus === 'offline') && (
        <div className="banner warn" role="alert">
          <WifiOff size={18} />
          <span>
            {error || 'Conexão em tempo real instável. Tentando reconectar automaticamente...'}
          </span>
        </div>
      )}

      <div className="panel-screen" aria-live="polite">
        <div key={pulseKey} className={`panel-hero ${current ? 'pulse' : ''}`}>
          {current ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
                <TicketBadge type={current.type} />
                {effectiveLastCall && (
                  <span className="badge" style={{ background: '#f59e0b', color: '#111827' }}>
                    ÚLTIMA CHAMADA
                  </span>
                )}
                {current.status && current.status !== 'CHAMADA' && current.status !== 'CHAMADA_NOVAMENTE' && (
                  <span className="badge" style={{ background: 'rgba(255,255,255,0.16)', color: '#e2e8f0' }}>
                    {STATUS_LABELS[current.status] || current.status}
                  </span>
                )}
              </div>

              <div style={{ fontSize: '1rem', opacity: 0.85, textTransform: 'uppercase', letterSpacing: 1 }}>
                Senha chamada
              </div>
              <div className="mono" style={{ fontSize: 'clamp(3.2rem, 8vw, 5.5rem)', fontWeight: 900, lineHeight: 1.05, margin: '0.4rem 0' }}>
                {shortTicketCode(current.code)}
              </div>
              <div style={{ fontSize: '1.1rem', opacity: 0.9, marginBottom: '1rem' }}>
                {TICKET_TYPE_META[current.type]?.label}
              </div>

              <div
                style={{
                  background: '#133863',
                  borderRadius: 12,
                  padding: '0.9rem 1.25rem',
                  display: 'inline-block',
                }}
              >
                <span style={{ fontSize: '0.95rem', opacity: 0.85 }}>Dirija-se ao </span>
                <strong style={{ fontSize: '1.65rem', color: '#38bdf8' }}>
                  {current.counter_name || `Guichê ${current.counter_number}`}
                </strong>
              </div>
            </>
          ) : (
            <div style={{ padding: '3rem 1rem' }}>
              <h2 style={{ margin: '0 0 0.5rem', fontSize: '2rem' }}>Aguardando chamadas...</h2>
              <p style={{ margin: 0, opacity: 0.75 }}>
                Assim que um atendente chamar a próxima senha, ela aparecerá aqui.
              </p>
            </div>
          )}
        </div>

        <div style={{ background: '#0b2240', borderRadius: 16, padding: '1.25rem' }}>
          <h2 style={{ margin: '0 0 0.9rem', fontSize: '1.1rem', color: '#cbd5e1', textTransform: 'uppercase', letterSpacing: 0.8 }}>
            Últimas 5 chamadas
          </h2>
          {recentCalls.length === 0 ? (
            <p style={{ color: '#94a3b8' }}>Nenhuma chamada registrada até o momento.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {recentCalls.map((item, index) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.75rem 0.9rem',
                    borderRadius: 10,
                    background: index === 0 ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255,255,255,0.05)',
                    border: index === 0 ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid transparent',
                  }}
                >
                  <div>
                    <div className="mono" style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                      {shortTicketCode(item.code)}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>
                      {TICKET_TYPE_META[item.type]?.shortLabel} · {formatTime(item.last_called_at)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ color: '#38bdf8' }}>
                      {item.counter_name || `Guichê ${item.counter_number}`}
                    </strong>
                    {item.status === 'CHAMADA_NOVAMENTE' && (
                      <div style={{ fontSize: '0.72rem', color: '#fbbf24' }}>Última chamada</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
