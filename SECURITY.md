# Política de Segurança — ChuvaViva

ChuvaViva é um projeto pessoal mantido por uma pessoa, sem garantias. Mesmo assim, estes cuidados foram tomados:

## Medidas implementadas

- **Sem segredos no repositório:** credenciais e chaves de assinatura ficam em `.env` e `android/key.properties`, ambos no `.gitignore`.
- **XSS:** o frontend monta a interface com `document.createElement` e `textContent`, sem `innerHTML` com dados de usuário, e usa uma Content-Security-Policy restritiva.
- **SQL injection:** todas as queries usam prepared statements do `node:sqlite`.
- **Requisições externas do backend:** apenas para endereços fixos (Open-Meteo e INMET), com timeout. Nenhuma URL vem do usuário.
- **Abuso:** rate limiting por IP, limite de 16 KB por requisição, CORS restrito por lista de origens. Atrás de proxy, o IP usado é o último de `X-Forwarded-For` (o cliente não consegue falsificá-lo).
- **Integridade dos relatos:** o autor não pode confirmar o próprio relato, cada IP vota uma vez por relato, e um relato só entra no histórico usado pela estimativa depois de 3 confirmações distintas.
- **Privacidade (LGPD):** o IP nunca é gravado; o banco guarda apenas um HMAC-SHA256 com salt do servidor. As respostas públicas não expõem esse hash.
- **Android:** sem tráfego HTTP em texto puro, depuração do WebView desligada, backup automático desligado e R8 ativo no release.

## Como reportar uma vulnerabilidade

Por favor, não abra issue pública. Use **Security → Report a vulnerability** no GitHub (o recurso "Private vulnerability reporting" precisa estar ativado nas configurações do repositório).
