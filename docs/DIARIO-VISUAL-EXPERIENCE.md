# Diário — Visual & Experience Update

A implementação parte da reformulação de Anotações. O calendário e a linha do tempo usam os registros persistidos. O editor e a leitura usam telas distintas. O editor sinaliza o estado do salvamento, inclui formatação, humor opcional e sentimentos independentes. A primeira foto disponível é a capa. A remoção pede confirmação no visualizador e afeta apenas o anexo armazenado no Diário.

## Decisões em relação às referências

- O Diário usa rosa e ameixa em Harmony. A galeria permite escolher Harmony, e as cinco abas recebem as paletas previstas sem mudança na estrutura das demais abas.
- O editor incorpora a seção de sentimentos da referência 07. O botão junto ao título cria um sentimento. O botão no fim dos chips expande a lista quando necessário. A lista recolhida ocupa até duas linhas.
- A remoção de fotos fica no visualizador em tela inteira. As miniaturas oferecem acesso à galeria e indicam a capa.
- Quando uma base legada contém vários registros com a mesma data, o mais antigo por data de criação fica editável, com desempate pelo ID. Os demais continuam disponíveis para leitura, na linha do tempo e a partir do dia selecionado. Nenhum registro é mesclado ou regravado na atualização.

## Arquivos e persistência

- `app.js` implementa a navegação, telas, fotos, sentimentos e compatibilidade com backups.
- `style.css` define o layout do Diário e os tokens de Harmony por área.
- `sw.js` atualiza a versão do cache do aplicativo.
- `tests/personal-space.test.mjs` cobre fluxos do Diário, compatibilidade com dados existentes e Harmony.

O banco IndexedDB mantém seu nome, versão e coleção. Os registros existentes mantêm seus IDs, humor, sentimentos e anexos. Os sentimentos criados pelo usuário ficam em registros próprios do Diário. O backup mantém o formato versão 1 e acrescenta o campo opcional `diaryFeelings`. O PIN, o identificador Android e a configuração de assinatura seguem a configuração existente.

## Verificação automatizada

Passaram 22 testes com Node.js 24 e Chromium, sendo 17 de navegador e cinco do Worker. A suíte verificou a reabertura de dados no formato legado, a proteção por PIN, a persistência dos sentimentos, a exportação e a restauração de fotos do Diário byte a byte, os fluxos de Anotações e as paletas de Harmony. Também passaram a validação de sintaxe JavaScript, a verificação do diff e a conferência dos nove arquivos do pacote web usado pelo workflow Android.

## Homologação visual e limites

As 18 capturas foram feitas em Chromium com dados fictícios em um perfil isolado. A captura de viewport reduzida simula o espaço disponível com o teclado. Confira calendário e estados do dia, linha do tempo, leitura, navegação e exclusão no visualizador, editor com sentimentos recolhidos e expandidos, criação de sentimento e as cinco paletas de Harmony.

Após aprovação visual, a homologação no Galaxy A05 deve cobrir teclado nativo, seletor de mídia, fluidez da galeria, PIN, restauração de backup e instalação sobre a versão anterior. O lint e a compilação Android com a infraestrutura oficial pertencem à etapa do APK de homologação. Nenhum APK novo foi disponibilizado nesta etapa.
