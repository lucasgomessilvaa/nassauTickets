# nassauTickets

Sistema web completo de controle de atendimento e gerenciamento de filas para um **Laboratório de Análises Clínicas**.

## Objetivo

Organizar o fluxo de atendimento presencial por meio de um **Totem de Emissão Anônima**, **Painel Público em Tempo Real com Anúncio em Áudio**, **Área do Atendente** e **Painel Administrativo do Gestor**, assegurando priorização correta, integridade transacional sob concorrência, rastreabilidade de estados, auditoria completa e conformidade com a LGPD.

## Tecnologias Utilizadas e Justificativa Técnica

- **React 19 + Vite (Frontend)**: Permite componentização clara, gerenciamento reativo de estado (`useState`, `useEffect`, `useContext`), roteamento protegido por perfil (`react-router-dom`) e build otimizado para desktop, tablet e celular.
- **Node.js 22 LTS + Express (Backend)**: Arquitetura orientada a eventos com suporte nativo a WebSockets e excelente desempenho para APIs REST de baixa latência, unificando a linguagem (JavaScript) entre frontend e backend.
- **MySQL 8.0 (Banco de Dados)**: SGBD relacional robusto com transações ACID (InnoDB), bloqueios explícitos (`SELECT ... FOR UPDATE` e `FOR UPDATE SKIP LOCKED`) para eliminar condições de corrida e restrição estrutural de gestor único ativo.
- **WebSocket (`ws`)**: Atualização instantânea do Painel Público e das filas dos atendentes sem polling constante, com fallback automático em caso de instabilidade de rede.
- **Testes (`node:test` + Vitest + Testing Library)**: Suíte nativa no Node.js para regras de negócio, máquina de estados e concorrência, além de testes de interface no frontend.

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
│   └── tests/               # Testes unitários, concorrência e integração
├── docs/
│   ├── branding/            # Identidade visual e acessibilidade
│   ├── mer/                 # Modelo Entidade-Relacionamento
│   ├── mockups/             # Fluxos e especificações de telas
│   ├── models/uml/          # Casos de uso, estados e sequência
│   └── requirements/        # Requisitos, regras de negócio e divergências
├── frontend/
│   └── src/
│       ├── components/      # Navbar, TicketBadge, ReceiptModal, StatusBanner
│       ├── contexts/        # AuthContext (JWT)
│       ├── hooks/           # useWebSocket com reconexão automática
│       ├── pages/           # Home, Totem, Painel, Login, Atendimento, Gestão
│       ├── services/        # Cliente REST com timeout e tratamento de falhas
│       ├── styles/          # CSS responsivo e @media print
│       └── utils/           # Síntese de voz Web Speech API e formatadores
├── .gitignore
├── LICENSE
└── README.md
```

## Instalação e Configuração

### Pré-requisitos
- **Node.js 22 LTS** (ou superior) e **npm**
- **MySQL 8.0** em execução

### 1. Configurar o Banco de Dados e o Backend

```bash
cd backend
cp .env.example .env
# Edite o arquivo .env com suas credenciais do MySQL 8 e JWT_SECRET

npm install
npm run db:migrate
npm run db:seed
npm run dev
```

O backend estará disponível em `http://localhost:3001` (REST `/api` e WebSocket `/ws`).

> **Nota sobre o horário de expediente (07h às 17h):** Por padrão, `ENFORCE_OPERATING_HOURS=true` bloqueia emissões no totem e novas chamadas fora da janela de 07h às 17h (`APP_TIMEZONE=America/Recife`). Para testes fora desse horário em ambiente local, defina `ENFORCE_OPERATING_HOURS=false` no `.env`.

### 2. Configurar e Executar o Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

O frontend estará disponível em `http://localhost:5173`. Para build de produção:

```bash
npm run build
```

## Como Executar os Testes

### Backend (regras de negócio, máquina de estados, concorrência, relatórios e API)
```bash
cd backend
npm test
```

### Frontend
```bash
cd frontend
npm test
```

## Credenciais de Demonstração (Seed Inicial)

| Perfil | Usuário | Senha |
|---|---|---|
| Gestor Único | `gestor` | `[DEFINIDA_VIA_ENV]` |
| Atendente 01 | `atendente1` | `[DEFINIDA_VIA_ENV]` |
| Atendente 02 | `atendente2` | `[DEFINIDA_VIA_ENV]` |

## Branches do Repositório

- `main`: branch principal estável com as entregas integradas.
- `dev`: branch de desenvolvimento contínuo, onde as funcionalidades, correções e documentações são implementadas antes do merge para `main`.

## Membros

| Nome | Matrícula | Papel |
|---|---|---|
| Lucas Henrique Gomes da Silva | 01809284 | Desenvolvedor |
| [Preencher nome do integrante] | [Matrícula] | Scrum Master |
| [Preencher nome do integrante] | [Matrícula] | Documentador |
| [Preencher nome do integrante] | [Matrícula] | Testador |

## Licença

Este projeto está licenciado sob a [Licença MIT](LICENSE).
