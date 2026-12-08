# Meu Time — atualização visual e funcional

A branch `codex/meu-time-visual-experience` parte de `754a596`, que integra as cinco abas já reformuladas. Configurações gerais continua chamando o fluxo esportivo existente. A central usa fundo verde profundo no Harmony, cartões separados de clube e partida, navegação segmentada e detalhes em tela própria.

## Referências e dados

As referências 01 a 03 estão nas capturas da central, próximos jogos e placar em andamento. As referências 04 a 06 estão em Eventos e Estatísticas. As referências 07 a 11 estão nas preferências, no diagnóstico e na prévia de avisos. A referência 12 está na prévia dos cinco vetores Android. O roteiro inclui o cartão do Início e o estado desatualizado. As 17 capturas são da interface em execução em Chromium, sinalizadas como demonstração com dados fictícios, em 360 px e 320 px.

O calendário exclui partidas com horário indefinido e a lista mantém essas partidas em A confirmar. A central usa escudos do cache de identidade da equipe ou URLs conhecidas da fonte, com desenho neutro como fallback. A tela de detalhes só mostra estatísticas quando a ESPN envia dados numéricos para ambos os clubes. Zero confirmado é exibido. Uma consulta somente leitura retornou HTTP 200 no placar ESPN e no resumo de uma partida. O resumo continha posse, finalizações, finalizações no gol, escanteios, faltas e cartões.

## Atualização e lembretes

A sincronização automática roda com a central visível, a cada minuto na janela da partida e a cada hora fora dela. Falhas consecutivas aplicam espera crescente, limitada a 15 minutos. O indicador ao vivo expira três minutos após a última observação. A central mantém o último placar, horário da observação e estado de falha. O Worker mantém a consulta própria agendada e a descoberta pelo placar diário. Alterações de horário confirmadas são tratadas também na atualização horária do plano.

A exceção individual do lembrete prevalece sobre a preferência geral. O ID `football-espn-…` e o vínculo com a partida são preservados. Alterar o horário recalcula o aviso e uma mudança para estado indefinido ou cancelado suspende a ocorrência. Os avisos locais usam a data do jogo e a antecedência separadamente, com a mesma identidade de agendamento. Os registros pessoais continuam no banco. O backup usa o mesmo formato e inclui as exceções quando existem como parte do registro esportivo.

## Firebase e Android

O Worker preserva o formato de notificação legado por padrão. O formato data-only fica disponível para homologação controlada. No Android compatível, as mensagens entregues ao serviço passam pela preferência do tipo, pela autorização de notificações e pela deduplicação persistente dos 128 últimos identificadores. Mensagens legadas podem ser exibidas diretamente pelo Android em segundo plano. Nesse caminho, o mesmo identificador e tag ajudam a substituir a notificação e o serviço local não controla toda exibição. O canal Meu Time e os cinco ícones existentes são preservados. O modo incremental está descrito em `cloudflare/DEPLOY.md`.

O endpoint de saúde retornou HTTP 403 neste ambiente. Isso impediu conferir a disponibilidade do serviço remoto, suas execuções agendadas e o status atual do Firebase. O botão de teste prepara um tópico isolado e exige um remetente autenticado do projeto. Nenhuma mensagem real de teste foi enviada e o Worker de produção não foi alterado. A simulação da central é local e separada da produção.

## Arquivos e verificação

- `app.js`, `style.css` e `sw.js` contêm interface, integrações, cache e regras dos lembretes.
- `cloudflare/sports-worker.js`, `cloudflare/DEPLOY.md`, `native/HikkiSportsPlugin.java` e `native/SportsMessagingService.java` tratam mudanças de horário, preferências, modos de mensagem e recepção.
- `tests/personal-space.test.mjs` e `tests/sports.test.mjs` cobrem fixtures, navegação, estatísticas, erros, deduplicação, exceções e regressões.
- A cópia local do projeto Android passou em `lintDebug` e `compileDebugJavaWithJavac`. O pipeline de assinatura permanece como estava. Nenhum APK novo foi gerado.

Após a aprovação visual, valide no Galaxy A05 a permissão e o canal, o horário do lembrete, a inscrição no Firebase, a entrega com o app aberto, em segundo plano e fechado normalmente, o toque na notificação e a ausência de duplicatas. O teste deve distinguir aceitação pelo Firebase, observação pelo app e exibição pelo Android.
