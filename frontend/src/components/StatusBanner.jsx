import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export function StatusBanner({ type = 'error', message }) {
  if (!message) return null;
  const Icon = type === 'success' ? CheckCircle2 : type === 'warn' ? AlertTriangle : Info;
  return (
    <div className={`banner ${type}`} role="alert">
      <Icon size={18} />
      <span>{message}</span>
    </div>
  );
}
