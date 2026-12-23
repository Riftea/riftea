# Prompts para crear juegos y contenido para Riftea

Guía oficial de Riftea para creadores · actualizada el 21/12/2026 · Texto plano para personas y agentes de IA: https://www.riftea.com/guias/prompts-creadores.md

## Cómo usar estos prompts

Copiá el prompt que corresponda, completá lo que está entre \[corchetes\] y pegalo en la IA que uses (ChatGPT, Claude, Gemini). Cada contenido necesita tres cosas para publicarse en Riftea: el archivo, la portada y la descripción.

1. Generá el juego o el contenido con el prompt de la sección 4 o 5.
2. Pedí la portada con el prompt de la sección 2. Respetá la medida exacta.
3. Pedí título y descripción con el prompt de la sección 3.
4. Repasá el checklist del final antes de publicar.

La portada es lo que se ve cuando alguien comparte el link en WhatsApp, Instagram o Facebook. Es lo que vende: vale la pena dedicarle tiempo.

## Portada: medida exacta

La portada va **vertical, 1200 × 1800 píxeles** (proporción 2:3), en JPG, PNG o WebP, de menos de 10 MB. Riftea la recorta a 2:3 al publicar: si la imagen ya viene en esa medida, no se pierde nada ni aparecen bordes.

| Dato | Valor |
| --- | --- |
| Tamaño ideal | 1200 × 1800 px |
| Proporción | 2:3 vertical (el alto es 1,5 veces el ancho) |
| Zona segura para textos | Dejar libres 100 px a los costados y 150 px arriba y abajo |
| Formato | JPG, PNG o WebP, menos de 10 MB |

### Cómo pedirla en cada IA

- **ChatGPT:** pedí “formato vertical 1024 × 1536”. Es exactamente 2:3 y sirve igual.
- **Midjourney:** agregá `--ar 2:3` al final del prompt.
- **Gemini u otras:** elegí 2:3 si aparece. Si solo ofrece 3:4, usala y acomodala con el recorte de Riftea (se pierde un poco de los costados).

### Por qué salen bordes blancos

Pasa por dos motivos: la IA dibuja un “póster sobre una mesa” o un mockup con margen, o la imagen sale cuadrada y después se rellena. El prompt de abajo prohibe las dos cosas.

### Prompt para la portada

```
Creá la portada de [tipo: un juego / un ebook / un libro infantil / un curso] llamado "[TÍTULO]".
Tema: [de qué trata en una línea]. Público: [chicos de 6 a 10 / adultos / estudiantes].
Estilo: [ej. arcade colorido, ilustración infantil, minimalista moderno].

MEDIDA OBLIGATORIA: imagen vertical 2:3, 1200 x 1800 px (o 1024 x 1536).
La ilustración tiene que ocupar TODA la imagen, de borde a borde (full bleed).
PROHIBIDO: bordes, marcos, márgenes blancos, fondo blanco alrededor, sombra de póster,
mockup, libro en 3D, foto de una portada apoyada en una mesa, bandas negras.

El título "[TÍTULO]" grande, legible en un celular, dentro de la zona central
(dejando libre más o menos un 8% a los costados y un 8% arriba y abajo).
Sin texto chico, sin precio, sin logos de otras marcas, sin personajes de películas o juegos conocidos.
Colores fuertes y contraste alto: tiene que llamar la atención en una miniatura chica.
```

Si igual aparece un borde, pedí: “Rehacela sin ningún borde ni margen: la imagen tiene que llegar hasta los cuatro bordes.”

## Título y descripción

Los primeros 120 caracteres de la descripción son los que aparecen debajo de la foto cuando se comparte el link. Ahí va el gancho, no la explicación.

| Campo | Regla |
| --- | --- |
| Título | Hasta 40 caracteres, sin emojis, que se entienda qué es |
| Primera frase | Hasta 120 caracteres: qué gana el que lo compra o por qué engancha |
| Descripción completa | Entre 300 y 600 caracteres, en 2 o 3 párrafos cortos |
| No poner | Precio, tickets o sorteos (el regalo es sorpresa), promesas falsas, la palabra “rifa” |

### Prompt para título y descripción

```
Escribí el título y la descripción para vender en una tienda online argentina
[tipo: un juego para el celular / un ebook / un libro infantil / un curso] sobre [tema].
Público: [para quién es].

Reglas:
- Español de Argentina (vos), tono cercano, sin exagerar.
- Título: máximo 40 caracteres, sin emojis.
- Primera frase: máximo 120 caracteres, que enganche y diga qué gana el que lo compra.
- Descripción total: entre 300 y 600 caracteres, 2 o 3 párrafos cortos.
- Incluí qué trae (cantidad de niveles, páginas, lecciones o imágenes) y para qué sirve.
- No menciones precio, tickets, sorteos ni la palabra "rifa".
- Dame 3 opciones de título y 1 descripción.
```

## Prompt para generar un juego

El juego tiene que ser **un solo archivo .html**. Riftea lo abre en un recuadro protegido: no puede usar internet, ni guardar en el navegador, ni abrir ventanas. Para guardar el progreso le avisa a Riftea con un mensaje, y Riftea se lo devuelve la próxima vez que se abre. El prompt ya trae todas esas reglas: no las borres.

```
Hacé un juego para celular en UN SOLO archivo HTML (HTML + CSS + JavaScript, todo adentro).

IDEA DEL JUEGO
- Nombre: [NOMBRE]
- De qué se trata: [mecánica en 2 o 3 líneas, ej. "esquivar autos en una ruta y juntar monedas"]
- Público: [chicos / todo público / adultos]
- Estilo visual: [ej. pixel art, colores neón, dibujo infantil]
- Textos en español de Argentina (vos).

PARA QUE ENGANCHE
- Partidas cortas (30 segundos a 3 minutos) y reinicio inmediato con un toque.
- Niveles con dificultad que sube de a poco, de 1 a 3 estrellas por nivel y récord.
- Recompensas seguidas: efectos al ganar, combos, desbloqueos.
- Que se entienda cómo jugar en 5 segundos, sin leer instrucciones largas.

REGLAS TÉCNICAS OBLIGATORIAS (el juego corre dentro de un iframe con sandbox="allow-scripts")
1. Todo dentro del archivo: nada de CDN, librerías externas, fuentes de Google ni imágenes de internet.
   Los gráficos se dibujan con canvas o SVG, o van en base64. El archivo tiene que pesar menos de 5 MB.
2. NO usar localStorage, sessionStorage, cookies ni IndexedDB (fallan en el sandbox).
3. NO usar alert, confirm, prompt, window.open, formularios ni links que cambien de página.
4. Pensado para celular en vertical: ocupa toda la pantalla (100dvh), controles táctiles grandes,
   sin scroll ni zoom (touch-action: none; -webkit-tap-highlight-color: transparent).
   También se tiene que poder jugar en la compu con teclado o mouse.
5. Sonido: que arranque recién después del primer toque, con un botón para silenciar.
6. GUARDAR PROGRESO: cada vez que cambie algo importante (pasar de nivel, nuevo récord), ejecutar
   parent.postMessage({ game: "[nombre-corto]", nivel: 3, estrellas: 12, record: 4500 }, "*");
   Solo números (nada de texto ni listas), máximo 20 datos, nombres con letras, números y _.
7. RECUPERAR PROGRESO: definir una función restore(data) que cargue esos mismos datos, y escribir
   exactamente el comentario /*RESTORE*/ dentro del <script>, DESPUÉS de definir restore() y ANTES
   de arrancar el juego. Riftea reemplaza ese comentario por la llamada con lo guardado.
8. (Solo si el juego usa el movimiento del celular) escuchar los datos que manda Riftea:
   window.addEventListener("message", e => {
     const d = e.data;
     if (d && d.riftea === "orientation") { /* d.alpha, d.beta, d.gamma */ }
     if (d && d.riftea === "motion") { /* d.x, d.y, d.z */ }
   });
   Y tener siempre un control táctil alternativo.
9. SOBRES DE FIGURITAS: cada vez que la persona gane (pase un nivel o termine bien una partida), ejecutar
   parent.postMessage({ riftea: "reward" }, "*");
   Riftea decide si le da un sobre (como mucho 1 por juego por día) y contesta con un mensaje
   { riftea: "rewardr", granted: true | false }. Si granted es true, mostrá "🎁 ¡Ganaste un sobre!".
10. Nada de personajes, marcas ni música de otros juegos o películas.

Entregame el archivo completo en un solo bloque de código, listo para guardar como [nombre].html.
```

Para probarlo antes de publicar: guardá el archivo y abrilo en el navegador del celular. Si funciona ahí, funciona en Riftea (el guardado solo anda dentro de Riftea).

## Prompt para generar contenido

Sirve para ebooks, cursos en PDF, libros para chicos, plantillas y fondos de pantalla. Los libros y cursos se suben en **PDF con páginas verticales** (tamaño A4): así se leen bien en el visor de Riftea, y en los libros para chicos se puede dibujar arriba de cada página.

```
Ayudame a crear [tipo: un ebook / un curso en PDF / un libro de actividades para chicos /
un pack de plantillas / un pack de fondos de pantalla] para vender en una tienda online argentina.

TEMA: [de qué trata]
PÚBLICO: [para quién es, edad o nivel]
RESULTADO: [qué va a saber o lograr el que lo compra]
EXTENSIÓN: [ej. 30 páginas / 8 lecciones / 20 actividades / 15 fondos]

CÓMO TIENE QUE SER
- Español de Argentina (vos), claro y práctico, frases cortas.
- Primero pasame el índice con lo que va en cada parte. Cuando lo apruebe, escribí parte por parte.
- Cada capítulo o lección con: explicación corta, un ejemplo real, y un ejercicio o actividad.
- Contenido original: nada copiado de libros, sitios ni personajes conocidos.
- Al final, un resumen de una página con lo más importante.

PARA LIBROS DE CHICOS (si corresponde)
- Una actividad por página, con espacio en blanco para dibujar, unir o pintar.
- Letra grande, consignas de una sola línea.

PARA FONDOS DE PANTALLA (si corresponde)
- Celular: 1080 x 2400 px vertical. Compu: 1920 x 1080 px horizontal.
- Sin textos importantes cerca de los bordes (ahí van el reloj y los íconos).
```

Para armar el PDF: pegá el texto en Google Docs o Canva, elegí tamaño A4 vertical y descargalo como PDF.

## Checklist antes de publicar

- [ ] La portada mide 1200 × 1800 px (o 1024 × 1536) y no tiene bordes blancos.
- [ ] El título se lee en la portada achicada al tamaño de una miniatura.
- [ ] El título tiene menos de 40 caracteres.
- [ ] La primera frase de la descripción engancha por sí sola.
- [ ] La descripción no menciona precio, tickets ni sorteos.
- [ ] El juego abre en el navegador del celular sin internet y se juega con el dedo.
- [ ] El PDF tiene páginas verticales y se lee bien en el celular.
- [ ] Nada copiado: ni personajes, ni marcas, ni textos de otros.
