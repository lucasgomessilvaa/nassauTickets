# Modelo Entidade-Relacionamento (MER) — nassauTickets

## Diagrama Entidade-Relacionamento

```mermaid
erDiagram
    USERS ||--o{ TICKETS : atende
    COUNTERS ||--o{ TICKETS : recebe
    TICKETS ||--o{ TICKET_STATE_HISTORY : registra
    USERS ||--o{ TICKET_STATE_HISTORY : executa
    COUNTERS ||--o{ TICKET_STATE_HISTORY : referencia
    USERS ||--o{ AUDIT_LOGS : origina

    USERS {
        int id PK
        varchar name
        varchar username UK
        varchar password_hash
        enum role "ATTENDANT | MANAGER"
        tinyint active
        tinyint active_manager_guard "Trava de gestor único"
        datetime created_at
        datetime updated_at
    }

    COUNTERS {
        int id PK
        int number UK
        varchar name
        tinyint active
        datetime created_at
        datetime updated_at
    }

    DAILY_SEQUENCES {
        char date_key PK "YYMMDD"
        enum ticket_type PK "SP | SG | SE"
        int last_seq
        datetime updated_at
    }

    QUEUE_STATE {
        tinyint id PK
        enum last_slot_type "SP | NON_SP"
        enum last_ticket_type "SP | SG | SE"
        datetime updated_at
    }

    TICKETS {
        bigint id PK
        varchar code UK "YYMMDD-PPSQ"
        char date_key
        enum type "SP | SG | SE"
        int seq
        enum status
        tinyint call_count
        int counter_id FK
        int attendant_id FK
        datetime issued_at
        datetime first_called_at
        datetime second_called_at
        datetime service_started_at
        datetime finished_at
    }

    TICKET_STATE_HISTORY {
        bigint id PK
        bigint ticket_id FK
        varchar from_status
        varchar to_status
        int changed_by_user_id FK
        int counter_id FK
        varchar reason
        datetime changed_at
    }

    AUDIT_LOGS {
        bigint id PK
        int actor_user_id FK
        varchar actor_role
        varchar action
        varchar entity_type
        varchar entity_id
        json details
        varchar ip_address
        datetime created_at
    }
```

## Integridade e Concorrência no Banco
- **`daily_sequences`**: chave primária composta `(date_key, ticket_type)` atualizada atomicamente em transação para impedir senhas duplicadas e reiniciar a sequência diariamente (`001`, `002`, ...).
- **`queue_state`**: linha única (`id = 1`) travada via `SELECT ... FOR UPDATE` durante a chamada da próxima senha, garantindo a alternância `[SP] -> [SE|SG]` mesmo quando dois atendentes clicam simultaneamente.
- **`users.active_manager_guard`**: coluna gerada com índice `UNIQUE` que garante no nível do SGBD a existência de no máximo 1 gestor ativo.
- **LGPD**: a tabela `tickets` não armazena CPF, nome, telefone ou qualquer dado pessoal do paciente.
