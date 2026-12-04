import { Printer, RotateCcw } from 'lucide-react';
import { TicketBadge } from './TicketBadge';
import { formatDateTime, shortTicketCode } from '../utils/formatters';

export function ReceiptModal({ issuedData, onReset }) {
  if (!issuedData?.ticket) return null;
  const { ticket, waitingAheadSameType } = issuedData;

  return (
    <div className="card print-receipt" style={{ maxWidth: 460, margin: '1rem auto', textAlign: 'center' }}>
      <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>
        nassauTickets · Laboratório de Análises Clínicas
      </p>
      <h2 style={{ margin: '0.4rem 0 0.25rem' }}>Sua Senha</h2>
      <div className="mono" style={{ fontSize: '3.2rem', fontWeight: 800, color: 'var(--navy)', margin: '0.4rem 0' }}>
        {shortTicketCode(ticket.code)}
      </div>

      <div style={{ marginBottom: '0.75rem' }}>
        <TicketBadge type={ticket.type} />
      </div>

      <p style={{ margin: '0.25rem 0', fontSize: '0.95rem' }}>
        Código completo: <strong className="mono">{ticket.code}</strong>
      </p>
      <p style={{ margin: '0.25rem 0', fontSize: '0.92rem', color: 'var(--text-muted)' }}>
        Emitida em: {formatDateTime(ticket.issued_at)}
      </p>
      <p style={{ margin: '0.45rem 0 1.25rem', fontSize: '0.95rem' }}>
        Pessoas aguardando na sua frente (mesma fila): <strong>{waitingAheadSameType}</strong>
      </p>

      <div className="no-print" style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-outline" onClick={() => window.print()}>
          <Printer size={18} />
          Imprimir comprovante
        </button>
        <button type="button" className="btn btn-primary" onClick={onReset}>
          <RotateCcw size={18} />
          Retirar outra senha
        </button>
      </div>
    </div>
  );
}
