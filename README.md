# ChuvaViva — Monitoramento de Alagamentos em Tempo Real

Aplicativo móvel **open source** (Android via Capacitor + PWA) e API leve em Node.js para monitoramento de regiões de alagamento, radar de chuva ao vivo, previsão baseada nas chuvas anteriores (5 dias) e relatos colaborativos validados pela comunidade.

## Funcionalidades

- **Mapa real interativo (OpenStreetMap + Satélite Esri + Radar Doppler RainViewer)** com captura de localização do usuário via GPS nativo e geocodificação reversa.
- **Previsão de alagamento baseada em chuvas anteriores:** calcula o *Antecedent Precipitation Index (API)* dos últimos 5 dias (saturação do solo e drenagem) combinado com a previsão horária das próximas 6h, anomalia de vazão fluvial (**Open-Meteo GloFAS**) e histórico de ocorrências confirmadas no banco SQLite.
- **Coletor de avisos oficiais (INMET / Defesa Civil Nacional):** sincroniza boletins meteorológicos públicos no backend com cache seguro.
- **Publicações colaborativas com validação comunitária:** usuários reportam pontos alagados com altura estimada da água e outros moradores confirmam (**Ainda alagado**) ou encerram (**Já secou**), com expiração automática.
- **Design mobile acessível:** alvos de toque ≥ 48dp, controles na zona do polegar, Bottom Sheets, *skeleton screens*, rascunho automático offline e permissões solicitadas apenas no contexto.

## Estrutura do Projeto

```text
chuvaviva-app/
├── src/                    # Frontend mobile (Vite + Leaflet + Capacitor)
│   ├── data/cities.js      # Bacias de referência (SP, POA, RJ, REC, BH)
│   └── services/           # Telemetria, previsão, localização, storage e plugins nativos
├── server/                 # API REST em Node.js 22 + SQLite nativo (zero deps externas)
│   ├── db.js               # Queries parametrizadas, DTOs LGPD e grade histórica
│   ├── security.js         # CORS restrito, rate limiting, HMAC-IP, headers OWASP
│   └── services/           # Coletor INMET + motor preditivo de 5 dias
├── android/                # Projeto nativo Android (Capacitor 7 · targetSdk 35)
├── store-assets/           # Ícone 512x512 PNG para Google Play Store
├── PLAY_STORE_RELEASE.md   # Guia de assinatura (.jks) e envio do .aab
└── SECURITY.md             # Controles OWASP/MASVS e política de segurança
```

## Como Executar Localmente

### Requisitos
- Node.js 22+
- Java 21 + Android SDK 35 (apenas para compilar `.apk` / `.aab`)

### 1. Instalar dependências e configurar ambiente
```bash
npm install
cp .env.example .env
```

### 2. Rodar o backend (API + SQLite + INMET + Previsão)
```bash
npm run server
```
A API ficará disponível em `http://127.0.0.1:8787` (`/api/health`, `/api/monitor`, `/api/reports`).

### 3. Rodar o app web / mobile em desenvolvimento
```bash
npm run dev
```

### 4. Rodar testes automatizados da API
```bash
npm run test:api
```

### 5. Compilar para Android (APK de teste ou AAB para Google Play)
```bash
npm run android:debug    # gera android/app/build/outputs/apk/debug/app-debug.apk
npm run android:bundle   # gera android/app/build/outputs/bundle/release/app-release.aab
```
Consulte [PLAY_STORE_RELEASE.md](PLAY_STORE_RELEASE.md) para gerar sua chave de assinatura `.jks` antes de enviar à Play Console.

## Licença

Distribuído sob a licença [MIT](LICENSE).
