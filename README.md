# Teacher Charles

Teacher Charles é uma prática de inglês para o dia a dia e viagens. Em **Meu plano**, cada conversa tem uma tarefa, uma mudança de situação e uma confirmação do combinado. A pessoa pode ouvir em dois ritmos, pedir ajuda, escrever, ensaiar em voz alta ou confirmar uma transcrição. A prática guiada usa o catálogo e o avaliador do aplicativo. Na **Prática livre**, a pessoa escolhe o assunto e confirma cada envio ao professor.

O plano acompanha seis habilidades em 24 situações. O progresso distingue escuta de interação e considera a ajuda usada. Uma resposta escrita ou uma transcrição editada pode resolver a situação. A autonomia oral exige fala transcrita e confirmada sem edição ou apoio, seguida por uma nova situação em uma revisão devida. Os intervalos começam em um ou três dias e podem avançar para sete e catorze dias. Repetir com sucesso antes do prazo mantém a data da revisão. Uma falha técnica preserva o progresso. A sequência se inspira no [ensino por tarefas](https://www.teachingenglish.org.uk/professional-development/teachers/teaching-knowledge-database/t-w/tbl-task-based-learning) e nos [descritores de interação do CEFR](https://www.coe.int/en/web/common-european-framework-reference-languages/table-1-cefr-3.3-common-reference-levels-global-scale).

## Executar localmente

Use Node.js 24 com `node:sqlite` e Bash. O projeto dispensa instalação de pacotes. Execute na raiz do checkout.

```sh
node scripts/preview.mjs
```

A prévia gera o pacote e serve `http://127.0.0.1:4173/`. Passe outra porta como primeiro argumento se precisar. Para escolher a conta de teste, abra uma das rotas abaixo no navegador.

- `/__preview/conta/dona` para a conta com revisão dos registros antigos.
- `/__preview/conta/aluna` para a segunda conta, sem acesso ao legado.
- `/__preview/conta/sair` para encerrar a sessão de teste.

As duas contas são sintéticas. A prévia usa SQLite em memória, aplica as migrações do pacote e perde os dados ao encerrar o processo. A prévia só aceita conexões em loopback e deixa a transcrição e a prática livre com IA desligadas. Use a escrita e o áudio do catálogo para experimentar Meu plano. Para repetir os fluxos de IA com respostas simuladas, rode os testes.

## Configurar a instalação privada

O pacote habitual sai em `dist/`. A hospedagem precisa restringir o acesso ao site a contas autorizadas e fornecer a identidade autenticada ao Worker. Confira o acesso como pessoa convidada, sem permissão de edição, antes de liberar o uso. A configuração do servidor usa o binding D1 `DB` e as migrações em `dist/.openai/drizzle/`. `CHARLES_OWNER_ID` é a identidade da conta que pode revisar o legado do navegador original.

Os serviços começam desativados. No ambiente privado, o operador cadastra `ANTHROPIC_API_KEY` e `OPENAI_API_KEY` como segredos do servidor. Cada modalidade exige sua configuração, cotas válidas e a migração `0001_reservas_ia` aplicada.

| Variável JSON | Campos |
| --- | --- |
| `CHARLES_IA_LIMITES` | `diarioConta`, `diarioGlobal`, `vitalicioConta`, `vitalicioGlobal` e `porMinuto`. |
| `CHARLES_PRATICA` | `modelo` igual a `claude-sonnet-5-6`, `reserva` de pelo menos `130000`, `processador` igual a `Anthropic`, `finalidade`, `retencao` e `versaoAviso`. |
| `CHARLES_TRANSCRICAO` | `modelo` igual a `gpt-transcribe`, `reserva` de pelo menos `4500`, `processador` igual a `OpenAI`, `finalidade`, `retencao` e `versaoAviso`. |

Tetos e reservas usam milionésimos de dólar, em inteiros. O máximo permitido pelo aplicativo é `2000000` (US$ 2). O teto vitalício soma as duas modalidades e persiste após a virada do dia. `porMinuto` aceita de 1 a 60 envios por janela móvel para o conjunto das contas. O Worker reserva a cota antes de chamar o provedor, inclusive quando a resposta se perde ou falha. Repetir o identificador de um envio já recebido não consome outra reserva. As reservas são limites preventivos do aplicativo. A fatura é calculada pelo provedor.

Preencha a retenção conforme as condições do projeto com cada provedor e atualize `versaoAviso` quando mudar o aviso. A presença da chave por si só não confirma saldo ou acesso ao modelo. Confira os termos efetivos do ambiente. [Retenção na API da OpenAI](https://developers.openai.com/api/docs/guides/your-data) · [Retenção em respostas estruturadas da Anthropic](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

## Voz, dados e falhas

- O ensaio fica em memória no aparelho. A pessoa pode ouvir, refazer ou descartar. O microfone para ao encerrar ou ocultar a página. Para transcrever, a pessoa lê o aviso e confirma o envio de até 30 segundos de áudio à OpenAI. Em seguida pode conferir, editar ou descartar o texto.
- Na prática livre, a Anthropic recebe o tema ou a mensagem confirmada e o contexto da rodada, com até seis pares de falas. Depois da sexta resposta, é possível conferir um resumo e iniciar outra rodada. O aplicativo lê a resposta com uma voz inglesa local quando disponível. Pode-se desistir de qualquer novo envio.
- **Conta e privacidade** permite baixar em JSON as preferências, pausas, evidências do plano, frases escolhidas e o tema guardado. Permite também excluir os dados da conta após confirmação. Áudio, transcrição bruta e diálogo completo ficam fora dos dados da conta e dos logs do aplicativo. O servidor mantém metadados das reservas de IA, sem o conteúdo enviado. A exportação serve para consulta. A revisão do legado é uma função separada, disponível uma vez à conta proprietária no navegador de origem.
- Sem microfone ou transcrição, a alternativa é escrever. Se o áudio falhar, é possível tentar outra vez ou ler. Se o professor estiver indisponível ou atingir o limite de envios, Meu plano continua disponível com os áudios, a escrita e o ensaio local.
- O prazo do Worker para chamar o provedor e ler sua resposta é de 20 segundos. A interface pode indicar demora, limite, falha ou sessão encerrada. Em falha de salvamento, siga **Tentar de novo**. O aplicativo só confirma a escrita após receber resposta do servidor. Com a sessão expirada, entre novamente e confira o que ficou salvo na conta. O uso regular exige conexão.

## Pacote de piloto

Gere o pacote de teste em um checkout separado com `dist/` próprio. A compilação opcional substitui o pacote nesse diretório.

```sh
bash scripts/build-piloto.sh
node scripts/validate-artifact.mjs
node --input-type=module -e 'import { criarPreview } from "./scripts/preview.mjs"; console.log((await criarPreview()).url)'
```

O último comando serve o pacote já gerado com as contas locais de teste e os serviços desligados. `node scripts/preview.mjs` recompila o pacote habitual, que exclui as páginas de piloto.

Na variante de teste, `/verificar.html` mostra o aviso e oferece um envio sintético por modalidade. `/ensaio.html` usa a interface do aplicativo com amostras sintéticas, silêncio e recusa simulada. A rota exige uma sessão, bloqueia o microfone físico e guarda preferências e progresso em memória da página. Se os serviços estiverem ativos em uma hospedagem privada, os envios confirmados passam pelo Worker e consomem cota. Use o pacote de piloto apenas em ambiente isolado de teste.

## Reverter uma versão

1. Separe os artefatos da versão candidata e da versão anterior. Use uma base isolada com as migrações aplicadas e duas contas sintéticas. Mantenha a IA desativada durante toda a prova.
2. Na candidata, pause uma conversa após ensaiar e encerre outra como prática sem confirmar a fala. Guarde uma frase e baixe a exportação. Confira o campo `ensaiou` na pendência e no progresso. Grave um conjunto distinto na outra conta.
3. Sirva a versão anterior sobre a mesma base de teste. Confira a leitura e a retomada, mude uma preferência e exclua os dados dessa conta. A versão anterior precisa aceitar o campo opcional `ensaiou` tanto nas pendências quanto no progresso. Se a leitura funcionar mas um salvamento retornar 400, interrompa a reversão e escolha uma versão compatível.
4. Volte ao artefato candidato usando a mesma base. Confirme que a conta excluída permanece vazia, o legado não volta a ser proposto e os dados da outra conta continuam disponíveis. Registre quais artefatos e migrações foram usados.

Em uma reversão real, preserve a base vigente e os registros de exclusão e de reserva. Uma cópia antiga da base pode reintroduzir dados já apagados ou esquecer reservas de IA. Se for preciso restaurar um backup anterior, mantenha os serviços desligados enquanto a operação reconcilia essas mudanças. A prova automatizada confere a exclusão ao reiniciar o mesmo Worker em SQLite. Para verificar a troca entre versões e a recuperação de D1, execute o roteiro acima em uma instalação privada isolada.

## Verificação da candidata

```sh
node --test test/aceite-artefato.test.mjs
node --test test/*.test.mjs
bash scripts/build.sh
node scripts/validate-artifact.mjs
```

A suíte usa dados sintéticos e respostas simuladas para os provedores. Os testes de aceitação usam o Worker gerado pelo build, as migrações incluídas e os módulos JavaScript servidos por ele. A tabela registra a prova local automatizada. Na instalação candidata, registre a versão e os resultados do navegador, do aparelho e dos serviços que forem testados.

| Critério | Resultado da prova local | Verificar na instalação candidata |
| --- | --- | --- |
| Conteúdo e tarefa | O avaliador aceitou os 72 exemplos em inglês nas etapas correspondentes. As traduções em português não avançaram. No aeroporto, a prova cobre paráfrases, omissão, contradição, pedido de repetição e cópia. Na revisão do ônibus, a confirmação exige o destino junto ao número da linha. | Revisão bilíngue por habilidade e observação do uso independente. |
| Escuta, caderno e progresso | O Worker serviu os 144 MP3 das cenas (três falas e três exemplos por situação) e os 27 legados com os mesmos bytes dos arquivos do projeto. A prova também conferiu a leitura de um trecho e a rejeição de um intervalo fora de um MP3. Verificou a gravação de uma frase, a retomada após falha e as datas de revisão após retornar. | Ouvir as gravações nos dois ritmos, conferir se correspondem ao texto e testar o uso do caderno no aparelho. |
| Voz, prática livre e custo | Passou com simulação. WAV sintético, transcrição útil e vazia, contexto de seis respostas, falha de faturamento, novo bloco, aviso vigente, duplicata e teto entre contas. | Captura física, ruído, qualidade da transcrição real, voz audível e uso continuado. |
| Acesso, continuidade e reversão | Passou no Worker e SQLite. Sessão ausente, troca de conta, exportação, exclusão persistente após reinício e bloqueio de nova importação do legado. | Acesso da conta convidada sem permissão de edição, retorno em outro aparelho e reversão entre versões com D1. |
| Empacotamento e acessibilidade | Passou para as referências de estilos, fontes, imagens e scripts. O pacote habitual exclui páginas de QA e arquivos de configuração privada. | Inspeção visual e comportamento com teclado, foco, leitor de tela, contraste e texto ampliado. |

### Roteiro no aparelho

- No Android com Chrome, entre com uma conta de teste autorizada. Confira que ela só tem acesso de uso. A prévia móvel em computador serve para conferir o layout. Registre separadamente o resultado no aparelho físico.
- Sem indicar onde tocar, observe se a pessoa escolhe uma conversa, ajusta **Aa**, ouve, pede ajuda e resolve ou pausa a tarefa. Bloqueie o microfone em uma tentativa e confira a opção de escrever. Na tentativa com voz, observe se distingue ensaiar, autorizar a transcrição e confirmar o texto.
- Use uma gravação sintética com ruído e números. Confirme a leitura do aviso, a transcrição, a resposta audível da prática livre e a continuação após a sexta resposta. Confira a alternativa guiada quando o professor estiver indisponível.
- Abra **Ver exemplo de resposta** em cada etapa de uma situação e confira se a frase acompanha a mudança da tarefa. Teste **Ouvir exemplo** e **Ouvir exemplo devagar**.
- Confirme que é possível guardar, ouvir, usar e retirar uma frase. Anote se a pessoa encontra o aviso de falha e consegue salvar novamente. Volte em outro dia e confira a retomada e a sugestão de uma situação diferente. Alterne as contas de teste no mesmo navegador e confira o isolamento.
- Confira largura de 320 e 390 px, rotação, teclado aberto e letra grande. Em tela maior, teste teclado, ampliação a 200% e leitor de tela com os idiomas das falas. Registre se as ações continuam legíveis e alcançáveis, se o foco acompanha a navegação e se há sobreposição com o áudio.

Arte, imagens e fontes locais estão descritas nas [referências de arte](arte.md).
