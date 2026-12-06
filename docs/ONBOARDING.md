# Hikki Notes · Onboarding da Tarefa 001

## Base auditada

- O repositório é odeiohikki/Hikki-Notes. A branch padrão main estava limpa no clone. A base R63 é 40d341f460d0cc4c4813c4fd1db64a91cb0075a1. O desenvolvimento está na branch local codex/tarefa-001-personal-space.
- A raiz é a PWA do GitHub Pages. app.js contém a interface e a lógica, style.css os dois temas, sw.js o cache offline e zip.js a leitura e escrita do backup. O README acompanha as primeiras revisões e o Git registra as decisões seguintes. O clone não continha AGENTS.md nem mockups aprovados.
- Android usa a mesma interface no WebView do Capacitor 7.4.3, com SDK 35, Java 21 e plugins de notificações locais, arquivos e compartilhamento. O workflow gera o Android em native/ e inclui Firebase, seletor SAF para ZIP, barras do sistema e assinatura permanente.
- O APK R63 do [run 80](https://github.com/odeiohikki/Hikki-Notes/actions/runs/46330575844) foi verificado com aapt e apksigner. Aplicativo studio.hikki.notes, versionCode **1**, versionName **1.0**. Certificado público SHA-256 6332944b395b6489d23f99d6b2c18a8b664994ab88c2c733be84274ae60c793a. A revisão R63 aparecia na interface e no cache. A candidata mostra **2.0.0-rc.1**, com versionCode **64** e verificação do certificado R63 no CI.
- O Worker Cloudflare mantém o plano e o estado das partidas no KV SPORTS_STATE. A interface consulta a ESPN, usa fontes auxiliares para escudos e mantém cache de imagens. O Worker publicado respondeu como versão 3, com KV disponível e autorização FCM validada. A versão 4 depende de homologação e implantação autorizada.
- O AVA da Unigrande é aberto por atalho. A integração acadêmica observada na interface R63 é o ICS manual. O código trazia sincronização por URL HTTPS do domínio do AVA e apagava essa preferência ao iniciar. A candidata respeita a URL já salva. A resposta do AVA depende de autenticação e CORS. Use arquivos fictícios nos testes.

## Dados e compatibilidade

| Meio | Conteúdo |
| --- | --- |
| IndexedDB hikki-notes, versão 1, store items | Notas, pastas, diário, lembretes, matérias, unidades, conteúdos, flashcards, sessões, lixeira lógica e anexos Blob. ID, parent e link mantêm relações. |
| LocalStorage | Temas, animações, PIN e áreas, cronômetro, preferências, importação acadêmica e cache esportivo. |
| Preferências Android hikki_sports | Inscrições por categoria e observações do FCM. Adversário e correções herdam a preferência anterior de gols. |
| Backup ZIP v1 ou JSON v1 | Registros mesclados por ID e anexos em Base64. Preferências e PIN ficam na instalação. O seletor verifica o ZIP e o tamanho escrito. |

A candidata mantém o package ID, a origem do WebView, a versão do banco, os IDs, as preferências e o formato do backup R63. Novos campos são adicionados na edição. O diário reutiliza o registro mais antigo da data como entrada principal, mantém as duplicatas históricas consultáveis e usa a primeira imagem existente como capa. O banco impede a criação simultânea de entradas novas para o mesmo dia durante o uso normal. A restauração mantém os registros legados por ID.

O PIN protege a interface. IndexedDB, LocalStorage e arquivos exportados são armazenados sem criptografia gerenciada pelo aplicativo. A opção de persistência consulta a API do navegador e informa o resultado.

## Reprodução

Node 22, Java 21, Android SDK 35 e Pillow são usados pelo workflow. Para a PWA, sirva a raiz com python -m http.server 3000 e acesse a origem local. Fora de localhost, use HTTPS para Service Worker.

```sh
node --check app.js
node --check zip.js
node --check sw.js
node --check cloudflare/sports-worker.js
node tests/sports.test.mjs
npm install --prefix /tmp/hikki-tests playwright-core@1.65.2
/tmp/hikki-tests/node_modules/.bin/playwright-core install chromium
HIKKI_PLAYWRIGHT_MODULE=/tmp/hikki-tests/node_modules/playwright-core/index.mjs node tests/personal-space.test.mjs
```

Use HIKKI_CHROMIUM para apontar para um Chromium instalado. Os testes usam um servidor local e dados sintéticos.

Para gerar a árvore Android limpa em uma cópia de trabalho descartável, a partir da raiz:

```sh
mkdir -p native/www
cp index.html app.js style.css zip.js manifest.json sw.js sports-config.json icon-192.png icon-512.png native/www/
cd native
npm ci
npx cap add android
npx cap sync android
python prepare_android.py
```

O [workflow Android](../.github/workflows/android.yml) configura o Firebase e o keystore permanente com os secrets existentes, adiciona a dependência de Messaging, executa lint e build, confere versão e certificado e calcula SHA-256. O upload automático do APK está condicionado a um repositório privado. Um ambiente confiável com a assinatura original pode entregar o APK e seu hash por um canal com acesso restrito ao diretor. Compare o certificado também com a instalação real antes do upgrade.

## Operação esportiva

- O monitor usa Cron de um minuto, atualização horária do plano, observações por partida, resumo ESPN como fallback e janela curta para transições. A primeira observação estabelece a linha de base, inclusive após uma interrupção longa.
- O pré-jogo é local. O push ao vivo usa tópicos por categoria com TTL de cinco minutos. Toque abre a partida, com consulta por ID se estiver fora do cache. O plugin de alarmes inclui receiver de reinício e fallback de alarmes inexatos.
- O health da versão 4 informa estados, horários, IDs públicos de partidas e aceitação pelo FCM. Recebimento observado abrange a execução do serviço Android. A exibição automática em segundo plano pode ocorrer sem essa observação. KV possui consistência eventual, e o FCM pode reenviar, atrasar ou expirar mensagens.
- O teste remoto cria um tópico aleatório para a instalação por ação explícita do operador. Use o projeto Firebase hikki-notes com um emissor autorizado no console ou na API HTTP v1. Em HTTP v1, use android.notification.channel_id igual a hikki_sports e android.notification.icon igual a ic_stat_sports. Encerre a inscrição após o teste. O relatório copiável omite credenciais, token e tópico de teste.
