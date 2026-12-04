# nassauTickets
![Banner do nassauTickets](docs/images/banner-nassautickets.png)

Sistema web completo de controle de atendimento e gerenciamento de filas para um **Laboratório de Análises Clínicas**.

## Objetivo

Organizar o fluxo de atendimento presencial por meio de um **Totem de Emissão Anônima**, **Painel Público em Tempo Real com Anúncio em Áudio**, **Área do Atendente** e **Painel Administrativo do Gestor**, assegurando priorização correta, integridade transacional sob concorrência, rastreabilidade de estados, auditoria completa e conformidade com a LGPD.

## Tecnologias Utilizadas e Justificativa Técnica

- **React 19 + Vite (Frontend)**: Permite componentização clara, gerenciamento reativo de estado (`useState`, `useEffect`, `useContext`), roteamento protegido por perfil (`react-router-dom`) e build otimizado para desktop, tablet e celular.
- **Node.js 22 LTS + Express (Backend)**: Arquitetura orientada a eventos com suporte nativo a WebSockets e excelente desempenho para APIs REST de baixa latência, unificando a linguagem (JavaScript) entre frontend e backend.
- **MySQL 8.0 (Banco de Dados)**: SGBD relacional robusto com transações ACID (InnoDB), bloqueios explícitos (`SELECT ... FOR UPDATE` e `FOR UPDATE SKIP LOCKED`) para eliminar condições de corrida e restrição estrutural de gestor único ativo.
- **WebSocket (`ws`)**: Atualização instantânea do Painel Público e das filas dos atendentes sem polling constante, com fallback automático em caso de instabilidade de rede.
- **Testes (`node:test` + Vitest + Testing Library)**: Suíte nativa no Node.js para regras de negócio, máquina de estados e concorrência, além de configuração pronta para testes de interface no frontend.

## Arquitetura do Sistema

```text
nassauTickets/
├── backend/
│   ├── src/
│   │   ├── config/          # Variáveis de ambiente e pool MySQL 8
│   │   ├── controllers/     # Controladores REST (público, atendente, gestor)
│   │   ├── database/        # schema.sql, migrate.js e seed.js
│   │   ├── middlewares/     # Autenticação JWT, RBAC e tratamento de erros
│   │   ├── models/          # Repositório transacional MySQL
│   │   ├── routes/          # Mapeamento de rotas /api
│   │   ├── services/        # Regras de fila, máquina de estados, simulação e relatórios
│   │   ├── utils/           # Fuso horário, expediente 07h-17h e erros
│   │   └── websocket/       # Hub WebSocket em tempo real (/ws)
│   └── tests/               # Testes unitários, concorrência e integração HTTP/WS
├── docs/
│   ├── branding/            # Identidade visual e acessibilidade
│   ├── mer/                 # Modelo Entidade-Relacionamento
│   ├── mockups/             # Fluxos e especificações de telas
│   ├── models/uml/          # Casos de uso, estados e sequência
│   └── requirements/        # Requisitos, regras de negócio e divergências
├── frontend/
│   └── src/
│       ├── components/      # Navbar, ProtectedRoute, TicketBadge, ReceiptModal, StatusBanner
│       ├── contexts/        # AuthContext (JWT)
│       ├── hooks/           # useWebSocket com reconexão automática
│       ├── pages/           # Home, Totem, Painel, Login, Atendimento, Gestão
│       ├── services/        # Cliente REST com timeout e tratamento de falhas
│       ├── styles/          # CSS responsivo e @media print
│       ├── test/            # Testes Vitest + Testing Library
│       └── utils/           # Síntese de voz Web Speech API e formatadores
├── .gitignore
├── LICENSE
└── README.md
```

---

## Guia de Instalação e Execução no Windows

### 1. Instalar o Node.js 22 LTS
1. Acesse o site oficial [nodejs.org](https://nodejs.org/) e baixe o instalador **22.x LTS** para Windows (`.msi`), **ou** execute no PowerShell:
   ```powershell
   winget install OpenJS.NodeJS.LTS
   ```
2. Feche e reabra o PowerShell e confirme a instalação:
   ```powershell
   node -v
   npm -v
   ```
   A versão do Node deve ser `v22.` ou superior (`>=22.0.0`).
   > **Nota sobre PowerShell no Windows:** caso a política de execução bloqueie `npm` (`npm.ps1`), utilize `npm.cmd` no lugar de `npm` (ex.: `npm.cmd install`, `npm.cmd run dev`, `npm.cmd test`).

### 2. Instalar e Iniciar o MySQL 8.0
1. Baixe o **MySQL Installer for Windows** (versão 8.0) em [dev.mysql.com/downloads/installer](https://dev.mysql.com/downloads/installer/) (ou instale via `winget install Oracle.MySQL`).
2. Durante a instalação:
   - Selecione **MySQL Server 8.0** (e opcionalmente o **MySQL Workbench** / **MySQL Shell**).
   - Mantenha a porta padrão **`3306`**.
   - Defina uma senha para o usuário **`root`** e anote-a.
   - Deixe marcado para iniciar como serviço do Windows (`MySQL80`).
3. Confirme que o serviço está em execução no PowerShell:
   ```powershell
   Get-Service MySQL*
   ```
   Se o status não estiver `Running`, inicie com `Start-Service MySQL80` (em PowerShell como Administrador).

### 3. Criar o Banco de Dados e Configurar o Backend
1. Abra o **PowerShell** na pasta `nassauTickets\backend`:
   ```powershell
   cd C:\caminho\para\nassauTickets\backend
   Copy-Item .env.example .env
   ```
2. Abra o arquivo `backend\.env` no editor de texto e preencha suas configurações:
   ```env
   PORT=3001
   NODE_ENV=development
   FRONTEND_ORIGIN=http://localhost:5173

   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=SUA_SENHA_DO_MYSQL_AQUI
   DB_NAME=nassau_tickets

   JWT_SECRET=coloque_aqui_uma_frase_secreta_longa_e_aleatoria
   JWT_EXPIRES_IN=10h

   APP_TIMEZONE=America/Recife
   OPERATING_HOUR_START=7
   OPERATING_HOUR_END=17
   ENFORCE_OPERATING_HOURS=true
   ```
   > **Dica para testes fora do horário de 07h às 17h:** Se você for testar a emissão no totem à noite, altere temporariamente `ENFORCE_OPERATING_HOURS=false` no `.env` e reinicie o backend. Para validar o bloqueio real das 17h, volte para `true`.
3. *(Opcional)* Caso prefira criar o banco manualmente no MySQL antes da migração, execute no MySQL Workbench ou MySQL CLI:
   ```sql
   CREATE DATABASE IF NOT EXISTS nassau_tickets CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
   *(O script `db:migrate` também executa `CREATE DATABASE IF NOT EXISTS nassau_tickets` automaticamente.)*
4. Instale as dependências, crie as tabelas e popule os dados iniciais definindo as senhas iniciais no ambiente (mínimo 8 caracteres):
   ```powershell
   npm install
   npm run db:migrate
   $env:SEED_MANAGER_PASSWORD="DEFINA_SENHA_FORTE_GESTOR"
   $env:SEED_ATTENDANT_PASSWORD="DEFINA_SENHA_FORTE_ATENDENTE"
   npm run db:seed
   ```

### 4. Configurar o Frontend
1. Abra um **segundo terminal PowerShell** na pasta `nassauTickets\frontend`:
   ```powershell
   cd C:\caminho\para\nassauTickets\frontend
   Copy-Item .env.example .env
   npm install
   ```

### 5. Executar Backend e Frontend (2 Terminais Separados)
- **Terminal 1 (Backend — API REST + WebSocket):**
  ```powershell
  cd C:\caminho\para\nassauTickets\backend
  npm run dev
  ```
  Saída esperada: `[nassauTickets] Backend rodando na porta 3001`.

- **Terminal 2 (Frontend — React 19 + Vite):**
  ```powershell
  cd C:\caminho\para\nassauTickets\frontend
  npm run dev
  ```
  Saída esperada: endereço local `http://localhost:5173`.

Abra `http://localhost:5173` no navegador.

---

## Credenciais Iniciais e Segurança

O script `npm run db:seed` cria os usuários iniciais abaixo (com senhas armazenadas via hash `bcryptjs`) **exigindo** a definição prévia das variáveis de ambiente `SEED_MANAGER_PASSWORD` e `SEED_ATTENDANT_PASSWORD` (mínimo 8 caracteres), sem senhas padrão expostas no código:

| Perfil | Usuário | Origem da Senha | Permissões |
|---|---|---|---|
| Gestor Único | `gestor` | Variável `SEED_MANAGER_PASSWORD` | Atendimento + Usuários + Guichês + Relatórios + Auditoria |
| Atendente 01 | `atendente1` | Variável `SEED_ATTENDANT_PASSWORD` | Chamada e atendimento de senhas nos guichês |
| Atendente 02 | `atendente2` | Variável `SEED_ATTENDANT_PASSWORD` | Chamada e atendimento de senhas nos guichês |

### Boas Práticas e Substituição de Credenciais
1. **Antes de rodar `npm run db:seed`:** defina senhas próprias e fortes no PowerShell (ou temporariamente em `backend/.env` sem versionar):
   ```powershell
   $env:SEED_MANAGER_PASSWORD="DEFINA_SENHA_FORTE_GESTOR"
   $env:SEED_ATTENDANT_PASSWORD="DEFINA_SENHA_FORTE_ATENDENTE"
   npm run db:seed
   ```
2. **Caso um banco já tenha sido populado com credenciais antigas:**
   - Autentique-se como `gestor`, acesse **Gestão → Usuários → Editar** e redefina as senhas de todos os usuários (ou envie `PATCH /api/admin/users/:id` com `{ "password": "NovaSenhaForteMin8Chars" }`).
   - Em `NODE_ENV=production`, o backend exige `JWT_SECRET` configurado com no mínimo 32 caracteres. Gere uma chave aleatória forte no PowerShell com:
     ```powershell
     node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
     ```
   - Os arquivos `.env` são ignorados pelo `.gitignore` e nunca devem ser enviados ao GitHub.

---

## Como Executar os Testes Automatizados

### Backend (suíte unitária, concorrência e integração HTTP/WS)
```powershell
cd C:\caminho\para\nassauTickets\backend
npm test
```

### Frontend (Vitest + Testing Library, ESLint e Build)
```powershell
cd C:\caminho\para\nassauTickets\frontend
npm test
npm run lint
npm run build
```

---

## Roteiro de Testes Manuais (Ponta a Ponta)

Execute os passos abaixo com o Backend, MySQL 8 e Frontend rodando:

1. **Saúde da aplicação:**
   - Acesse `http://localhost:5173` e confirme que o indicador de expediente (`07h–17h`) aparece sem alertas de erro.
   - Acesse `http://localhost:3001/api/health` e confirme `"status": "ok"` e `"database": "connected"`.
2. **Painel Público com Áudio (Aba 1):**
   - Abra `http://localhost:5173/painel`.
   - Clique em **"Ativar áudio das chamadas"** (necessário nos navegadores modernos para liberar síntese de voz).
3. **Emissão de Senhas no Totem (Aba 2):**
   - Abra `http://localhost:5173/totem`.
   - Emita uma senha **SG**, uma **SE** e duas **SP**.
   - Confira a numeração no padrão `YYMMDD-PPSQ` (ex.: `261204-SP001`, `261204-SP002`), o horário, a fila na frente e teste **"Imprimir comprovante"**.
   - Confira no MySQL (`SELECT code, status FROM tickets;`) que as senhas foram gravadas com `AGUARDANDO` e sem dados pessoais (LGPD).
4. **Prioridade, Alternância e Fluxo Completo do Atendente (Aba 3):**
   - Acesse `http://localhost:5173/login` e entre com `atendente1` e a senha configurada em `SEED_ATTENDANT_PASSWORD`.
   - Selecione **Guichê 1** e clique em **"Chamar próxima senha"**: deve chamar `SP001` e o Painel (Aba 1) deve atualizar instantaneamente e anunciar em áudio.
   - Clique em **"Iniciar atendimento"**, observe o cronômetro e clique em **"Finalizar atendimento"**.
   - Clique novamente em **"Chamar próxima senha"**: pela regra `[SP] → [SE|SG]`, deve chamar **`SE001`** (mesmo havendo `SP002` na fila!). Conclua o atendimento.
   - Na próxima chamada, deve voltar para **`SP002`**.
5. **Segunda Chamada ("Última chamada") e `NÃO_COMPARECEU`:**
   - Chame a senha `SG001`.
   - Clique em **"Chamar novamente"**: o Painel deve exibir o selo **`ÚLTIMA CHAMADA`** e repetir o áudio precedido por *"Última chamada!"*.
   - Clique em **"Marcar não compareceu"** (só habilitado após a 2ª chamada).
6. **Teste de Concorrência entre Dois Atendentes:**
   - Emita 2 senhas no Totem.
   - Em uma janela normal entre com `atendente1` (Guichê 1) e em uma janela anônima entre com `atendente2` (Guichê 2).
   - Clique em **"Chamar próxima senha"** nas duas janelas quase ao mesmo tempo: cada guichê deve receber uma senha distinta, sem duplicidade.
7. **Gestão Administrativa e Relatórios:**
   - Entre como `gestor` e a senha configurada em `SEED_MANAGER_PASSWORD`, depois acesse **Gestão** (`/gestor`).
   - Em **Relatórios**, confira o resumo diário, os totais por tipo, o **Relatório Detalhado** (verificando que `SG001` marcada como `NÃO_COMPARECEU` possui **Atendimento** e **Guichê** em branco) e a **Auditoria de Chamadas** (horários da 1ª chamada, 2ª chamada, início e fim).
   - Teste o cadastro de um novo atendente, a tentativa bloqueada de criar um segundo gestor ativo, a adição de um guichê e a simulação estatística (`Simular expediente`).
8. **Resiliência (Falha de Conexão):**
   - Com o Painel aberto, pare o servidor backend (`Ctrl+C` no Terminal 1): o Painel deve exibir o aviso de reconexão/falha. Reinicie o backend e confirme a reconexão automática.

---

## Branches do Repositório

- `main`: branch principal estável com as entregas integradas via merge.
- `dev`: branch de desenvolvimento contínuo, onde as funcionalidades, correções e documentações são implementadas antes do merge para `main`.

## Membros

| Nome | Matrícula | Papel |
|---|---|---|
| Lucas Henrique Gomes da Silva | 01809284 | Desenvolvedor |

## Licença

Este projeto está licenciado sob a Licença MIT.
