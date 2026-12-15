# ⚽ Brazuerão Betting

Bolão da **classificação final do Brasileirão Série A**. Em vez de apostar jogo a jogo,
cada participante monta a tabela final (1º ao 20º) arrastando os times, dentro de
grupos com regras de pontuação próprias. O ranking é calculado ao vivo contra a
tabela real e congelado quando a temporada termina.

🔗 Produção: https://brazuerao-betting.vercel.app

## Funcionalidades

- Palpite com arrastar e soltar (`/betting`), com legenda de zonas (G4, Z4…)
- Grupos públicos ou privados, com pedidos de entrada e papéis (ROOT, ADMIN, USER)
- Ranking com pódio, detalhamento por regra, histórico por temporada e exportação em PDF
- Tabela ao vivo raspada do Globo Esporte, com cache em 3 camadas e alerta de falha
- Ciclo automático da temporada via cron diário
- Login por e-mail e senha, rate limit gravado no Postgres e redefinição de senha por e-mail

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Prisma 7 + PostgreSQL (15+) ·
NextAuth v4 (JWT) · Tailwind v4 · Radix UI · @dnd-kit · zod · Vitest · Vercel

## Rodando localmente

Pré-requisitos: **Node 22** e **Docker**.

```
bash
cp .env.example .env          # preencha NEXTAUTH_SECRET, CRON_SECRET e ADMIN_SECRET
docker compose up -d          # Postgres 16 em localhost:5432
npm install                   # roda prisma generate no postinstall
npm run migrate:dev           # aplica as migrações
npm run seed                  # papéis, status e regras padrão
npm run dev                   # http://localhost:3000
```

> O Postgres precisa ser 15 ou mais novo: o índice único de `Bet` usa `NULLS NOT DISTINCT`.

## Scripts

| Script                    | O que faz                                                                 |
| ------------------------- | ------------------------------------------------------------------------- |
| `dev` / `build` / `start` | Ciclo padrão do Next (`build` roda `prisma generate` antes)               |
| `lint` / `lint:fix`       | ESLint                                                                    |
| `format` / `format:fix`   | Prettier                                                                  |
| `typecheck`               | `tsc --noEmit`                                                            |
| `test` / `test:watch`     | Vitest                                                                    |
| `migrate:dev`             | Cria e aplica migrações no ambiente local                                 |
| `migrate:deploy`          | Aplica migrações e roda `db:check` (usar em produção)                     |
| `db:check`                | Verifica regras de integridade que o Prisma não expressa (falha ou avisa) |
| `seed`                    | `prisma db seed`                                                          |
| `import:history`          | Importa temporadas antigas de planilha                                    |
| `fix:season`              | Corrige uma temporada aberta antes da hora                                |

## Arquitetura

```
app/            páginas e rotas de API (App Router)
(auth)/       páginas que exigem login: betting, user, admin
(unauth)/     login, cadastro, recuperação de senha
api/          rotas de API
components/     interface por funcionalidade
services/       regras de negócio (pontuação, classificação, e-mail…)
repositories/   acesso ao banco (Prisma)
lib/            integrações, ciclo da temporada, permissões, rate limit
prisma/         schema, migrações e seed
scripts/        manutenção e importação
tests/          testes Vitest
```

Fluxo: **Rota → Service → Repository → Prisma**.

## Ciclo da temporada

```
UPCOMING ──1º de jan──► OPEN ──betsCloseAt──► LOCKED ──tabela completa──► FINISHED ──► rollover
```

- **Tabela completa:** todos os times com `2 × (n − 1)` jogos. A partir de 1º de janeiro
  do ano seguinte, tolera-se 1 jogo faltando.
- **Fechamento:** pontua todos os grupos, grava `GroupSeasonResult` e congela `finalStandings`.
- **Cron:** `GET /api/cron/season`, todo dia às 15:00 UTC (`vercel.json`), com
  `Authorization: Bearer $CRON_SECRET`.

## Pontuação

Cada grupo escolhe suas regras. Os tipos são:

| Tipo             | Pontua quando…                                            |
| ---------------- | --------------------------------------------------------- |
| `EXACT_CHAMPION` | o 1º do palpite é o campeão                               |
| `EXACT_POSITION` | o time está na posição exata (dentro das faixas da regra) |
| `ZONE_MATCH`     | o time está na zona certa, em qualquer posição dela       |

- As regras são avaliadas por `priority` (menor primeiro). **Cada time pontua só na
  primeira regra em que se encaixa**, a não ser que a regra seja cumulativa.
- Pontos da regra = `times únicos × points`.
- As faixas não podem se sobrepor e são ajustadas ao tamanho da tabela.
- Cada temporada guarda uma cópia das regras (`rulesSnapshot`). Mudar as regras depois
  não altera temporadas encerradas.

## Nomes de times

Os palpites são gravados pelo **nome** do time. As comparações usam
`normalizeTeamName` (`utils/team-name.utils.ts`), que ignora acento, caixa, espaços e
pontuação e resolve **apelidos** (ex.: `Red Bull Bragantino` → `Bragantino`).

**Se uma fonte renomear um time**, acrescente o apelido em `RAW_TEAM_ALIASES`.
O `npm run db:check` avisa quando há apostas com times fora da lista da temporada.

## Fonte de dados

- **Ao vivo:** HTML do Globo Esporte (`lib/globo-esporte.ts`). Camadas: cache em memória
  (1 min), cache compartilhado do Next (5 min) e a última tabela válida gravada no banco
  (`StandingsSnapshot`, até 7 dias), usada quando a raspagem falha numa instância sem
  cache. O fechamento da temporada **nunca** usa tabela antiga.
- **Temporadas:** API do SofaScore (cache de 24 h).
- **Se o GE mudar o layout:** o parser falha com uma mensagem clara, um alerta vai para
  `ALERT_WEBHOOK_URL`, e o fechamento pode ser feito manualmente pelas rotas `/api/admin`.

## Deploy (Vercel)

1. Configure as variáveis do `.env.example` no projeto da Vercel.
2. Rode `npm run migrate:deploy` contra o banco de produção (usa `DIRECT_URL`).
3. O cron do `vercel.json` é registrado automaticamente.

O CI (`.github/workflows/ci.yml`) roda lint, typecheck e testes, e aplica as migrações
num Postgres limpo seguido do `db:check`.

````
`

---

## Para validar
```bash
npm run migrate:dev -- --name add_standings_snapshot   # gera a migração oficial (no lugar do SQL manual)
npm run format:fix && npm run lint && npm run typecheck
npm test
npm run db:check                                       # mostra os avisos de nomes, se houver
````

**Pontos a observar:**

- **Testes atuais de nomes:** se algum teste esperar o hífen mantido na normalização, ele vai falhar e precisa ser atualizado.
- **Lista de apelidos:** confira se ela cobre as grafias reais do GE e das suas planilhas antigas. Nunca coloque dois clubes diferentes no mesmo nome final.
- **Volume de alertas:** o limite de envio é por instância. Numa queda longa, cada instância nova pode mandar um alerta por hora.

**Ficou de fora:**

- **Trava no fechamento:** a prioridade 1, explicada no início. Se você me passar `lib/season-lifecycle.ts` e `lib/group-season-finalize.ts` completos, colados aqui, eu acrescento a verificação de nomes antes de congelar o resultado.
- **LICENSE:** depende de você escolher a licença.
- **ID estável dos times:** a prioridade 6, que é uma mudança maior.
