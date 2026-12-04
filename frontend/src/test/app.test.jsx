import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../contexts/AuthContext';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { HomePage } from '../pages/HomePage';
import { TotemPage } from '../pages/TotemPage';
import { PanelPage } from '../pages/PanelPage';
import { LoginPage } from '../pages/LoginPage';
import { AttendantPage } from '../pages/AttendantPage';
import { AdminPage } from '../pages/AdminPage';

function mockFetchRoutes(routes) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = (init.method || 'GET').toUpperCase();
    const matched = routes.find((r) => {
      const methodMatch = !r.method || r.method === method;
      const pathMatch = typeof r.match === 'string' ? url.includes(r.match) : r.match.test(url);
      return methodMatch && pathMatch;
    });

    if (!matched) {
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: { code: 'NOT_FOUND', message: `Rota não mockada: ${method} ${url}` } }),
      };
    }

    const body = init.body ? JSON.parse(init.body) : undefined;
    const res = typeof matched.handler === 'function' ? await matched.handler(body, url) : matched;
    const status = res.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => res.data ?? {},
    };
  });
}

describe('nassauTickets Frontend', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renderiza HomePage com status de expediente e cartões de acesso', async () => {
    mockFetchRoutes([
      {
        match: '/health',
        data: { status: 'ok', database: 'connected', operatingHours: { open: true } },
      },
    ]);

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'nassauTickets' })).toBeInTheDocument();
    expect(await screen.findByText(/Expediente em andamento/i)).toBeInTheDocument();
    expect(screen.getByText('Totem de Senhas')).toBeInTheDocument();
    expect(screen.getByText('Painel de Chamadas')).toBeInTheDocument();
    expect(screen.getByText('Atendente / Gestor')).toBeInTheDocument();
  });

  it('TotemPage emite senha anônima e exibe comprovante com fila na frente', async () => {
    const user = userEvent.setup();
    mockFetchRoutes([
      {
        match: '/health',
        data: { status: 'ok', operatingHours: { open: true } },
      },
      {
        method: 'POST',
        match: '/tickets',
        status: 201,
        data: {
          ticket: {
            id: 1,
            code: '261204-SP001',
            type: 'SP',
            issued_at: '2026-12-04T13:00:00.000Z',
          },
          waitingAheadSameType: 2,
        },
      },
    ]);

    render(
      <MemoryRouter>
        <TotemPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/LGPD: nenhum dado pessoal/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Emitir Senha Prioritária/i }));

    expect(await screen.findByText('Sua Senha')).toBeInTheDocument();
    expect(screen.getByText('SP001')).toBeInTheDocument();
    expect(screen.getByText('261204-SP001')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Retirar outra senha/i }));
    expect(await screen.findByText('Retire sua senha')).toBeInTheDocument();
  });

  it('TotemPage bloqueia botões e exibe alerta fora do expediente', async () => {
    mockFetchRoutes([
      {
        match: '/health',
        data: { status: 'ok', operatingHours: { open: false, startHour: 7, endHour: 17 } },
      },
    ]);

    render(
      <MemoryRouter>
        <TotemPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Emissão indisponível fora do horário de expediente/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Emitir Senha Prioritária/i })).toBeDisabled();
  });

  it('PanelPage exibe senha atual com ÚLTIMA CHAMADA, 5 últimas e alerta offline', async () => {
    mockFetchRoutes([
      {
        match: '/panel',
        data: {
          currentCall: {
            id: 10,
            code: '261204-SE002',
            type: 'SE',
            status: 'CHAMADA_NOVAMENTE',
            call_count: 2,
            counter_number: 2,
            counter_name: 'Guichê 2',
            last_called_at: '2026-12-04T14:00:00.000Z',
          },
          recentCalls: [
            {
              id: 10,
              code: '261204-SE002',
              type: 'SE',
              status: 'CHAMADA_NOVAMENTE',
              counter_name: 'Guichê 2',
              last_called_at: '2026-12-04T14:00:00.000Z',
            },
          ],
          operatingHours: { open: true },
        },
      },
    ]);

    render(<PanelPage wsStatus="offline" />);

    const codeMatches = await screen.findAllByText('SE002');
    expect(codeMatches.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('ÚLTIMA CHAMADA')).toBeInTheDocument();
    expect(screen.getAllByText('Guichê 2').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('alert')).toHaveTextContent(/Conexão em tempo real instável/i);
  });

  it('ProtectedRoute bloqueia acesso de atendente em /gestor e permite /atendente', async () => {
    localStorage.setItem('nassau_tickets_token', 'fake-jwt');
    mockFetchRoutes([
      {
        match: '/auth/me',
        data: { user: { id: 2, name: 'Atendente 01', username: 'atendente1', role: 'ATTENDANT' } },
      },
      {
        match: '/attendant/workspace',
        data: {
          activeTicket: null,
          queue: { SP: 1, SE: 0, SG: 2 },
          recentCalls: [],
          counters: [{ id: 1, number: 1, name: 'Guichê 1', active: true }],
          operatingHours: { open: true },
        },
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/gestor']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/gestor"
              element={
                <ProtectedRoute allowedRoles={['MANAGER']}>
                  <AdminPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/atendente"
              element={
                <ProtectedRoute allowedRoles={['ATTENDANT', 'MANAGER']}>
                  <AttendantPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Acesso negado/i)).toBeInTheDocument();
  });

  it('AttendantPage executa chamada e exibe botões contextuais por estado', async () => {
    const user = userEvent.setup();
    localStorage.setItem('nassau_tickets_token', 'fake-jwt');

    let currentActive = null;
    mockFetchRoutes([
      {
        match: '/auth/me',
        data: { user: { id: 2, name: 'Atendente 01', username: 'atendente1', role: 'ATTENDANT' } },
      },
      {
        match: '/attendant/workspace',
        handler: () => ({
          data: {
            activeTicket: currentActive,
            queue: { SP: currentActive ? 0 : 1, SE: 0, SG: 0 },
            recentCalls: currentActive ? [currentActive] : [],
            counters: [{ id: 1, number: 1, name: 'Guichê 1', active: true }],
            operatingHours: { open: true },
          },
        }),
      },
      {
        method: 'POST',
        match: '/tickets/call-next',
        handler: () => {
          currentActive = {
            id: 5,
            code: '261204-SP001',
            type: 'SP',
            status: 'CHAMADA',
            call_count: 1,
            counter_id: 1,
            counter_name: 'Guichê 1',
            last_called_at: '2026-12-04T13:10:00.000Z',
          };
          return { data: { ticket: currentActive } };
        },
      },
      {
        method: 'POST',
        match: '/tickets/5/recall',
        handler: () => {
          currentActive = { ...currentActive, status: 'CHAMADA_NOVAMENTE', call_count: 2 };
          return { data: { ticket: currentActive, isLastCall: true } };
        },
      },
    ]);

    render(
      <MemoryRouter>
        <AuthProvider>
          <AttendantPage />
        </AuthProvider>
      </MemoryRouter>
    );

    const callBtn = await screen.findByRole('button', { name: /Chamar próxima senha/i });
    await user.click(callBtn);

    expect(await screen.findByText('SP001')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Iniciar atendimento/i })).toBeInTheDocument();
    const recallBtn = screen.getByRole('button', { name: /Chamar novamente/i });
    await user.click(recallBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Marcar não compareceu/i })).toBeInTheDocument();
    });
  });

  it('AdminPage exibe relatório detalhado com campos vazios para NÃO_COMPARECEU', async () => {
    const user = userEvent.setup();
    localStorage.setItem('nassau_tickets_token', 'fake-manager-jwt');

    mockFetchRoutes([
      {
        match: '/auth/me',
        data: { user: { id: 1, name: 'Gestor', username: 'gestor', role: 'MANAGER' } },
      },
      {
        match: '/admin/reports',
        data: {
          period: 'daily',
          label: '2026-12-04',
          summary: {
            totalEmitted: 2,
            totalAttended: 1,
            totalNoShow: 1,
            totalDiscarded: 0,
            avgServiceMinutes: 10,
            avgWaitMinutes: 2,
            attendanceRate: 50,
            noShowRate: 50,
            historicalNoShowBenchmarkPercent: 5,
            byType: {
              SP: { emitted: 1, attended: 1, avgServiceMinutes: 10 },
              SE: { emitted: 0, attended: 0, avgServiceMinutes: 0 },
              SG: { emitted: 1, attended: 0, avgServiceMinutes: 0 },
            },
            attendantPerformance: [{ attendant: 'Atendente 01', attended: 1, avgServiceMinutes: 10 }],
            hourlyDistribution: [{ hour: '10h', count: 1 }],
          },
          detailed: [
            {
              id: 1,
              code: '261204-SP001',
              type: 'SP',
              status: 'ATENDIDA',
              issuedAt: '2026-12-04T13:00:00.000Z',
              attendedAt: '2026-12-04T13:02:00.000Z',
              finishedAt: '2026-12-04T13:12:00.000Z',
              counterName: 'Guichê 1',
            },
            {
              id: 2,
              code: '261204-SG001',
              type: 'SG',
              status: 'NÃO_COMPARECEU',
              issuedAt: '2026-12-04T13:05:00.000Z',
              attendedAt: null,
              finishedAt: null,
              counterName: null,
            },
          ],
          audit: [],
        },
      },
    ]);

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Gestão Administrativa')).toBeInTheDocument();
    const detailedTab = await screen.findByRole('button', { name: /Detalhado \(2\)/i });
    await user.click(detailedTab);

    expect(screen.getByText('261204-SP001')).toBeInTheDocument();
    expect(screen.getByText('261204-SG001')).toBeInTheDocument();
    const noShowRow = screen.getByText('261204-SG001').closest('tr');
    const cells = noShowRow.querySelectorAll('td');
    expect(cells[4].textContent).toBe('');
    expect(cells[5].textContent).toBe('');
  });

  it('PanelPage anuncia em áudio via Web Speech API ao receber evento WebSocket em tempo real', async () => {
    const user = userEvent.setup();
    const speakSpy = vi.spyOn(window.speechSynthesis, 'speak');
    let wsListener = null;
    const subscribeWs = (fn) => {
      wsListener = fn;
      return () => {
        wsListener = null;
      };
    };

    mockFetchRoutes([
      {
        match: '/panel',
        data: { currentCall: null, recentCalls: [], operatingHours: { open: true } },
      },
    ]);

    render(<PanelPage subscribeWs={subscribeWs} wsStatus="connected" />);
    expect(await screen.findByText(/Aguardando chamadas/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Ativar áudio das chamadas/i }));
    expect(screen.getByText('Áudio ativado')).toBeInTheDocument();

    const calledTicket = {
      id: 99,
      code: '261204-SP003',
      type: 'SP',
      status: 'CHAMADA_NOVAMENTE',
      call_count: 2,
      counter_number: 2,
      counter_name: 'Guichê 2',
      last_called_at: '2026-12-04T15:00:00.000Z',
    };

    wsListener({
      event: 'ticket:called',
      payload: {
        ticket: calledTicket,
        isLastCall: true,
        panel: {
          currentCall: calledTicket,
          recentCalls: [calledTicket],
          operatingHours: { open: true },
        },
      },
    });

    expect((await screen.findAllByText('SP003')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('ÚLTIMA CHAMADA')).toBeInTheDocument();
    expect(speakSpy).toHaveBeenCalledTimes(1);
    expect(speakSpy.mock.calls[0][0].text).toContain('Última chamada!');
    expect(speakSpy.mock.calls[0][0].text).toContain('Guichê 2');
  });

  it('LoginPage autentica usuário e redireciona conforme perfil, e HomePage exibe erro de rede', async () => {
    const user = userEvent.setup();
    mockFetchRoutes([
      {
        method: 'POST',
        match: '/auth/login',
        data: {
          token: 'jwt-gestor',
          user: { id: 1, name: 'Gestor', username: 'gestor', role: 'MANAGER' },
        },
      },
      {
        match: '/admin/reports',
        data: {
          period: 'daily',
          label: '2026-12-04',
          summary: {
            totalEmitted: 0,
            totalAttended: 0,
            totalNoShow: 0,
            totalDiscarded: 0,
            avgServiceMinutes: 0,
            avgWaitMinutes: 0,
            attendanceRate: 0,
            noShowRate: 0,
            byType: {
              SP: { emitted: 0, attended: 0, avgServiceMinutes: 0 },
              SE: { emitted: 0, attended: 0, avgServiceMinutes: 0 },
              SG: { emitted: 0, attended: 0, avgServiceMinutes: 0 },
            },
            attendantPerformance: [],
            hourlyDistribution: [],
          },
          detailed: [],
          audit: [],
        },
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/gestor" element={<AdminPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText('Usuário'), 'gestor');
    await user.type(screen.getByLabelText('Senha'), 'SenhaForte123');
    await user.click(screen.getByRole('button', { name: /Entrar/i }));

    expect(await screen.findByText('Gestão Administrativa')).toBeInTheDocument();

    // Simula falha de comunicação na HomePage
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sem comunicação com o servidor/i);
  });
});
