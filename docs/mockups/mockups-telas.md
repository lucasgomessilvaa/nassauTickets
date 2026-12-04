# Mockups e Fluxo de Telas — nassauTickets

## 1. Tela Inicial (`/`)
- Cabeçalho institucional com marca **nassauTickets** e indicador de expediente (`07h–17h`).
- Três cartões de acesso direto: **Totem de Senhas**, **Painel de Chamadas** e **Atendente / Gestor**.

## 2. Totem de Emissão (`/totem`)
- Três botões em largura total, alto contraste e área de toque ampliada:
  - **SP — Senha Prioritária** (Vermelho `#B91C1C`)
  - **SG — Senha Geral** (Verde `#047857`)
  - **SE — Retirada de Exames** (Índigo `#4338CA`)
- Aviso explícito de conformidade **LGPD** no rodapé.
- Após emissão: exibição do comprovante com código curto (`SG001`), código completo (`YYMMDD-SG001`), data/hora, quantidade de pessoas na mesma fila e botões **Imprimir comprovante** e **Retirar outra senha**.

## 3. Painel Público de Chamadas (`/painel`)
- Layout em duas colunas sobre fundo escuro (`#071930`):
  - **Esquerda (Destaque)**: Senha atual em fonte monoespaçada gigante, badge de tipo (`SP`/`SE`/`SG`), badge `ÚLTIMA CHAMADA` (quando `CHAMADA_NOVAMENTE`), e guichê de destino.
  - **Direita**: Lista das **5 últimas senhas chamadas** com horário e guichê.
- Botão superior **Ativar áudio das chamadas** (Web Speech API `pt-BR` + sinal sonoro) e banner automático em caso de queda do servidor/WebSocket.

## 4. Área do Atendente (`/atendente`)
- Seleção do guichê de atendimento (bloqueado enquanto houver senha ativa no terminal).
- Painel da fila em espera (`SP`, `SE`, `SG`) atualizado via WebSocket.
- Cartão da senha ativa com cronômetro em tempo real e botões contextuais conforme a máquina de estados:
  - Sem senha ativa: **Chamar próxima senha**
  - `CHAMADA`: **Iniciar atendimento** | **Chamar novamente**
  - `CHAMADA_NOVAMENTE`: **Iniciar atendimento** | **Marcar não compareceu**
  - `EM_ATENDIMENTO`: **Finalizar atendimento**
- Tabela de histórico recente de chamadas.

## 5. Gestão Administrativa (`/gestor`)
- Acesso exclusivo ao perfil `MANAGER`.
- Abas: **Relatórios**, **Usuários**, **Guichês** e **Auditoria**.
- Filtros por período (Diário/Mensal) e tipo de senha, KPIs, gráfico comparativo por tipo, tabela detalhada (com campos de atendimento em branco para senhas não atendidas), auditoria de chamadas, simulador de expediente (TM + 5% de ausência) e botão de encerramento de fila das 17h.
