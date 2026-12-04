import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { apiRequest } from '../services/api';
import { TICKET_TYPE_META } from '../utils/formatters';
import { ReceiptModal } from '../components/ReceiptModal';
import { StatusBanner } from '../components/StatusBanner';

const ORDERED_TYPES = ['SP', 'SG', 'SE'];

export function TotemPage() {
  const [loadingType, setLoadingType] = useState(null);
  const [issuedData, setIssuedData] = useState(null);
  const [operatingHours, setOperatingHours] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    apiRequest('/health')
      .then((data) => {
        if (!cancelled) setOperatingHours(data.operatingHours || null);
      })
      .catch(() => {
        // Mantém botões operacionais; erro detalhado será exibido ao tentar emitir
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleIssue(type) {
    setLoadingType(type);
    setError('');
    try {
      const result = await apiRequest('/tickets', {
        method: 'POST',
        body: { type },
      });
      setIssuedData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingType(null);
    }
  }

  if (issuedData) {
    return <ReceiptModal issuedData={issuedData} onReset={() => setIssuedData(null)} />;
  }

  const isClosed = operatingHours && operatingHours.open === false;

  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }}>
      <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
        <h1 style={{ margin: '0 0 0.35rem', color: 'var(--navy)' }}>Retire sua senha</h1>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>
          Toque no tipo de atendimento desejado. Atendimento diário das 07h às 17h.
        </p>
      </div>

      {isClosed && (
        <StatusBanner
          type="warn"
          message={`Emissão indisponível fora do horário de expediente (${operatingHours.startHour ?? 7}h às ${operatingHours.endHour ?? 17}h).`}
        />
      )}

      <StatusBanner type="error" message={error} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {ORDERED_TYPES.map((code) => {
          const item = TICKET_TYPE_META[code];
          const isBusy = loadingType === code;
          return (
            <button
              key={code}
              type="button"
              disabled={Boolean(loadingType) || Boolean(isClosed)}
              onClick={() => handleIssue(code)}
              className={`totem-btn ${code.toLowerCase()}`}
              aria-label={`Emitir ${item.label}`}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <span className="mono" style={{ fontSize: '2.1rem', fontWeight: 800 }}>
                  {item.code}
                </span>
                <span style={{ fontSize: '0.9rem', opacity: 0.9 }}>
                  {isBusy ? 'Emitindo...' : 'Toque para emitir'}
                </span>
              </div>
              <strong style={{ fontSize: '1.25rem' }}>{item.label}</strong>
              <span style={{ fontSize: '0.92rem', opacity: 0.95 }}>{item.description}</span>
            </button>
          );
        })}
      </div>

      <p
        style={{
          marginTop: '1.25rem',
          fontSize: '0.85rem',
          color: 'var(--text-muted)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.45rem',
        }}
      >
        <ShieldAlert size={16} />
        LGPD: nenhum dado pessoal é solicitado ou armazenado para retirar sua senha.
      </p>
    </div>
  );
}
