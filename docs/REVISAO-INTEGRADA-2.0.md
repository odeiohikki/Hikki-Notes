# Hikki Notes 2.0 — revisão integrada

A revisão parte de `754a596`, que reúne Início, Anotações, Diário, Lembretes e Estudos. Meu Time estava implementado na árvore de trabalho e foi registrado em `a1b4248`. A branch `codex/hikki-2-integracao` integra essa entrega com Configurações. As 14 imagens da pasta 06 do pacote geral orientaram a revisão de Configurações. Os requisitos das outras áreas estão nos relatórios de cada etapa.

## O que foi integrado

- **Início** mantém a personalização e usa informações das outras áreas. **Anotações** mantém os seis tipos. **Diário** mantém leitura, edição, fotos e sentimentos. **Lembretes** mantém calendário, categorias e agendamento. **Estudos** mantém plano, cronômetro, histórico e revisão. **Meu Time** reúne agenda, placar, preferências e diagnóstico. **Configurações** agrupa aparência, privacidade, notificações, backup, armazenamento, lixeira e ferramentas do desenvolvedor.
- A galeria contém os seis temas anteriores, Harmony e Custom. Custom oferece edição de fundo, superfícies e destaque, prévia e validação de contraste. A configuração é preservada no armazenamento existente. O backup versão 1 recebe um bloco opcional de aparência e aceita arquivos antigos.
- As quatro categorias de avisos locais respeitam a ativação global e são independentes do FCM. Alterar uma categoria atualiza o reconciliador Android. O diagnóstico esportivo integrado é o mesmo da central Meu Time. A modalidade de remetente compatível e a validação física seguem descritas no relatório esportivo.
- A demonstração usa um banco separado. As 20 capturas vieram do aplicativo em execução e estão agrupadas por área. As capturas incluem tela estreita de 320 px e o tema Custom aplicado após a galeria Harmony.

## Compatibilidade e limites

O applicationId `studio.hikki.notes`, o esquema IndexedDB, a assinatura e o workflow de distribuição permanecem conforme o projeto. A alteração passa pelo cache web da revisão 73. Nenhum APK novo foi gerado.

A seção Configurações usa os mecanismos já disponíveis no projeto para PIN, importação e exportação, armazenamento, lixeira e avisos. As referências também ilustram biometria, backups automáticos ou com senha, ocultação de conteúdo na lista de apps recentes, horários silenciosos e histórico de notificações. Esses controles não foram ativados nesta revisão. O conjunto disponível usa funções implementadas.

O endpoint remoto de diagnóstico esportivo retornou HTTP 403 na verificação anterior. Os testes do Worker e do reconciliador usam fixtures. A aprovação do diretor, recebimento real do Firebase, instalação sobre a versão anterior e teclado nativo dependem da avaliação e da homologação física no Galaxy A05.

## Comandos

- `node --test tests/*.test.mjs` com Chromium e Playwright disponíveis no ambiente de teste.
- `node --check app.js`, `node --check sw.js`, `node --check cloudflare/sports-worker.js` e `git diff --check`.
- `gradlew --offline --no-daemon :app:lintDebug :app:compileDebugJavaWithJavac` em uma cópia local do projeto Android gerado.
