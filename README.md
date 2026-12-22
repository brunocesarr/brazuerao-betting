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
- Mobile: seletor "mover para a posição…", rascunho salvo no aparelho, contagem regressiva na barra de salvar, aviso de sem conexão e botão de tentar de novo
- App instalável (PWA, `app/manifest.ts`) que abre direto em `/betting`
- Convite por link (`/join/<código>`) com botão de WhatsApp e prévia (Open Graph); o link aprova a entrada na hora, quem foi recusado por um admin continua barrado
- Comparar duas apostas lado a lado (posições iguais, distância média, maiores diferenças), só depois que as apostas fecham
- Palpite médio do grupo, depois que as apostas fecham: mapa de calor (quantos puseram cada time em cada posição), onde você foi "do contra" e o palpite mais ousado que acertou
- Simulador "e se…?": rearranje a tabela real (arrastar, setas ou posição) e veja como o ranking do grupo ficaria; roda no navegador com o mesmo cálculo da API (sem bônus/kamikaze) e nada é salvo
- Conquistas e Hall da Fama por grupo: medalhas por temporada (Campeão, Nostradamus, Kamikaze certeiro, Coração certeiro, Mira laser, Coveiro, Lanterna) e títulos/pódios acumulados ao longo dos anos, calculados dos resultados congelados (`/api/groups/<id>/achievements`)
- Mini-bolão do 2º turno (opcional, por grupo e temporada): o admin liga na edição do grupo e escolhe um prazo depois do prazo principal; cada membro faz um novo palpite da tabela final, com ranking próprio (pontuação padrão do grupo, sem bônus/kamikaze), sem mexer no ranking principal. Palpites ficam secretos até o prazo do mini-bolão (`/api/groups/<id>/second-half`)
- Resumo da temporada em imagem (`/api/groups/<id>/recap`) com pódio, melhor e pior palpite
- Login por e-mail e senha, rate limit gravado no Postgres e redefinição de senha por e-mail
- Notificações push (opcional, ativadas no perfil): prazo fechando em menos de 24h, subida no ranking e Kamikaze fora da posição escolhida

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
lib/            integrações, ciclo da temporada, permissões, rate limit, alertas
utils/          funções puras compartilhadas (nomes de times, checagem de apostas)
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
- **Trava de nomes:** antes de congelar, o fechamento confere se todos os times das
  apostas que entram no ranking existem na tabela final (`lib/bet-team-guard.ts`).
  Se não existirem, o cron **não fecha** (ação `blocked-unknown-teams`) e envia um
  alerta com os nomes. Corrija com um apelido (veja abaixo); o próximo cron fecha.
  O fechamento manual com `force` (ou `allowUnknownTeams`) congela assim mesmo.
  A finalização manual de um grupo responde `409 UNKNOWN_TEAMS` e reabre os palpites.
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
Nunca mapeie dois clubes diferentes para o mesmo nome. O `npm run db:check` avisa
quando há apostas com times fora da lista da temporada, e o fechamento da temporada
se recusa a congelar enquanto houver.

## Fonte de dados

- **Ao vivo:** HTML do Globo Esporte (`lib/globo-esporte.ts`). Camadas: cache em memória
  (1 min), cache compartilhado do Next (5 min) e a última tabela válida gravada no banco
  (`StandingsSnapshot`, até 7 dias), usada quando a raspagem falha numa instância sem
  cache. O fechamento da temporada **nunca** usa tabela antiga.
- **Temporadas:** API do SofaScore (cache de 24 h).
- **Se o GE mudar o layout:** o parser falha com uma mensagem clara, um alerta vai para
  `ALERT_WEBHOOK_URL`, e o fechamento pode ser feito manualmente pelas rotas `/api/admin`.

## Alertas

`lib/alerts.ts` registra no log e envia para `ALERT_WEBHOOK_URL` (Discord, Slack,
Google Chat ou Mattermost). Alertas repetitivos (ex.: raspagem quebrada) têm limite de
**1 por hora por chave em todas as instâncias**, com o contador na tabela `RateLimit`
(`lib/alert-throttle.ts`). Se o banco cair, o limite volta a ser por instância.

## Notificações push

Web Push com a biblioteca `web-push` e o service worker (`public/sw.js`). Para ligar,
gere as chaves com `npx web-push generate-vapid-keys` e configure:

- `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`: o par gerado (a pública é entregue ao
  navegador em `GET /api/user/push`, em tempo de execução).
- `VAPID_SUBJECT`: contato para os serviços de push, `mailto:...` ou uma URL https.

Sem as três, as notificações ficam desligadas e o perfil avisa. Cada usuário ativa
por aparelho no perfil; sair da conta desativa o aparelho. O envio roda no cron diário
(`lib/notifications.ts`), depois do ciclo da temporada:

- **Prazo**: o prazo do grupo fecha nas próximas 24h (uma vez por prazo).
- **Ranking**: o participante subiu desde a execução anterior (só depois do prazo).
- **Kamikaze**: o time escolhido saiu da posição apostada.

O estado visto em cada execução fica em `NotificationState`, então cada mudança é
avisada uma vez e a primeira execução só registra o ponto de partida. Endpoints de
inscrição só são aceitos dos serviços de push dos navegadores (evita SSRF). No iPhone,
o push só funciona com o app adicionado à Tela de Início (iOS 16.4+).

## Deploy (Vercel)

1. Configure as variáveis do `.env.example` no projeto da Vercel.
2. Rode `npm run migrate:deploy` contra o banco de produção (usa `DIRECT_URL`).
3. O cron do `vercel.json` é registrado automaticamente.

O CI (`.github/workflows/ci.yml`) roda lint, typecheck e testes, e aplica as migrações
num Postgres limpo seguido do `db:check`.

## Licença

[MIT](./LICENSE).

````
`

## 12. `LICENSE` (opcional, modelo MIT)

Troque o nome se o titular do copyright for outro, ou escolha outra licença.
```text
MIT License

Copyright (c) 2026 Bruno Cesar

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
````

---

## Para validar

```bash
npm run format:fix && npm run lint && npm run typecheck
npm test
npm run db:check   # confira se algum nome real ainda fica de fora
```

Além dos dois pontos do início, confira:

1. **Rotas de admin:** um fechamento manual com `force` continua funcionando (só registra um aviso no log). Para bloquear também nesse caso, passe `allowUnknownTeams: false` na rota.
2. **Apelidos novos:** "Athletico", "Clube do Remo", "Ceará SC" e os outros acrescentados são prováveis, não confirmados. Confira com o `npm run db:check`.

## O que ficou de fora: ID fixo para os times

Plano sugerido, em etapas que não quebram nada:

1. Criar um modelo `Team` (`id`, `slug`, `displayName`) e uma tabela `TeamAlias` com os apelidos.
2. Acrescentar um campo `predictionIds` em `Bet`, gravando nos dois campos durante a transição, e preencher as apostas antigas com `normalizeTeamName`.
3. Mudar a pontuação para comparar IDs.
4. Remover `predictions` e passar `RAW_TEAM_ALIASES` para o banco.

Se quiser, preparo esse plano em migrações e código.
