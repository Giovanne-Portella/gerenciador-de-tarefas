# 📋 Armazenador de Notas

Aplicação web Kanban para gerenciamento de notas e análises com mapa mental interativo, compartilhamento entre amigos, push notifications e exportação PDF.

🔗 **Acesse agora:** [salvar-notas.netlify.app](https://salvar-notas.netlify.app)

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=flat&logo=supabase&logoColor=white)
![Netlify](https://img.shields.io/badge/Netlify-00C7B7?style=flat&logo=netlify&logoColor=white)

---

## ✨ Funcionalidades

- **Kanban com colunas customizáveis** — Crie, edite, reordene e delete colunas livremente
- **Rich Text Editor** — Formatação de texto, cores, imagens com resize inline, sem `document.execCommand` (Selection/Range + Input Events, desfazer próprio por editor)
- **Modo Markdown** — Alterna o editor da nota ou do bloco de análise para Markdown com preview ao vivo
- **Tags** — Tags com autocompletar, chips coloridos e filtro por várias tags (todas ou qualquer)
- **Pesquisa avançada** — Busca no conteúdo sem acento, "frase exata", -exclusão, filtros de grupo + coluna + tags e ordenação
- **Desfazer/refazer** — Ctrl+Z / Ctrl+Y para criar, editar, mover e excluir notas e análises
- **Dashboard de produtividade** — Criadas × concluídas por período, tempo médio em cada coluna e heatmap de atividade
- **6 temas + Dark Mode + temas personalizados** — Color picker com preview em tempo real e temas salvos
- **Análises com blocos** — Documentos com blocos rearranjaveis e anotações laterais
- **Mapa Mental interativo** — Canvas SVG infinito com pan/zoom, nós, conexões bezier, vínculos com notas/análises e exportação PDF Full HD
- **Push Notifications** — Lembretes nativos com snooze (5/15/30/60 min)
- **Sistema de amigos** — Busca por email, envio/aceite de solicitações
- **Compartilhamento de notas** — Compartilhe notas com amigos; edições chegam na hora via Supabase Realtime
- **Documentação colaborativa** — Editor rich text completo com sumário (TOC), compartilhamento com amigos (leitura/edição), paste de imagens e auto-save
- **Exportação PDF** — Relatórios formatados de notas, análises e mapa mental
- **Imagens no Supabase Storage** — Com fallback para base64 quando o bucket não existe
- **Cache stale-while-revalidate** — sessionStorage com TTL 2min reduz requisições em navegação e reload
- **Pull-to-refresh** — Atualização de notas no mobile com gesto nativo
- **Responsivo** — Funciona em desktop, tablet e mobile (breakpoints 768px / 380px)
- **PWA** — Instalável, abre offline com os assets em cache (service worker cache-first)
- **Acessibilidade** — Nomes acessíveis, modais com foco preso, navegação por teclado nos cards (Alt+setas move de coluna) e checagem axe-core nos testes
- **Login com Google** — Autenticação segura via OAuth 2.0

## 📸 Preview

| Desktop | Mobile |
|---------|--------|
| Kanban com drag & drop, stats e filtros | FAB, collapsibles, touch-friendly |

## 🛠️ Stack

| Camada | Tecnologia |
|--------|-----------|
| Frontend | HTML5 + CSS3 + JavaScript ES Modules |
| Backend/DB | Supabase (PostgreSQL + Auth + RLS) |
| Autenticação | Google OAuth 2.0 via Supabase |
| Push | Web Push API + Service Worker |
| PDF (notas) | jsPDF + html2canvas |
| PDF (mapa mental) | jsPDF + SVG standalone (canvas 2x) |
| Tempo real | Supabase Realtime (postgres_changes) |
| Imagens | Supabase Storage (bucket `note-images`) |
| PWA | Web App Manifest + Service Worker (cache-first) |
| Testes | Playwright (E2E com Supabase mockado) + `node --test` + axe-core |
| Deploy | Netlify (auto-deploy via GitHub) |

## 🚀 Como rodar localmente

### Pré-requisitos

- Um projeto no [Supabase](https://supabase.com) com Google OAuth configurado
- [Node.js](https://nodejs.org) (apenas para a Netlify Function de push)
- Um servidor HTTP local (Live Server, http-server, etc.)

### 1. Clone o repositório

```bash
git clone https://github.com/Giovanne-Portella/armazenador-de-notas.git
cd armazenador-de-notas
```

### 2. Configure o Supabase

Crie as tabelas executando os scripts SQL no Supabase Dashboard:

```bash
# Tabelas base (notes, analyses, columns, push_subscriptions)
# → Copie o SQL de docs/SUPABASE_SETUP.md e execute no SQL Editor

# Sistema de amigos (profiles, friendships, note_shares)  
# → Copie o SQL de docs/FRIENDS_MIGRATION.sql e execute no SQL Editor

# Mapa mental (mindmaps)
# → Copie o SQL de docs/MINDMAP_MIGRATION.sql e execute no SQL Editor

# Documentação colaborativa (documents, document_shares)
# → Copie o SQL de docs/DOCS_MIGRATION.sql e execute no SQL Editor

# Opcionais (o app funciona sem elas, com fallback):
# → docs/TAGS_MIGRATION.sql         coluna notes.tags (sem ela, tags ficam no navegador)
# → docs/STORAGE_MIGRATION.sql      bucket note-images (sem ele, imagens em base64)
# → docs/REALTIME_MIGRATION.sql     notes/note_shares no Realtime (sem isso, releitura periódica)
# → docs/NOTE_EVENTS_MIGRATION.sql  histórico do dashboard (sem ela, fica no navegador)
```

### 3. Configure as credenciais

Edite `js/supabase.js` com suas credenciais do Supabase:

```js
const SUPABASE_URL = 'https://SEU-PROJECT.supabase.co';
const SUPABASE_ANON_KEY = 'sua-anon-key-aqui';
```

### 4. Configure o Google OAuth

1. Crie um OAuth Client ID no [Google Cloud Console](https://console.cloud.google.com)
2. Adicione a redirect URI do Supabase: `https://SEU-PROJECT.supabase.co/auth/v1/callback`
3. Cole o Client ID e Secret no Supabase Dashboard → Authentication → Providers → Google

> Guia completo em [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md)

### 5. Instale dependências (para push notifications)

```bash
npm install
```

### 6. Inicie o servidor local

```bash
# Com VS Code Live Server, Python ou qualquer servidor HTTP:
npx serve .
# ou
python -m http.server 5500
```

Acesse `http://localhost:5500` e faça login com Google. Também dá para usar `npm run serve` (porta 4173).

### Testes

```bash
npm install
npx playwright install chromium
npm test            # unitários (node --test) + E2E (Playwright, desktop e mobile)
npm run test:unit   # só os unitários
npm run test:e2e    # só os E2E
```

Os E2E não precisam de credenciais nem de rede: o `supabase-js` do CDN é trocado por um mock com banco em localStorage (`tests/e2e/mocks/supabase-mock.js`) e jsPDF/html2canvas vêm do `node_modules`. O GitHub Actions roda tudo em cada PR (`.github/workflows/tests.yml`).

Ao criar ou remover arquivos em `js/` ou `css/`, rode `npm run build:sw` para atualizar a lista de precache do service worker (o deploy do Netlify roda o mesmo script e gera a versão do cache).

### 7. Deploy no Netlify (opcional)

```bash
# Faça push para o GitHub — o Netlify faz deploy automático
git push origin main
```

Configure as variáveis de ambiente no Netlify para push notifications:
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_EMAIL`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

## 📁 Estrutura do Projeto

```
├── index.html              ← App principal (Kanban)
├── mindmap.html            ← App de mapa mental (canvas SVG)
├── docs.html               ← Documentação colaborativa (rich text + TOC)
├── login.html              ← Login Google OAuth
├── offline.html            ← Página offline do PWA
├── manifest.webmanifest    ← Manifest do PWA
├── sw.js                   ← Service Worker (push + cache offline)
├── icons/                  ← Ícones e telas de abertura do PWA
├── css/                    ← Arquivos CSS organizados
│   ├── variables.css       ← Temas e variáveis CSS
│   ├── base.css            ← Reset e estilos globais
│   ├── layout.css          ← Header, colunas, kanban
│   ├── components.css      ← Cards, amigos, pull-refresh
│   ├── editor.css          ← Rich text editor
│   ├── modal.css           ← Modais e overlays
│   ├── login.css           ← Tela de login
│   ├── mindmap.css         ← Estilos do mapa mental
│   ├── dashboard.css       ← Dashboard de produtividade
│   ├── custom-theme.css    ← Editor de tema personalizado
│   ├── a11y.css            ← Foco visível, sr-only, movimento reduzido
│   ├── pwa.css             ← Aviso de offline
│   └── responsive.css      ← Breakpoints mobile
├── js/                     ← Módulos ES Module
│   ├── app.js              ← Entry point e inicialização
│   ├── state.js            ← Estado centralizado + CRUD Supabase + SWR
│   ├── cache.js            ← Cache stale-while-revalidate (sessionStorage)
│   ├── auth.js             ← Google OAuth login/logout, session
│   ├── notes.js            ← CRUD de notas (UUID)
│   ├── editor.js           ← Rich text (formatação, cores, imagens)
│   ├── render.js           ← Renderização de colunas, stats, drag & drop
│   ├── analysis.js         ← CRUD de análises, blocos, side notes
│   ├── mindmap.js          ← Motor do mapa mental (SVG, CRUD, PDF export)
│   ├── friends.js          ← Amizades e compartilhamento
│   ├── export.js           ← Exportação PDF/JSON de notas
│   ├── push.js             ← Web Push subscription
│   ├── docs.js             ← Documentação colaborativa (CRUD, TOC, share)
│   ├── theme.js            ← Dark mode e seleção de temas
│   ├── richtext.js         ← Formatação sem execCommand + histórico por editor
│   ├── markdown-mode.js    ← Modo Markdown dos editores
│   ├── tags-ui.js          ← Editor de tags, chips e filtro
│   ├── undo.js             ← Desfazer/refazer global
│   ├── realtime.js         ← Supabase Realtime (com polling de fallback)
│   ├── storage.js          ← Upload de imagens no Supabase Storage
│   ├── events.js           ← Histórico de movimentação (note_events)
│   ├── dashboard.js        ← Dashboard de produtividade
│   ├── custom-theme.js     ← Temas personalizados (color picker)
│   ├── a11y.js             ← Acessibilidade (ARIA, foco, teclado)
│   ├── pwa.js              ← Registro do SW, instalar, aviso offline
│   ├── supabase.js         ← Client Supabase (URL + anon key)
│   ├── utils.js            ← Constantes, paleta de cores, helpers
│   └── lib/                ← Funções puras testadas no Node
│       ├── search.js, tags.js, history.js, markdown.js
│       ├── stats.js, colors.js, images.js
├── netlify/functions/
│   └── check-reminders.mjs ← Cron (1h) para push reminders
├── scripts/
│   ├── build-sw.mjs            ← Versão e precache do service worker (deploy)
│   └── gerar_icones_pwa.py     ← Gera os ícones do PWA a partir do favicon
├── tests/
│   ├── e2e/                    ← Playwright (+ mock do Supabase)
│   ├── unit/                   ← node --test
│   └── server.mjs              ← Servidor estático local
└── docs/
    ├── AI_CONTEXT.md           ← Contexto completo para IA
    ├── SUPABASE_SETUP.md       ← Guia de configuração
    ├── MODULARIZATION.md       ← Histórico e roadmap
    ├── FRIENDS_MIGRATION.sql   ← SQL do sistema de amigos
    ├── MINDMAP_MIGRATION.sql   ← SQL da tabela mindmaps
    ├── DOCS_MIGRATION.sql      ← SQL da documentação colaborativa
    ├── TAGS_MIGRATION.sql      ← Coluna notes.tags
    ├── STORAGE_MIGRATION.sql   ← Bucket note-images e policies
    ├── REALTIME_MIGRATION.sql  ← Publicação do Realtime
    └── NOTE_EVENTS_MIGRATION.sql ← Histórico do dashboard
```

## 🔒 Segurança

- **Row Level Security (RLS)** em todas as tabelas (inclusive `note_events` e o bucket `note-images`)
- **Políticas granulares** por operação (SELECT, INSERT, UPDATE, DELETE)
- **Headers HTTP** de segurança (X-Frame-Options, CSP, etc.)
- **ON DELETE CASCADE** — dados removidos ao deletar conta
- **VAPID keys** em variáveis de ambiente (nunca no código)

## 📄 Licença

Este projeto é de uso pessoal. Sinta-se livre para estudar o código e se inspirar.

---

Feito por [Giovanne Portella](https://github.com/Giovanne-Portella)
