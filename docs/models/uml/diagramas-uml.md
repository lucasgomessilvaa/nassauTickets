# Diagramas UML e Arquitetura — nassauTickets

## 1. Diagrama de Casos de Uso

```mermaid
flowchart LR
    AC((Agente Cliente))
    AA((Agente Atendente))
    AG((Gestor))
    AS((Agente Sistema))

    AC --> UC1[Emitir Senha no Totem]
    AC --> UC2[Visualizar Painel Público]
    AA --> UC3[Autenticar no Sistema]
    AA --> UC4[Chamar Próxima Senha]
    AA --> UC5[Chamar Novamente / Última Chamada]
    AA --> UC6[Iniciar e Finalizar Atendimento]
    AA --> UC7[Registrar Não Comparecimento]
    AG --> UC3
    AG --> UC8[Gerenciar Usuários e Guichês]
    AG --> UC9[Consultar Relatórios e Auditoria]
    AG --> UC10[Encerrar Fila do Expediente 17h]
    AS --> UC11[Controlar Prioridades e Concorrência]
    AS --> UC12[Atualizar Painel via WebSocket]
```

## 2. Diagrama de Máquina de Estados da Senha

```mermaid
stateDiagram-v2
    [*] --> EMITIDA : Totem solicita emissão
    EMITIDA --> AGUARDANDO : Entra na fila
    AGUARDANDO --> CHAMADA : 1ª chamada pelo atendente
    AGUARDANDO --> DESCARTADA : Fim do expediente (17h)
    CHAMADA --> CHAMADA_NOVAMENTE : Botão Chamar Novamente
    CHAMADA --> EM_ATENDIMENTO : Cliente comparece
    CHAMADA_NOVAMENTE --> EM_ATENDIMENTO : Cliente comparece
    CHAMADA_NOVAMENTE --> NÃO_COMPARECEU : Ausente após 2 chamadas
    EM_ATENDIMENTO --> ATENDIDA : Finalizar atendimento
```

## 3. Diagrama de Sequência — Chamada Concorrente

```mermaid
sequenceDiagram
    participant A1 as Atendente 1 (Guichê 1)
    participant A2 as Atendente 2 (Guichê 2)
    participant API as Backend Express
    participant DB as MySQL 8 (InnoDB)
    participant WS as WebSocket Hub
    participant Painel as Painel Público

    par Chamadas Simultâneas
        A1->>API: POST /api/tickets/call-next (counterId=1)
        A2->>API: POST /api/tickets/call-next (counterId=2)
    end

    API->>DB: BEGIN + SELECT queue_state FOR UPDATE (A1)
    Note over DB: A2 aguarda liberação do lock transacional
    DB-->>API: Seleciona próxima senha conforme [SP] -> [SE|SG]
    API->>DB: UPDATE tickets (CHAMADA) + COMMIT (A1)
    API->>WS: broadcast('ticket:called')
    WS-->>Painel: Atualiza senha atual + anuncia áudio

    Note over DB: Lock liberado para A2
    API->>DB: SELECT queue_state FOR UPDATE (A2)
    DB-->>API: Seleciona senha seguinte distinta
    API->>DB: UPDATE tickets (CHAMADA) + COMMIT (A2)
    API->>WS: broadcast('ticket:called')
    WS-->>Painel: Atualiza senha atual + anuncia áudio
```
