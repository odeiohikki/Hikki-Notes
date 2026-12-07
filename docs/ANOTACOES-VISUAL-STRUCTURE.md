# Anotações · Visual & Structure Update

Esta atualização foi construída sobre a RC2. O guia LEIA_PRIMEIRO, a especificação e as 24 referências foram examinados antes da implementação. As telas foram verificadas usando o aplicativo executável e registros ilustrativos de teste. As imagens do planejamento serviram como referência de interface.

## Cobertura das referências

| Referências | Resultado |
| --- | --- |
| 01–06, 14 e 16 | Página própria com pesquisa integrada, pastas em grade ou lista, filtros, organização, seções Fixadas e Anotações recentes e menu flutuante contextual de criação. |
| 03–04 e 07–13 | Editor dedicado em tela inteira. Caderninho e Dupla mantêm texto formatado e imagens. Lista tem seções, itens, alteração da ordem e progresso. Mural gerencia imagens. Tabela permite editar cabeçalhos, linhas e colunas. Roteiro inclui blocos, referência, duração aproximada e teleprompter. |
| 10–12 | Imagens em Galeria, Carrossel e No texto. Ampliação, legenda, posição por parágrafo, organização e remoção pelo menu de contexto. |
| 15–19 | Caminho de pasta, subpastas, personalização, cor, ícone e tipo sugerido. O seletor de pasta superior exclui a pasta atual e seus descendentes. |
| 20–24 | Menu inferior com fixar, favoritar, vincular lembrete, compartilhar, etiquetas, mover, alterar categoria, duplicar, trocar tipo, arquivar e lixeira. Etiquetas reutilizáveis têm cor configurável e filtros entre pastas. O lembrete usa o agendamento existente e a nota mostra edição e cancelamento. |

## Preservação e escolhas

- IndexedDB, IDs, relações, anexos em Blob e package ID foram mantidos. Os campos de Tabela e Roteiro são aditivos. Trocar o tipo mantém os dados dos demais modos. Listas legadas conservam o texto original até uma edição do próprio checklist.
- Backups continuam no ZIP/JSON v1. As cores entram em um campo opcional. Leitores anteriores mantêm acesso às notas e aos anexos do ZIP. A restauração desta atualização entende as cores, legendas e posições de imagem e aceita backups legados.
- Etiquetas sem cor usam menta como padrão. Cada etiqueta pode ter uma cor diferente. Sua exclusão global exige confirmação e remove vínculos em todos os registros.
- O editor usa a superfície de diálogo da plataforma em tela inteira para conservar foco, PIN e Voltar no Android. A barra e os campos são próprios de Anotações. A formatação é exibida no modo de leitura e armazenada em texto formatável.
- A ação de lembrete vinculado usa o ID persistido para localizar a nota e aguarda o PIN de Notas quando aplicável. A privacidade da mensagem continua sendo calculada pelo sistema existente.
- A síntese visual privilegia a grade de duas colunas, separação entre fixadas e recentes, cores de etiquetas e ferramentas contextuais. A estimativa de duração do roteiro usa 130 palavras por minuto. A exportação pelo menu Compartilhar usa texto e inclui os arquivos quando o navegador oferece suporte a compartilhamento de arquivos.

## Aprovação visual

A seleção inclui 20 capturas reais, três painéis de navegação visual, duas larguras em retrato (360 px e 412 px) e uma viewport reduzida de 360 × 472 para exercitar o espaço disponível com teclado. As imagens dentro das notas são amostras fictícias. A exibição com teclado Android e as permissões, entrega e toque de uma notificação real ainda precisam de homologação física.

A geração do APK desta atualização está condicionada à aprovação visual. A assinatura e o build Android da RC2 permanecem a referência para a próxima compilação.

A regressão local passou com 18 testes (13 em Chromium e cinco do Worker). Foram conferidas a sintaxe do aplicativo e do Service Worker, a integridade do ZIP de evidências e a renderização dos anexos nas capturas.
