import { TICKET_TYPE_META } from '../utils/formatters';

export function TicketBadge({ type, showCode = true }) {
  const meta = TICKET_TYPE_META[type] || { code: type, shortLabel: type };
  return (
    <span className={`badge ${type}`}>
      {showCode ? `${meta.code} · ${meta.shortLabel}` : meta.shortLabel}
    </span>
  );
}
