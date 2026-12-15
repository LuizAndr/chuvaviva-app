# Guia de Publicação na Google Play Store — ChuvaViva

Este projeto já está configurado com **Capacitor + Android SDK 35**, permissões nativas (`INTERNET`, `ACCESS_FINE_LOCATION`, `POST_NOTIFICATIONS`), R8 (`minifyEnabled true` + `shrinkResources true`) e suporte a assinatura de release via `android/key.properties`.

## 1. Gerar chave de assinatura de upload (uma única vez)

Na raiz do projeto, execute:

```bash
keytool -genkey -v \
  -keystore chuvaviva-upload.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias chuvaviva-upload
```

Guarde o arquivo `chuvaviva-upload.jks` e as senhas em local seguro (cofre de senhas).

## 2. Configurar `android/key.properties`

Copie o modelo e preencha com suas senhas:

```bash
cp android/key.properties.example android/key.properties
```

O `storeFile=../../chuvaviva-upload.jks` do modelo aponta para o arquivo gerado na raiz do projeto (o caminho é relativo a `android/app`).

## 3. Gerar o Android App Bundle (`.aab`) assinado

```bash
npm run android:bundle
```

O arquivo pronto para upload na Google Play Console será gerado em:
`android/app/build/outputs/bundle/release/app-release.aab`

## 4. Checklist na Google Play Console

1. **ID do aplicativo:** `io.github.luizandr.chuvaviva` (definido em `capacitor.config.json` e `android/app/build.gradle`). Ele não pode mudar depois do primeiro envio à Play Store.
2. **Assinatura de apps pelo Google Play (Play App Signing):** ative ao criar o primeiro release (o Google gerencia a chave final de distribuição usando sua chave de upload).
3. **Segurança dos dados (Data Safety):**
   - Localização aproximada/precisa: usada apenas quando o usuário toca no botão de GPS. As coordenadas são enviadas à Open-Meteo (chuva e vazão) e à BigDataCloud (nome do bairro/cidade); não são usadas para publicidade.
   - Relatos de alagamento: sem backend configurado, ficam só no aparelho (`localStorage`). Com `VITE_API_BASE_URL` configurado, o texto do relato, as coordenadas escolhidas e um hash HMAC do IP são enviados ao seu servidor; os relatos ficam públicos para outros usuários por algumas horas.
   - Favoritos e última localização ficam apenas no aparelho (backup automático do Android desativado).
4. **Política de Privacidade:** publique uma página HTTPS descrevendo o uso do GPS, o envio de relatos ao servidor (se houver) e os serviços de terceiros usados: Open-Meteo, BigDataCloud, RainViewer, OpenStreetMap, Esri e INMET (o app baixa a lista nacional de avisos do INMET e filtra no aparelho, sem enviar sua localização). Informe a URL no Play Console.
5. **Recursos gráficos exigidos:**
   - Ícone de alta resolução `512x512 px` (PNG)
   - Recurso gráfico de destaque `1024x500 px`
   - Pelo menos 2 capturas de tela de smartphone (proporção 9:16).
6. **Faixas de teste:** envie primeiro para **Teste interno** ou **Teste fechado** (requisito da Play Store para contas pessoais novas) antes de promover para **Produção**.
