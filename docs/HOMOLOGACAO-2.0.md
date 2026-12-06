# Hikki Notes 2.0 · Personal Space Update

Candidata 2.0.0-rc.1. A estrutura das cinco abas e os temas Forest e Midnight vêm da R63. Os ajustes de densidade, navegação e cartões seguiram a especificação textual. A comparação com mockups aprovados depende das imagens.

## Mudanças verificáveis

- Início filtra compromissos vencidos, protege as prévias e retoma a última matéria aberta.
- Notas têm reticências nas prévias e exclusão pelo menu com confirmação. Diário complementa a entrada principal do dia e conserva imagens e sentimentos adicionais.
- Estudos preserva a hierarquia e a revisão, com menu de conteúdo fora do fluxo do cartão. O ICS usa UID, recorrência e categoria para preservar eventos semelhantes, trata cancelamento explícito e registra origem e última importação. RRULE e definições VTIMEZONE próprias do arquivo continuam fora do parser.
- Ajustes mantêm os controles existentes. Três toques em Sobre o Hikki Notes abrem o painel de desenvolvedor, que pode ser desativado. Permissões, alarmes exatos e relatórios aparecem com o estado observado.
- Meu Time separa partidas e lembretes pré-jogo, indica placar em cache, mostra eventos cronológicos e oferece preferências por categoria. Android aplica ícones monocromáticos de categoria com broto como fallback.

## Incidente de 06/12/2026

O serviço publicado respondeu com versão 3, KV ativo e validação FCM verdadeira. A resposta pública dessa versão não registrava observação da partida, aceitação da mensagem nem recebimento no aparelho. Logs históricos do Worker, Console Firebase e Galaxy A05 não estavam acessíveis. A causa específica de Palmeiras × Grêmio segue em aberto. Na consulta direta desta tarefa, o placar ESPN de bra.1 para 06/12/2026 retornou zero eventos e o cadastro do Palmeiras respondeu. Essa consulta ocorreu depois do horário relatado e tem escopo diferente do calendário usado pelo Worker. O código R63 permitia janelas sem observação quando a partida não aparecia no resultado do calendário ESPN e distinguia apenas alguns tipos de transição. A versão 4 cobre essas lacunas e identifica observação, tentativa e aceitação FCM. A permissão de alarmes exatos afeta o fluxo local.

## Validação automatizada

- Quatro testes do Worker passaram, cobrindo parser ESPN, transições, payload Android, falha e repetição do envio, deduplicação e retorno após interrupção.
- Seis testes em Chromium passaram, cobrindo dados representativos R63, diário e capa, PIN e busca, backup ZIP, ICS, modo desenvolvedor, temas, permissões e alarmes simulados, recorrência e abertura de partida pelo toque simulado.
- Forest e Midnight foram inspecionados em viewport de 360 px. A geração limpa da árvore Capacitor, os recursos de ícones com aapt2 e as tarefas Gradle compileDebugJavaWithJavac e lintDebug foram verificadas localmente. O lint mantém avisos de dependências e recursos do template. A exceção é específica ao alarme exato concedido pelo usuário em Ajustes. A compilação local não usou a configuração Firebase de produção nem o keystore original.

## Galaxy A05

1. Exporte um ZIP e confirme a leitura. Compare o package ID e o certificado do APK novo com a instalação atual e atualize por cima. Confira notas, diário, anexos, lembretes, matérias, flashcards, lixeira, preferências e PIN.
2. Passe por todas as abas em Forest e Midnight. Digite e use Voltar no editor. Abra Sobre o Hikki Notes três vezes seguidas, confira o painel e desative o modo desenvolvedor.
3. Teste aviso público, privado e agendado. Confira o painel e os ícones do Samsung com aplicativo aberto, minimizado, tela desligada e após reinício. Confira mudanças de horário, alarmes exatos negados e cancelamento. Compare encerramento normal com parada forçada.
4. Antes de depender de uma partida, envie um teste remoto autorizado ao tópico de teste. Registre a hora, a aceitação pelo FCM e o resultado no aparelho em primeiro e segundo plano. Depois teste uma partida real para avaliar detecção e abertura pelo toque. A simulação local exercita um fluxo isolado.
5. Homologue antes de publicar o Worker, mesclar a branch ou distribuir a release. Verifique o APK assinado e seu SHA-256 pelo canal privado escolhido.
