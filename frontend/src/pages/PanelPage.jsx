import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, WifiOff } from 'lucide-react';
import { apiRequest } from '../services/api';
import { announceTicketCall } from '../utils/speech';
import { formatTime, shortTicketCode, TICKET_TYPE_META } from '../utils/formatters';
import { TicketBadge } from '../components/TicketBadge';

export function PanelPage({ lastWsMessage, wsStatus }) {
  const [panel, setPanel] = useState(null);
  const [clock, setClock] = useState(() => new Date());
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [isLastCall, setIsLastCall] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const [error, setError] = useState('');
  const audioRef = useRef(audioEnabled);
  audioRef.current = audioEnabled;

  const loadPanel = useCallback(async () => {
    try {
      const data = await apiRequest('/panel');
      setPanel(data);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadPanel();
    const clockTimer = setInterval(() => setClock(new Date()), 1000);
    // Fallback de polling caso WebSocket oscile
    const pollTimer = setInterval(loadPanel, 15000);
    return () => {
      clearInterval(clockTimer);
      clearInterval(pollTimer);
    };
  }, [loadPanel]);

  useEffect(() => {
    if (!lastWsMessage) return;
    const { event, payload } = lastWsMessage;
    if (event === 'ticket:called' && payload?.panel) {
      setPanel(payload.panel);
      setIsLastCall(Boolean(payload.isLastCall));
      setPulseKey((k) => k + 1);
      setError('');
      if (audioRef.current && payload.ticket) {
        announceTicketCall(payload.ticket, { isLastCall: Boolean(payload.isLastCall) });
      }
    } else if (event === 'panel:update' && payload?.panel) {
      setPanel(payload.panel);
      setError('');
    }
  }, [lastWsMessage]);

  const current = panel?.currentCall;
  const recentCalls = panel?.recentCalls || [];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--navy)' }}>Painel de Chamadas</h1>
          <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>
            {clock.toLocaleTimeString('pt-BR')}
          </span>
        </div>

        <button
          type="button"
          className={`btn ${audioEnabled ? 'btn-teal' : 'btn-primary'}`}
          onClick={() => {
            const next = !audioEnabled;
            setAudioEnabled(next);
            if (next && current) {
              announceTicketCall(current, { isLastCall });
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
                {(isLastCall || current.status === 'CHAMADA_NOVAMENTE') && (
                  <span className="badge" style={{ background: '#f59e0b', color: '#111827' }}>
                    ÚLTIMA CHAMADA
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
