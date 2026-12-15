# ChuvaViva

[![Licença MIT](https://img.shields.io/badge/license-MIT-0f766e.svg)](LICENSE)
[![GitHub Pages](https://github.com/LuizAndr/chuvaviva-app/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/LuizAndr/chuvaviva-app/actions/workflows/deploy-pages.yml)

Projeto pessoal de [@LuizAndr](https://github.com/LuizAndr), open source, para acompanhar chuva e risco de alagamento no mapa. Funciona como PWA e como app Android (via Capacitor), com uma API opcional em Node.js para relatos colaborativos.

> **Acesse online (PWA):** https://luizandr.github.io/chuvaviva-app/
> A versão web funciona sem servidor (mapa, radar, estimativa de 5 dias). No navegador, os avisos do INMET podem não carregar por bloqueio de CORS; no app Android eles funcionam.

> ⚠️ **Aviso importante:** o ChuvaViva é um projeto pessoal e experimental. As estimativas são heurísticas, não são medições e **não substituem os alertas oficiais**. Em situação de risco, siga as orientações da Defesa Civil (**199**) e, em emergência, ligue para os Bombeiros (**193**). Alertas oficiais por SMS: envie seu CEP para **40199**.

## Funcionalidades

- **Mapa** com OpenStreetMap, imagem de satélite (Esri) e radar de chuva (RainViewer), centralizado pelo GPS quando o usuário permite.
- **Estimativa de risco de alagamento** a partir da chuva dos últimos 5 dias (índice de precipitação antecedente), da previsão das próximas 6 horas e da vazão de rios (Open-Meteo / GloFAS). É uma fórmula simples, não um modelo hidrológico calibrado.
- **Pontos de referência** em 5 capitais (SP, POA, RJ, Recife, BH) com locais conhecidos por alagar. A lâmina d'água mostrada nesses pontos (ex.: `~12 cm`) é uma **estimativa pela chuva**, não uma medição.
- **Avisos oficiais do INMET**, buscados direto pelo app e filtrados pelo polígono de cada aviso: só aparecem os avisos de chuva/tempestade que cobrem a sua localização. Não precisa de servidor.
- **Relatos colaborativos** (com backend): usuários marcam no mapa um ponto alagado e outros moradores confirmam ("Ainda alagado") ou encerram ("Já secou"). Relatos expiram em algumas horas, e só entram no histórico usado pela estimativa depois de 3 confirmações de pessoas diferentes.
- Funciona sem backend: nesse modo, consulta Open-Meteo e INMET direto do aparelho e guarda os relatos só localmente. O backend só é necessário para **compartilhar relatos** entre usuários.

## Estrutura do projeto

```text
chuvaviva-app/
├── .github/workflows/      # Testes da API + deploy do PWA no GitHub Pages
├── src/                    # Frontend (Vite + Leaflet + Capacitor)
│   ├── data/cities.js      # Cidades e pontos de referência
│   └── services/           # Telemetria/estimativa, localização, storage e plugins nativos
├── public/                 # Manifesto PWA e Service Worker
├── server/                 # API REST em Node.js 22 + SQLite nativo (sem dependências externas)
│   ├── db.js               # Queries parametrizadas e histórico de ocorrências confirmadas
│   ├── security.js         # CORS, rate limiting, hash de IP, cabeçalhos de segurança
│   └── services/           # Avisos do INMET + cálculo da estimativa
├── shared/inmet-core.js    # Filtro dos avisos do INMET (usado pelo app e pelo servidor)
├── android/                # Projeto Android (Capacitor 7, targetSdk 35)
├── store-assets/           # Ícone 512x512 para a Google Play
├── Dockerfile, fly.toml    # Imagem e configuração de deploy da API
├── deploy/                 # docker-compose + Caddy (HTTPS) para VM própria
├── DEPLOY.md               # Como publicar o servidor
├── PLAY_STORE_RELEASE.md   # Como assinar e publicar o .aab
└── SECURITY.md             # Política de segurança
```

## Como executar localmente

### Requisitos
- Node.js 22.5+ (usa o módulo nativo `node:sqlite`)
- Java 21 + Android SDK 35 (apenas para gerar `.apk` / `.aab`)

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

### 5. Gerar o app Android
```bash
npm run android:debug    # android/app/build/outputs/apk/debug/app-debug.apk
npm run android:bundle   # android/app/build/outputs/bundle/release/app-release.aab
```
Veja o [PLAY_STORE_RELEASE.md](PLAY_STORE_RELEASE.md) para criar a chave de assinatura antes de enviar à Play Console.

### Publicando o backend
O passo a passo completo (gratuito na Oracle Cloud em São Paulo, ou Fly.io) está em [DEPLOY.md](DEPLOY.md). Em resumo:
- Defina `NODE_ENV=production`, um `IP_HASH_SALT` aleatório (`openssl rand -hex 32`) e `ALLOWED_ORIGINS` com as origens do seu app.
- Só use `TRUST_PROXY=true` se a API estiver atrás de um proxy reverso (Nginx, Cloudflare, Render...). Nesse caso, o IP considerado é o último da lista `X-Forwarded-For`, o que foi adicionado pelo proxy.
- Gere o frontend com `VITE_API_BASE_URL` apontando para a API: a origem é incluída automaticamente na Content-Security-Policy do app.

## Limitações conhecidas

- A estimativa de risco é uma soma ponderada simples, sem calibração com dados reais de alagamento.
- As coordenadas dos pontos de referência são aproximadas.
- A Open-Meteo gratuita é para uso não comercial e tem limite diário de chamadas; o backend guarda as respostas em cache por 10 minutos.
- O INMET bloqueia acessos de fora do Brasil. No app isso não é problema (a consulta sai do aparelho); no servidor, hospede-o no Brasil ou o app consulta o INMET por conta própria.
- Na versão web (navegador), a consulta direta ao INMET pode ser bloqueada por CORS; no app Android ela usa HTTP nativo.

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
