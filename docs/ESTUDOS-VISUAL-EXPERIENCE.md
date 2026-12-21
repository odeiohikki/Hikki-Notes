# Estudos — Visual & Experience Update

A branch `codex/estudos-visual-experience` parte de `007f95a`, com Lembretes, Diário e Anotações integrados. O pacote de referências contém 15 imagens. O Início recebeu somente a atualização do cartão Continue aprendendo.

## Interface e decisões

- A central reúne faculdade, próximo compromisso, retomada por unidade e atividade, a semana local de segunda a domingo, matérias e os quatro atalhos. Harmony usa os tokens azuis aprovados e mantém a seleção de tema do usuário.
- Matérias e unidades mantêm seus IDs e podem ser ordenadas, arquivadas e restauradas. A exclusão vai para a lixeira. A relação de pai mantém conteúdos e anexos associados à unidade.
- O progresso da unidade vem do checklist de atividades. Uma unidade sem atividades oferece conclusão explícita. O progresso da matéria conta unidades concluídas. O andamento dos conteúdos e as notas acadêmicas são indicadores separados.
- O editor de conteúdo mantém a formatação e os anexos existentes e inclui etiquetas reutilizáveis, atualização e vínculos com lembretes. Materiais da unidade aceitam arquivos e links. O botão de arquivo baixa uma cópia no navegador. O compartilhamento usa o recurso do navegador quando disponível.
- O cronômetro usa timestamps e guarda as pausas, o contexto e as anotações. Finalizar abre o formulário com um rascunho recuperável. O ID do cronômetro identifica a sessão salva. A duração em segundos é preservada se o valor apresentado em minutos não for editado.
- Histórico e gráficos usam sessões registradas. A revisão de flashcards só habilita as três classificações depois de revelar a resposta e salva o histórico e a próxima data.
- Minha faculdade permite configurar links, avisos, importar ICS e registrar notas manuais na escala informada. A importação mantém a identidade usada pelas versões anteriores e preserva compromissos manuais. O fim de um evento ICS de dia inteiro é tratado como exclusivo.

## Compatibilidade

O IndexedDB mantém o nome, a versão e a coleção. O formato do backup segue na versão 1. Os novos campos são opcionais. Materiais, avaliações e faculdade entram como registros novos, usando o mesmo mecanismo de armazenamento e restauração. Componentes legados continuam legíveis. A situação antiga `done=true` é apresentada como Aprendido quando não existe situação explícita, sem regravar os registros. O cronômetro legado é convertido na leitura e o estado anterior só é removido após salvar a nova representação.

O cache offline passa para a revisão 70. Assinatura, identificador Android e pipeline de distribuição permanecem conforme a configuração existente.

## Verificação e homologação

- A suíte de 31 testes automatizados passou. Os testes cobrem progresso, retomada do Início, cronômetro recuperado com precisão em segundos, fronteiras entre semanas, revisão de flashcards, reimportação ICS, notas acadêmicas, restauração de anexo byte a byte e regressões das outras áreas.
- Em cópia local do projeto Android gerado, o lint e a compilação Java passaram com zero erros e 26 avisos de ícones e recursos. A checagem não produziu APK.
- As 18 capturas mostram a interface local em Chromium, com registros fictícios e sem escrever na instalação do usuário. Incluem 320 px, 360 px e uma tela maior. A altura reduzida ajuda a verificar o formulário, mas não substitui o teste com teclado Android.
- A prévia hospedada ficou pendente. A revisão automática bloqueou a abertura do serviço no portal por risco de exposição do código e dos assets. Nenhum serviço público ou APK foi disponibilizado.
- A validação física no Galaxy A05 deve verificar o teclado, o desempenho com volumes reais de dados, a retomada após bloqueio ou encerramento, o compartilhamento de arquivos e os avisos acadêmicos. A compilação assinada e a homologação ficam após a aprovação visual.
