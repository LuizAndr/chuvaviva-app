# Olho na Cheia

[![Licença MIT](https://img.shields.io/badge/license-MIT-0d4d8c.svg)](LICENSE)
[![GitHub Pages](https://github.com/LuizAndr/olho-na-cheia/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/LuizAndr/olho-na-cheia/actions/workflows/deploy-pages.yml)

Projeto pessoal de [@LuizAndr](https://github.com/LuizAndr), open source, para acompanhar chuva e risco de alagamento no mapa. É um app web (PWA) publicado no GitHub Pages, com uma API opcional em Node.js para relatos colaborativos.

> **Acesse:** https://luizandr.github.io/olho-na-cheia/
> Funciona sem servidor (mapa, radar, estimativa de 5 dias, avisos do INMET). No celular, use "Adicionar à tela inicial" para abrir como app.

> ⚠️ **Aviso importante:** o Olho na Cheia é um projeto pessoal e experimental. As estimativas são heurísticas, não são medições e **não substituem os alertas oficiais**. Em situação de risco, siga as orientações da Defesa Civil (**199**) e, em emergência, ligue para os Bombeiros (**193**). Alertas oficiais por SMS: envie seu CEP para **40199**.

## Funcionalidades

- **Mapa** com OpenStreetMap, imagem de satélite (Esri) e radar de chuva (RainViewer), centralizado pelo GPS quando o usuário permite.
- **Estimativa de risco de alagamento** a partir da chuva dos últimos 5 dias (índice de precipitação antecedente), da previsão das próximas 6 horas e da vazão de rios (Open-Meteo / GloFAS). É uma fórmula simples, não um modelo hidrológico calibrado.
- **Pontos de referência** em 5 capitais (SP, POA, RJ, Recife, BH) com locais conhecidos por alagar. A lâmina d'água mostrada nesses pontos (ex.: `~12 cm`) é uma **estimativa pela chuva**, não uma medição.
- **Avisos oficiais do INMET**, buscados direto pelo app e filtrados pelo polígono de cada aviso: só aparecem os avisos de chuva/tempestade que cobrem a sua localização. Não precisa de servidor.
- **Relatos colaborativos** (com backend): usuários marcam no mapa um ponto alagado e outros moradores confirmam ("Ainda alagado") ou encerram ("Já secou"). Relatos expiram em algumas horas, e só entram no histórico usado pela estimativa depois de 3 confirmações de pessoas diferentes.
- Funciona sem backend: nesse modo, consulta Open-Meteo e INMET direto do navegador e guarda os relatos só localmente. O backend só é necessário para **compartilhar relatos** entre usuários.

## Estrutura do projeto

```text
olho-na-cheia/
├── .github/workflows/      # Testes da API + deploy do PWA no GitHub Pages
├── src/                    # Frontend (Vite + Leaflet)
│   ├── data/cities.js      # Cidades e pontos de referência
│   └── services/           # Telemetria/estimativa, localização, GPS, notificações e storage
├── public/                 # Manifesto PWA, ícones e Service Worker
├── docs/DESIGN.md          # Regras visuais da interface
├── server/                 # API REST em Node.js 22 + SQLite nativo (sem dependências externas)
│   ├── db.js               # Queries parametrizadas e histórico de ocorrências confirmadas
│   ├── security.js         # CORS, rate limiting, hash de IP, cabeçalhos de segurança
│   └── services/           # Avisos do INMET + cálculo da estimativa
├── shared/inmet-core.js    # Filtro dos avisos do INMET (usado pelo app e pelo servidor)
├── Dockerfile, fly.toml    # Imagem e configuração de deploy da API
├── deploy/                 # docker-compose + Caddy (HTTPS) para VM própria
├── DEPLOY.md               # Como publicar o servidor
└── SECURITY.md             # Política de segurança
```

## Como executar localmente

### Requisitos
- Node.js 22.5+ (usa o módulo nativo `node:sqlite`)

### 1. Instalar dependências e configurar o ambiente
```bash
npm install
cp .env.example .env
```

### 2. Rodar o backend (opcional)
```bash
npm run server
```
A API fica em `http://127.0.0.1:8787` (`/api/health`, `/api/monitor`, `/api/reports`).

### 3. Rodar o app em desenvolvimento
```bash
npm run dev
```

### 4. Testes da API
```bash
npm run test:api
```
Os testes não acessam a internet (as respostas da Open-Meteo são simuladas).

### 5. Publicar no GitHub Pages
Todo push na `main` roda os testes, gera o site e publica em https://luizandr.github.io/olho-na-cheia/ (workflow `deploy-pages.yml`, leva cerca de 1 minuto). O GitHub Pages guarda a página em cache por até 10 minutos; se a mudança não aparecer, espere um pouco e recarregue.

### Publicando o backend
O passo a passo completo (gratuito na Oracle Cloud em São Paulo, ou Fly.io) está em [DEPLOY.md](DEPLOY.md). Em resumo:
- Defina `NODE_ENV=production`, um `IP_HASH_SALT` aleatório (`openssl rand -hex 32`) e `ALLOWED_ORIGINS` com as origens do seu app.
- Só use `TRUST_PROXY=true` se a API estiver atrás de um proxy reverso (Nginx, Cloudflare, Render...). Nesse caso, o IP considerado é o último da lista `X-Forwarded-For`, o que foi adicionado pelo proxy.
- Gere o frontend com `VITE_API_BASE_URL` apontando para a API: a origem é incluída automaticamente na Content-Security-Policy do app.

## Limitações conhecidas

- A estimativa de risco é uma soma ponderada simples, sem calibração com dados reais de alagamento.
- As coordenadas dos pontos de referência são aproximadas.
- A Open-Meteo gratuita é para uso não comercial e tem limite diário de chamadas; o backend guarda as respostas em cache por 10 minutos.
- O INMET bloqueia acessos de fora do Brasil. No app isso não costuma ser problema, porque a consulta sai do celular da pessoa; se o servidor opcional ficar fora do país, o app consulta o INMET por conta própria.
- Se o INMET recusar a consulta feita pelo navegador (por exemplo, por regra de CORS do lado dele), a aba Alertas avisa e indica o site oficial e o SMS 40199.
- Notificações dependem do navegador: no iPhone, só funcionam com o app adicionado à tela inicial (iOS 16.4+).

## Fontes de dados e créditos

- Mapa: © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL)
- Satélite: Esri World Imagery
- Radar: [RainViewer](https://www.rainviewer.com/)
- Chuva e vazão: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), incluindo dados do GloFAS / Copernicus
- Nome do local: [BigDataCloud](https://www.bigdatacloud.com/) (geocodificação reversa)
- Avisos: [INMET](https://portal.inmet.gov.br/)

## Autor

Projeto pessoal de **Luiz Andrade** ([@LuizAndr](https://github.com/LuizAndr)). Sugestões e correções são bem-vindas via issues e pull requests.

## Licença

Distribuído sob a licença [MIT](LICENSE).
