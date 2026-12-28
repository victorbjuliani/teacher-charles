# Teacher Charles

O Charles convida a aluna para um café. Ela decide como responder, ouve uma possibilidade em inglês e pode gravar a própria voz para se ouvir. Na segunda pergunta, já pode responder sem recorrer ao modelo. A conversa termina com uma fala diferente e uma tarefa curta.

## O que praticar e em que ordem

O plano usa o [ensino por tarefas descrito pelo British Council](https://www.teachingenglish.org.uk/professional-development/teachers/teaching-knowledge-database/t-w/tbl-task-based-learning). O que importa em cada conversa é conseguir fazer algo em inglês. A sequência se inspira nas [descrições de A2 e B1 do Conselho da Europa](https://www.coe.int/en/web/common-european-framework-reference-languages/table-1-cefr-3.3-common-reference-levels-global-scale). O módulo inicial cobre uma parte dessas habilidades. Ele não determina o nível da aluna.

| Etapa | O que ela tenta fazer | Como praticar em outra situação |
| --- | --- | --- |
| Dia a dia | Combinar dia e horário para tomar um café | Remarcar uma consulta |
| Viagens | Escolher um assento quando o lugar desejado está ocupado | Negociar uma solução na recepção de um hotel |
| Filmes e séries | Entender uma opinião sobre o filme e justificar a própria | Comparar dois filmes com uma amiga |

A primeira tela recomenda a revisão que venceu há mais tempo. Se as revisões estiverem em dia, o Charles sugere a primeira etapa ainda não praticada. Depois das três etapas ele oferece o tema com a revisão mais próxima. A aluna pode escolher outra conversa sempre que quiser.

## Como ler o progresso

O plano separa escuta e fala. Cada tema tem duas perguntas de escuta que se alternam nas tentativas. A marca “Entendi de primeira” exige ouvir a fala inteira uma vez na velocidade normal e acertar a pergunta sem revelar o texto. A resposta oral é uma autoavaliação. Ao abrir uma dica, a aluna pode registrar que respondeu com ajuda ou que quer praticar mais. A gravação é opcional e sai da memória ao trocar de tela.

Quando precisa de apoio, a próxima revisão fica para o dia seguinte. Se acertar de primeira e responder sozinha, ela volta em três dias. Repetir esse resultado em revisões já agendadas aumenta o prazo para sete e depois catorze dias. Os intervalos são escolhas deste app. A aluna pode rever o histórico por tema em **Meu progresso**.

## Prática livre

A aluna pode escrever em português ou inglês. As sugestões levam em conta a última tentativa em cada tema, mas o app só envia o pedido que ela confirmar. A prática livre não altera o plano. O navegador pode ler as falas em voz alta se houver uma voz em inglês disponível.

O servidor usa o segredo de ambiente `ANTHROPIC_API_KEY` no ChatGPT Sites. O modelo padrão é `claude-sonnet-5-6`. Para trocá-lo, use `ANTHROPIC_MODEL` com um [modelo da Anthropic](https://platform.claude.com/docs/en/models/overview) compatível com [respostas estruturadas](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). Após configurar os valores, publique a versão com as novas variáveis e confirme a conexão enviando um pedido de teste. Uma chave presente pode ainda estar sem saldo ou sem acesso ao modelo.

O navegador chama `/api/pratica` no próprio Site. A chave fica no servidor. A cada envio, a Anthropic recebe o pedido e o histórico em texto da rodada atual, com até seis respostas da aluna. O app não mantém uma cópia da conversa no servidor. Sem chave, ela pode guardar uma ideia no navegador para depois. O plano com 27 áudios funciona sem IA.

O progresso, as frases, a preferência de tamanho da letra e o tema guardado ficam no navegador. Apagar os dados do site apaga esses registros. Em um navegador compartilhado, as pessoas que usam o mesmo perfil e têm acesso ao site veem os mesmos dados.

## Referências de produto

- O [EXPLORE! Club](https://juliadoingles.com/) oferece conversação para mulheres de 60 anos ou mais. O Charles propõe situações adultas e deixa a aluna escolher o assunto.
- O [Lingopie](https://lingopie.com/w/how-lingopie-works) permite rever falas no contexto da cena. O Charles dá acesso à tradução, ao áudio lento e às frases guardadas.
- O [Busuu](https://help.busuu.com/hc/pt/articles/21862192336402-O-que-s%C3%A3o-as-Conversas-do-Busuu-e-como-elas-podem-me-ajudar-a-aprender-um-idioma) define um objetivo por cenário. O Charles encerra cada cena com uma tarefa que permite tentar a mesma habilidade sem o modelo.
- A [Babbel](https://www.babbel.com/the-babbel-method) incorpora a revisão espaçada às aulas. Aqui, a próxima data aparece ao concluir a conversa.

## Interface e verificação

Os óculos identificam o Charles no cabeçalho e na aba. O café, o aeroporto e o cinema mostram o professor na situação em que a conversa acontece. O botão **Aa** amplia o texto e as falas permitem repetição. As fontes Fraunces e Nunito Sans e suas licenças ficam em `public/fontes`. As [referências de arte](arte.md) registram os arquivos e os pedidos de imagem.

O projeto usa JavaScript e Node.js sem instalação de pacotes. A partir desta pasta, execute os testes e gere o módulo do servidor com os comandos abaixo.

```sh
node --test test/*.test.mjs
bash scripts/build.sh
node scripts/validate-artifact.mjs
```

Os testes da API simulam o provedor para evitar o uso da chave. O empacotador inclui apenas os arquivos de `public` e o código de `worker` no módulo publicado.
