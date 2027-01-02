# Validação

Cada linha traz um requisito dos planos de ensino e de interface ou das issues de #68 a #90, a prova que rodou nesta versão e até onde ela vale. PASS e FAIL são resultados de provas executadas. NOT_RUN é o que ainda não rodou, mesmo quando há uma prova parecida em outra linha.

As provas usam dados sintéticos e provedores simulados.

| Prova | O que é |
| --- | --- |
| Pacote | `test/aceite-artefato.test.mjs`: Worker gerado pelo build, migrações empacotadas em SQLite e módulos que o Worker serve |
| Telas | `test/aceite-telas.test.mjs`: as telas do pacote usadas em sequência num navegador mínimo, sem CSS |
| Serviços | `test/aceite-servicos.test.mjs`: as rotas de texto e voz nos pacotes normal e de piloto |
| Suíte | `test/<nome>.test.mjs`, citado só pelo nome |
| Chrome | Percurso único no Chrome para Linux, em 390 × 844, por 42 telas. Cada tela também foi medida em 12 combinações de janela e letra: 320, 360, 390, 768, 1024 e 1280 px, 740 × 360, letra maior e 200%. As dimensões são emuladas |

Para repetir as quatro primeiras, veja [Verificar](../README.md#verificar). O que depende de aparelho, leitor de tela ou pessoa está em [Conferir no aparelho](APARELHO.md).

## Ensino

| Requisito | Prova | Resultado | Alcance |
| --- | --- | --- | --- |
| Tarefa com preparação, realização, mudança e confirmação do combinado | Telas, Chrome | PASS | Café e aeroporto do início ao resultado |
| 24 situações, quatro por habilidade, com descritor e fonte | `cenas`, Telas | PASS | Catálogo inteiro |
| Retomada, revisão devida e sugestão, nessa ordem, com o motivo | `evolucao`, `interface-inicio`, Telas | PASS | Datas simuladas |
| Exemplo aceito em inglês e tradução sem avanço nas 72 etapas | Pacote | PASS | Avaliador local |
| Paráfrase, contradição, omissão, ambiguidade, cópia e correção | `cenas`, `parafrases`, `contracoes`, `ofertas`, `onibus` | PASS | Casos de referência |
| Recado da resposta não reconhecida sai ao gravar de novo, e a instrução da etapa volta | `guiada`, Chrome | PASS | Os outros recados continuam durante a gravação |
| Reserva quando o modelo já foi visto e aviso ao esgotar as situações | `evolucao` | PASS | Sem IA |
| Escuta e conversa registradas em separado, com o apoio usado | `guiada-evidencia`, `interface-perfil`, Pacote, Telas | PASS | Em Meu progresso, o apoio e a cópia do exemplo aparecem na linha de quem resolveu a situação |
| Quando a escuta termina inteira, a página traz a pergunta e as alternativas e leva o foco ao grupo delas | `guiada`, Telas, Chrome | PASS | Na primeira escuta, as três inteiras em 390 × 720, com a letra maior nas 24 situações, e a terceira inteira em 360 × 672 e 320 × 640. Depois de um erro o recado alonga o balão, e a terceira fica cortada em 390 × 720 com a letra maior e em 320 × 640. Com o Menu aberto quando o som termina, `guiada` mostra o foco e a página parados, e Telas mostra o Menu aberto com o foco nele; a conferência desse caso no Chrome é da coordenação e fica na PR #127 |
| Na mudança de planos e na confirmação, a escuta inteira traz de “Sua vez” a “Pausar” e leva o foco ao título. Na pausa, a falha ao salvar traz o recado e o botão. A cena e a ponta do balão ficam fora da âncora de rolagem, para “Ver texto” e “Traduzir” não moverem o botão tocado com a página rolada | `guiada`, `interface-entrada` | PASS | Posições, rolagem e Menu simulados. Nas duas etapas: os caminhos de chegada, “Devagar”, Menu aberto, leitura, áudio que falha ou é interrompido e os três recados da pausa. Para “Ver texto” e “Traduzir”, o alcance são as declarações presentes na folha de estilo: a suíte não vê o efeito delas no navegador. As medidas no Chrome são da coordenação e ficam nas PRs #164 e #167. Aparelho físico e leitor de tela: NOT_RUN |
| Fala, transcrição editada, escrita e ensaio distinguidos | `guiada-evidencia`, `guiada`, `voz`, Telas | PASS | No registro e no fim da conversa. Meu progresso não mostra o modo da resposta, e o ensaio tem linha própria |
| Autonomia só com fala sem edição nem cópia, em situação inédita e revisão devida | `evolucao`, Pacote | PASS | Aeroporto e ônibus no pacote |
| Revisão em 1, 3, 7 e 14 dias, sem alongar por repetição nem reduzir por falha técnica | `evolucao`, Pacote | PASS | Datas simuladas |
| Pedir repetição conta como estratégia | Pacote, `cenas` | PASS | |
| Ajuda ajustada em escuta e resposta, pela preferência e pelo histórico | `guiada` | PASS | |
| Na vez de responder da conversa guiada, só gravar, escrever, “Ajuda para responder” e “Pausar” | `guiada`, Telas | PASS | Ordem nas três preferências de ajuda e nas três etapas. Abrir a caixa não salva nada, e fechá-la para o exemplo. As medidas no Chrome são da coordenação e ficam na PR #150 |
| Depois de “Só praticar, sem enviar”, recado com “Seguir a conversa” em foco | `guiada`, Telas | PASS | Microfone, posições e rolagem simulados |
| Pausa da conversa guiada: retomar, sair, pular a resposta ou encerrar, com os mesmos registros de antes | `guiada`, `interface-ciclo`, Telas | PASS | Registro inteiro comparado nas três etapas. Texto, recado e ajuda voltam pelo botão e pelo voltar do navegador. A gravação pendente só sai depois da pergunta. Rolagem simulada; as medidas no Chrome são da coordenação e ficam na PR #150. O gesto do Android é NOT_RUN |
| Orientação coerente depois de resolver sem ajuda, por voz, por escrito ou com a transcrição editada | Telas, `evolucao`, `guiada`, `interface-perfil` | PASS | Quem escreveu ou editou é convidado a falar. Quem falou e entendeu de primeira lê que deve tentar as duas coisas de novo. No pacote, o caso por escrito; os outros, na suíte |
| Revisão bilíngue das situações e escuta das 144 gravações nos dois ritmos | Pessoa | NOT_RUN | O pacote confere bytes e endereços, sem julgar o som |

## Prática livre

| Requisito | Prova | Resultado | Alcance |
| --- | --- | --- | --- |
| Convite para falar ou escrever, ideias, conferência e conversa | Telas, Chrome | PASS | Professor simulado |
| Fala do Charles, “Gravar minha resposta” e “Escrever” na mesma tela | `pratica`, Telas, Chrome | PASS | Primeira fala, seguintes, retomada da pausa e “Voltar” de escrever e de conferir. Voltar do aparelho a partir da pausa, de escrever e de conferir, e fala que chega com a página oculta, na mesma rolagem da retomada. Em 390 × 720 com as duas letras, 360 × 672 e 320 × 640 com letra normal. Com a letra maior e a fala em três linhas, o trecho tem 723 px e “Escrever” fica cortado. Professor simulado |
| Tema amplo, dúvida de expressão e português misturado | `professor`, `pratica`, Pacote | PASS | Contrato do pedido e resposta simulada |
| Sexta resposta com resumo editável, e rodada nova só com o resumo | Pacote, Telas, Chrome | PASS | Professor simulado |
| No fim da rodada, descida do título “Conferir e continuar” até “Encerrar”, com o recado de envio entre “Confirmar resumo e continuar” e “Encerrar” | `pratica`, `interface-ciclo`, Telas | PASS | Sexta resposta, “Retomar a conversa”, “Voltar à conversa”, voltar do aparelho a partir da pausa e da dica, e resumo que chega com a página oculta. Quando o trecho não cabe, o título fica à vista. Posições e rolagem simuladas; as medidas no Chrome são da coordenação e ficam na PR #138 |
| Falha do envio do resumo com o recado inteiro na janela e o foco onde estava | `pratica`, `interface-ciclo`, Telas | PASS | Recado cortado, abaixo da janela, acima dela ou sob a faixa de avisos, e o 503 que tira o aviso da etapa. A página não se move com “Enviando…”, com o Menu aberto, com a pausa ou a dica na tela, nas etapas do tema e da resposta e na consulta do aviso que falha. A falha que chega com o app escondido, ou antes de a conta ser conferida, traz o recado na volta, uma vez. A que chega com “Sair da conversa?” aberta o traz quando a pessoa continua, e “Sair e descartar” não move a página por causa dele. Posições e rolagem simuladas; as medidas no Chrome são da coordenação e ficam nas PRs #149 e #170 |
| Recado da consulta do aviso interrompida na prática livre, na volta ao app | `pratica`, Telas | PASS | Na entrada, na conferência do tema, na conversa e no resumo. Consulta da abertura e de “Ler aviso e tentar reconectar”. O recado cortado ou fora da janela vem inteiro na volta, uma vez, sem mudar o foco; se já está inteiro, a página não se move. Com “Sair da conversa?” aberta, ele espera a pessoa continuar. A página não se move por causa dele com o Menu aberto, depois de uma mudança de etapa ou de outro recado, na escrita do tema, na escrita e na conferência da resposta, na pausa, na dica nem quando o app, ao ser escondido, descarta a fala transcrita. Na volta, a consulta que falhou e o aviso indisponível também não movem a página. Posições e rolagem simuladas; as medidas no Chrome são da coordenação e ficam nas PRs #190 e #196 |
| Mudar de assunto, pausar gravando, encerrar na pausa ou no fim da rodada e sair com a pergunta do app antes de descartar | `pergunta`, `pratica`, `guiada`, `interface-entrada`, Telas, Chrome | PASS | O voltar do navegador. O “Encerrar” do fim da rodada está provado em `pratica`, nas Telas e no Chrome, com dimensões simuladas, na conferência publicada na PR #138. O gesto do Android com a pergunta aberta é NOT_RUN |
| Sugerir uma revisão do plano sem mudar a autonomia | `pratica`, `tema-livre` | PASS | |
| Bloquear novos envios em qualquer etapa | `interface-pratica`, `pratica`, Telas, Chrome | PASS | Na dica, o ensaio é descartado e o microfone é desligado |
| Qualidade da conversa, da transcrição e da análise de clareza | Provedores reais | NOT_RUN | |
| Fala com ruído e números | Provedores reais | NOT_RUN | |

## Voz e privacidade

| Requisito | Prova | Resultado | Alcance |
| --- | --- | --- | --- |
| Ensaio local, com ouvir, repetir e descartar, sem envio. Na conversa guiada, termina em “Só praticar, sem enviar” | `voz`, Telas, Chrome | PASS | Microfone simulado |
| Resposta gravada com “Responder ao Charles”, e a página se move até “Sua vez” e “Ver como transcrever” caberem | `voz`, `rolagem`, Telas, Chrome | PASS | Conversa guiada e prática livre em 390 × 720 e 320 × 640 com as duas letras e em 360 × 672, ao parar e na volta dos dois avisos. Em 1280 × 800, só ao parar. Em 320 × 640 com a letra maior, “Ver como transcrever” sai cortado ou fora da janela em quatro casos: na segunda vez da conversa guiada, quando a faixa de avisos aparece, depois de uma falha na consulta do aviso e na parada aos 30 segundos. O quarto, medido na conversa guiada, também acontece em 844 × 390 com a letra normal. Nele o botão começa abaixo da janela (10,9 px em 320 × 640 e 2,6 px em 844 × 390) e se alcança rolando |
| Aviso de envio do áudio à vista: a página pede o trecho do título ao botão de enviar ou, sem a conferência de clareza, do recado a “Voltar à gravação” | `voz`, Chrome | PASS | Chamada da regra com as posições do teste, com e sem a clareza, na resposta e no tema falado, e parada com o Menu aberto. No Chrome de computador, com dimensões emuladas e dados sintéticos, sobre o pacote da PR #158, em 390 × 720, 360 × 672, 320 × 640 e 1280 × 800 com as duas letras: com a conferência, o título fica à vista com o foco e o botão de enviar fica inteiro, menos com a letra maior em 360 × 672 (cortado em 1,2 px) e em 320 × 640 (começa abaixo da janela, e o fim das linhas do aviso sai cortado em 6,5 px), onde a rolagem o alcança. Sem a conferência, o recado, o botão de enviar e “Voltar à gravação”, com o foco, ficam inteiros. Nas cinco corridas com o Menu aberto na chegada, em 390 × 720 e em 320 × 640 com a letra maior, o Menu continuou aberto e a página parada. No aparelho é NOT_RUN |
| Troca de tela com o Menu aberto: o painel do Menu fica fora da âncora de rolagem, e os atalhos do aviso sempre levam o foco ao título | `interface-entrada`, `voz` | PASS | Nos estilos, a regra está no painel, na cena e na ponta do balão, fora de consulta e com o valor `none`, e em nenhum outro lugar; atalhos sem foco no botão nos dois sentidos e uma só leitura do Menu, antes de a tela trocar, com posições simuladas e dados sintéticos. A suíte não vê o efeito da regra no navegador. As medidas no Chrome são da coordenação e saem nas PRs #165 e #167. No aparelho e no Safari é NOT_RUN |
| Aviso que nasce ou cresce depois da rolagem e cobre o começo do último trecho: a página sobe até ele ficar 8 px abaixo da faixa | `rolagem` | PASS | Página, âncora de rolagem e observador simulados. A página fica parada quando a pessoa rolou antes do aviso e quando a faixa some ou encolhe. A conferência no Chrome é da coordenação e sai na PR #135 |
| Microfone desligado ao parar, sair ou ocultar a página | `voz`, Telas | PASS | Trilha simulada |
| Aviso com destinatário, finalidade e prazo antes de enviar áudio ou texto | `voz`, `pratica`, Telas, Chrome | PASS | |
| Avisos próprios para texto, transcrição e análise, com versão conferida no servidor | Serviços | PASS | |
| Transcrição conferida, editada, regravada ou descartada antes do uso | `voz`, Telas | PASS | |
| Análise de clareza: sem permissão, sem configuração, piloto, ensaio e ativo | Serviços, `pronuncia` | PASS | Provedor simulado |
| Ensaio do pacote de piloto, com áudio sintético, recusa simulada e progresso só na página | Chrome, `piloto-ensaio` | PASS | Provedor simulado |
| Dica depois do resultado, com escuta e ensaio, fora da conta e do professor | Telas, Chrome | PASS | |
| Microfone negado, gravação vazia, demora, conta expirada e envio repetido | `voz`, `pratica`, Telas | PASS | |
| Áudio, transcrição e diálogo fora da conta e da exportação | Pacote, Telas, Chrome | PASS | |
| Conteúdo e chaves fora dos registros técnicos do aplicativo | `servicos`, `pronuncia` | PASS | Registros do Worker |
| Recado do descarte visto ao voltar para o aplicativo, depois de ocultar a página durante a gravação | Chrome, Telas, `guiada`, `voz` | PASS | Guiada, ensaio da dica, tema e resposta livres em 390 × 844, 740 × 360 e 915 × 412, com a ocultação disparada no navegador. Nas Telas, só a guiada |
| Captura, alto-falante e voz inglesa do aparelho | Aparelho físico | NOT_RUN | |

## Conta e continuidade

| Requisito | Prova | Resultado | Alcance |
| --- | --- | --- | --- |
| Acesso negado sem sessão, com outra origem ou outra conta | `conta`, Serviços | PASS | |
| Duas contas no mesmo navegador, sem misturar dados nem pendências | Pacote, Telas, Chrome | PASS | Contas sintéticas |
| Troca de conta no meio do uso encerra a tela | Telas, `interface-ciclo` | PASS | |
| Pausa retomada na mesma etapa depois de recarregar e de reiniciar o Worker | Telas, Chrome | PASS | SQLite |
| Registros antigos só para a conta proprietária, escolhidos por ela e uma vez | Telas, Pacote, `sessao-legado` | PASS | |
| Exportação igual ao que está na conta | Telas, Chrome | PASS | |
| Exclusão confirmada, que persiste e não traz de volta os registros antigos | Pacote, Telas, Chrome | PASS | SQLite |
| Edição em duas abas e resposta de salvamento perdida | `sessao`, Pacote | PASS | |
| Volta à versão anterior e retorno, com pausa, frase e exclusão preservadas | Dois Workers sobre a mesma base | PASS | SQLite, com as versões anteriores à #90, à #87, à #84 e à #76 |
| A mesma troca de versão e a recuperação de backup | D1 remoto | NOT_RUN | |
| Continuar em outro aparelho | Aparelho físico | NOT_RUN | |
| Convite com permissão de uso e sem edição | Hospedagem de destino | NOT_RUN | |

## Custo, falhas e pacote

| Requisito | Prova | Resultado | Alcance |
| --- | --- | --- | --- |
| Teto total comum aos três serviços e às duas contas, mantido após reiniciar | Serviços | PASS | |
| Limites por dia, por conta e por minuto, e envio repetido sem nova reserva | `servicos`, `pronuncia`, Serviços | PASS | |
| Falha, recusa, limite e rede do provedor, sem repetir o envio | Serviços, `servicos` | PASS | Respostas simuladas |
| Desligar cada serviço em separado e manter plano, escrita e ensaio | Serviços, Telas | PASS | |
| 144 MP3 das situações e 27 da versão anterior com os mesmos bytes, e leitura por faixa | Pacote, `voz-acervo` | PASS | SHA-256 das 144 em `voz-acervo` e das 27 no Pacote |
| Cenas, versões para celular, objetos, fontes e ícones servidos | Pacote, Telas | PASS | |
| Pacote sem credencial conhecida, arquivo de ambiente ou página de piloto | Pacote, Serviços | PASS | Busca por formatos conhecidos de chave |
| Pacote de piloto com as mesmas telas e só as páginas de teste a mais | Serviços, `piloto-build` | PASS | |
| Tamanho aceito pela hospedagem, tempo de resposta e valor cobrado | Hospedagem e provedores reais | NOT_RUN | |

## Interface e acessibilidade

| Requisito | Prova | Resultado | Alcance |
| --- | --- | --- | --- |
| Primeira visita com som, letra e interesse opcional | `interface-inicio`, Telas, Chrome | PASS | “Ir para meu plano” inteiro em 390 × 720 nas duas letras, ao chegar e com a pergunta “Deu para ouvir?”. Com o Menu aberto ou o foco em outro controle no fim do teste de som, `interface-inicio` mostra a pergunta com o foco e a página parados, e Telas cobre o Menu aberto; a conferência desses casos no Chrome é da coordenação e fica na PR #127. Leitor de tela no aparelho é NOT_RUN |
| Catálogo por área, com foco na área escolhida | Telas, Chrome | PASS | |
| Fala em inglês oculta até o pedido, na tela e na árvore de acessibilidade | Telas, Chrome | PASS | |
| Caderno: guardar, ouvir, traduzir, usar, retirar e desfazer | Telas, Chrome | PASS | |
| Sem internet: aviso, “Ainda não foi salvo.” e nova tentativa | Chrome, `interface-entrada`, `interface-ciclo` | PASS | Rede cortada no navegador |
| Abertura que não termina: recado de falha e “Tentar de novo” | Chrome, `abertura`, `interface-entrada` | PASS | Medida própria em 320, 390 e 1280 px. O recado vem na hora quando um script falha e aos 20 s quando a abertura não termina. Folha de estilo que nunca responde fica de fora: o Chrome não pinta a página. Leitor de tela no aparelho é NOT_RUN |
| Sem rolagem lateral, texto cortado, sobreposição ou alvo menor que 44 px | Chrome | PASS | 42 telas em 12 combinações |
| Palavras inteiras nos títulos das 24 conversas | Chrome | FAIL | “Caminhada” e “plataforma” se partem em 320 px com letra a 200%. As outras 11 combinações passaram |
| “Parar gravação” inteiro sem rolar com o celular deitado | Chrome, `interface-conversa` | PASS | Guiada, ensaio da dica, tema e resposta livres em 740 × 360, 844 × 390 e 915 × 412, com a linha do tempo, nas duas letras. No lugar em que a página fica depois do toque em gravar, o botão fica inteiro nas 24 combinações, porque o foco vai para ele e o navegador o traz para a janela quando é preciso. Com a letra normal e a página levada de volta ao alto, a folga é de 15 px ou mais. A letra maior com a página no alto está na linha abaixo. Cena do aeroporto e tema do hotel; textos mais longos não foram medidos aqui |
| “Parar gravação” inteiro com o celular deitado, a letra maior e a página levada de volta ao alto | Chrome | FAIL | Cortado de 22,9 a 45,3 px em 740 × 360, nas quatro telas, e de 8,7 a 15,3 px em 844 × 390, menos no tema falado. Inteiro em 915 × 412. Antes da linha do tempo, ficava inteiro nas três janelas, por 0,6 px no pior caso. Fica para a #118 |
| Posição e foco mantidos ao voltar de outro aplicativo | Chrome, Telas, `interface-ciclo`, `interface-entrada`, `interface-inicio`, `guiada` | PASS | No Chrome, plano e Conta, com a conta conferida na hora, em 300 ms e depois de “Tentar de novo”. Outra conta e sessão encerrada não mostram a tela anterior. Se a etapa mudou com a página oculta, a volta começa no alto da etapa nova. A prática livre tem duas exceções: na fala do Charles a página desce até “Escrever”, e no resumo, até “Encerrar”. A do resumo está provada nas Telas, com rolagem simulada. O resumo que chega com a página oculta também foi medido no Chrome, com dimensões simuladas, na conferência publicada na PR #138. Se o envio do resumo falhou com a página oculta, a volta repõe a rolagem e depois traz o recado, também com rolagem simulada. O mesmo vale para a falha ao salvar das boas-vindas (“Ir para meu plano”) e da pausa da conversa guiada (“Sair e continuar depois”): a volta repõe a rolagem e depois traz o recado e o botão à janela, uma vez, com rolagem simulada. A medida dessas duas telas no Chrome é da coordenação e fica na PR #176. Nas Telas, a guiada, com rolagem e foco simulados. Troca de aplicativo no aparelho é NOT_RUN |
| O recado “Ainda não foi salvo” da conversa guiada sai quando a conta confirma o passo que um novo toque reenviou | `interface-ciclo`, `guiada`, Telas | PASS | Pausa com dois e três toques em “Sair e continuar depois”, quando a conta é conferida e depois de “Tentar de novo”, e conversa com a fala ouvida de novo. Com o aplicativo escondido depois do segundo toque, Telas mostra a volta sem o recado, com o foco no botão e a página onde estava, com rolagem simulada. O recado fica enquanto a conta não tem o passo. Fica também quando a conta confirma só uma escrita anterior e o passo do último toque ainda está na fila. A medida no Chrome é da coordenação e fica na PR #185. Aparelho físico, Safari e leitor de tela: NOT_RUN |
| O recado “Ainda não foi salvo” da conversa guiada sai também na cena aberta de novo com um passo da falha anterior na fila | `interface-ciclo`, Telas | PASS | Na pausa, o recado sai depois de “Tentar de novo” e na volta ao aplicativo. Na conversa, sai quando a conta é conferida, com a fala ouvida de novo. Sai também quando o passo entrou na fila por um salvamento que outro gesto substituiu. O recado fica enquanto a conta não tem o passo e quando o último gesto tem outro conteúdo. `interface-ciclo` percorre as sequências de até três passos entre gesto, resposta gravada, resposta perdida, consulta, volta, “Tentar de novo” e reabertura, a partir de três filas, na pausa e na conversa, sem “Tentar de novo” nem reabertura no terceiro passo, e em nenhuma o recado sai com um passo da cena na fila e fora da conta. Telas mostra a volta sem o recado, com o foco no botão e a página onde estava, com rolagem simulada. A medida no Chrome é da coordenação e fica na PR #191. Aparelho físico, Safari e leitor de tela: NOT_RUN |
| Sair do aplicativo com um áudio tocando vale como tocar no botão de parar: na volta, o botão tem o nome de antes e não há recado de falha | `interface-ciclo`, `guiada`, `pratica`, `interface-pratica`, `interface-perfil`, Telas | PASS | Fala e exemplo da conversa guiada, fala da prática livre, dica da fala nas duas conversas e Frases, nos dois ritmos, com o foco e a rolagem de antes e nenhuma gravação na conta. Telas entrega o `visibilitychange` e o `pagehide` um ouvinte por vez, com áudio e rolagem simulados. O teste de som continua com “O som não tocou. Você pode tentar de novo.”, que depende da #175. A medida no Chrome é da coordenação e fica na PR #182; ela não cobre “Devagar”, a dica aberta pela conversa guiada nem o teste de som das boas-vindas. Aparelho físico, Safari e leitor de tela: NOT_RUN |
| Contraste de 4,5 para 1 no texto e 3 para 1 no texto grande | Chrome | PASS | 42 telas em 390 px |
| Contraste de 3 para 1 no foco e na borda dos campos | Chrome | PASS | Seis telas |
| Uso por teclado, com foco visível, Esc no menu e foco no título da etapa | Chrome | PASS | Plano, guiada e prática livre em 390 e 1280 px |
| Controles com nome acessível | Chrome | PASS | Árvore de acessibilidade |
| Sem animação com movimento reduzido | Chrome | PASS | Durante a escuta |
| TalkBack e outros leitores de tela, com os dois idiomas | Leitor de tela | NOT_RUN | |
| Teclado virtual, rotação, gesto de voltar e fonte do sistema | Aparelho físico | NOT_RUN | |

## Issues de #68 a #90

| Issue | Prova nesta versão | Resultado | Alcance |
| --- | --- | --- | --- |
| #68 Charles em toda a experiência | Telas, Chrome | PASS | Presença das cenas e do fluxo. A comparação com os desenhos originais é visual e foi feita à parte |
| #70 Mesa no plano e na navegação | `interface-inicio`, `interface-entrada`, Chrome | PASS | |
| #71 Caderno no progresso, nas frases e na conta | `interface-perfil`, Telas, Chrome | PASS | |
| #72 Prática guiada e dica na mesa | `guiada`, `retorno-oral`, Telas, Chrome | PASS | |
| #73 Tema e conversa na prática livre | `interface-pratica`, Telas, Chrome | PASS | |
| #74 Simplicidade e acabamento | `pratica`, `voz`, Telas, Chrome | PASS | Toque e tamanhos emulados. A comparação com os desenhos originais é visual e foi feita à parte |
| #74 Medir a primeira visita e a recarga | Medição no Chrome | PASS | Valores abaixo, medidos com a #87. Não há limite definido, e a maior pintura ficou cerca de 0,3 s mais lenta a frio |
| #75 Foco em “Revisar registros” depois de falha | `sessao`, Chrome | PASS | O anúncio no TalkBack está no roteiro do aparelho |
| #77 Memória dos testes com tela simulada | Comparação forçada a falhar em Telas e em nove arquivos de tela da suíte, com 1 GB | PASS | Falharam pela asserção em menos de 1 s |
| #81 Voltar uma etapa por vez | `pratica`, `interface-ciclo`, Telas, Chrome | PASS | Voltar do navegador. O gesto do Android é NOT_RUN |
| #85 Orientar para a fala quem resolveu por escrito ou editando | Telas, `evolucao`, `guiada`, `interface-perfil` | PASS | No resultado e no progresso |
| #89 Recado e lugar ao voltar, e “Parar gravação” com o celular deitado | Chrome, Telas, `guiada`, `interface-ciclo`, `interface-conversa` | PASS | Alcance nas linhas de voz e de interface. Entre elas está a linha FAIL “Parar gravação” inteiro com o celular deitado, a letra maior e a página levada de volta ao alto, que fica para a #118. No aparelho é NOT_RUN |
| #129 Uma linha de resultado por eixo em Meu progresso, com a data na linha do nome | `interface-perfil`, `evolucao`, `guiada`, Telas | PASS | Estrutura, textos, ordem de leitura e regras de estilo. A suíte não mede largura nem contraste |
| #145 Linha em Meu plano sobre a última conversa e a revisão | `evolucao`, `interface-inicio` | PASS | Regra, textos, marcação e regras de estilo, com relógio fixo e dados sintéticos. A suíte não mede posição nem largura; a medida no Chrome é da coordenação. No aparelho é NOT_RUN |
| #155 Tempo à vista ao gravar e recado quando a gravação para sozinha | `voz`, `guiada`, Telas, `interface-conversa`, Chrome | PASS | Textos, linha como primeiro item do gravador, temporizadores desarmados em cada fim da captura e regras de estilo, com relógio simulado e dados sintéticos. A suíte não mede posição nem largura. No Chrome, 64 corridas com dimensões emuladas: linha inteira logo abaixo do recado, largura do texto constante, 30 trocas, até “0:29 de 0:30”, nas oito esperas reais, e recado novo na parada aos 30 s. Depois dessa parada, na conversa guiada, “Ver como transcrever” fica abaixo da janela em 320 × 640 com a letra maior e em 844 × 390 com a letra normal, ao alcance da rolagem. No aparelho e com leitor de tela é NOT_RUN |
| #156 Conferir a transcrição e enviar a resposta numa tela só, na prática livre | `pratica`, `voz`, Telas | PASS | Ordem da tela, aviso à vista no instante de cada envio, nenhum envio na chegada, rascunho escrito, descarte ao ocultar e chegada com o Menu ou uma pergunta aberta. Gravador, posições, rolagem e provedores simulados. A medida no Chrome é da coordenação. No aparelho e com leitor de tela é NOT_RUN |
| #157 Passos para liberar o microfone em “Ver instruções” | `voz`, `guiada`, Telas, `interface-conversa` | PASS | Textos, botão de cada tela no quinto passo, ordem na tela, trecho da rolagem até “Prefiro escrever” ou, no ensaio da dica, até as instruções, medida depois do observador da conversa guiada, foco, Menu aberto e regras de estilo, com posições simuladas e dados sintéticos. Os passos não foram conferidos em aparelho (NOT_RUN). A medida no Chrome é da coordenação e fica na PR #162 |

As #69, #76, #78, #79, #80, #82, #83, #84, #86, #87 e #90 são as entregas dessas issues e do polimento anterior.

### Primeira visita e recarga

Chrome para Linux em 390 × 844 com densidade 2, processador quatro vezes mais lento, 1,6 Mbps de descida e 100 ms de latência, servidor local e conta sintética. Mediana de três perfis novos. A comparação é entre a versão anterior à #76 e a da #87. A #90 acrescentou cerca de 2 kB aos arquivos da página, e a medição não foi repetida.

| Medida | Anterior à #76 | Com a #87 |
| --- | --- | --- |
| Maior pintura (LCP) na primeira visita | 3,40 s | 3,70 s |
| LCP na recarga | 2,06 s | 2,24 s |
| Mudança de leiaute (CLS) | 0,0002 | 0,0002 |
| Transferido na primeira visita | 499 kB | 543 kB |
| Transferido na recarga | 295 kB | 324 kB |
| Áudios baixados antes do toque | 0 | 0 |

## Piloto

| Requisito | Resultado |
| --- | --- |
| Primeiro uso: entrar, escolher, ouvir, responder, pedir ajuda, guardar uma frase e abrir um tema próprio sem alguém apontar | NOT_RUN |
| Retorno em outro dia: achar a retomada e tentar uma situação diferente | NOT_RUN |
