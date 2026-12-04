# Requisitos, Regras de Negócio e Arquitetura — nassauTickets

## 1. Requisitos Funcionais (RF)
- **RF01**: Emitir senhas anônimas no totem para os tipos `SP`, `SG` e `SE`, com comprovante visual e opção de impressão.
- **RF02**: Gerar numeração única no formato `YYMMDD-PPSQ`, com sequência de 3 dígitos reiniciada diariamente por tipo de senha.
- **RF03**: Gerenciar fila seguindo o ciclo de alternância `[SP] → [SE|SG] → [SP] → [SE|SG]`, priorizando `SE` antes de `SG` no segundo bloco e realizando fallback automático quando uma fila estiver vazia.
- **RF04**: Permitir que qualquer guichê ativo atenda qualquer tipo de senha.
- **RF05**: Exibir painel público em tempo real com a chamada atual, tipo, guichê, 5 últimas chamadas e anúncio em áudio (`pt-BR`), sem exibir a próxima senha antes da chamada.
- **RF06**: Permitir ao atendente chamar próxima senha, chamar novamente (marcando "Última chamada" no áudio e painel), iniciar atendimento, finalizar atendimento e registrar `NÃO_COMPARECEU` após 2 chamadas.
- **RF07**: Validar rigorosamente a máquina de estados: `EMITIDA → AGUARDANDO → CHAMADA → CHAMADA_NOVAMENTE → EM_ATENDIMENTO → ATENDIDA` e `NÃO_COMPARECEU` (além de `DESCARTADA` ao fim do expediente).
- **RF08**: Controlar horário de expediente (`07h` às `17h`), impedindo novas emissões e novas chamadas após 17h, permitindo concluir atendimentos já iniciados e descartando senhas remanescentes na fila.
- **RF09**: Restringir área administrativa a um único gestor ativo, com cadastro de atendentes e guichês.
- **RF10**: Gerar relatórios diários e mensais (totais emitidos/atendidos, por prioridade, TM, detalhado com campos de atendimento vazios para não atendidas, auditoria de chamadas e logs do sistema).

## 2. Requisitos Não Funcionais (RNF)
- **RNF01 (Concorrência)**: Transações InnoDB com `SELECT ... FOR UPDATE` e `FOR UPDATE SKIP LOCKED` impedem numeração duplicada e chamadas duplicadas simultâneas.
- **RNF02 (Segurança)**: Autenticação JWT, senhas com `bcryptjs`, validação de entrada com `zod`, headers `helmet` e controle de acesso por perfil (`ATTENDANT` vs `MANAGER`).
- **RNF03 (Auditoria)**: Registro completo de transições em `ticket_state_history` e eventos operacionais em `audit_logs`.
- **RNF04 (Disponibilidade / Recuperação de Desastres)**: Painel público e frontend exibem alerta claro em falhas de rede/banco, reconectam WebSocket automaticamente e usam fallback de polling REST a cada 15s.
- **RNF05 (LGPD)**: Nenhum dado pessoal identificável do cliente é coletado no totem ou armazenado nas senhas.
- **RNF06 (Acessibilidade e Responsividade)**: Layout responsivo (desktop, tablet, celular), alto contraste e anúncio sonoro via Web Speech API.

## 3. Divergências Identificadas nos Documentos e Decisões Adotadas
1. **Alternância `[SP] → [SE|SG]` vs texto corrido**: O diagrama exige alternância entre `SP` e `[SE|SG]` para evitar inanição de `SE`/`SG`, enquanto parte do texto sugere prioridade fixa. Adotou-se a alternância `[SP] ↔ [SE|SG]` com `SE` tendo preferência sobre `SG` e fallback quando qualquer fila está vazia.
2. **Termo "abandonada" vs estado `NÃO_COMPARECEU`**: O texto usa "abandonada", enquanto a máquina de estados define `NÃO_COMPARECEU`. Adotou-se `NÃO_COMPARECEU` como estado oficial após 2 chamadas sem comparecimento.
3. **Regra dos 5% e Tempos Médios (TM)**: Os valores de TM (`SP`: 15±5 min; `SG`: 5±3 min; `SE`: 95% 1 min / 5% 5 min) e a taxa histórica de 5% de não atendimento são tratados como indicadores de referência e módulo de simulação, sem travar o atendimento real do atendente.
