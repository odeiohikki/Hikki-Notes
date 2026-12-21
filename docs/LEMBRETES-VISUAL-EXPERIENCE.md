# Lembretes — Visual & Experience Update

Branch `codex/lembretes-visual-experience`, a partir do Diário em `fda4121` e de Anotações em `394c6f0`. As sete referências e a especificação escrita orientaram o painel, os seis tipos e o formulário.

## Interface implementada

- Painel com números por período, busca por título, descrição e etiquetas, filtros, lista, calendário, favoritos, lembretes privados e atalho para a central Meu Time existente.
- O grupo Hoje inclui compromissos do dia, inclusive os já atrasados no mesmo dia. Anteriores mostra pendências de datas anteriores e Próximos inclui os pendentes futuros e os legados sem data. Os concluídos saem das três contagens.
- O calendário abre o mês atual, permite pular para mês e ano, marca até três compromissos por dia e indica o excedente. Eventos AVA importados e jogos já sincronizados, quando o acompanhamento pré-jogo estiver habilitado, têm origens identificadas. O calendário usa a data real do jogo e omite a cópia do lembrete pré-jogo nessa visualização.
- O formulário em tela inteira tem cabeçalho fixo, campos de data e hora nativos, prévia do compromisso e do aviso, opções recolhidas e confirmação de descarte. O espaçamento segue o conteúdo, inclusive nas opções abertas. A altura acompanha a viewport visual quando disponível.
- O tema Harmony usa a paleta âmbar da especificação. O seletor de seis tipos usa ícones e cores sem depender do tema. Nenhum tipo exige valor monetário. A rotina sugere repetição diária, e a conclusão de um vencimento aparece como ação de pagamento.

## Dados e notificações

O banco IndexedDB mantém nome, versão e coleção. A edição mantém o ID do lembrete. O backup continua na versão 1 e inclui os campos adicionais nos próprios registros. Etiquetas reutilizam o catálogo de etiquetas das Anotações e o campo `tags`, com leitura do campo legado `category`. Vínculos persistem pelo ID estável. Registros removidos ou protegidos aparecem como indisponíveis quando não podem ser abertos.

A data do compromisso é independente da antecedência. Um compromisso sem hora fica no calendário sem aviso. Um aviso calculado no passado pede autorização para salvar sem agendamento. Horários locais inexistentes são rejeitados. A mensagem personalizada só aparece quando a política de privacidade autoriza conteúdo público, inclusive a proteção do registro vinculado. O reconciliador existente do Android mantém os IDs das notificações, cancela notificações obsoletas e agenda somente avisos válidos. A prioridade é armazenada no lembrete e não altera os controles do Android.

A próxima ocorrência continua sendo criada **na conclusão** da ocorrência atual. Reabrir uma ocorrência mantém a sucessora e concluir novamente reaproveita o vínculo existente. Repetições mensais e anuais conservam a data de referência e usam o último dia válido quando necessário. Permissões, reinicialização do dispositivo, alarmes exatos e gestão de bateria dependem do Android e precisam de validação física.

## Evidência e verificação

- Passaram 26 testes automatizados com Node.js 24 e Chromium. A suíte inclui contagens, busca global, favoritos, calendário de virada de ano, validação de vínculo, antecedência, privacidade, recorrência mensal e anual, cancelamento e reagendamento no adaptador Android simulado, restauração de backup e regressões de Anotações, Diário e Meu Time. Sintaxe JavaScript, diff e pacote web passaram na verificação.
- Em uma cópia local do projeto Android gerado, com os arquivos web atuais e as dependências Firebase do workflow, passaram `lintDebug` e `compileDebugJavaWithJavac`. O relatório teve zero erros e 26 avisos sobre ícones e recursos. Essa checagem local não executou o workflow assinado nem testou a entrega de FCM.
- Capturas de Chromium com dados fictícios em perfil isolado, incluindo 360 px e 320 px. A tela de altura reduzida simula o espaço disponível com teclado e usa fonte ampliada.
- Arquivos alterados: `app.js`, `style.css`, `sw.js` e `tests/personal-space.test.mjs`, além deste relatório.
- A entrega não inclui APK. O workflow oficial, a configuração de assinatura, o identificador e os recursos nativos de notificação permanecem como estavam. Após a aprovação visual, a homologação física deve conferir atualização sobre a instalação existente, teclado, recuperação de backup, alarmes durante reinício e recepção FCM no Galaxy A05.
