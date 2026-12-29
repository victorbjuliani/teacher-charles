# A identidade do Charles

A imagem aprovada serviu de referência para manter os óculos redondos, o cabelo branco, o blazer verde e as proporções de boneco nas três cenas. As ilustrações usam o gerador de imagens no modo de edição com referência. Os textos e controles pertencem ao HTML. A ilustração de objetos usa fundo transparente.

Os pedidos originais de geração estão em inglês.

## Retrato aprovado

`public/img/charles.webp`

```text
Use case: stylized concept. Redesign the entire reference illustration as a 3D app mascot portrait in a cozy miniature café. It's a strong style change. Keep a wide horizontal image, 2 to 1 ratio. Charles is now a charming highly simplified 3D cartoon toy mascot, visibly NOT a real person or a painted human. Think icon-level designer vinyl character, stylized stop-motion clay collectible. He is the plump friendly English teacher with a comically oversize perfectly rounded head, tiny torso and tiny round mitten hands resting on a coffee table, puffy sculpted silver hair swept to one side in 4 big soft tufts, bold expressive grey brows, chunky round dark espresso glasses around TWO SMALL SHINY OVAL DOT EYES, minimal curved happy smile, one tiny warm round button nose, little half-round ears, blush circles and a SHORT WHITE BEARD AND MOUSTACHE shaped as a single soft block with scallops. No anatomical detail, no hair strands, no real eyes or skin. Adorable, iconic and instantly readable at tiny app sizes, also mature, witty and approachable, looking directly at viewer. Simplified dark peacock teal blazer, ochre jumper, tiny white collar and rust pocket square. Silky matte clay with tactility, soft bounce lighting and soft subsurface glow. Entire head and hair within frame, nicely centered in frame, visually dominant. A tiny white cup on a table. Render the whole background in the SAME 3D rounded toy diorama style, softly out of focus behind Charles, cinema marquee lights on the left, teal sky, red London double decker and terracotta cafe awning on the right, soft afternoon sun. Polished high-end 3D render with dimensional forms and appealing color separation. No words, no typography, no letters, no watermark, no UI, no border, edge to edge. No realistic wrinkles, no realistic proportions, no portrait realism, no painterly details.
```

## Cinema

`public/img/cinema.webp`

```text
Use case: identity preserve and recompose. This is a background plate for a polished full-width interactive illustrated conversation. Create an ultra-wide landscape cinematic 3D scene, ratio 2.65:1 or wider if possible. Retain the EXACT same adorable Professor Charles design, same proportions (huge head, small torso), glasses, smile, hair, rust pocket square, ochre and dark teal outfit, and the warm miniature clay world from the reference. ESSENTIAL NEW LAYOUT: move Charles over to the RIGHT of the panorama. The CENTER of his face must be at 72% of the image width. He should be seated facing us, about 8% space above his hair, head about 62 percent of image height, looking into camera. A playful light tilt of his head and one little mitten hand casually raised in greeting. Keep his white flat white coffee cup, extra little croissant on a plate on his wooden café table. The entire wooden table extends across the bottom edge of the picture in perspective, with a little folded rust gingham napkin under a saucer. Background is rich and gorgeous. Beautiful sunny London street in miniature, cinematic, warmly backlit. In the distance near the extreme RIGHT behind him a red double-decker bus by the clock tower of Big Ben, some trees, vivid red-orange and ivory striped cafe awning on the upper RIGHT edge and large flowers on the far RIGHT. On the LEFT is the softly defocused art deco cinema entrance with red velvet, glimmering golden marquee bulbs, subtle abstract poster, one or two strolling pedestrians, tree. In the center, sky, sunlit colorful townhouses of London receding into perspective. The whole LEFT 50 percent of the image is just this beautiful low-contrast, softly-blurred background scenery. Do not put anything important on the left as my own speech bubble will later cover part of it. Render FULL BLEED scene only. Do NOT draw a speech bubble or a text area. Completely filled edge-to-edge with beautiful real dimensional scenery, no white areas, natural light, broad lens. Entire backdrop is physical 3D toy diorama, soft late afternoon sun, soft focus with warm luminous bokeh, sense of place. It is critical that the professor sits OFF CENTER on the RIGHT third. No text, no lettering, no readable signs, no logo, no UI elements, no watermarks.
```

## Café e aeroporto

`public/img/cafe-e-aeroporto.webp`

```text
Use case: identity preserve. Reference is an ultrawide 3D scene of Charles. I need a matching pair of new backgrounds for the series. Produce a single 4:3 image that is a sprite sheet of EXACTLY TWO equally tall landscape panoramas stacked vertically, broad aspect 2.65:1 for EACH scene with a straight cut between scenes at EXACTLY 50% height. NO separators, no padding, no margins, no words. 
BOTH scenes must match the reference's incredible polish and its composition very closely: the EXACT same stylized toy professor, sitting in the RIGHT half at x=69% of total width, his head fills 62% of the height of each panorama and his face is at 40% of each scene's height. His wavy silver hair with the same shape, thick circular glasses, round dark oval eyes, cream scalloped beard, dark peacock blazer and ochre vest and proportions are unchanged. Keep his entire head within his half. He looks at us. The LEFT 50% of each panorama is just soft-focus environment, and must be visually filled with beautiful scenery as in the sample. No other foreground characters.
TOP half only, new background A: a cheerful London coffee shop interior in early morning, with warm sunlight streaming through tall windows on the right, golden pendant lights, teal counter and copper espresso machine on the LEFT, pastries, softly blurred chairs and plants and books. Charles is happy holding a large turquoise coffee mug with both hands just under his chin, at the table, on the right, smiling with his head straight. Rich tactile 3D diorama and gorgeous creamy bokeh with peachy lighting. 
BOTTOM half only, new background B: modern sunlit airport lounge with huge wall of glass, blue cushions, out on apron a miniature white plane with red tail fin visible to LEFT and sky with lovely puffy white clouds. Charles is about to fly and is holding 2 little cream-colored boarding passes with colored stripes, with a little bright vintage tan suitcase by his side at FAR RIGHT, tiny navy blue neck scarf and his usual suit, same position and size. Sky blue and sunny. 
Full bleed edge to edge 3D illustration. Exactly two individual rectangular scenes edge to edge at y=0.50 meeting precisely. NO LETTERING, no text, no overlays, no interface.
```

## Cenas para celular

Até 480 px, o café, o aeroporto e o cinema usam arquivos próprios, gerados dos originais acima com ffmpeg, libwebp em qualidade 68 e nível de compressão 6. A qualidade fica abaixo dos 77 do retrato para a primeira visita não demorar mais com a cena do café. O café e o aeroporto são as duas metades da folha, recortadas sem reamostrar. A passagem por 4:4:4 e `exact=1` mantêm os 543 px de altura, que o recorte em 4:2:0 arredondaria para 542. O cinema é reduzido com Lanczos na mesma proporção. Os originais continuam iguais.

```sh
cd public/img
ffmpeg -i cafe-e-aeroporto.webp -vf format=yuv444p,crop=1448:543:0:0:exact=1,format=yuv420p -c:v libwebp -quality 68 -compression_level 6 cafe-celular.webp
ffmpeg -i cafe-e-aeroporto.webp -vf format=yuv444p,crop=1448:543:0:543:exact=1,format=yuv420p -c:v libwebp -quality 68 -compression_level 6 aeroporto-celular.webp
ffmpeg -i cinema.webp -vf scale=1601:604:flags=lanczos -c:v libwebp -quality 68 -compression_level 6 cinema-celular.webp
```

`public/img/charles-celular.webp` é o retrato reduzido para 1040 × 520, em qualidade 77 e nível de compressão 6.

## Objetos do plano e caderno

`public/img/objetos.webp`

```text
Use case: 3D icon set for the same adult language experience. Use the reference for the adorable 3D material and lighting style ONLY. Deliver ONE 2x2 sprite sheet made of 4 freestanding miniature object arrangements on a genuinely TRANSPARENT background. Square 1:1 canvas. At center of EACH quadrant, a different mini clay sculpted 3D object group. Each group fits fully inside its invisible square cell with air around it and equal visual scale, NO overlapping between quadrants. No outlines. No people. No words or lettering on anything at all. Soft angled key light from top left, very subtle ambient occlusion, deep vibrant colors and realistic material, tactile miniature 3D render. Curated grown-up British language club stationery.
TOP LEFT: film. A red and creamy ivory striped popcorn box full of plump golden popcorn, one charming miniature black-and-white cinema clapperboard tilted against it, two loose pieces of popcorn. 
TOP RIGHT: daily life. A glossy rich turquoise ceramic cup brimming with leaf latte art on a matching saucer with a little buttery golden croissant leaning against it. 
BOTTOM LEFT: travel. A small leather cognac brown suitcase with brass clasps and travel stickers, a beautiful miniature ivory airplane with navy & red accents taking flight above it, angled up. 
BOTTOM RIGHT: phrases. A fine dark pine-green closed cloth-bound personal pocket notebook with an orange bookmark ribbon, a pair of round tortoiseshell reading glasses resting on the cover and a little gold pen. 
The four miniature arrangements have clearly separate silhouettes. Each lives exactly in its quadrant with all props fully inside, no other elements. Transparent empty area around each object. No frame or divider, zero text.
```

## Vozes das situações

Os 144 MP3 em `public/audio/cenas/` usam a síntese local do modelo [Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), com `kokoro-onnx` 0.7.0 e as vozes britânicas `bm_george` e `bf_emma`.

Cada situação tem três falas do interlocutor e três exemplos de resposta. Os exemplos da mudança e da confirmação usam os sufixos `-exemplo-virada` e `-exemplo-confirmacao`. O texto em inglês e o SHA-256 de cada MP3 estão em `test/voz-acervo.test.mjs`, junto das traduções dos 48 novos exemplos. A opção devagar toca a mesma gravação a 0,78×.
