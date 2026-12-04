import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  Edit3,
  FileSearch,
  Lock,
  MonitorSmartphone,
  PlayCircle,
  Plus,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../services/api';
import { StatusBanner } from '../components/StatusBanner';
import { TicketBadge } from '../components/TicketBadge';
import {
  STATUS_LABELS,
  formatDateTime,
  getLocalIsoDate,
  getLocalMonthKey,
} from '../utils/formatters';

export function AdminPage() {
  const { token } = useAuth();
  const [tab, setTab] = useState('reports');
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Relatórios
  const [period, setPeriod] = useState('daily');
  const [date, setDate] = useState(() => getLocalIsoDate());
  const [month, setMonth] = useState(() => getLocalMonthKey());
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [reportSubTab, setReportSubTab] = useState('summary');
  const [report, setReport] = useState(null);
  const [simulationCount, setSimulationCount] = useState(250);
  const [simulation, setSimulation] = useState(null);

  // Usuários
  const [users, setUsers] = useState([]);
  const [newUser, setNewUser] = useState({ name: '', username: '', password: '', role: 'ATTENDANT' });
  const [editingUser, setEditingUser] = useState(null);

  // Guichês
  const [counters, setCounters] = useState([]);
  const [newCounterNumber, setNewCounterNumber] = useState('');
  const [newCounterName, setNewCounterName] = useState('');
  const [editingCounter, setEditingCounter] = useState(null);

  // Auditoria do sistema
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditPeriod, setAuditPeriod] = useState('all');

  const fetchReport = useCallback(async () => {
    try {
      const params = new URLSearchParams({ period });
      if (period === 'daily') params.set('date', date);
      else params.set('month', month);
      if (typeFilter !== 'ALL') params.set('type', typeFilter);

      const data = await apiRequest(`/admin/reports?${params.toString()}`, { token });
      setReport(data);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }, [token, period, date, month, typeFilter]);

  const fetchUsers = useCallback(async () => {
    try {
      const data = await apiRequest('/admin/users', { token });
      setUsers(data.users || []);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }, [token]);

  const fetchCounters = useCallback(async () => {
    try {
      const data = await apiRequest('/admin/counters', { token });
      setCounters(data.counters || []);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }, [token]);

  const fetchAuditLogs = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (auditPeriod === 'daily') {
        params.set('period', 'daily');
        params.set('date', date);
      } else if (auditPeriod === 'monthly') {
        params.set('period', 'monthly');
        params.set('month', month);
      }
      const data = await apiRequest(`/admin/audit-logs?${params.toString()}`, { token });
      setAuditLogs(data.logs || []);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }, [token, auditPeriod, date, month]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return undefined;
      if (tab === 'reports') return fetchReport();
      if (tab === 'users') return fetchUsers();
      if (tab === 'counters') return fetchCounters();
      if (tab === 'audit') return fetchAuditLogs();
      return undefined;
    });
    return () => {
      cancelled = true;
    };
  }, [tab, fetchReport, fetchUsers, fetchCounters, fetchAuditLogs]);

  async function handleCreateUser(e) {
    e.preventDefault();
    setFeedback({ type: '', message: '' });
    try {
      await apiRequest('/admin/users', { method: 'POST', token, body: newUser });
      setNewUser({ name: '', username: '', password: '', role: 'ATTENDANT' });
      setFeedback({ type: 'success', message: 'Usuário cadastrado com sucesso.' });
      await fetchUsers();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleToggleUser(u) {
    setFeedback({ type: '', message: '' });
    try {
      await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        token,
        body: { active: !u.active },
      });
      await fetchUsers();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleSaveEditUser(e) {
    e.preventDefault();
    if (!editingUser) return;
    setFeedback({ type: '', message: '' });
    try {
      const payload = {
        name: editingUser.name,
        role: editingUser.role,
      };
      if (editingUser.password && editingUser.password.trim().length > 0) {
        payload.password = editingUser.password;
      }
      await apiRequest(`/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        token,
        body: payload,
      });
      setEditingUser(null);
      setFeedback({ type: 'success', message: 'Usuário atualizado com sucesso.' });
      await fetchUsers();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleCreateCounter(e) {
    e.preventDefault();
    setFeedback({ type: '', message: '' });
    try {
      const body = { number: Number(newCounterNumber) };
      if (newCounterName.trim()) body.name = newCounterName.trim();
      await apiRequest('/admin/counters', {
        method: 'POST',
        token,
        body,
      });
      setNewCounterNumber('');
      setNewCounterName('');
      setFeedback({ type: 'success', message: 'Guichê adicionado com sucesso.' });
      await fetchCounters();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleSaveEditCounter(e) {
    e.preventDefault();
    if (!editingCounter) return;
    setFeedback({ type: '', message: '' });
    try {
      await apiRequest(`/admin/counters/${editingCounter.id}`, {
        method: 'PATCH',
        token,
        body: { name: editingCounter.name },
      });
      setEditingCounter(null);
      setFeedback({ type: 'success', message: 'Guichê atualizado com sucesso.' });
      await fetchCounters();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleToggleCounter(c) {
    setFeedback({ type: '', message: '' });
    try {
      await apiRequest(`/admin/counters/${c.id}`, {
        method: 'PATCH',
        token,
        body: { active: !c.active },
      });
      await fetchCounters();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  async function handleRunSimulation() {
    setFeedback({ type: '', message: '' });
    try {
      const data = await apiRequest('/admin/simulate', {
        method: 'POST',
        token,
        body: { totalTickets: Number(simulationCount) || 250 },
      });
      setSimulation(data);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  function handleExportCsv() {
    if (!report?.detailed?.length) return;
    const headers = ['Senha', 'Tipo', 'Situacao', 'Emissao', 'Atendimento', 'Finalizacao', 'Guiche'];
    const escapeCell = (val) => `"${String(val ?? '').replaceAll('"', '""')}"`;
    const rows = report.detailed.map((item) =>
      [
        item.code,
        item.type,
        STATUS_LABELS[item.status] || item.status,
        formatDateTime(item.issuedAt),
        item.attendedAt ? formatDateTime(item.attendedAt) : '',
        item.finishedAt ? formatDateTime(item.finishedAt) : '',
        item.counterName || '',
      ]
        .map(escapeCell)
        .join(';')
    );
    const csv = [headers.join(';'), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nassauTickets-${report.period}-${report.label}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleCloseEndOfDay() {
    try {
      const res = await apiRequest('/admin/close-day', { method: 'POST', token });
      setFeedback({
        type: 'success',
        message: `Encerramento de expediente executado: ${res.discardedCount} senha(s) em fila descartada(s).`,
      });
      await fetchReport();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message });
    }
  }

  const summary = report?.summary;
  const maxByType = summary
    ? Math.max(1, summary.byType.SP.emitted, summary.byType.SE.emitted, summary.byType.SG.emitted)
    : 1;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <h1 style={{ margin: 0, color: 'var(--navy)' }}>Gestão Administrativa</h1>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className={`btn ${tab === 'reports' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('reports')}>
            <BarChart3 size={16} /> Relatórios
          </button>
          <button type="button" className={`btn ${tab === 'users' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('users')}>
            <Users size={16} /> Usuários
          </button>
          <button type="button" className={`btn ${tab === 'counters' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('counters')}>
            <MonitorSmartphone size={16} /> Guichês
          </button>
          <button type="button" className={`btn ${tab === 'audit' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('audit')}>
            <FileSearch size={16} /> Auditoria
          </button>
        </div>
      </div>

      <StatusBanner type={feedback.type || 'error'} message={feedback.message} />

      {tab === 'reports' && (
        <div>
          <section className="card" style={{ marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-period">Período</label>
                <select id="rep-period" value={period} onChange={(e) => setPeriod(e.target.value)}>
                  <option value="daily">Diário</option>
                  <option value="monthly">Mensal</option>
                </select>
              </div>

              {period === 'daily' ? (
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="rep-date">Data</label>
                  <input id="rep-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </div>
              ) : (
                <div className="form-field" style={{ marginBottom: 0 }}>
                  <label htmlFor="rep-month">Mês</label>
                  <input id="rep-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
                </div>
              )}

              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="rep-type">Tipo de senha</label>
                <select id="rep-type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                  <option value="ALL">Todos</option>
                  <option value="SP">SP · Prioritária</option>
                  <option value="SE">SE · Retirada de Exames</option>
                  <option value="SG">SG · Geral</option>
                </select>
              </div>

              <div className="form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="sim-count">Qtd. simulação</label>
                <input
                  id="sim-count"
                  type="number"
                  min={10}
                  max={2000}
                  style={{ width: 110 }}
                  value={simulationCount}
                  onChange={(e) => setSimulationCount(e.target.value)}
                />
              </div>

              <button type="button" className="btn btn-primary" onClick={fetchReport}>
                Gerar relatório
              </button>
              <button type="button" className="btn btn-outline" onClick={handleRunSimulation}>
                <PlayCircle size={16} /> Simular expediente (TM / 5%)
              </button>
              <button type="button" className="btn btn-warn" onClick={handleCloseEndOfDay}>
                <Lock size={16} /> Encerrar fila (17h)
              </button>
              {report?.detailed?.length > 0 && (
                <button type="button" className="btn btn-outline" onClick={handleExportCsv}>
                  <Download size={16} /> Exportar CSV
                </button>
              )}
            </div>
          </section>

          {simulation && (
            <section className="card" style={{ marginBottom: '1.25rem', background: '#f8fafc' }}>
              <h2 style={{ marginTop: 0, fontSize: '1rem', color: 'var(--navy)' }}>
                Simulação Estatística de Referência ({simulation.totalTickets} senhas · Regra 5% + TM)
              </h2>
              <p style={{ margin: '0 0 0.75rem', fontSize: '0.92rem' }}>
                Atendidas: <strong>{simulation.attended}</strong> · Não compareceram: <strong>{simulation.noShow}</strong> ({simulation.noShowPercent}%) · TM geral simulado: <strong>{simulation.overallAvgMinutes} min</strong>
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tipo</th>
                      <th>Emitidas</th>
                      <th>Atendidas</th>
                      <th>Não Compareceram</th>
                      <th>TM Simulado</th>
                      <th>TM Referência</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><TicketBadge type="SP" /></td>
                      <td>{simulation.byType.SP.emitted}</td>
                      <td>{simulation.byType.SP.attended}</td>
                      <td>{simulation.byType.SP.noShow}</td>
                      <td>{simulation.byType.SP.avgMinutes} min</td>
                      <td>15 ± 5 min</td>
                    </tr>
                    <tr>
                      <td><TicketBadge type="SG" /></td>
                      <td>{simulation.byType.SG.emitted}</td>
                      <td>{simulation.byType.SG.attended}</td>
                      <td>{simulation.byType.SG.noShow}</td>
                      <td>{simulation.byType.SG.avgMinutes} min</td>
                      <td>5 ± 3 min</td>
                    </tr>
                    <tr>
                      <td><TicketBadge type="SE" /></td>
                      <td>{simulation.byType.SE.emitted}</td>
                      <td>{simulation.byType.SE.attended}</td>
                      <td>{simulation.byType.SE.noShow}</td>
                      <td>{simulation.byType.SE.avgMinutes} min</td>
                      <td>95% 1 min / 5% 5 min</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {summary && (
            <>
              <div className="grid-3" style={{ marginBottom: '1.25rem' }}>
                <div className="card">
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Senhas emitidas</div>
                  <div className="mono" style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--navy)' }}>{summary.totalEmitted}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Descartadas (17h): {summary.totalDiscarded}
                  </div>
                </div>
                <div className="card">
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Senhas atendidas ({summary.attendanceRate}%)</div>
                  <div className="mono" style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--sg)' }}>{summary.totalAttended}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Espera média: {summary.avgWaitMinutes ?? 0} min
                  </div>
                </div>
                <div className="card">
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>TM Geral / Não compareceram</div>
                  <div className="mono" style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--navy)' }}>
                    {summary.avgServiceMinutes} min · {summary.totalNoShow} ({summary.noShowRate}%)
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Referência histórica de ausências: {summary.historicalNoShowBenchmarkPercent ?? 5}%
                  </div>
                </div>
              </div>

              <section className="card" style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                  <button type="button" className={`btn ${reportSubTab === 'summary' ? 'btn-teal' : 'btn-outline'}`} onClick={() => setReportSubTab('summary')}>
                    Resumo & Indicadores
                  </button>
                  <button type="button" className={`btn ${reportSubTab === 'detailed' ? 'btn-teal' : 'btn-outline'}`} onClick={() => setReportSubTab('detailed')}>
                    Detalhado ({report.detailed.length})
                  </button>
                  <button type="button" className={`btn ${reportSubTab === 'audit' ? 'btn-teal' : 'btn-outline'}`} onClick={() => setReportSubTab('audit')}>
                    Auditoria de Chamadas ({report.audit.length})
                  </button>
                </div>

                {reportSubTab === 'summary' && (
                  <div className="grid-2">
                    <div>
                      <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Quantitativo por tipo de senha</h3>
                      {(['SP', 'SE', 'SG']).map((t) => {
                        const row = summary.byType[t];
                        const widthPct = Math.round((row.emitted / maxByType) * 100);
                        return (
                          <div key={t} style={{ marginBottom: '0.85rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: 4 }}>
                              <TicketBadge type={t} />
                              <span>Emitidas: {row.emitted} · Atendidas: {row.attended} · TM: {row.avgServiceMinutes} min</span>
                            </div>
                            <div style={{ height: 10, borderRadius: 999, background: 'var(--surface-alt)', overflow: 'hidden' }}>
                              <div style={{ width: `${widthPct}%`, height: '100%', background: 'var(--navy)' }} />
                            </div>
                          </div>
                        );
                      })}

                      {summary.hourlyDistribution?.length > 0 && (
                        <div style={{ marginTop: '1.25rem' }}>
                          <h3 style={{ margin: '0 0 0.5rem', fontSize: '1rem' }}>Atendimentos concluídos por hora</h3>
                          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            {summary.hourlyDistribution.map((h) => (
                              <span key={h.hour} className="badge" style={{ background: 'var(--surface-alt)', color: 'var(--navy)' }}>
                                {h.hour}: {h.count}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Desempenho por atendente</h3>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Atendente</th>
                              <th>Atendidas</th>
                              <th>TM (min)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {summary.attendantPerformance.length === 0 ? (
                              <tr>
                                <td colSpan={3} style={{ color: 'var(--text-muted)' }}>Nenhum atendimento concluído no período.</td>
                              </tr>
                            ) : (
                              summary.attendantPerformance.map((p) => (
                                <tr key={p.attendant}>
                                  <td>{p.attendant}</td>
                                  <td>{p.attended}</td>
                                  <td>{p.avgServiceMinutes}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {reportSubTab === 'detailed' && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Senha</th>
                          <th>Tipo</th>
                          <th>Situação</th>
                          <th>Emissão</th>
                          <th>Atendimento</th>
                          <th>Guichê</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.detailed.map((item) => (
                          <tr key={item.id}>
                            <td className="mono"><strong>{item.code}</strong></td>
                            <td><TicketBadge type={item.type} /></td>
                            <td>{STATUS_LABELS[item.status] || item.status}</td>
                            <td>{formatDateTime(item.issuedAt)}</td>
                            <td>{item.attendedAt ? formatDateTime(item.attendedAt) : ''}</td>
                            <td>{item.counterName || ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {reportSubTab === 'audit' && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Atendente</th>
                          <th>Guichê</th>
                          <th>Senha</th>
                          <th>1ª Chamada</th>
                          <th>2ª Chamada</th>
                          <th>Início</th>
                          <th>Finalização</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.audit.map((item) => (
                          <tr key={item.id}>
                            <td>{item.attendantName || '—'}</td>
                            <td>{item.counterName || '—'}</td>
                            <td className="mono"><strong>{item.code}</strong></td>
                            <td>{formatDateTime(item.firstCalledAt)}</td>
                            <td>{formatDateTime(item.secondCalledAt)}</td>
                            <td>{formatDateTime(item.serviceStartedAt)}</td>
                            <td>{formatDateTime(item.finishedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="grid-2">
          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Novo usuário</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              O sistema permite no máximo 1 gestor ativo por vez.
            </p>
            <form onSubmit={handleCreateUser}>
              <div className="form-field">
                <label htmlFor="u-name">Nome completo</label>
                <input id="u-name" required value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} />
              </div>
              <div className="form-field">
                <label htmlFor="u-login">Login</label>
                <input id="u-login" required value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} />
              </div>
              <div className="form-field">
                <label htmlFor="u-pass">Senha inicial (mínimo 8 caracteres)</label>
                <input id="u-pass" type="password" minLength={8} required value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
              </div>
              <div className="form-field">
                <label htmlFor="u-role">Perfil</label>
                <select id="u-role" value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
                  <option value="ATTENDANT">Atendente</option>
                  <option value="MANAGER">Gestor</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary">
                <Plus size={16} /> Criar usuário
              </button>
            </form>
          </section>

          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Usuários cadastrados</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Login</th>
                    <th>Perfil</th>
                    <th>Situação</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.name}</td>
                      <td className="mono">{u.username}</td>
                      <td>{u.role === 'MANAGER' ? 'Gestor' : 'Atendente'}</td>
                      <td>{u.active ? 'Ativo' : 'Inativo'}</td>
                      <td style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setEditingUser({ id: u.id, name: u.name, role: u.role, password: '' })}
                        >
                          <Edit3 size={14} /> Editar
                        </button>
                        <button type="button" className="btn btn-outline" onClick={() => handleToggleUser(u)}>
                          {u.active ? 'Desativar' : 'Ativar'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingUser && (
              <form onSubmit={handleSaveEditUser} style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                <h3 style={{ marginTop: 0, fontSize: '1rem' }}>Editar usuário #{editingUser.id}</h3>
                <div className="form-field">
                  <label htmlFor="edit-u-name">Nome completo</label>
                  <input
                    id="edit-u-name"
                    required
                    value={editingUser.name}
                    onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="edit-u-role">Perfil</label>
                  <select
                    id="edit-u-role"
                    value={editingUser.role}
                    onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value })}
                  >
                    <option value="ATTENDANT">Atendente</option>
                    <option value="MANAGER">Gestor</option>
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor="edit-u-pass">Nova senha (opcional, mínimo 8 caracteres)</label>
                  <input
                    id="edit-u-pass"
                    type="password"
                    minLength={8}
                    placeholder="Deixe em branco para manter a atual"
                    value={editingUser.password}
                    onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button type="submit" className="btn btn-primary">Salvar alterações</button>
                  <button type="button" className="btn btn-outline" onClick={() => setEditingUser(null)}>Cancelar</button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {tab === 'counters' && (
        <div className="grid-2">
          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Novo guichê</h2>
            <form onSubmit={handleCreateCounter}>
              <div className="form-field">
                <label htmlFor="c-num">Número do guichê</label>
                <input id="c-num" type="number" min={1} required value={newCounterNumber} onChange={(e) => setNewCounterNumber(e.target.value)} />
              </div>
              <div className="form-field">
                <label htmlFor="c-name">Nome exibido (opcional)</label>
                <input id="c-name" placeholder="Ex.: Guichê 5 - Prioritário" value={newCounterName} onChange={(e) => setNewCounterName(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary">
                <Plus size={16} /> Adicionar guichê
              </button>
            </form>
          </section>

          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Guichês cadastrados</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Guichê</th>
                    <th>Situação</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {counters.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td>{c.active ? 'Ativo' : 'Inativo'}</td>
                      <td style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setEditingCounter({ id: c.id, name: c.name })}
                        >
                          <Edit3 size={14} /> Renomear
                        </button>
                        <button type="button" className="btn btn-outline" onClick={() => handleToggleCounter(c)}>
                          {c.active ? 'Desativar' : 'Ativar'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {editingCounter && (
              <form onSubmit={handleSaveEditCounter} style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                <div className="form-field">
                  <label htmlFor="edit-c-name">Nome do guichê</label>
                  <input
                    id="edit-c-name"
                    required
                    value={editingCounter.name}
                    onChange={(e) => setEditingCounter({ ...editingCounter, name: e.target.value })}
                  />
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button type="submit" className="btn btn-primary">Salvar nome</button>
                  <button type="button" className="btn btn-outline" onClick={() => setEditingCounter(null)}>Cancelar</button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {tab === 'audit' && (
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Histórico de Auditoria do Sistema</h2>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <select value={auditPeriod} onChange={(e) => setAuditPeriod(e.target.value)} aria-label="Filtro de período da auditoria">
                <option value="all">Últimos 100 registros</option>
                <option value="daily">Dia ({date})</option>
                <option value="monthly">Mês ({month})</option>
              </select>
              <button type="button" className="btn btn-outline" onClick={fetchAuditLogs}>
                Atualizar
              </button>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Data/Hora</th>
                  <th>Ator</th>
                  <th>Perfil</th>
                  <th>Ação</th>
                  <th>Entidade</th>
                  <th>Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{formatDateTime(log.created_at)}</td>
                    <td>{log.actor_name || 'Sistema / Totem'}</td>
                    <td>{log.actor_role}</td>
                    <td className="mono">{log.action}</td>
                    <td>{log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''}</td>
                    <td className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {log.details ? (typeof log.details === 'string' ? log.details : JSON.stringify(log.details)) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
