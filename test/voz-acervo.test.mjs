import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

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

// Identificador, inglês, tradução conferida e SHA-256 do MP3.
const modelosConferidos = [
  ["cafe-exemplo-virada", "Eleven works for me.", "Às onze dá para mim.", "1f22ed27105aeedd5523dc7a721850acd8297762faa1eef4f16cc8e414e3fabd"],
  ["cafe-exemplo-confirmacao", "See you Friday at eleven.", "Até sexta às onze.", "101fdc8ecbba3385852bd9a471ee9ba866ea39ddf3df17edb98dd0c08697c24d"],
  ["caminhada-exemplo-virada", "Let's meet inside the station.", "Vamos nos encontrar dentro da estação.", "6bbb9cfb5c402ea0374b8f9c3b2f6774409472c2b51a276c5cfe8119163ff0b8"],
  ["caminhada-exemplo-confirmacao", "We'll meet inside the station on Saturday.", "Vamos nos encontrar dentro da estação no sábado.", "ebe8dc49e373ae51bb11f73f12a309543784fb54c8cf964c3ad30057b441d465"],
  ["visita-museu-exemplo-virada", "Half past twelve is fine.", "Meio-dia e meia está bom.", "0ac6de27c6f1371164fafcc65ebf71f8c0cadd50f7a68f39a2b99938bde6ed6c"],
  ["visita-museu-exemplo-confirmacao", "See you Sunday at twelve thirty.", "Até domingo ao meio-dia e meia.", "c75a82e1c7d8857b79fb626e5ba4c1fe700a4bed21b7132202698c3165f480b2"],
  ["video-chamada-exemplo-virada", "Seven in the evening works for me.", "Às sete da noite dá para mim.", "34132097a3c68cb05960697ddb0536a896022474115b2e7cb3fd1216108ab6b4"],
  ["video-chamada-exemplo-confirmacao", "Call me Tuesday at seven in the evening.", "Me ligue na terça às sete da noite.", "a364dbb7f141332535161e592226ae0d8b48624fd84f0a13108fb9c2cb8245ed"],
  ["cha-padaria-exemplo-virada", "A small cup is fine.", "Pode ser uma xícara pequena.", "aeda5ee8014ea11ae8b3d9648eeff00c85590378f260dc6c02a3e9811016c1b7"],
  ["cha-padaria-exemplo-confirmacao", "Three pounds for a small black tea.", "Três libras por um chá preto pequeno.", "3ded0211286ea08e391a9355a02f4c6157ce6fe86a504b0894ac9a17cbed22bd"],
  ["fruta-feira-exemplo-virada", "No, I asked for two apples.", "Não, eu pedi duas maçãs.", "52bc8bc096bed3d047f0cb4341b66bbb65a3904b23d53cf9f286a134962333fe"],
  ["fruta-feira-exemplo-confirmacao", "I'm paying for two apples.", "Vou pagar por duas maçãs.", "2751915bb835688305b0d483f7adf8507019b58989d392731d3a70b43f8a3d3c"],
  ["sanduba-exemplo-virada", "Could you leave the cheese out?", "Pode tirar o queijo?", "724228129bcff632135fe4206c07efd650b47ecfc522dce6bbd7e01296c795c2"],
  ["sanduba-exemplo-confirmacao", "A chicken sandwich without cheese, please.", "Um sanduíche de frango sem queijo, por favor.", "82e377c47a1eef805c1c262c98feda2a6c63451dbdf9e6fdc35b687100f49656"],
  ["cachecol-exemplo-virada", "The green one is fine.", "Pode ser o verde.", "af48114aad0c74a00ce14a824163fd073260f0db760b2b6ffc49b237aceb9a1b"],
  ["cachecol-exemplo-confirmacao", "Fifteen pounds for the green one.", "Quinze libras pelo verde.", "71195be248242835b3f06070618490254c75cfe128a7c3e542aa9c3ff1271751"],
  ["aeroporto-exemplo-virada", "Yes, that works for me.", "Sim, para mim está bom.", "f78a5935348cd538b2b822a69b11e62712f3b1955e79dc492f6c29ab261d0130"],
  ["aeroporto-exemplo-confirmacao", "An aisle seat near the front, please.", "Um assento no corredor, perto da frente, por favor.", "c921988d598414305220b196d8facaf42b13c87033e22e65fd44e023e7ad0132"],
  ["trem-oxford-exemplo-virada", "I heard platform four.", "Ouvi que é a plataforma quatro.", "a31aec2d6f61a77af64a7d8d49cfcbd0643a712e7acc623fae601feba6364922"],
  ["trem-oxford-exemplo-confirmacao", "Platform four for the train to Oxford.", "Plataforma quatro para o trem que vai para Oxford.", "5e6a4ba057f83f5bf6f470d5719dd455a0f46231a32e6583d223e7b9819ce890"],
  ["onibus-centro-exemplo-virada", "I'll catch the number eight.", "Vou pegar o oito.", "2a94090264c748af4c25aff4cf01d5319d2bf7dd886b4a604a95a42eecd6519b"],
  ["onibus-centro-exemplo-confirmacao", "I'll take bus number eight to the city centre.", "Vou pegar o ônibus número oito para o centro.", "b39517062c5f387b1948b26cbaa85771a2954fcc0bdd5ccc86088a3d17d99887"],
  ["metro-a-pe-exemplo-virada", "The station is on King Street.", "A estação fica na King Street.", "99ed23f591d034bf76e61dcc70297347a1597b3c9983b24e96a9b215c0f1eefd"],
  ["metro-a-pe-exemplo-confirmacao", "I'll turn left onto King Street.", "Vou virar à esquerda na King Street.", "3f1a761a1da5a80fa4e00dab045beae1c1fe28781e8093301984e7ce93db8c29"],
  ["hotel-exemplo-virada", "Three is fine, thank you.", "Às três está bom, obrigada.", "58757e329522af6b90a69612b9e51e703480567680742e1bc3b5c8e486f5f79a"],
  ["hotel-exemplo-confirmacao", "I'll pick up my key at three.", "Vou pegar minha chave às três.", "cfe17f92005ff70b93b2aa0bcce5bdcf3c85a77463c93fc93aa285c40931a682"],
  ["mesa-restaurante-exemplo-virada", "Inside is fine, thank you.", "Pode ser lá dentro, obrigada.", "d87465a086eb1638d6148473c265ac7bd2ad60ccba3e920be09c9443646d492b"],
  ["mesa-restaurante-exemplo-confirmacao", "A table inside for two people.", "Uma mesa para duas pessoas lá dentro.", "d2fa01ae710ffc255e78882d664190ad6800a18c4a0b2e59ce3e0f01d3896efd"],
  ["passeio-barco-exemplo-virada", "I'll go to pier three.", "Vou para o píer três.", "46bd98e13e697e93f9fcd3db5a7a0999b17ec3006e6143ce665504c05460541f"],
  ["passeio-barco-exemplo-confirmacao", "Ten o'clock from pier three.", "Às dez, no píer três.", "ae38cde940d0ec1748e843be9e533bcf8ab4392e271c68dfa7893aa0dc5618b9"],
  ["biblioteca-exemplo-virada", "I'll pick up the book upstairs.", "Vou buscar o livro no andar de cima.", "56bacb7e0426a2bd9f7fcf235013c8bf855d3aef299b3986e9052cf1b60a203e"],
  ["biblioteca-exemplo-confirmacao", "Upstairs at the information desk.", "No balcão de informações do andar de cima.", "e06233114805668072a48efb1fb37465e24a8a8103041ac327d2a4325093ca7a"],
  ["troca-blusa-exemplo-virada", "I'll take a medium, please.", "Vou levar uma de tamanho médio, por favor.", "5533158d2bcac0d95fac2ff0a121bf7d1e391c307d1101b512b47489839b1a24"],
  ["troca-blusa-exemplo-confirmacao", "I'll swap it for a medium.", "Vou trocar pelo tamanho médio.", "6bbabd16da1458afa468534ee0fbf8a3dc5948ebf63b5bd29adb07750208e0c6"],
  ["bagagem-atrasada-exemplo-virada", "Yes, that works for me.", "Sim, para mim está bom.", "f78a5935348cd538b2b822a69b11e62712f3b1955e79dc492f6c29ab261d0130"],
  ["bagagem-atrasada-exemplo-confirmacao", "Please deliver the bag to my hotel tomorrow.", "Por favor, entreguem a mala no meu hotel amanhã.", "faeabcc12609e72f9c9cc2bec913b6ff33b03a5f52175f813d7bf934b1ffc945"],
  ["chave-quarto-exemplo-virada", "I can wait here at reception.", "Posso esperar aqui na recepção.", "854fefd8d0b991921867c38260435686e7b03b2a6bd3dd87cb31dc44bc99fff9"],
  ["chave-quarto-exemplo-confirmacao", "I'll wait at reception.", "Vou esperar na recepção.", "41965f17223a6ad024ad2361edfc5de4e342f20a912c2ba14e15705193368933"],
  ["cobranca-cafe-exemplo-virada", "Could you refund one to my card?", "Pode estornar uma das cobranças no meu cartão?", "9b5c8627696c49de238fcef5e95b3845e659a1410fa66ce7ad413c753c96fa48"],
  ["cobranca-cafe-exemplo-confirmacao", "Please refund just one charge to my card.", "Só um estorno no meu cartão, por favor.", "1f4788d74fba0cf2585cd553a9e979ba6f8bacf3e06623afcd936e674ed90614"],
  ["cinema-exemplo-virada", "I liked the music.", "Gostei da música.", "8889b27c15cd1da022815d8f64ae78aab5de64109805e946d957d1c2e2ed76f8"],
  ["cinema-exemplo-confirmacao", "I'd watch it again because I loved the music.", "Eu assistiria de novo porque adorei a música.", "8135a5c27ca7f24397b126e71e7256fef4c0355481f2293056e981b41fc42bea"],
  ["livro-clube-exemplo-virada", "I would like to try a travel guide.", "Gostaria de experimentar um guia de viagem.", "393f2cc8a83188792a70da3f9cd9d397868b4c9e3ac4255c7381309348edb2ee"],
  ["livro-clube-exemplo-confirmacao", "I'll read a travel guide to discover new places.", "Vou ler um guia de viagem para conhecer lugares novos.", "36f1e714d690d5c793c41737dd97caaf60884fbf7345224b5250d1ef6146ceba"],
  ["viagem-de-trem-exemplo-virada", "The scenery was beautiful.", "A paisagem era linda.", "e3ef571abed00c2349b86afbd7aa292c1b41c5bc8c478d91f8690be788524a94"],
  ["viagem-de-trem-exemplo-confirmacao", "I'd take the train again because of the view.", "Eu viajaria de trem de novo pela vista.", "706721657665e027ea40d6dea42c5a2c69a9c723ac2b59bcf793e4c21e383db1"],
  ["cozinhar-juntas-exemplo-virada", "Let's make carrot soup.", "Vamos fazer sopa de cenoura.", "d9c4799a39d587e863727a0d57dfb134a5fa3bc22af3005a869762b15e89a3ab"],
  ["cozinhar-juntas-exemplo-confirmacao", "We're making carrot soup because we ran out of tomatoes.", "Vamos fazer sopa de cenoura porque os tomates acabaram.", "9ace5345d65a48121676011a22aaa3850987facd38a88a6a763824876532f5e9"],
];

const pastaDasCenas = new URL('../public/audio/cenas/', import.meta.url);
const etapasOriginais = ['abertura', 'virada', 'confirmacao', 'exemplo'];
const etapasDosModelos = ['virada', 'confirmacao'];
const nomesOriginais = conferidos.map(([nome]) => nome);
const nomesDosModelos = modelosConferidos.map(([nome]) => nome);
const idsDasCenas = new Set(nomesOriginais.map(nome => nome.slice(0, nome.lastIndexOf('-'))));

async function hashDoAudio(nome) {
  const arquivo = await readFile(new URL(nome + '.mp3', pastaDasCenas));
  return createHash('sha256').update(arquivo).digest('hex');
}

test('o acervo aprovado contém 96 gravações de 24 cenas, com quatro etapas por cena', async () => {
  assert.equal(conferidos.length, 96);
  assert.equal(idsDasCenas.size, 24);
  assert.deepEqual([...nomesOriginais].sort(),
    [...idsDasCenas].flatMap(id => etapasOriginais.map(etapa => id + '-' + etapa)).sort());

  for (const [nome, texto, sha256] of conferidos) {
    assert.ok(texto.trim(), nome);
    assert.equal(await hashDoAudio(nome), sha256, nome);
  }
});

test('a pasta contém exatamente os 144 áudios do inventário', async () => {
  assert.equal(modelosConferidos.length, 48);
  assert.deepEqual([...nomesDosModelos].sort(),
    [...idsDasCenas].flatMap(id => etapasDosModelos.map(etapa => id + '-exemplo-' + etapa)).sort());
  const nomes = [...nomesOriginais, ...nomesDosModelos];
  assert.deepEqual((await readdir(pastaDasCenas)).sort(), nomes.map(nome => nome + '.mp3').sort());

  for (const [nome, en, pt, sha256] of modelosConferidos) {
    assert.ok(en.trim(), nome);
    assert.ok(pt.trim(), nome);
    assert.equal(await hashDoAudio(nome), sha256, nome);
  }
});

test('os textos em inglês dos 96 áudios originais correspondem ao catálogo', async () => {
  const { cenas } = await import('../public/cenas.js');
  const esperado = new Map(conferidos.map(([id, texto]) => [id, texto]));
  assert.deepEqual(cenas.map(cena => cena.id).sort(), [...idsDasCenas].sort());
  for (const cena of cenas) {
    for (const etapa of etapasOriginais) {
      const id = cena.id + '-' + etapa;
      assert.equal(cena[etapa].en, esperado.get(id), id);
    }
  }
});

test('48 novos áudios correspondem ao exemplo bilíngue da etapa', async () => {
  const { cenas } = await import('../public/cenas.js');
  const { exemploDaEtapa } = await import('../public/exemplos.js');
  const esperado = new Map(modelosConferidos.map(([id, en, pt]) => [id, { en, pt }]));
  for (const cena of cenas) {
    for (const etapa of etapasDosModelos) {
      const id = `${cena.id}-exemplo-${etapa}`;
      const { frase, arquivo } = exemploDaEtapa(cena, etapa);
      assert.equal(arquivo, `/audio/cenas/${id}.mp3`);
      assert.deepEqual(frase, esperado.get(id), id);
    }
  }
});

test('os exemplos das 72 etapas satisfazem o avaliador da própria cena', async () => {
  const { cenas } = await import('../public/cenas.js');
  const { avaliar } = await import('../public/avaliar.js');
  const { exemploDaEtapa } = await import('../public/exemplos.js');
  for (const cena of cenas) {
    const abertura = exemploDaEtapa(cena, 'abertura');
    assert.equal(abertura.frase, cena.exemplo);
    assert.equal(abertura.arquivo, `/audio/cenas/${cena.id}-exemplo.mp3`);
    for (const etapa of ['abertura', 'virada', 'confirmacao']) {
      const { frase } = exemploDaEtapa(cena, etapa);
      assert.equal(avaliar(cena, etapa, frase.en).estado, 'avancar', `${cena.id}/${etapa}: ${frase.en}`);
    }
  }
});

test('cena com exemplo só na abertura mantém esse exemplo e seu áudio em todos os turnos', async () => {
  const { exemploDaEtapa } = await import('../public/exemplos.js');
  const cena = { id: 'terminal', exemplo: { en: 'An aisle seat, please.', pt: 'Um lugar no corredor, por favor.' } };
  for (const etapa of ['abertura', 'virada', 'confirmacao']) {
    assert.deepEqual(exemploDaEtapa(cena, etapa), {
      frase: cena.exemplo, arquivo: '/audio/cenas/terminal-exemplo.mp3'
    });
  }
});

test('os 27 áudios legados continuam disponíveis', async () => {
  const pasta = new URL('../public/audio/', import.meta.url);
  for (let i = 0; i < 27; i++) assert.ok((await readFile(new URL(i + '.mp3', pasta))).length > 0);
});
