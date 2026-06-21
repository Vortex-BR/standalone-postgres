# Campaign Hub

Aplicação standalone para administrar campanhas, contatos, mensagens, mídias e execução de disparos via n8n e Evolution API.

## Stack

- React 18, Vite, TypeScript, Tailwind e TanStack Query
- Node.js 22, Express 5 e Zod
- PostgreSQL e Prisma
- Sessões opacas em cookie HTTP-only
- Storage persistente para uploads

O PostgreSQL é a fonte única da verdade. O n8n apenas reserva o próximo contato, envia pela Evolution API e devolve o resultado.

## Desenvolvimento local

Requisitos: Node.js 22 e PostgreSQL 15 ou superior.

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed
npm run dev
```

O servidor escuta `http://localhost:3000`. Em desenvolvimento, o Express incorpora o middleware do Vite.

Também é possível iniciar app e Postgres com:

```bash
docker compose up --build
```

As credenciais locais do compose são apenas para desenvolvimento e devem ser alteradas antes de qualquer exposição externa.

## Variáveis de ambiente

Copie `.env.example` e configure:

- `DATABASE_URL`: conexão PostgreSQL.
- `SESSION_SECRET`: segredo aleatório com no mínimo 32 caracteres.
- `ENCRYPTION_KEY`: exatamente 32 bytes codificados em base64.
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`: administrador inicial.
- `EVOLUTION_BASE_URL` e `EVOLUTION_API_KEY`: bootstrap inicial da integração.
- `N8N_WEBHOOK_BASE`, `N8N_API_KEY` e `AUTOMATION_TOKEN`: bootstrap inicial da automação.
- `UPLOAD_DIR`: use `/app/storage/uploads` em produção.

Gere uma chave de criptografia:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Os segredos de Evolution/n8n são importados do ambiente somente quando `global_settings` ainda não existe. Depois disso, o painel administra os valores criptografados no banco.

## Banco e comandos

```bash
npm run db:migrate   # migration de desenvolvimento
npm run db:deploy    # aplica migrations versionadas
npm run db:seed      # admin e configurações iniciais idempotentes
npm run db:studio
npm run typecheck
npm test
npm run build
npm start
```

`GET /health` executa um ping real ao PostgreSQL.

## EasyPanel

1. Crie um serviço PostgreSQL e copie sua URL interna para `DATABASE_URL`.
2. Crie o app a partir deste repositório usando o `Dockerfile`.
3. Configure as variáveis de `.env.example`.
4. Exponha a porta `3000` e configure `APP_URL` com o domínio HTTPS final.
5. Monte um volume persistente em `/app/storage`.
6. Configure o healthcheck HTTP em `/health`.

O comando de produção aplica `prisma migrate deploy`, executa o seed idempotente e inicia o servidor.

## Evolution API

No painel administrativo, informe a URL e a API key globais. Em cada usuário, informe a instância Evolution. A chave nunca é devolvida ao navegador.

O backend lista instâncias, consulta status, solicita QR Code e desconecta instâncias. O envio efetivo permanece no workflow n8n.

## n8n

1. Instale o community node `n8n-nodes-evolution-api`.
2. Importe `workflow n8n/Disparo de mensagens.postgres.json`.
3. Crie uma credencial Evolution no cofre do n8n e selecione-a nos quatro nós de envio.
4. Configure no ambiente do n8n:
   - `CAMPAIGN_HUB_URL=https://seu-dominio`
   - `CAMPAIGN_HUB_AUTOMATION_TOKEN=<mesmo AUTOMATION_TOKEN do app>`
5. Ative o workflow e copie seu caminho de webhook para a configuração do usuário.

O workflow chama:

- `GET /api/v1/dispatch/config`
- `POST /api/v1/dispatch/next`
- `POST /api/v1/dispatch/result`

Pausa e retomada são controladas no backend. O workflow não mantém progresso próprio.

## Uso

1. Entre com o administrador inicial.
2. Configure Evolution, n8n e o automation token.
3. Crie usuários e configure instância/webhook por usuário.
4. Crie uma campanha.
5. Adicione ao menos uma variação de mensagem.
6. Importe contatos por CSV/XLSX ou adicione-os manualmente.
7. Inicie, pause, retome ou cancele pelo painel.

Os uploads são privados. A automação recebe URLs assinadas com expiração.

## Segurança

- Senhas usam bcrypt.
- Cookies são HTTP-only, `sameSite=lax` e `secure` em produção.
- Sessões podem ser revogadas imediatamente no PostgreSQL.
- Payloads são validados com Zod.
- Uploads têm MIME detectado pelo conteúdo e executáveis são bloqueados.
- Segredos são criptografados com AES-256-GCM.
- O admin pode usar `X-Act-As-User-Id`; o servidor valida o usuário-alvo.

## Ação obrigatória sobre credenciais antigas

O histórico anterior continha credenciais Google que aparentavam ser reais. Revogue ou rotacione imediatamente esses valores no Google Cloud Console. O arquivo `.env.example` atual contém somente placeholders.
