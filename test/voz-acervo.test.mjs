import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { cenas } from '../public/cenas.js';

// Identificador, texto inglês e SHA-256 do MP3 conferido.
const conferidos = [
  ["cafe-abertura","Are you free for coffee on Friday at ten?","c23bbf13382127d26fbe4bdde0e1907d0bdeb93c111d0dbf64dedcf22aec0104"],
  ["cafe-virada","I have a call at ten now. Could we meet at eleven instead?","86de44342b13474e7077b341fbf5e0c6e46e774dc28562323715eff5c03b8d06"],
  ["cafe-confirmacao","Eleven works for me too. When are we meeting?","112567b694d0e141edc1f3ed56b2563bcbb2675567cc869183ef497a9589986e"],
  ["cafe-exemplo","I can meet on Friday at ten.","f876a94beaff03f80b73aa2d31065e0e7f55af001be802757140792d1e5a93e5"],
  ["caminhada-abertura","Shall we walk in the park on Saturday?","3666ea41dcbc965986ef0a94f097ba56a9ad693b518388fff4bbf3a073f871b1"],
  ["caminhada-virada","It's going to rain. How about we meet inside the station?","d0b4f956335cc11b7b10eba457e0313b083c22554c484f0096e70cbf1004619a"],
  ["caminhada-confirmacao","Great. When and where should I look for you?","881cab5d195596d946f83d54a12968ef40de0150899135d4ee5f04bfe0207820"],
  ["caminhada-exemplo","Saturday works for me.","8ce87659015b704190ec13bc33dd2fa59853d9316e1915373cbfa732ce311794"],
  ["visita-museu-abertura","Would you like to go to the museum on Sunday morning?","c54a01c7f8efbb5323ce49f3599761fdb299b467583458bf86b638e30a902746"],
  ["visita-museu-virada","It doesn't open until noon. Can you meet at twelve thirty?","d1f42d8aa42de28ef588242c781a4ecb6b37163a871c281f5cf9c6439cd063da"],
  ["visita-museu-confirmacao","I'll be outside the museum. Remind me of the day and time?","63fd3803a97ff60dca45aefc43a3c16bbd86e9be7ae6aeb07324acafa966acb7"],
  ["visita-museu-exemplo","I can go on Sunday morning.","dab8acd11c083b071b25fc6f0f0a8a5fac4edb1bcf9319608c8a4634af192206"],
  ["video-chamada-abertura","Do you have time for a video call on Tuesday?","36ea05a690f2f1225c018ffd07c72c8493fec1feb8d228c963e0fd71b0b8d933"],
  ["video-chamada-virada","I'm at work until six. Could we call at seven in the evening?","d6d368fb31070119fb11bbf42c7b5e7be5eb378b52912c63d02fdd414d2e3a6f"],
  ["video-chamada-confirmacao","I'll send a link. When should I call?","622b8b6abf3abaef86615d52625ef0c03107c976f72230e90d645b9da7b12b01"],
  ["video-chamada-exemplo","I can talk on Tuesday.","461b4242a6dfd58d13d839beeb461a1a1e31cf8e476224e8ef3bf873d9d3aff5"],
  ["cha-padaria-abertura","We have black tea and mint tea today. What can I get you?","9028ca44f44ca7d94ca2551d249c9a4c2160c44a1dcaff89c1ace640dfc93f72"],
  ["cha-padaria-virada","We've run out of large cups. Can I get you a small one?","562754ff4422ec030886e81f74669b0965e1ac5468ecf8320763b8630b440b58"],
  ["cha-padaria-confirmacao","That's three pounds for a small black tea to go. Is that right?","d55c624ed72ebe58b7e8914b5de0f1c4b839afd50174e49bed90ce6d020356b7"],
  ["cha-padaria-exemplo","I'd like a black tea to go.","698b6b884c365e666f986ca46cceab89c38bbeafb9be7f966b8dfa3e0bdf4c42"],
  ["fruta-feira-abertura","The apples are a pound each. How many would you like?","caef47c9cd77810dd75196bc0e3bfeb85c6d31246c46f58920dfe1aa4543fa2b"],
  ["fruta-feira-virada","Here you go. I've put three apples in the bag.","ab04c7652f40c04d81899b7a4f18a8f50de556caf057debc23d50474830ef38a"],
  ["fruta-feira-confirmacao","I've taken one out. How many are you paying for?","2d1b0923bd4aab5825ece7718565919dc608f48e57c6a31971d4ff14d601562d"],
  ["fruta-feira-exemplo","I'd like two apples.","cc250944ff4089786d85c61de84631b59c857aaf3de10087f49d3ebb1a1131b9"],
  ["sanduba-abertura","We have a chicken sandwich or a tuna sandwich. What would you like?","c5033c443fd88fc4199ea6e0685636ce087ec356f0f4228a900343d6d22648e9"],
  ["sanduba-virada","The chicken sandwich comes with cheese. Is that all right?","dd92408f55fc9949233f2d760402ef732fb719c533df5cd5414d2c04dde7aa48"],
  ["sanduba-confirmacao","The kitchen can leave the cheese out. Can you check the order?","77ff4645c299b32d5a0743569c19545e33cf552159d28e72f819cdebd4951a6f"],
  ["sanduba-exemplo","I'd like a chicken sandwich.","7030ec95255ab48a07871848516ced8be3735a1a2986f22b1765a05201f24ca0"],
  ["cachecol-abertura","This blue scarf is fifteen pounds. Would you like the blue one?","cc7b25f1475f2c91a845d7a2b0b0e762e74a3071052968f783ffe00e74030280"],
  ["cachecol-virada","Sorry, that blue scarf is on hold. The green one is the same price. Would you take it?","24bc767f60b011e3696dc4a51c76c99ecdec354570c47796ebff2bd21c4ab8b6"],
  ["cachecol-confirmacao","Could you check the colour and price before I wrap it?","628ab77382337609654bfa5cddeb65a96761425b6c982a78aa0382e84ee22b59"],
  ["cachecol-exemplo","I'll take the blue scarf.","0464d5e8918bb2928bb97bf377a622545355799719a3f7a8519fea148855fedd"],
  ["aeroporto-abertura","I have a window seat in the back. Would you like that seat?","d137aa672a259d190908b2b74a7d1792a0b3dc9027a0e99677b450c154197e4e"],
  ["aeroporto-virada","I can offer you an aisle seat, but only near the front. Would that work?","af5ec8938fe72aa6ccc8e3e676b7fde60793651c1d8d159f0a5e303569f445bf"],
  ["aeroporto-confirmacao","I'll put it on your boarding pass. What seat are you taking?","7e50f986356fd99085a18a54a1f8aded701ead861853a662fe7de512c1df3d03"],
  ["aeroporto-exemplo","Could I have an aisle seat?","28c9f423de8577060e35c1978462cf067e901e12ae36520b20b1a0fd433295ff"],
  ["trem-oxford-abertura","The next train to Oxford leaves at nine. How can I help?","cd1c47e681af077417329673907a92217ff70a1eaf638eca5c2fa877e1013a19"],
  ["trem-oxford-virada","The train has moved to platform four. Did you catch the new platform?","ce25c130462f5bcb154367424e98a9788794542bfdb8cb59ab9f88061126a6ee"],
  ["trem-oxford-confirmacao","The signs still show the old platform. Which train are you taking and where will you go to catch it?","2f3550cccf071a607706c421fb91b0af047dd25bd8a61dc1bbc2f5535ebf0585"],
  ["trem-oxford-exemplo","I'd like a ticket to Oxford.","38eb971adf8e12be9eb80eafe99592caacf8e15553e4295bae76cf38813377f7"],
  ["onibus-centro-abertura","The number six usually goes to the city centre. Where are you going?","45cd64f9b5218ed2077dd05c980e96dc2be95dc6838b91cc4ce359614d633161"],
  ["onibus-centro-virada","The number six isn't going there today. You'll need the number eight.","a99ca3fa42cfd7b7c8775eef2c17bfd38a45d1cc0e4b1e19b4bd6f0bad6e5c4c"],
  ["onibus-centro-confirmacao","It stops across the road. Which bus are you taking and where are you going?","432ad970e6ca0909f144c8a0b59deff32a82eab052da4c9ddf851e203625234d"],
  ["onibus-centro-exemplo","I'm going to the city centre.","7d4b71b2c68ea29390ea3099a4206d30819b85a6519a9f51cf5a21d15942e20f"],
  ["metro-a-pe-abertura","This station is closed today. Do you need another underground station?","54732c63a7279a6957df2d21f42de4bf103b03b23ea110439508fa81ef2a1e72"],
  ["metro-a-pe-virada","The nearest one is on King Street. Walk straight ahead and turn left there.","43469c16975f5a4d5570d6baea6ef65d4351c4e1f95c48b7a6282b170b013998"],
  ["metro-a-pe-confirmacao","Before you go, which way will you turn at King Street?","ca7354fc5b23ebc0e2007749157b56ebed6db779056b72bf906921da6c603214"],
  ["metro-a-pe-exemplo","Where is the nearest underground station?","9ee2e0a773b88a5f19973c80451738c11c7d1681577b3e62a715bce62b580357"],
  ["hotel-abertura","Welcome. Check-in normally starts at two. Do you have a reservation?","fd8449251ce81f594bbe12714e255e0a0c004c6fc5c6bfd797b5c64cee187f63"],
  ["hotel-virada","I found your reservation. The room will be ready at three. Can you collect the key then?","7b1e48b343f98806415e3447c69189dd971fbef2ee6f81292e34de2a97b0abe3"],
  ["hotel-confirmacao","You can leave your bag here. Tell me when you'll come back and what you'll collect.","2f82b8ec8099295b96456f6d986b65d30777e30eeb1a64851e3bb0d42f122ae5"],
  ["hotel-exemplo","I have a reservation under Ana Lima.","645c7d0dff55e04120d870d36a73564f2eb365cd9979b6c1e095ee2756585607"],
  ["mesa-restaurante-abertura","Good evening. We have a few reservations at seven. How many people are in your party?","f2b0a993515610af260505bc7abf13621cfd1c1fa199b9dd4da926ccd2d896d9"],
  ["mesa-restaurante-virada","Your table outside is wet. I have a table inside at the same time. Is that all right?","849e460bf7c6c6588f63b31104406b6b9a4130d77b844cddf893fb091520a79b"],
  ["mesa-restaurante-confirmacao","Could you check the number of people and whether the table is inside or outside?","93ede19b58bc62710df3a67c3eb91be89911b312c91858f147805023c2572d59"],
  ["mesa-restaurante-exemplo","I have a reservation for two.","91dd8df5c3f4f4f24ea17ad3210dcc4b9823e733a20281a4ccfa1f1ce2983092"],
  ["passeio-barco-abertura","The river tour starts at ten. Are you booked for that tour?","575a1ac27ff025fef45e8be8b992ce51878f78b47401af408143bc33c15cd31f"],
  ["passeio-barco-virada","Pier two is closed. We're leaving from pier three instead.","7f99431f97edc9a5f9fff3df1a6e7304126934ae089e85e46d1413f030482aec"],
  ["passeio-barco-confirmacao","The time hasn't changed. Could you check the departure time and the pier?","a9a21eaf23d2423de0dd346c82263c7313dcd26781e26b6cbc07afc65870787e"],
  ["passeio-barco-exemplo","I'm booked on the ten o'clock tour.","1adf282256ca8570464c76bc1ec9a15e54e552c06649435c488a0c8f9df0a4c0"],
  ["biblioteca-abertura","You're at the returns desk. What name is the book on hold under?","2a7d1965511e9e833b4b985aa86a25921b4b20624b7645da8ef90b07621419da"],
  ["biblioteca-virada","I found it. It's at the information desk upstairs. Can you collect it there?","4b3807c4fc0b68d464bfe60f2bb57051fdbad2762351ec4b289ca7f1fedb5f94"],
  ["biblioteca-confirmacao","Where are you going to collect the book?","befcf4ac5fbbc4dc73347b22d8f1c69f93acfae1f1496ed03e1b69bb7fcb22fb"],
  ["biblioteca-exemplo","It's on hold under Ana Lima.","16cc47e6efde4b99bab68736e6da140421b2a2d6318cf6ac5ee8f0d52c54297c"],
  ["troca-blusa-abertura","Exchanges are at this till. What is the problem with the blouse?","998e081748045991321e85b057ee8914b4bd6c1c3e031c9636c37be0daf422e2"],
  ["troca-blusa-virada","We're out of large, but I have a medium. Shall we exchange it for a medium?","505593e37a93e5ef57a018c2ab82cbacbac2e6e9d9ee23b59203013432d86d9d"],
  ["troca-blusa-confirmacao","Let me check the exchange. Which size are you taking?","690bc56c1ef77be5f2dd47faff207d51bbd8e14c887f22c2e1c91935752d03c7"],
  ["troca-blusa-exemplo","The blouse is too small.","2141bf726d670d5a5439621e7ac6340bf2e262744acf18678795d7313773ca35"],
  ["bagagem-atrasada-abertura","We had two late flights today. Are you missing a bag?","89dbedf8934f9bf94bd34da89d9ba877c34fb616abfe2db4fcd9281d637f8992"],
  ["bagagem-atrasada-virada","Your bag is still in London. We can deliver it to your hotel tomorrow. Is that okay?","f7466715e37d01c115eac2f1a72d96a8290fd5c986c057ef9ea2e6a2106d2ad0"],
  ["bagagem-atrasada-confirmacao","Tell me where and when you want the bag delivered.","7ae3ee090b6bff206c0c0c38cdeb4e293279d8cf12115d5cef5b4180e69d9b6c"],
  ["bagagem-atrasada-exemplo","My bag didn't arrive.","2c790add1b311b6358c84a160952afb1c649e2b44d46d8341ed95dbfdbf0bc20"],
  ["chave-quarto-abertura","Reception is open all night. What can I help you with?","d47b2768b537494ae140348c0869379f4cc8904e8372529ad57b671d9a85c8e3"],
  ["chave-quarto-virada","The key reader may be broken. I can send someone up, but could you wait here at reception?","69edb7794abcc8853ca7003d310d8c42538ccc747f41f79d016f6948b22d4802"],
  ["chave-quarto-confirmacao","I'll send a member of staff upstairs. Where will you wait?","b88277e8109e52f1250c628f66e388da7611b21b7e260e4e491dcb9686340f0e"],
  ["chave-quarto-exemplo","My room key doesn't work.","b739e85b8fae71146ac90ed4f368a506072f63194cfcdd178f9c9bbf80bd00fa"],
  ["cobranca-cafe-abertura","I can check card payments from this morning. What seems to be the problem?","dc7b660613627cf66ab70b4755a8982b9ad885352a11d7fa2ef973d85460c872"],
  ["cobranca-cafe-virada","I can see two charges for the coffee. Shall I refund one to your card?","3966d0ffc72aa137a41ab5877235031fb89de284b395550ef6be788eb4a11071"],
  ["cobranca-cafe-confirmacao","Could you confirm how many charges I should refund and how?","0f4ae94ea3c8c1f78cf8898f96de2bb51f163fabc3b5efc46b50f117552299e7"],
  ["cobranca-cafe-exemplo","I was charged twice for the coffee.","0b8b6bf26fd33c04d653d24b72fa2f0b956d44ffb328878bbf7880bbb372a2d4"],
  ["cinema-abertura","Wow! I didn’t see that coming! Did you guess the ending?","af6f5c561ed5303656ec1c0fb264f79b96be3577375107bbf9f33959a0238fed"],
  ["cinema-virada","I wanted to talk about the ending, but someone here hasn’t seen it. What did you like about the film?","fadbbf3e043ed3d1376ce0165f4d18163f83ac99762415a203bbc674ae2bb8e1"],
  ["cinema-confirmacao","I liked the music too. Would you watch the film again for the music?","a1856c938e25bcf02a515c1e196bfb2396b0244481612343e82a95fb8f3821a9"],
  ["cinema-exemplo","I didn't expect that ending.","f7117280497355e0ab1ddc822f40ee700592d75ec3e65b7aa8f36f5218c261f7"],
  ["livro-clube-abertura","I read a lot of detective novels. What do you like to read?","ef6eed7c243b16322428fd3bfd8df97ec97131d640346e855e71984b8a6b03aa"],
  ["livro-clube-virada","I've run out of detective novels to lend. Would you try a travel book?","39d9cf18cb323cedcdfe06a319f743424c71b3b31d47295d31b87dfd3b25e595"],
  ["livro-clube-confirmacao","I've got a travel book you can borrow. What kind of book will you try, and why?","6b72861089e8ac2fa0310167d510053da9a0d0995560f5262daf94bda651e17c"],
  ["livro-clube-exemplo","I like detective novels too.","978d8b62db46f7eb09001c47117525167a4b9362f8229eb5ab3a7287293968ab"],
  ["viagem-de-trem-abertura","I usually fly. Have you ever travelled by train before?","6a5829ed6338fffd7aca136e69cb47bc9f0cc40ba4a9288a1c9677b066d4515f"],
  ["viagem-de-trem-virada","Look at the fog. We can hardly see outside today. What did you enjoy on your last trip?","d7ab69b6c818a9a69aa14e79629caa87c43d93a5f8cbb988540344d554f29a24"],
  ["viagem-de-trem-confirmacao","Would you take the train again for the view?","1104736061f48be7c14ee8ff86cf60a0b27058a6ce216fb030353b472e485f0b"],
  ["viagem-de-trem-exemplo","I've travelled by train before.","0a222b3d92f71319b6cf682f4e2f8b9b2c1c029401881cc559227319d0d09808"],
  ["cozinhar-juntas-abertura","I love making soup. What do you enjoy cooking?","f1c7a104b66eba69b14bfc0639ab4413028337955c0fc973d83533029bb1721d"],
  ["cozinhar-juntas-virada","I was going to make tomato soup, but I've run out of tomatoes. How about carrot soup?","ab89b1e16c71d4d5ab1ccfcb0823081933ebd8477dfb79c55a58167001e4d4da"],
  ["cozinhar-juntas-confirmacao","I have all we need for the carrot soup. What are we making and why did we change our plan?","72bcd9220fd1534d2505e6cab89bb5779c32932a59249c7fe4cfe7a0134fe7f6"],
  ["cozinhar-juntas-exemplo","I like making soup.","556408f29520291ded396a716c8b38ecd19e1785766073cfca359d5d6a863192"]
];

test('96 áudios aprovados correspondem ao texto e à etapa das 24 cenas', async () => {
  const pasta = new URL('../public/audio/cenas/', import.meta.url);
  const etapas = ['abertura', 'virada', 'confirmacao', 'exemplo'];
  const esperado = new Map(conferidos.map(([id, texto, sha256]) => [id, { texto, sha256 }]));
  assert.equal(cenas.length, 24);
  assert.equal(conferidos.length, 96);
  assert.equal(esperado.size, 96);
  assert.deepEqual((await readdir(pasta)).sort(), [...esperado.keys()].map(id => id + '.mp3').sort());
  for (const cena of cenas) {
    for (const etapa of etapas) {
      const id = cena.id + '-' + etapa;
      const arquivo = await readFile(new URL(id + '.mp3', pasta));
      assert.deepEqual({
        texto: cena[etapa].en,
        sha256: createHash('sha256').update(arquivo).digest('hex')
      }, esperado.get(id), id);
    }
  }
});

test('os 27 áudios legados continuam disponíveis', async () => {
  const pasta = new URL('../public/audio/', import.meta.url);
  for (let i = 0; i < 27; i++) assert.ok((await readFile(new URL(i + '.mp3', pasta))).length > 0);
});
