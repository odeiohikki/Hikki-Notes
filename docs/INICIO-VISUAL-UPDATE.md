# Início — atualização visual

A branch `codex/inicio-visual-experience` parte do commit `11e258c`, com Anotações, Diário, Lembretes e Estudos integrados.

| Referência | Implementação nas capturas |
| --- | --- |
| 01 · Continue aprendendo | Cartão com matéria, unidade, progresso e ponto salvo em `05-continue-aprendendo.png`. |
| 02 · Início superior | Cabeçalho, pesquisa, atalhos e agenda compacta em `02-inicio-superior.png`. |
| 03 · Início inferior | Diário, notas, Estudos e Meu Time em `03-inicio-inferior.png`. |
| 04 · Saudação dinâmica | Três faixas locais demonstradas em `02-inicio-superior.png`, `06-bom-dia.png` e `07-boa-tarde.png`. |
| 05 · Personalizar início | Ordenação, prévia e atalhos nas capturas 08 a 10. |
| 06 · Pesquisa global | Categorias, filtros e resultados nas capturas 11 e 12. |

A nova composição usa a identidade neutra do Harmony no Início e superfícies por módulo. A personalização fica acessível mesmo com todos os cartões ocultos. A ordem, visibilidade e seleção de até quatro atalhos só são aplicadas após salvar. Restaurar padrão prepara a configuração padrão para conferência antes do salvamento.

## Integrações e compatibilidade

- Os cartões leem os registros existentes. A agenda agrupa compromissos pessoais, AVA e partidas programadas por identidade de evento. Uma partida substitui apenas o lembrete pré-jogo com o mesmo identificador.
- O Diário usa a entrada principal do dia local. A pesquisa é local, usa caixa e acentos normalizados e exclui itens indisponíveis por PIN e itens arquivados. Os resultados são exibidos em lotes.
- Estudos registra referências estáveis ao conteúdo, atividade ou fila de revisão. Se o item não estiver disponível, a retomada oferece uma unidade válida ou a central.
- Meu Time aproveita a identidade e o escudo quando o cache liga esses dados ao ID do clube. Instalações sem esses dados mostram um rótulo neutro. Os atalhos chamam a central e as configurações existentes.
- O banco mantém o nome, a versão e a coleção atuais. O backup versão 1 recebe o campo opcional `homeLayout`. Backups anteriores continuam sendo aceitos e mantêm a preferência atual se o campo estiver ausente.
- Alterações em `app.js`, `style.css` e `sw.js` atualizam a interface, suas integrações e o cache offline. A suíte fica em `tests/personal-space.test.mjs`.

## Evidência e próximos passos

As 12 capturas foram produzidas em Chromium com registros fictícios isolados. Incluem 360 px e uma viewport de 320 px com fonte ampliada e altura reduzida. O teclado e o desempenho do Galaxy A05 ainda dependem de validação no aparelho. O APK assinado fica para depois da aprovação visual.

Verificações executadas com Node.js e Chromium por `node --test tests/*.test.mjs`, além de `node --check app.js`, `node --check sw.js` e `git diff --check`. A cópia local do projeto Android passou em `lintDebug` e `compileDebugJavaWithJavac`, com zero erros e 26 avisos de ícones e recursos. A checagem local não executou o workflow assinado.
