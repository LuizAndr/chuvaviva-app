# Guia de Publicação na Google Play Store — ChuvaViva

Este projeto já está configurado com **Capacitor + Android SDK 35**, permissões nativas (`INTERNET`, `ACCESS_FINE_LOCATION`, `POST_NOTIFICATIONS`), R8 (`minifyEnabled true` + `shrinkResources true`) e suporte a assinatura de release via `android/key.properties`.

## 1. Gerar chave de assinatura de upload (uma única vez)

No diretório raiz do projeto (`/home/antigravity/chuvaviva-app`), execute:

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

## 3. Gerar o Android App Bundle (`.aab`) assinado

```bash
npm run android:bundle
```

O arquivo pronto para upload na Google Play Console será gerado em:
`android/app/build/outputs/bundle/release/app-release.aab`

## 4. Checklist na Google Play Console

1. **ID do aplicativo:** `br.com.chuvaviva.app` (altere em `capacitor.config.json` e `android/app/build.gradle` caso use outro domínio próprio).
2. **Assinatura de apps pelo Google Play (Play App Signing):** ative ao criar o primeiro release (o Google gerencia a chave final de distribuição usando sua chave de upload).
3. **Segurança dos dados (Data Safety):**
   - Localização aproximada/precisa: usada opcionalmente apenas quando o usuário toca no botão de GPS para centralizar o mapa e consultar precipitação naquela coordenada; não é compartilhada com terceiros para publicidade.
   - Dados locais: relatos e favoritos ficam armazenados localmente no dispositivo (`localStorage`).
4. **Política de Privacidade:** publique uma página HTTPS simples descrevendo o uso de GPS e consultas à Open-Meteo / OpenStreetMap e informe a URL no Play Console.
5. **Recursos gráficos exigidos:**
   - Ícone de alta resolução `512x512 px` (PNG)
   - Recurso gráfico de destaque `1024x500 px`
   - Pelo menos 2 capturas de tela de smartphone (proporção 9:16).
6. **Faixas de teste:** envie primeiro para **Teste interno** ou **Teste fechado** (requisito da Play Store para contas pessoais novas) antes de promover para **Produção**.
