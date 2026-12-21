# Hikki Notes 2.0 · Personal Space Update

Candidata 2.0.0-rc.1. A estrutura das cinco abas e os temas Forest e Midnight vêm da R63. Os ajustes de densidade, navegação e cartões seguiram a especificação textual. A comparação com mockups aprovados depende das imagens.

## Mudanças verificáveis

- Início filtra compromissos vencidos, protege as prévias e retoma a última matéria aberta.
- Notas têm reticências nas prévias e exclusão pelo menu com confirmação. Diário complementa a entrada principal do dia e conserva imagens e sentimentos adicionais.
- Estudos preserva a hierarquia e a revisão, com menu de conteúdo fora do fluxo do cartão. O ICS usa UID, recorrência e categoria para preservar eventos semelhantes, trata cancelamento explícito e registra origem e última importação. RRULE e definições VTIMEZONE próprias do arquivo continuam fora do parser.
- Ajustes mantêm os controles existentes. Três toques em Sobre o Hikki Notes abrem o painel de desenvolvedor, que pode ser desativado. Permissões, alarmes exatos e relatórios aparecem com o estado observado.
- Meu Time separa partidas e lembretes pré-jogo, indica placar em cache, mostra eventos cronológicos e oferece preferências por categoria. Android aplica ícones monocromáticos de categoria com broto como fallback.

## Incidente de 06/12/2026

| Etapa | Evidência e limite |
| --- | --- |
| Identificação | Palmeiras tem ID ESPN 2029. O placar diário de todas as competições e o resumo identificaram Palmeiras × Grêmio como 401913106, às 19h UTC, pela Copa do Brasil. O resultado consultado foi Grêmio 1 × 2 Palmeiras. |
| Descoberta e placares | Na reprodução, o calendário geral de resultados do time retornou zero partidas, e o calendário futuro retornou 11 sem a partida de 06/12. O placar diário retornou a partida. O V3 parte dos jogos contidos no calendário futuro e filtra placares por esses IDs. Se o ID faltava no plano durante o evento, o V3 não chegava à detecção. O snapshot do plano daquela hora não estava disponível para confirmar essa hipótese. |
| Cron e estado | O health do V3 mostrou KV e validação FCM verdadeira em 06/12 às 14:45:34 UTC. A validação ocorre em execução agendada e o registro é reutilizado por até um dia. Ele evidencia uma execução antes da partida, mas não comprova que o Cron disparou durante o jogo. Serão necessários histórico de invocações, configuração do Cron Trigger e dados históricos do KV. |
| Envio e inscrição | O V3 envia início, gols ou correção e fim em tópicos separados. A candidata preserva as inscrições existentes, reconcilia-as ao carregar e após renovação do token, e testa consistência de payload e transições com FCM simulado. A validação da API não confirma a inscrição efetiva no Galaxy A05 nem a entrega. |
| Recebimento | O serviço Android da candidata registra a chegada observada em primeiro plano. O Firebase pode exibir o aviso em segundo plano sem invocar o mesmo serviço. O teste privado com o aparelho continua necessário para canal, permissões, horários e abertura da partida. |

A candidata consulta o placar diário tanto no aplicativo quanto na descoberta do Worker V4. Para uma partida identificada que falte no calendário de resultados, o monitor V4 tenta o resumo pelo ID. O V4 continua sem implantação de produção. A causa da falha no aparelho permanece sem confirmação histórica.

## Validação automatizada

- Cinco testes do Worker passaram, cobrindo parser ESPN, transições, payload Android, falha e repetição do envio, deduplicação e retorno após interrupção e descoberta pelo placar diário em um disparo simulado de Cron.
- Sete testes em Chromium passaram, cobrindo dados representativos R63, diário e capa, PIN e busca, backup ZIP, ICS, modo desenvolvedor, temas, permissões e alarmes simulados, recorrência, abertura de partida pelo toque simulado e exportação após recarga com PIN e preferências preservados.
- Forest e Midnight foram inspecionados em viewport de 360 px. A geração limpa da árvore Capacitor, os recursos de ícones com aapt2 e as tarefas Gradle compileDebugJavaWithJavac e lintDebug foram verificadas localmente. O lint mantém avisos de dependências e recursos do template. A exceção é específica ao alarme exato concedido pelo usuário em Ajustes. A compilação local não usou a configuração Firebase de produção nem o keystore original.

## Revisão do lint e entrega privada

Os 30 avisos iniciais incluíam quatro sugestões de atualização de dependência, 11 recursos apontados como não usados e 15 avisos de imagens do launcher e abertura. As sugestões de versão não demonstravam defeito nesta candidata. As configurações do splash do template foram preservadas. Foi corrigida a forma do ícone redondo e adicionado o desenho monocromático do launcher para o modo temático. Os cinco ícones de notificação foram preservados como recursos distintos. Eles passaram por verificação de XML e compilação de recursos. O Capacitor resolve parte desses recursos por nome, por isso a preparação agora também os protege contra remoção durante otimização.

O workflow oficial reaproveita o keystore e a configuração Firebase existentes. Ele exige o package studio.hikki.notes, versionCode 64 e a impressão digital SHA-256 do certificado da R63. O APK candidato é transferido do Actions em um pacote criptografado para entrega no workspace privado. O download só deve ser instalado depois de conferidos pacote, hash e certificado.

## APK verificado

- Build oficial [Android APK 47711433926](https://github.com/odeiohikki/Hikki-Notes/actions/runs/47711433926), commit 151c9a7. O workflow passou por lint, compilação, assinatura e transporte criptografado. Os [testes no GitHub Actions](https://github.com/odeiohikki/Hikki-Notes/actions/runs/47711274152) também passaram.
- APK Hikki-Notes-2.0.0-rc.1.apk, package studio.hikki.notes, versionCode 64. SHA-256 d4a5e3d3b346a254949bebc2894e38e695a7723f4da6e0d58b0dcc1e6ce2faad.
- Certificado SHA-256 6332944b395b6489d23f99d6b2c18a8b664994ab88c2c733be84274ae60c793a. O certificado corresponde ao do APK original R63 verificado separadamente. A configuração de origem do WebView também coincide. Isso permite testar a atualização sobre a R63 sem desinstalar.
- Confirmei no APK os recursos de broto geral, sino de lembretes, capelo de estudos, livro do diário e bola do Meu Time. Confira a exibição de cada categoria na bandeja do Galaxy A05.

## Galaxy A05

1. Exporte um ZIP e confirme a leitura. Compare o package ID e o certificado do APK novo com a instalação atual e atualize por cima. Confira notas, diário, anexos, lembretes, matérias, flashcards, lixeira, preferências e PIN.
2. Passe por todas as abas em Forest e Midnight. Digite e use Voltar no editor. Abra Sobre o Hikki Notes três vezes seguidas, confira o painel e desative o modo desenvolvedor.
3. Teste aviso público, privado e agendado. Confira o painel e os ícones do Samsung com aplicativo aberto, minimizado, tela desligada e após reinício. Confira mudanças de horário, alarmes exatos negados e cancelamento. Compare encerramento normal com parada forçada.
4. Antes de depender de uma partida, envie um teste remoto autorizado ao tópico de teste. Registre a hora, a aceitação pelo FCM e o resultado no aparelho em primeiro e segundo plano. Depois teste uma partida real para avaliar detecção e abertura pelo toque. A simulação local exercita um fluxo isolado.
5. Homologue antes de publicar o Worker, mesclar a branch ou distribuir a release. Verifique o APK assinado e seu SHA-256 pelo canal privado escolhido.
