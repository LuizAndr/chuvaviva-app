# Publicando o servidor do ChuvaViva

O app funciona sozinho, inclusive com os **avisos oficiais do INMET**. O servidor (`server/`) só é necessário para **compartilhar relatos de alagamento** entre usuários. Este guia mostra como colocá-lo no ar e apontar o app para ele.

> O INMET costuma bloquear acessos de fora do Brasil. Se o servidor ficar fora do país, o app passa a consultar o INMET por conta própria; os relatos compartilhados funcionam normalmente.

> ⚠️ Em dezembro de 2026, o cadastro do Oracle Cloud no Brasil só oferece conta **Corporate** (exige CNPJ). Sem CNPJ, a opção 2 abaixo não está disponível.

## 1. Gere o salt de anonimização de IP

```bash
openssl rand -hex 32
```
Guarde o valor: ele vai na variável `IP_HASH_SALT`. Sem ele, o servidor se recusa a iniciar em produção.

## 2. Opção gratuita recomendada: Oracle Cloud "Always Free" em São Paulo

A Oracle oferece VMs gratuitas para sempre, com região em São Paulo. A pasta `deploy/` já tem um `docker-compose.yml` que sobe a API e o Caddy (HTTPS automático e gratuito via Let's Encrypt).

### 2.1 Criar a conta
1. Acesse https://www.oracle.com/br/cloud/free/ e clique em **Comece gratuitamente**.
2. Preencha seus dados. O cartão de crédito é pedido **só para verificação** (pode aparecer uma cobrança temporária de ~US$ 1 que é estornada). Recursos "Always Free" não são cobrados.
3. Em **Home Region**, escolha **Brazil East (Sao Paulo)**. ⚠️ Não dá para mudar depois, e os recursos gratuitos só existem na região inicial.
4. Não faça o "upgrade" para Pay As You Go se quiser garantir que nada será cobrado.

### 2.2 Criar a VM
1. No console: **Compute → Instances → Create instance**.
2. **Image:** Canonical Ubuntu 24.04. **Shape:** `VM.Standard.E2.1.Micro` (AMD, sempre gratuita) ou `VM.Standard.A1.Flex` com 1 OCPU / 6 GB (ARM, mais potente, mas às vezes aparece "Out of host capacity"; se acontecer, use a E2.1.Micro ou tente mais tarde).
3. Em **Add SSH keys**, deixe gerar o par de chaves e **baixe a chave privada**.
4. Crie e anote o **IP público** da instância.

### 2.3 Liberar as portas 80 e 443
1. Na página da instância, clique na **Subnet → Security List padrão → Add Ingress Rules**: Source `0.0.0.0/0`, protocolo TCP, portas `80,443`.
2. O Ubuntu da Oracle também bloqueia no firewall interno. Depois de entrar por SSH (próximo passo), rode:
   ```bash
   sudo iptables -I INPUT 6 -p tcp -m multiport --dports 80,443 -j ACCEPT
   sudo netfilter-persistent save
   ```

### 2.4 Instalar e subir o servidor
```bash
ssh -i caminho/da/chave-privada.key ubuntu@<IP-PUBLICO>

# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker

# Código (troque pela URL do seu repositório)
git clone https://github.com/LuizAndr/<seu-repositorio>.git chuvaviva
cd chuvaviva

# Configuração
cp deploy/.env.example deploy/.env
nano deploy/.env
#   DOMAIN=<IP-com-traços>.sslip.io     (ex.: 129-151-10-20.sslip.io)
#   IP_HASH_SALT=<saída de: openssl rand -hex 32>

docker compose -f deploy/docker-compose.yml up -d --build
```

Sem domínio próprio, o `sslip.io` resolve `129-151-10-20.sslip.io` para o IP `129.151.10.20` gratuitamente, e o Caddy emite o certificado HTTPS sozinho. Em 1 ou 2 minutos, teste `https://<DOMAIN>/api/health`.

Para atualizar depois: `git pull && docker compose -f deploy/docker-compose.yml up -d --build`.

## Alternativa paga: Fly.io (região São Paulo)

Se preferir não administrar uma VM, o repositório também tem `fly.toml` pronto (região `gru`). O Fly.io cobra pelo uso, poucos dólares por mês.

```bash
fly auth login
# edite o campo `app` do fly.toml para um nome único
fly launch --copy-config --no-deploy
fly volumes create chuvaviva_data --region gru --size 1
fly secrets set IP_HASH_SALT=<valor-do-passo-1>
fly deploy
```

## 3. Aponte o app para o servidor

Crie o arquivo `.env.production` na raiz do projeto (ele já está no `.gitignore`):

```bash
VITE_API_BASE_URL=https://<DOMAIN>   # ex.: https://129-151-10-20.sslip.io
```

E gere o app de novo:

```bash
npm run build
```

O endereço é embutido no app e adicionado automaticamente à Content-Security-Policy. No GitHub Pages, configure `VITE_API_BASE_URL` no passo de build do workflow `deploy-pages.yml`.

## Variáveis de ambiente do servidor

| Variável | Para que serve | Padrão |
|---|---|---|
| `IP_HASH_SALT` | Salt do HMAC que anonimiza IPs (obrigatório em produção, ≥ 32 caracteres) | — |
| `ALLOWED_ORIGINS` | Origens que podem chamar a API pelo navegador (ex.: `https://luizandr.github.io`) | origens de desenvolvimento |
| `TRUST_PROXY` | `true` quando há proxy reverso na frente (Fly.io, Caddy, Nginx) | `false` |
| `ENABLE_INMET_SYNC` | Liga a leitura dos avisos do INMET | `true` |
| `DB_PATH` | Caminho do banco SQLite | `./data/chuvaviva.db` |
| `HOST` / `PORT` | Endereço de escuta | `127.0.0.1` / `8787` |

O app publicado no GitHub Pages chama a API a partir de `https://luizandr.github.io`, então essa origem precisa estar em `ALLOWED_ORIGINS`.
