# Identidade Visual — nassauTickets

## 1. Conceito
Identidade visual própria voltada para um **Laboratório de Análises Clínicas**, priorizando clareza, legibilidade à distância (painel público), acessibilidade (alto contraste) e diferenciação imediata dos três tipos de senha.

## 2. Paleta de Cores

| Token | Hex | Uso |
|---|---|---|
| `--navy` | `#0B2545` | Cabeçalho institucional, títulos principais, ações primárias |
| `--teal` | `#0F766E` | Marca do laboratório, ações de início de atendimento |
| `--bg` | `#F4F7FB` | Fundo geral das interfaces operacionais |
| `--surface` | `#FFFFFF` | Cartões e tabelas |
| `--sp` (Prioritária) | `#B91C1C` | Botão e badge da senha SP |
| `--sg` (Geral) | `#047857` | Botão e badge da senha SG |
| `--se` (Exames) | `#4338CA` | Botão e badge da senha SE |
| Painel Público Fundo | `#071930` | Fundo escuro de alto contraste para leitura em TV/monitor |

## 3. Tipografia e Acessibilidade
- **Texto**: Inter / system-ui, garantindo legibilidade em telas pequenas (mobile) e grandes (totem e TV).
- **Códigos de senha e cronômetros**: `JetBrains Mono` / monoespaçada com `font-variant-numeric: tabular-nums` para evitar deslocamento visual durante contagem regressiva/progressiva.
- **Acessibilidade**: Contraste superior a 4.5:1 (WCAG AA), áreas de toque amplas no totem, `role="alert"` em mensagens de erro e `aria-live="polite"` no painel público de chamadas, além de síntese de voz (`pt-BR`) para pessoas com deficiência visual.
