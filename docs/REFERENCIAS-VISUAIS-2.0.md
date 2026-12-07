# Hikki Notes 2.0 · Reformulação visual

A candidata 2.0.0-rc.2 usa as 86 referências do pacote e as instruções de LEIA_PRIMEIRO.txt. Os exemplos do planejamento foram analisados em ordem. A interface usa dados da instalação ou, na prévia, dados marcados como fictícios.

| Referências | Implementação |
| --- | --- |
| 01–25 · Notas | Grade de pastas com ícones, cores e descrição. Filtros para fixadas, recentes e favoritas, mais etiquetas pesquisáveis. Menu inferior com duplicação, ações existentes e lixeira. Editor em tela inteira, com estado de salvamento, Caderninho, Lista e Dupla sobre os campos existentes. Checklist com progresso. Imagens em galeria, carrossel ou sequência abaixo do texto. |
| 26–32 · Diário | Calendário com capa e linha do tempo. Editor em tela inteira, seletor de humor, seleção de sentimentos e sentimento personalizado. A edição reaproveita o registro do dia e preserva registros legados. |
| 33–40 · Lembretes | Resumo de hoje, próximos e vencidos. Lista e calendário. Criação por tipo com valores iniciais úteis. Data, hora e repetição em destaque, mais opções de visibilidade e vínculo e prévia do agendamento. |
| 41–55 · Estudos | Painel com faculdade e AVA, retomada de matéria e unidade, gráfico real dos últimos sete dias, cartões de matéria e unidade, indicadores de progresso, quatro situações de conteúdo, modo estudo com pausa e retomada, sessões e flashcards em página própria. |
| 56–60 · Início | Saudação compacta, atalhos, agenda, diário, estudos, notas e acesso ao Meu Time. Cartões reordenáveis e opcionais, com restauração da ordem padrão. Pesquisa global com filtros de área e proteção das prévias. |
| 61–74 · Ajustes | Páginas para Aparência, Tela inicial, Notificações, Privacidade, Backup, Armazenamento e Lixeira. Galeria persistente dos seis temas. Sobre com o gesto de três toques, central do desenvolvedor e simulador existentes. |
| 75–86 · Meu Time | Página própria com clube, resultado recente, próxima partida e destaque ao vivo, calendário, resultados, navegação para detalhes e sequência de eventos. Estado e conteúdo dependem dos dados recebidos. Mantidos diagnóstico, configurações de alertas e cinco ícones monocromáticos do Android. |

## Compatibilidade

O banco IndexedDB e sua versão, IDs existentes, arquivo de backup ZIP/JSON, anexos e pacote Android foram preservados. Novos campos são gravados somente quando usados. Os estados novos de estudo atualizam também o campo anterior de conclusão. A versão de cache da PWA avançou de forma independente da persistência dos registros.

A candidata foi comparada aos protótipos de app em retrato, sem incorporar elementos da interface usada para apresentar os protótipos. Os temas mantêm as cores de área com contraste em fundo escuro, com paleta neutra em Monochrome. A prévia usa uma origem própria e partidas fictícias.

## Pendências frente às referências

- Mural, Tabela e Roteiro estruturados, imagens posicionadas dentro do texto e arquivamento como fluxo próprio de Notas.
- Antecedência genérica por lembrete, notificações por novos motivos, histórico de notificações e horário silencioso. Os tipos de lembrete nesta candidata ajudam a preencher o formulário e não criam regras de entrega extras.
- Biometria, bloqueio por registro individual, backup programado ou criptografado e painel detalhado de ocupação por classe de dado.
- Plano de estudos com tarefas independentes, distribuição de sessões por matéria, revisão espaçada por dificuldade, notas acadêmicas próprias e portal distinto do AVA.
- Personalização da barra das cinco abas e do conjunto de atalhos. A personalização entregue é a ordem e visibilidade das seções do Início.
- Estatísticas esportivas avançadas e eventos que a fonte não informa. O fluxo físico de alarmes, FCM, ícones, câmera e atualização sobre a instalação existente continua sujeito à homologação no Galaxy A05. O Worker V4 permanece na branch de desenvolvimento.
