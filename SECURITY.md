# Política de Segurança — ChuvaViva

## Controles de Segurança Implementados (OWASP Top 10 & MASVS)

- **Zero segredos no repositório:** todas as credenciais e chaves de assinatura ficam exclusivamente em variáveis de ambiente (`.env` e `android/key.properties`), bloqueadas no `.gitignore`.
- **Proteção contra XSS:** o frontend renderiza dados dinâmicos exclusivamente via `document.createElement` e `textContent` (sem `innerHTML` com dados de usuário), somado a uma `Content-Security-Policy (CSP)` restritiva.
- **Proteção contra SQL Injection:** o backend utiliza 100% *Prepared Statements* parametrizados com `node:sqlite`.
- **Anti-SSRF e Anti-XXE:** requisições externas do backend ocorrem apenas contra endpoints oficiais fixos (*allowlist*) com timeout e parsing seguro.
- **Proteção contra abuso e LGPD:** *rate limiting* por IP, limite de tamanho de payload (`16 KB`), CORS restrito por lista de origens, cabeçalhos HTTP de segurança (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `HSTS`) e anonimização de IPs via HMAC-SHA256 com *salt* de servidor (IPs brutos nunca são gravados no banco).
- **Hardening Android:** `usesCleartextTraffic="false"`, `webContentsDebuggingEnabled: false`, R8 (`minifyEnabled true`) e `shrinkResources true`.

## Como Reportar Vulnerabilidades

Não abra issues públicas para falhas de segurança. Utilize a aba **Security → Advisories** do GitHub para reportar vulnerabilidades de forma privada.
