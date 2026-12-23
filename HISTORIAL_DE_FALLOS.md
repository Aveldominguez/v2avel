# Historial de fallos de v2avel

Cada entrada de aquí costó una escala, una jornada o un susto de verdad, con
un avión en puerta. No es documentación: es **la lista de cosas que esta app
ya sabe que duelen**.

Para qué sirve:

- Antes de tocar una zona, mirar si ya hay una cicatriz ahí.
- Antes de "simplificar" una protección que parece rara: casi siempre está ahí
  por algo que aparece abajo.
- Si algún día se reescribe la app, **esto es lo que hay que cubrir desde el
  primer día**, porque si no se vuelve a aprender igual: en rampa.

---

## Las cinco reglas que resumen casi todo

1. **Un fallo temporal no puede tener consecuencias permanentes.** Ni guardado,
   ni pegajoso, ni que sobreviva a cerrar la app.
2. **Nunca se sube encima de lo que no se ha podido leer antes.** Si no se sabe
   qué hay en el servidor, no se escribe.
3. **Borrar una referencia no es borrar el fichero.** Un fichero de más cuesta
   kilobytes; una hoja de carga perdida no se recupera: el avión ya se fue.
4. **Toda llamada de red necesita un tope de espera.** Sin él, una sola
   petición atascada bloquea la cola, y con ella el trabajo.
5. **La confirmación de lo crítico no puede ser un aviso que se desvanece.**

---

## Pérdida de datos de escalas

### AZ058 — 5/11/2026 — la escala acabó sin una sola hora
El guardado automático subió una copia que no se había podido contrastar con
el servidor y la escribió encima de la buena.
**Protege ahora:** `src/utils/guardadoSeguro.ts` y la marca `sinConfirmar` del
formulario: mientras la escala no se haya leído del servidor, el autoguardado
no escribe.

### PC1099 — 14/11/2026 — un guardado vació la escala entera, dos veces
Con sólo las horas como testigo no se detectaba que el guardado vaciara el
personal, los recuentos y los adjuntos.
**Protege ahora:** `fotoEnServidor` guarda la escala COMPLETA como testigo, y
`tiposQueSeVacian()` para el guardado y pregunta si desaparecen datos.

### AD8001 — 16/11/2026 — dos hojas de carga rotas para siempre
Al quitar una foto, el fichero se borraba del servidor al instante y, acto
seguido, la protección de la base de datos devolvía la lista anterior. La
escala quedó apuntando a ficheros que ya no existían.
**Protege ahora:** quitar una foto **sólo borra la referencia**. El fichero se
queda huérfano y lo recoge la limpieza, que sólo borra lo que no menciona ni
la escala ni el histórico. Hay una prueba que falla si alguien vuelve a meter
un borrado de fichero en esas pantallas.

### W46831 — 11/11/2026 — cuatro escalas duplicadas
La cola de sincronización se procesaba en paralelo desde varios disparadores.
**Protege ahora:** cerrojo en `useOfflineSync`, con prueba propia.

### Una escala sin contrastar se quedó así horas — 11/11/2026
Con cobertura mala a ratos, una escala se abrió sin poder comprobarse y el
autoguardado quedó apagado todo el turno: el borrador del móvil acabó siendo
la única copia.
**Protege ahora:** se reintenta la comprobación cada poco y, en cuanto el
servidor contesta, se reanuda el guardado normal.

---

## Fotos y adjuntos

### Fotos de cero bytes en Android
La galería entrega un archivo vacío cuando la foto vive en Google Fotos y aún
no se ha descargado. Se subía una imagen rota que nadie podía abrir.
**Protege ahora:** se rechazan los archivos de 0 bytes con un aviso que explica
qué hacer.

### Una foto indescifrable bloqueaba a las demás
Las HEIC y los archivos a medias no disparan ni `onload` ni `onerror`: la
promesa se quedaba colgada para siempre y, como se procesan en fila, UNA sola
impedía que apareciera ninguna de las cinco.
**Protege ahora:** tope de 10 s para decodificar; pasado, se sube el original.

### El espacio de Supabase no bajaba
Dos causas encadenadas: las políticas RLS no dejaban al administrador
sobrescribir en `storage.objects` (la recompresión decía "0 adelgazadas"), y
sobrescribir con `upsert` dejaba versiones antiguas sin reclamar — 612 MB
fantasma que `storage.objects` no contaba.
**Resuelto por:** la mudanza entera a Cloudflare R2.

---

## Red, conectividad y el bloqueo del fútbol

### O2 y Movistar bloquean las IP de Cloudflare
Por las sentencias de LaLiga. Y **Supabase también vive detrás de Cloudflare**,
así que el bloqueo deja la app sin datos y sin fotos a la vez.
**Protege ahora:** una segunda puerta, un Caddy propio en eu3 (Netcup,
Núremberg) en el puerto 8443.

### La puerta alternativa como camino por defecto — 20-27/11/2026
**Error de diseño.** A quien tenía permiso se le mandaba SIEMPRE por el
servidor propio: una máquina en Alemania en lugar de la red global de
Cloudflare. Medido: **8 veces más lento** incluso con todo sano, las 24 horas,
para un problema que sólo ocurre durante los partidos.
**Regla:** el permiso abre la puerta, **no obliga a cruzarla**. Se va por la
normal salvo que no funcione, y se vuelve en cuanto se recupera.

### El service worker se quedó mirando sólo a Supabase — 21/11/2026
La regla casaba con `supabase.co`. Al salir por `api.devavel.com` dejó de
casar, y con ella se perdieron el corte a 1,5 s (que hace tirar de la copia
local en vez de esperar) y la caché de respuestas. Resultado: por esa puerta
la app era más lenta, se colgaba más y sin red de seguridad. En silencio.
**Regla:** al añadir un destino nuevo, repasar TODAS las reglas que nombran un
servidor por su nombre.

---

## Bloqueos de la app

### La caché envenenada de permisos — 27/11/2026 — una jornada entera perdida
`useModuleAccess` recogía sólo `data`. **supabase-js no lanza excepción al
fallar**: devuelve `data: null` y el error aparte. Un segundo de mala cobertura
se leyó como "este usuario no tiene ningún módulo" y **se guardó en el móvil**.
Desde ahí la app bloqueaba; cerrarla del todo no servía porque al abrir leía
esa caché; y como decía `isAdmin: false`, el administrador no podía ni entrar
al panel a arreglarlo. La caché no caducaba nunca.
**Protege ahora:** se comprueba `error` en cada consulta, un fallo nunca se
guarda, y "Reintentar" borra lo guardado antes de volver a preguntar. Con
pruebas en `src/hooks/useModuleAccess.test.tsx`.

### Los avisos en mitad de la pantalla
El contenedor de avisos estaba clavado al centro. Medido en 375×812: **188×114
px muertos** con un aviso y **32×32 px muertos SIEMPRE**, aunque no hubiera
ninguno — encima de los campos de horas.
**Protege ahora:** abajo, `pointer-events: none` en el contenedor, 2 s de
duración.

### El dock del tiempo y el teclado del móvil
Anclado con `fixed bottom-0`. Al abrirse el teclado, Android encoge lo visible
pero no la página: el dock quedaba flotando a media pantalla comiéndose los
toques.
**Protege ahora:** se esconde mientras el teclado está abierto.

### Una cabecera que se descolocaba al fallar la red
El estado de conexión crecía y empujaba **el botón de Guardar fuera de la
pantalla**, justo cuando más falta hacía.
**Protege ahora:** hueco de tamaño fijo, con prueba que falla si alguien vuelve
a meter texto ahí. El detalle vive en la franja de avisos de debajo.

---

## Worker de fotos (pasarela R2)

### Error 1101 por una dirección mal formada — encontrado en auditoría, 28/11/2026
`decodeURIComponent` **lanza** con un porcentaje suelto (`%ZZ`). Sin recoger la
excepción, el Worker se caía entero y en el móvil se veía una foto rota sin
explicación.
**Protege ahora:** `rutaDeLaUrl()` devuelve null y se responde 400.

### Subidas sin tamaño declarado se saltaban el tope
Si no venía `content-length` se tomaba 0, así que el límite de 25 MB no
aplicaba.
**Protege ahora:** se exige declarar el tamaño (411 si falta).

### `FIRMA_SECRETO` sin poner → error 1101
**Protege ahora:** responde 503 diciendo qué falta, y `/salud` lo canta.

### Comprobar la sesión en cada foto
Abrir una escala con veinte fotos hacía cuarenta viajes a Supabase para saber
cuarenta veces lo mismo.
**Protege ahora:** se recuerda un minuto, con tope de espera de 8 s.

---

## Operación y despliegue

- **`wrangler deploy` desde `workers/fotos` usaba el `wrangler.jsonc` de la
  raíz** y redesplegaba la app en lugar de la pasarela. Siempre
  `--config ./wrangler.toml`.
- **El token de Cloudflare lleva filtro de IP y eu3 sale por IPv6.** Hay que
  permitir `2a0a:4cc0:2000:7261::/64` además de la IPv4, o el certificado deja
  de renovarse (y nadie se entera hasta que caduca).
- **Actualizar Caddy con `apt` se lleva por delante el módulo de Cloudflare.**
  Volver a poner `caddy add-package github.com/caddy-dns/cloudflare`.
- **Los registros DNS de la puerta alternativa van en NUBE GRIS.** En naranja
  vuelven a pasar por Cloudflare y no sirven para nada.
- **El número de versión lo sube el servidor de desarrollo**, no `npm run
  build`. Si está levantado, sube solo al tocar ficheros.
- **Nunca abrir una escala real en el preview de desarrollo.** El formulario
  autoguarda y pisa el trabajo. Para comprobar, leer por consulta.
- **Las migraciones SQL se ejecutan a mano** en el panel de Supabase.

---

## Cruce con ARION

### FedEx y Amazon no cruzaban NUNCA — descubierto el 28/11/2026
ARION llama a FedEx «TNT AIRWAYS S.A.» —la aerolínea europea que FedEx
compró— y a Amazon «ASL AIRLINES», que es quien le vuela. El cruce se hacía
sólo por el nombre, así que 241 escalas al trimestre se abrían sin aerolínea
y, en el caso de FedEx, **sin su juego de campos propio**.
**Protege ahora:** si el nombre no sirve, se cruza por el prefijo del número
de vuelo, que la app ya tenía en su tabla (`3V` = FedEx, `ABR` = Amazon). Gana
el prefijo más largo (WS014 es WestJet, no Wizz) y, si dos compañías lo
comparten (Air Canada y Air Canada Cargo son «AC»), no se elige ninguna.

### «DEFAULT AIRLINE» no es una compañía
Son los vuelos privados: 604 en dos meses y medio, con números `UFO…`. La app
decía «esa aerolínea no está en el catálogo» y mandaba al agente a buscar una
compañía inexistente. Esta división no trabaja aviación privada.

### Atlas Air vuela como 5Y, no como GTI
El cuadro de la oficina la llama GTI —su designador OACI— pero en el parte de
ARION llega el código comercial. Comprobado en el histórico: 25 vuelos, todos
5Y. Las dos cosas son ciertas según dónde mires; la app necesita la de ARION.

---

## Topes de espera y confirmaciones

### Llamadas sin tope
Una petición sin tope no falla: se queda. Y mientras se queda, la cola de
subidas no avanza, Guardar se niega a funcionar porque cree que hay un adjunto
a medias, y desde fuera la app «no hace nada».
**Protege ahora:** el tope está en el cliente de Supabase, por donde pasan
TODAS las llamadas — 20 s para consultas y 120 s para subir ficheros, que una
hoja de carga por un 3G de una barra tarda eso. Y 10 s para la pasarela de
fotos.

### Guardar fallaba sin decir nada
Cuando el guardado fallaba y caía a la cola, el botón **no daba ninguna
confirmación**: ni color, ni texto. El trabajo estaba a salvo y esperando a
subir, pero desde fuera pulsar Guardar «no hacía nada».

### La confirmación se desvanecía
Era un parpadeo verde de 1,2 s más un aviso flotante. Con el avión delante y
el sol de plano no se ve.
**Protege ahora:** lo dice el propio botón y **se queda dicho** hasta que haya
cambios nuevos: «Guardado 14:23» en verde si subió, «En el móvil 14:23» en
ámbar si quedó aquí esperando.

### El aviso azul decía lo que no era
«No se guardará sola» se leyó en rampa como «no se está guardando nada», y el
agente siguió apuntando horas sin saber si las perdía. Lo que no se hace es
SUBIRLAS; el borrador del móvil se escribe igual.
**Protege ahora:** el aviso empieza por «Lo que escribas se está guardando en
este móvil».

### La escala sin contrastar no se recuperaba si el vigilante fallaba
El reintento exigía que el vigilante de conexión dijera que había servidor, o
sea que la recuperación dependía de que acertara otro mecanismo.
**Protege ahora:** se intenta igual; la petición es la prueba. Sólo se salta
si el móvil no tiene red.

---

## El bloqueo de pantalla: dónde vamos (09/12/2026)

Esto **sigue abierto**, pero ya no se está adivinando. Lo que se sabe, en
orden, y cómo se ha ido descartando:

### Lo que NO es
- **No es Radix** (los diálogos y menús que apagan la página). El
  desbloqueador vigila las tres formas de apagarla —`pointer-events:none`,
  `data-scroll-locked` e `inert`/`aria-hidden` en la raíz— y en los tres
  bloqueos del 06 y 07/12 **no detectó ninguna**.
- **No es un atasco que se recupera.** El vigilante que mide relojes
  retrasados tampoco dijo nada: no hubo un atasco que terminara solo.
- **No son fotos acumuladas en memoria.** No hay base64 guardándose y todos
  los `createObjectURL` se liberan.

### Lo que sí se sabe
El latido de `src/lib/latido.ts` cazó tres muertes con hora exacta:

| día | se paró | volvió |
|---|---|---|
| 06/12 | 19:12:35 | al reabrir, 3 min |
| 07/12 | 19:11:20 | al reabrir, 9 min |
| 07/12 | 20:09:53 | al reabrir, 7 min |

Las tres **con la pantalla delante**, y las tres terminaron en un arranque:
la app no se recuperó sola, hubo que cerrarla.

### El punto ciego que quedaba, y cómo se ha tapado
Un solo latido no distingue dos causas que se ven idénticas y se curan al
revés:

- **(a) El hilo principal se atasca.** La página vive, pero no puede
  responder, ni repintar, ni latir. Fallo nuestro: hay que encontrar el bucle.
- **(b) El móvil mata la pestaña por memoria.** Deja la última imagen
  congelada en pantalla y dentro ya no hay nadie. No hay bucle que buscar:
  hay que gastar menos.

**Protege ahora:** `src/lib/pulsoAparte.ts` late en un `Worker`, que es otro
hilo, y escribe en IndexedDB. Un bucle en el hilo principal **no lo para**;
una muerte del proceso **sí**. Al arrancar se comparan los dos y el diario
escribe el veredicto en una línea:

- «el otro hilo siguió vivo N s más: la página NO murió, se atascó el hilo
  principal» → es (a).
- «los dos hilos murieron a la vez: el móvil mató la pestaña entera
  (memoria)» → es (b).

Probado de verdad, no sobre el papel: atascando el hilo principal 12 s en el
navegador, el latido normal se calló y el del otro hilo le sobrevivió 10 s.

El latido apunta además **la ruta** donde murió y **la memoria gastada** con
su techo (`412 MB de 448 MB`), que en Android lo publica el navegador y en
iOS no. Si al morir va pegada al techo, es (b) y está dicho sin más pruebas.

### Un falso positivo cerrado de paso
Al bloquear la pantalla del móvil el sistema congela los relojes de golpe, y
el último latido podía quedar marcado como «en pantalla» sin que hubiera
pasado nada. Ahora se marca como escondido **en el acto**, al cambiar la
visibilidad, en vez de esperar al siguiente latido.

### El diario que no decía nada
El 06/12 a las 13:07:01 salieron **nueve líneas idénticas** en el mismo
segundo: «no se pudo comprobar el acceso: **[object Object]**». Los errores de
Supabase no son `Error`: son objetos planos con `message`, `code` y
`details`, y al pasarlos por `String(e)` el diario se llenaba de líneas
inútiles justo en el momento que importaba.
**Protege ahora:** `src/lib/decirElFallo.ts` saca el mensaje, el código y el
detalle de cualquier cosa que le echen, y nunca devuelve `[object Object]`.

---

## Dar de alta una aerolínea casi le roba los vuelos a otra (09/12/2026)

### «WIZZ AIR MALTA» contiene dos compañías
Al dar de alta **Air Malta**, el cruce de nombres de ARION empezó a resolver
«WIZZ AIR MALTA» como Air Malta. Ese nombre contiene a la vez «WIZZ AIR» (7
letras) y «AIR MALTA» (8), y el cruce prefería la coincidencia más larga.

Wizz Air Malta es la filial maltesa de Wizz y opera buena parte de sus vuelos
en Madrid: **715 escalas en el histórico**, la compañía principal. Esos vuelos
se habrían abierto con las bodegas, los campos y la mercancía de otra
compañía.

**Lo cazó el test**, no una revisión a mano: hay un caso que guarda las
aerolíneas que ya funcionaban y falló al primer intento.

**Protege ahora:** ARION escribe primero el operador y le añade detrás el país
o la forma jurídica («WIZZ AIR malta», «ALBA STAR s.a.», «AZUL brazilian
airli»). Así que manda la coincidencia **pegada al principio** del nombre, y
sólo entre ésas decide la longitud.

### El prefijo que no estaba en la base de datos
Air Malta no tiene **ni un vuelo** en el histórico de escalas, así que el
prefijo no se pudo sacar de ahí. Resultó que ARION sí los publica —KM586 de
llegada y KM587 de salida el 07/12/2026— y que no hay escala guardada porque
**el agente no pudo abrirla**: la compañía no estaba en el catálogo.

Por nombre tampoco cruzaría: desde que Air Malta cerró en marzo de 2024 la
operación es de KM Malta Airlines, y ese nombre no se parece a «Air Malta».
La salva el segundo intento, el cruce **por número de vuelo**, que es la misma
red que ya recoge a FedEx cuando llega como «TNT AIRWAYS».

### «Elígela a mano» era un callejón sin salida
Cuando ARION manda una compañía que no está en el catálogo, la app avisaba con
«esa aerolínea no está en el catálogo, **elígela a mano**». Si no está, no hay
nada que elegir: el 07/12 el agente se quedó con el avión en el puesto.

**Protege ahora:** el aviso dice la salida que ya existía y nadie había dicho
—abrir la escala con **Sin Marca**, que lleva bodegas genéricas de todos los
modelos— y pide reportarlo al terminar para darla de alta.

---

## Doce peticiones en el arranque, y un número que no decía nada (12/12/2026)

### Media docena de componentes preguntando lo mismo
`useModuleAccess` lo llaman seis sitios —`App` dos veces, más la lista de
escalas, el selector de módulos y la pantalla de equipos— y **cada uno lanzaba
sus dos consultas**. En el arranque eso son doce peticiones a la vez.

Y no van en paralelo: el navegador abre unas pocas conexiones por servidor, así
que hacen cola, y esa cola se come el tiempo de lo que el agente sí está
esperando. Con cobertura mala caen todas juntas. En el diario se ve tal cual:

- 06/12 09:51:49 → **seis** «no se pudo comprobar el acceso» en el mismo
  segundo, más tres de ARION y una promesa abortada.
- 06/12 13:07:01, otro móvil → **nueve** en el mismo segundo, más cuatro de
  ARION.

**Protege ahora:** la consulta que ya va en vuelo se comparte, así que doce
vuelven a ser dos. No se guarda el resultado —sólo se comparte mientras está
en el aire—, porque un fallo cacheado es justo lo que encerró al agente una
jornada entera. Hay test de las dos cosas: seis componentes son dos consultas,
y cuando la compartida termina el siguiente vuelve a preguntar de verdad.

### «no volvió hasta 4803 min después»
El latido escribió eso. Son tres días y ocho horas, y el número **no mide la
congelación**: mide lo que tardó el agente en volver a abrir la app. Contado
así, hacía pasar por congelación lo que probablemente fue la app cerrada en
segundo plano, e inflaba el contador de congelaciones del reporte.

**Protege ahora:** se dice en días y horas, y por encima de cuatro horas la
línea cambia: «no se **volvió a abrir** hasta 3 días y 8 h después, así que no
se sabe cuánto estuvo colgada».

---

## Aegean A321 a granel (12/12/2026)

Reportado por un supervisor desde la propia app: hay un A321 de Aegean **sin
cinta corrediza** en las bodegas, que se carga maleta a maleta, y en la app no
había dónde apuntarlo.

Va como **modelo aparte** («A321 Granel»), no tocando el A321 normal. Esto es
la regla y no una preferencia: cambiar la definición de un modelo que ya se ha
usado **borra de la vista lo escrito en las escalas trabajadas**, porque cada
bodega guarda en una llave y esa llave sale del modelo. Hay test de que las
llaves del A321 y las del granel **no comparten ni una**.

El tiempo de escala se ha dejado **igual que el del A321 normal** a propósito:
nadie ha dicho cuánto debe ser, y es la cuenta atrás que ve el agente en
plataforma. No se inventa.

---

## Cuatro tiempos de escala mal (12/12/2026)

Contrastada la hoja **TURNAROUND TIMES** de la oficina —foto del 12/12/2026,
con las cifras corregidas a bolígrafo— contra lo que tenía la app:

| | hoja | app | |
|---|---|---|---|
| Pegasus A320 | 50 | 45 | ✗ |
| Pegasus A321 | 60 | 65 | ✗ |
| Pegasus B737 | 50 | 45 | ✗ |
| Wizz B738 | 45 | 40 | ✗ |

No es cosmético. El tiempo de escala es lo que calcula la salida estimada
cuando sólo se tienen los calzos de llegada, y esa salida es la que decide
**cuándo salta el aviso de puerta de carga**. Cinco minutos lo mueven.

**Protege ahora:** la hoja entera está escrita como test
(`src/data/tiemposDeEscala.test.ts`), 27 comprobaciones. Y lo que la hoja
**no** dice queda escrito ahí mismo como tal, para no dar por respaldado lo
que nadie ha confirmado: el caso por vuelo de Pegasus PC1101/PC1102 (55 min),
Atlas (en la hoja sin tiempo), «CMA MGT = 02:00 HRS», y las doce aerolíneas
que no salen en la hoja.

### Lo que la hoja no cubría, resuelto por el supervisor (12/12/2026)
- **PC1101 / PC1102 → 55 min**, la rotación entera. La app sólo sabía de
  modelos; ahora hay tiempos **por rotación**, que mandan sobre el del modelo
  y se reconocen mirando el vuelo de llegada o el de salida, indistintamente.
  Aguanta cómo escribe ARION los números (`PC01101`, `PC 1101`).
- **Atlas y CMA CGM: dos horas** en todos sus modelos. Atlas tenía 90 en el
  B767F y en el genérico; CMA CGM tenía 90.
- Las doce aerolíneas sin hoja se sacarán **midiendo ARION**: calzos de salida
  menos calzos de llegada sobre las escalas ya guardadas.
- Las reglas de códigos de retraso **las lleva el coordinador**, fuera de la app.

---

## Escalas que no pudieron pasar (12/12/2026)

En el histórico hay una escala de **Wizz A321 de 10 minutos** y una de **A320
de 13**, sobre 423 y 60 escalas. No ocurrieron: son calzos de salida mal
tecleados, o calzos puestos a un remolcado. La app los aceptó sin decir nada,
y **esa hora de salida es dato operativo que va a la compañía**.

**Protege ahora:** un aviso en línea debajo de los calzos de salida, pegado al
dato que lo provoca. No bloquea y no corrige: el agente está en plataforma y
puede tener una razón que la app no conoce. Sólo pregunta.

El umbral **está calibrado contra las escalas reales, no puesto a ojo**: la
mitad del tiempo de escala de ese avión, y como mucho 25 minutos. Pasado por
las más de mil escalas guardadas salta en esas dos y en ninguna más — la
siguiente más corta de todo el histórico son 37 min, de un Eurowings A319, y
ésa es buena. Los tests recorren la escala más rápida de cada compañía para
que siga siendo así.

Los vuelos que **pernoctan** no le afectan: dan huecos de horas, no de
minutos. (Y son un caso aparte que habrá que mirar en la ampliación: la
llegada la trabaja un supervisor y la salida otro, al día siguiente.)

### Por qué no se pueden sacar los tiempos de escala de los calzos
Se intentó y **no vale**. Contrastando las compañías que sí están en la hoja,
lo medido se pasa del estándar entre 0 y 26 minutos según la compañía (TAP
EMB90 clava los 45; Air Canada A333 se va a 116 sobre 90). La razón
hoja/medido va de 0,74 a 1,00, que sobre 60 minutos es una horquilla de 44 a
60: demasiado ancha para fijar un aviso.

Lo que sí demostró: **las once aerolíneas sin hoja tenían el tiempo por debajo
de su propia escala más rápida jamás registrada**, así que la salida estimada
siempre va optimista.

La vía buena la apuntó el supervisor: la **programación** de ARION (STA y STD,
que la app ya guarda), porque es el tiempo que la compañía planificó, no el
que salió. Ahí el valor que más se repite ES el estándar.

### La programación de ARION sí da los tiempos (12/12/2026)
La idea del supervisor funcionó donde la mía no. No hay que medir los calzos
—la realidad lleva encima todos los imprevistos— sino **lo que la compañía
programó**: el STD menos el STA que ARION publica la noche antes, y que la app
ya guarda en cada escala.

El control es contundente. En las doce compañías que sí están en la hoja y
tienen 3 escalas o más, lo programado es **exactamente el valor de la hoja o
exactamente cinco minutos más. Nunca otra cosa, y nunca por debajo**. (Frente
al método de los calzos, que se iba de 0 a 26 minutos.)

Se ve hasta el porqué: TAP programa **todo** a 50 aunque la hoja dé 45 a los
pequeños, y Wizz programa 45 para A320 y A321 aunque la hoja dé 40 al A320.
La compañía usa un horario plano por flota; la hoja de *handling* afina más.

Así que el estándar está entre ARION−5 y ARION, y **se toma el extremo bajo a
propósito**: quedarse corto adelanta un poco el aviso de bodegas y no pasa
nada; pasarse lo retrasa, y eso sí es un problema. Con el suelo de no bajar de
la escala más rápida que esa compañía ha hecho de verdad.

Corregidos así cinco aviones que estaban **por debajo de su propia escala más
rápida jamás registrada**: Croatia A220 45→85, Sky Express A320 40→55, A Jet
737 MAX 45→60, Nile Air A320 40→50, Eurowings A320 40→45.

---

## El silencio del 16/12/2026

Ese día la app dejó de responder a cualquier toque en plena escala: ni
escribir, ni registrar horas, ni volver atrás. Hubo que cerrarla entera y
reabrirla. **El detector de congelaciones no escribió ni una línea.**

```
14:36:39  app arrancada
14:57:31  [red] online → unreachable
14:58:34  [error] Error saving: AbortError: Fetch is aborted
15:02:49  app arrancada      ← cerrada y reabierta a mano
```

El hueco son cuatro minutos y el umbral son 45 segundos, así que debería
haber saltado. El silencio encajaba igual de bien con **dos explicaciones
opuestas**:

1. El hilo principal siguió vivo hasta el final, o sea que la pantalla no
   respondía por algo **tapando los toques** —no por un atasco.
2. El móvil llevaba un paquete viejo, sin detector.

No se pudo separar. El diario no decía de qué versión salía cada línea, y
`revisarLatidoAnterior` tenía **tres salidas mudas**: sin dato, hueco corto,
pantalla apagada. Callarse no es una respuesta cuando el silencio significa
cosas contrarias.

Pista a favor de la segunda: las cinco líneas de las 23:07:48 vienen sin el
sufijo «(había copia guardada)» que está en el código desde la v4.887, y
traen un `AbortError:` con un trozo de pila que `decirElFallo` no produce.
El paquete vivo tiene una sola aparición de ese mensaje y siempre con
sufijo. Indicio, no prueba.

**Lo que se arregla:**

- **La versión en cada anotación**, escrita sólo cuando cambia, de modo que
  el diario marca el punto exacto donde el móvil cambió de paquete. Y cuatro
  líneas de cabecera en el reporte: versión, instalada o no en la pantalla
  de inicio, si la sirve el service worker, y memoria. Nada de esto
  identifica a nadie.
- **El detector habla siempre.** Cada salida deja dicho por qué. La que
  importa: *«al arrancar: el hilo principal seguía vivo hasta hace 3 s — si
  la pantalla no respondía, NO fue un atasco del hilo»*. Esa línea habría
  cerrado el 16/12 en el acto.
- **El contador cuenta lo nuevo.** El diario no se poda, así que la
  congelación del 09/12 viajaba en todos los envíos: dos reportes distintos
  del 16/12 dijeron «1 congelación» y era la misma de una semana antes.

Marcar «hasta aquí enviado» por la hora **no vale**, y lo cazó un test: ese
día hubo cinco anotaciones en el mismo segundo, y dos en el mismo
milisegundo se pisan. Va por número de orden.

## Móviles con paquetes viejos (17/12/2026)

Diagnosticar el cuelgue del 16/12 se atascó en una duda tonta: no se sabía qué
versión corría el móvil que mandó el reporte. Las líneas del diario traían un
formato que el código de ese día ya no podía escribir, pero eso era un indicio,
no una prueba. El reporte no llevaba la versión. La 4.918 la añadió.

Queda el problema de fondo: el banner de «Nueva versión disponible» existe y
detecta bien, pero **espera a que alguien lo pulse**. Con el avión en puerta
nadie lo pulsa. El propio Chrome del usuario enseñaba la 4.917 como «disponible»
cuando se abrió el panel de administración.

Hoy eso sólo significa perderse mejoras. En cuanto la app guarde por campos y
admita varias cuentas a la vez en la misma escala —el cambio que viene—, dos
móviles con versiones distintas escribiendo en la misma escala se pisan el
trabajo, y esa hora acaba en el parte que se manda a la compañía. La disciplina
de versiones pasa de incordio a requisito.

La 4.919 actualiza sola al abrir. Lo que NO hace, y por qué:

- No recarga con la app ya abierta. Recargar con una escala a medias es
  exactamente el susto que se está persiguiendo.
- No recarga con una escala en pantalla, ni en arranque en frío: la app vuelve a
  la última ruta, y una recarga automática ahí se ve igual que un cuelgue.
- No recarga sin llegar al servidor: la recarga no podría traer el paquete.
- No borra cachés ni desregistra el service worker. Eso lo hace el botón de la
  cabecera a mano. Automático dejaría la app sin copia offline justo con mala
  cobertura, y entonces no arranca: pantalla en blanco.
- Lo intenta **una sola vez por versión de destino**. Un despliegue a medias en
  el CDN dejaría la app recargándose en bucle, que es peor que la versión vieja.

Deja escrito en el diario tanto lo que hizo como el motivo de no hacerlo, que es
igual de útil: saber por qué un móvil se quedó atrás vale tanto como que se
actualice.

### De paso: la versión se pintaba recortada

`parseFloat(APP_VERSION)` en la cabecera «Control Rampa» y en el aviso de
novedades. `parseFloat('4.920')` da `4.92`. La versión siguiente a la 4.919 es la
4.920, así que el fallo iba a aparecer en dos versiones: dos paquetes distintos
leyéndose igual en pantalla, justo cuando hace falta distinguirlos para mandar un
fallo. El test que lo cubría usaba `/v4.85/` contra la versión `'4.850'` y pasaba
con el recorte y sin él; ahora comprueba la versión entera.

## La pantalla muerta: lo que se ha descartado (18/12/2026)

Reporte del 17/12 22:20, ya con la cabecera nueva: v4.919, iPhone 18.7,
instalada en la pantalla de inicio, servida por el service worker. Dos
congelaciones contadas por el agente: una usando el buscador de personal (se
soltó sola al momento) y otra al elegir la función de un trabajador (no dejó
añadir a otro hasta pasados un par de minutos).

Descartado con pruebas, no por intuición:

- **Atasco del hilo principal. NO.** A las 15:06, con la pantalla muerta, el
  pulso siguió latiendo hasta las 15:44:50 y no hubo reinicio hasta las 16:16:50.
  La app estaba corriendo por debajo. Además, dos renglones del detector nuevo:
  «el hilo principal seguía vivo hasta hace 0 s» y «hasta hace 2 s».
- **Página apagada por un diálogo huérfano. NO**, al menos en el caso del
  buscador: `PersonalSection` no tiene ni un diálogo de Radix, es un acordeón con
  un `Input` normal. Y el desbloqueador, que mira cada 2 s desde hace semanas, no
  ha saltado **ni una vez en 319 anotaciones** del 28/11 al 17/12.
- **El buscador de personal siendo lento. NO.** Medido: 5 ms por pulsación con
  10.000 empleados. En un iPhone ni multiplicando por cuatro.
- **El borrador serializándose en cada tecla. NO.** Las fotos se guardan como
  URL, no incrustadas, así que el borrador es pequeño; y ya va con 800 ms de
  retardo desde que esto mismo se arregló.

Lo que queda, y encaja con todo: los toques no llegan, o llegan a otro sitio del
que se toca. La app funciona perfectamente por debajo — por eso NINGÚN detector
salta: todos comprueban si la app está viva, y lo está.

Dos indicios de peso: la app va instalada en la pantalla de inicio (modo
standalone en iPhone), y el `index.html` pide dos cosas que iOS ignora,
`user-scalable=no` y `interactive-widget=resizes-content`. En iPhone el teclado
se superpone en vez de redimensionar, y un pellizco amplía aunque se pida que no.

### El registrador de toques

`src/lib/registroDeToques.ts`, arrancado en `main.tsx`. Oyentes de `touchstart` y
`click` en captura y en pasivo, para verlos aunque alguien los pare después y
sin estorbar al desplazamiento.

Cuatro toques en seis segundos sin un solo `click` = pantalla muerta. Entonces
apunta, una sola vez por episodio: cuántos toques, si se insistía en el mismo
sitio, qué elemento había bajo el dedo, si lo que el navegador dice que se tocó
NO es lo pintado en esas coordenadas, y la geometría de la ventana visible
(ampliada, corrida, alto con el teclado). Al volver a responder, cuánto duró.

Con eso sólo caben dos respuestas, y cada una lleva a un arreglo distinto:

- **Llegan toques y no hacen nada** → el fallo es de la app.
- **No llega ni uno** → es el navegador del sistema; el arreglo es otro, y la
  app al menos puede darse cuenta y avisar en pantalla.

El test encontró un fallo real antes de que saliera: `document.elementFromPoint`
lanzaba en el entorno de pruebas, y ese oyente corre en CADA toque de la jornada
antes que nadie. Un diagnosticador que revienta en cada toque sería peor que la
congelación. Va envuelto.

## El desbloqueador que nunca saltó (18/12/2026)

`desbloquear.ts` lleva desde finales de noviembre mirando la pantalla cada dos
segundos. En 319 anotaciones del diario, del 28/11 al 17/12, **no ha saltado ni
una sola vez**, y por medio hubo al menos cuatro pantallas muertas (04/12,
09/12, y las dos del 17/12 a las 13:52 y 15:06). Cero «se ha vuelto a
encender».

Eso sólo admite dos lecturas, y su silencio no las distinguía:

1. el fallo no es el apagado de la página, o
2. el vigilante está desarmado.

**El sospechoso de la segunda.** Entre las señales de «hay algo abierto» que lo
hacen abstenerse estaba `[data-radix-popper-content-wrapper]`, que es el
*envoltorio* de los flotantes, no su contenido. Radix lo deja puesto después de
cerrar. Un solo envoltorio olvidado en el árbol basta para que el vigilante se
calle durante toda la jornada, en todas las escalas, sin dejar rastro.

**El cambio.** Ya no se calla al abstenerse:

| Qué sostiene el apagado | Tras | Se apunta como |
|---|---|---|
| Sólo un envoltorio, sin nada abierto dentro | 6 s | `bloqueo` — vigilante desarmado |
| Un diálogo/menú/desplegable abierto de verdad | 30 s | `aviso` — no cuenta como congelación |
| Nada (actúa y enciende) | 4 s | `bloqueo` — «se ha vuelto a encender» |
| La página está bien | — | nada |

El apunte lleva cómo estaba apagada (sin ratón / sin desplazamiento / INERTE /
oculta), qué la sostiene y cuántos hay, porque un envoltorio y seis no son lo
mismo. Una vez por episodio, no cada dos segundos: el diario viaja entero en el
reporte de fallo y repetirlo cada tick enterraría todo lo demás.

Los dos topes son distintos a propósito. Seis segundos con un envoltorio vacío
ya no es una animación a medias. Pero mirar un «¿eliminar?» treinta segundos es
raro y posible, así que ése va como aviso y no infla el contador de
congelaciones.

Deliberadamente **no** se amplió lo que el vigilante arregla. Quitar el
envoltorio de la lista de señales lo armaría, sí, y también le daría permiso
para encender la página por debajo de un flotante legítimo. Primero saber si
ese caso ocurre; después decidir.

A partir de ahora, que este vigilante no diga nada significa una sola cosa: que
no había nada apagado.

## La escala duplicada al crearla sin cobertura (17/12/2026)

Dos pares en la misma jornada, los dos en remoto y con la cobertura entrando y
saliendo. Identificadores y horas sacados de la copia local del móvil:

| Vuelo | Fila | Creada | Última vez tocada |
|---|---|---|---|
| W47546 | `247df39a` | 15:59:48.777 | 15:59:48.777 — nunca más |
| W47546 | `d28e02f1` | 15:59:58.690 | 18:24:13 |
| TO4638 | `ff4b2652` | 18:24:14.341 | 18:24:14.341 — nunca más |
| TO4638 | `e9aa6e56` | 18:24:39.046 | 19:52:03 |

Diez y veinticinco segundos entre las dos filas. En los dos casos la **primera**
se quedó en blanco y el operario trabajó la segunda, que es lo que se ve en la
lista: una «Pendiente» vacía al lado de la buena.

Las dos filas de cada par tienen identificadores del servidor y `_localId`
vacío. No es un doble toque en Guardar: es el reintento.

### La cadena

1. `createTurnaround` insertaba **sin identificador** y dejaba que Postgres
   inventara uno.
2. La petición se cortaba (`AbortError`; hubo 15 «Fetch is aborted» y 10
   «Error saving: AbortError» ese día). **Pero el INSERT ya había entrado**: un
   corte mata la respuesta, no la escritura que ya llegó a la base de datos.
3. `TurnaroundForm` lo daba por fallido y encolaba el reintento con
   `turnaroundId: id` — y al crear una escala nueva `id` viene de la ruta, que
   todavía no existe: **`undefined`**. El comentario de la cola decía que la
   escala se crea con el identificador del móvil «y así, si se procesa dos
   veces, la segunda choca con la clave primaria». Esa protección nunca estuvo
   armada en el único camino donde hacía falta.
4. La cola insertaba otra vez sin identificador → Postgres inventaba otro →
   **segunda fila**.
5. Y cuando el reintento sí llevaba identificador (el del rescatador), chocaba
   con la clave primaria y eso se trataba como fallo de red: diez reintentos,
   `reportBackendFailure()` en cada uno —lo que declara el servidor inalcanzable
   estando perfectamente, y explica parte del baile online↔inalcanzable de ese
   día: 14 idas y 12 vueltas— y al décimo la operación se tiraba **sin marcar
   la copia local como subida**, así que el rescatador la volvía a encolar.
   Nueve choques seguidos entre las 14:16:07 y las 14:29:48.

### El arreglo

- La escala se crea **con el identificador que ya tiene en el móvil**. Un
  reintento choca con la clave primaria en vez de crear otra fila.
- `createTurnaround` lanza `FalloAlCrear`, que **lleva el identificador dentro**.
  El formulario no tenía forma de recuperarlo: `created` no existe cuando la
  llamada revienta.
- Un choque de clave primaria se lee como **«ya estaba»**: se marca la escala
  como subida y se quita de la cola. Ni reintentos, ni servidor declarado caído,
  ni rescate en bucle.
- Nueva marca `_enServidor`. Hacía falta por el propio arreglo: desde que el
  identificador lo pone el móvil, `_localId === id` también en las escalas ya
  subidas, y ése era el único indicio que tenía `esCreacion`. Sin la marca, un
  guardado fallido de una escala ya subida se reintentaría como creación,
  chocaría, se daría por buena y **el cambio del operario se perdería en
  silencio**. Las escalas viejas de los móviles no llevan la marca y siguen bien:
  en ésas el identificador del servidor ya era distinto del local.
- Y si alguna vez vuelve a encolarse una creación sin identificador, queda
  apuntado en el diario. Mejor verlo en el reporte que descubrirlo por una
  escala repetida.

### Lo que no arregla

Las cuatro filas del 17/12 siguen ahí; esto evita las próximas, no limpia las
que ya están. Y tampoco reconcilia: si el INSERT entró y la respuesta se perdió,
la fila del servidor se queda con lo que llevaba en ese momento y el móvil
no le vuelve a mandar lo suyo salvo que el operario guarde otra vez. Con el
reparto por campos que viene, eso cambia de raíz.

## La ventana de -62 píxeles (18/12/2026)

Cuatro episodios de «la app no responde a ningún toque» investigados y
descartados uno a uno a lo largo de diciembre. El 18/12, con el registrador de
toques en la calle por primera vez (v4.921, publicada esa mañana a las 09:32),
el diario trajo por fin la línea que faltaba:

```
18/12 15:41:50 [bloqueo] /turnaround/fb6ba5aa — los toques SÍ llegan pero no
hacen nada — 4 toques en 4 s sin que la pantalla reaccione; por distintos
sitios; debajo del dedo: nada; ventana -62px de -62px
18/12 15:42:12 [bloqueo] /rampa — ... debajo del dedo: nada; ventana -62px de -62px
18/12 15:42:31 [aviso] / — app arrancada
18/12 15:42:31 [aviso] / — al arrancar: el hilo principal seguía vivo hasta
hace 2 s — si la pantalla no respondía, NO fue un atasco del hilo
```

De las 417 anotaciones del envío, **sólo esas dos** tenían un alto de ventana
negativo, y las dos caen en el minuto exacto de la captura que mandó el
usuario (15:41, con «Guardado 15:24» en la cabecera: diecisiete minutos sin
poder guardar).

### Qué era

`window.innerHeight` lo da el navegador. La app no lo usa para maquetar en
ningún sitio — se comprobó: sólo aparece en `WeatherWidget` para saber si el
teclado está abierto y en el propio registrador, y no hay ninguna variable CSS
de alto alimentada desde JavaScript. Así que el -62 es de WebKit, no nuestro.

Con la ventana a -62px no queda superficie: `elementFromPoint` devuelve null
—de ahí el «debajo del dedo: nada»—, el toque no aterriza en ningún elemento y
el navegador no llega a lanzar el `click`. Lo que se ve en pantalla es el
último fotograma pintado, intacto. **La app no está colgada: está sin
ventana.** El pulso lo confirma por el otro lado al arrancar: el hilo
principal seguía vivo.

Contexto del momento: había una llamada en curso (6:53 en la isla dinámica de
la captura) y la app está instalada en la pantalla de inicio, donde iOS ignora
las dos cosas que pide el `index.html` (`user-scalable=no` e
`interactive-widget=resizes-content`).

### Qué se descartó, y con qué

| Sospecha | Cómo se descartó |
|---|---|
| Atasco del hilo principal | El latido siguió latiendo toda la congelación |
| Diálogo huérfano de Radix que apaga la página | Cero abstenciones del desbloqueador en las 417 anotaciones |
| El buscador de personal | 5 ms por tecla con 10.000 empleados |
| Los toques no llegan al navegador | Llegan: el registrador los contó |

### El arreglo

`src/lib/ventanaRota.ts`. Mira el tamaño cada segundo —y en cada `resize`,
`pageshow` y cambio de visibilidad— y cuando el alto o el ancho es cero o
menos, lo apunta y empuja a WebKit a rehacer la ventana: suelta el foco (es lo
que retira el teclado), sube del todo, toca la etiqueta `viewport` y la
devuelve, y pide una maquetación de verdad. Como mucho un empujón cada diez
segundos. Una ventana de alto cero o negativo es imposible en una ventana
sana, así que no hay falso positivo que pueda estorbar a nadie trabajando.

### Lo que no arregla

Queda un segundo sabor de congelación sin explicar: el del 18/12 a las 18:30,
con otro cierre a mano, el hilo igualmente vivo y la ventana en sus 894px
normales. Ese sigue abierto.

### De paso: el registrador mentía 19 veces de 21

El criterio era «cuatro toques en seis segundos sin que salga un `click`». Un
arrastre no lanza `click`: desplazar la lista de bodegas o las fotos cuatro
veces seguidas contaba como pantalla muerta. 19 de las 21 anotaciones del
primer día eran eso, y enterraban las dos que sí eran el fallo. Los
desplazamientos ya no cuentan (`ARRASTRE_MINIMO_PX`). Los «volvió a responder
tras N s muerta» de ese primer día no valen como duraciones: se medían hasta
el siguiente `click` en cualquier sitio, y por eso hay uno de 1.572 segundos.

## Los cortes de red de la tarde (18/12/2026)

El diario del 18/12 trae 31 transiciones de red. Puestas en orden:

| Día | Cortes | Tiempo total sin servidor | El más largo |
|---|---:|---:|---:|
| 01/12 | 2 | 9 min | 5 min |
| 03/12 | 1 | 1 s | 1 s |
| 04/12 | 3 | 3 min | 1 min |
| 16/12 | 11 | 41 min | 23 min |
| 17/12 | 12 | 60 min | 26 min |
| **18/12** | **14** | **2 h 24 min** | **36 min** |

Va a peor, y deprisa.

### No es cobertura

En las 91 transiciones de red de todo el diario —seis días— **no hay ni una
sola** que mencione `offline`. Todas son `online → unreachable` y
`unreachable → online`. `offline` es lo que se apunta cuando el móvil se queda
sin red; `unreachable` es cuando el móvil tiene red de sobra y el servidor no
contesta.

O sea: el teléfono nunca perdió cobertura. Lo que no se alcanzaba era
Supabase. Encaja con el bloqueo conocido de O2 a los rangos de IP que
comparten Cloudflare y Supabase, no con el fuselaje ni con la saturación de
las celdas del aeropuerto.

### Lo que convertía el corte en espera

El corte en sí la app lo lleva bien: guarda en el móvil y sube después. El
problema era cómo decidía si hablar con el servidor.

`useTurnarounds` lo decidía con **`navigator.onLine`**, que sólo sabe si el
móvil tiene red — y en la rampa eso es que sí casi siempre. Así que durante
los cortes lanzaba la petición igual, y se quedaba esperando los 15 s del tope
de guardado antes de rendirse y caer a la cola. **31 veces ese día: casi ocho
minutos de pantalla parada**, delante del avión, para acabar en un error.

Y lo peor es que la app ya lo sabía: el detector de conectividad lo tenía bien
visto y lo estaba enseñando en rojo, y el formulario decidía encolar con
`isBackendReachable()`. Las dos mitades del mismo guardado miraban cosas
distintas.

Hay un segundo hueco encima: cuando un guardado fallaba, nadie avisaba al
detector, que sólo se enteraba en su ronda programada — hasta 60 s después si
la app se creía conectada. En ese minuto caben cuatro esperas de 15 s. El
18/12 hubo siete seguidas entre las 14:35 y las 14:58.

### El arreglo

Las cuatro puertas de `useTurnarounds` (`createTurnaround`, `updateTurnaround`,
`getTurnaroundById` y `syncAllToLocal`) pasan de `navigator.onLine` a
`isBackendReachable()`. El camino local ya estaba escrito y probado justo
debajo de cada una; lo único que pasaba es que no se llegaba a él. Y los dos
`catch` de guardado llaman ahora a `reportBackendFailure()`, para que el primer
fallo de verdad cambie el estado en el acto.

### Lo que no arregla

Nada de esto hace que haya servidor. Si el bloqueo de O2 es la causa, la app
seguirá trabajando en local dos horas al día y subiendo a ratos — que es
justo lo que la reescritura del guardado por campos tiene que dar por
supuesto, no tratar como excepción. Las consultas a ARION (el parking) siguen
mirando `navigator.onLine` a propósito: no bloquean al usuario y la petición
es su propia prueba.

### Y lo que no ha entrado ni una vez: la puerta alternativa

La app tiene una segunda puerta montada para exactamente este bloqueo
(`api.devavel.com:8443`, verificada el 20/11/2026), y el usuario tiene el
permiso concedido: `v2avel.puerta.permiso = "si"` en su móvil.

**En todo el diario hay cero anotaciones `[puerta]`.** En 48 cortes repartidos
en seis días no se cambió nunca.

La causa está en la primera línea útil de `revisar()`, en
`src/components/PuertaVigilante.tsx`:

```ts
if (dentroDeUnaEscala()) return;
```

Estando en `/turnaround/*` el vigilante ni siquiera mira. Y **44 de los 48
cortes empezaron dentro de una escala** — los otros 4, en `/rampa`. El agente
se pasa la jornada dentro de una escala, que es justo cuando los cortes le
duelen, así que la condición apaga la función entera precisamente cuando hace
falta.

La regla de fondo es buena: recargar la app en mitad de un turnaround es
inaceptable, y ya se vivió el 30/11/2026. El error es haberla escrito como «no
mirar» en vez de como «no recargar todavía»: se puede decidir dentro de la
escala y aplicar el cambio al salir. Pendiente de decidir.

## La puerta que ya decide dentro de la escala (18/12/2026)

Arreglo de lo apuntado arriba. `PuertaVigilante` ya no se calla dentro de una
escala: separa **decidir** de **recargar**.

- Dentro de `/turnaround/*` mide igual las dos puertas. Si hace falta cambiar,
  lo guarda en `v2avel.puerta.pendiente` y lo apunta en el diario una sola vez
  por decisión, no una cada 45 s.
- Al salir de la escala se aplica. El vigilante se monta FUERA del router, así
  que no hay `useLocation`: se compara la dirección cada dos segundos, que es
  comparar dos cadenas, y se escucha `popstate` (la navegación normal de React
  Router no lo lanza).
- Una decisión caduca a los 5 minutos (`FRESCURA_MS`). Si el agente tarda media
  hora en cerrar la escala, lo que se midió al principio ya no dice nada: se
  tira y se vuelve a medir.
- El descanso de 30 minutos entre cambios sigue mandando, y la app NUNCA se
  recarga con una escala abierta. Eso era lo intocable y no se ha tocado.

## La lista del día llegaba tarde (18/12/2026)

El usuario notó que el selector de escalas tardaba «como si estuviese buscando
online». Lo estaba: `SelectorDeEscalas` bajaba la lista **en el primer toque
del botón**, no antes.

Medido: la consulta son **113 filas y 37 KB**, 500 ms desde un escritorio. El
payload no es el problema. Lo eran dos cosas:

1. **Se pedía tarde.** El argumento original —«si el operario se sabe el
   número y lo escribe, no hay por qué gastarle datos»— era un mal negocio:
   37 KB una vez al día contra el operario parado delante del botón.
2. **Sin servidor, esperaba el tope de 20 s** de `TOPE_CONSULTA_MS` antes de
   caer a la copia del móvil, teniendo la copia ahí mismo. Y con 2 h 24 min de
   servidor inalcanzable el 18/12, eso toca a menudo.

Arreglado: la lista se pide al abrir el formulario; si hay copia guardada se
enseña **en el acto** y la bajada sólo la refresca por detrás (la ruleta sólo
sale cuando no hay nada que enseñar); y `cargarVuelosDelDia` devuelve la copia
sin tocar la red cuando `isBackendReachable()` ya dice que no se llega.

## El día que la prueba se borró sola (19/12/2026)

09:25, la app deja de responder a los toques. El reporte que llegó después
cabe entero en cinco líneas:

```
versión de la app: v4.933 · instalada en la pantalla de inicio: sí
19/12 09:26:15 [aviso] / — app arrancada
19/12 09:26:15 [aviso] / — al arrancar: no había latido anterior
                            (primera vez, diario borrado o paquete sin detector)
19/12 10:10:03 [aviso] / — app arrancada
19/12 10:10:03 [aviso] / — al arrancar: la sesión anterior llevaba 18 min
                            en segundo plano (normal)
```

**Cuatro anotaciones «de 4 en total».** Anoche el diario tenía 400, que es su
tope exacto. A las 09:26:15, un minuto después del fallo, no quedaba nada:
ni diario, ni latido. Todo el almacenamiento local había desaparecido.

### Lo que esto descarta

Ni una línea del registro de toques. Ni una del detector de ventana rota, que
se publicó anoche. Ayer, a las 15:41, el registro sí apuntó el fallo mientras
ocurría. Hoy, nada — y el usuario estaba tocando la pantalla, porque por eso
se dio cuenta.

Para no apuntar nada hay que no estar ejecutándose. Eso apunta a que **iOS
mató el proceso de la página**: la pantalla se queda con el último fotograma
pintado, intacto y muerto, hasta que se cierra la app a mano. Es exactamente
el síntoma que el usuario describe desde el principio, y explica de paso por
qué el latido «seguía vivo hasta hace 2 s» en los reinicios anteriores: paraba
justo al morir el proceso.

### Lo que no se puede saber todavía

Nada de la app borra el almacenamiento. Se buscó: sólo hay borrados concretos
—borradores caducados, caché de logos, claves sueltas— y ninguno toca el
diario. Así que vino de fuera, y quedan dos culpables que piden respuestas
opuestas:

- **Quitar el icono de la pantalla de inicio.** iOS borra los datos del sitio
  al hacerlo. No sería un fallo, pero sí un peligro serio: se lleva por
  delante cualquier escala que no haya subido.
- **Un desalojo de iOS** por presión de almacenamiento. Eso sí es cosa
  nuestra, y significa que el móvil no puede ser la única copia de nada.

### El instrumento

`src/lib/marcaDeInstalacion.ts`. La marca se escribe en DOS almacenes con
vidas distintas: `localStorage` y la Cache Storage del service worker. Quitar
el icono se lleva los dos; un desalojo del almacén de scripts se lleva el
primero y deja el paquete precargado. Al arrancar se comparan:

| localStorage | Cache | Qué pasó |
|---|---|---|
| sí | sí | normal |
| **no** | **sí** | **el almacén se borró solo — NO se reinstaló** |
| no | no | primera vez, o se borró la app entera |
| sí | no | se desalojó la caché del paquete |

Y se apunta el hueco libre con `navigator.storage.estimate()` cuando pasa del
80 %, que es la señal de que iOS está a punto de tirar datos.

### Lo que hoy no costó nada, y la próxima vez puede costarlo todo

La escala en curso (W47402, abierta a las 08:50) estaba en el servidor y
siguió guardándose hasta las 09:52: no se perdió trabajo. Pero si esto llega a
pasar ayer por la tarde, con 2 h 24 min sin servidor y la cola llena, se
habría perdido la jornada entera.

**Para la versión nueva:** el móvil es una caché, nunca la única copia. El
guardado por campos contra el servidor no es sólo para trabajar a varias
manos; es la única defensa contra esto.

## La unidad de maquetación saturada (20/12/2026)

El informe `9f548503`, enviado a las 09:30, trajo la línea que llevábamos tres
días buscando:

```
20/12 09:14:41 [bloqueo] /turnaround/30151736 — la ventana se quedó en
440x-33554432px (visible -33554432px) — imposible: no hay superficie donde
aterrice un toque, la pantalla se ve pero no responde. Empujando.
```

**-33.554.432 es exactamente -2^25.** La unidad de maquetación de WebKit
(`LayoutUnit`) es un entero de 32 bits con 6 bits de decimales, así que satura
en ±2^25. El alto de la ventana no es «un número raro»: es el tope por abajo
del motor de maquetación. El -62 del 18/12 era el mismo fallo sin saturar.

La app no puede provocar esto: `innerHeight` lo da el navegador y la app no lo
usa para maquetar en ningún sitio (comprobado el 18/12).

### La cronología, cruzada con el servidor

| Hora (local) | Qué pasó |
|---|---|
| 08:34:20 | app arrancada; escala W46729 (WIZZ) creada a las 08:34:38 |
| 09:09:48 – 09:11:15 | once campos de bodega rellenados, el último `1DAA / 1BG DAA` |
| **09:14:41** | la ventana se rompe: 440 x -2^25 px |
| ~09:18 | el usuario se da cuenta de que no puede dar toques |
| ~09:24 | cierra la app a mano |
| 09:27:56 | vuelve a arrancar; «el hilo principal seguía vivo hasta hace 2 s» |

No se perdió nada: el último campo se escribió a las 09:11:15 y entre esa hora
y la rotura no se tocó nada más.

### Lo que falló del arreglo del 18/12

**No salió la línea de recuperación.** El vigilante empujó la ventana cada 10 s
durante los ~13 minutos del episodio y la ventana no volvió ni una vez. El
empujón suave —soltar el foco, subir, tocar la etiqueta `viewport`— no saca a
WebKit de una unidad de maquetación saturada. Y como sólo se apuntaba una línea
por episodio, el diario se calló esos trece minutos: no supimos si el empujón
hacía algo hasta reconstruirlo por descarte.

### Qué se cambió (v4.935)

Tres escalones en `src/lib/ventanaRota.ts`:

1. El empujón suave de siempre.
2. Del segundo intento en adelante, **rehacer el árbol de pintado**: esconder
   `#root` y devolverlo. Eso tira la maquetación entera y la reconstruye desde
   cero, que es lo único que limpia una unidad saturada. No toca el estado de
   React: es CSS, y se devuelve a como estaba pase lo que pase.
3. **Al minuto roto, recargar.** Se rompe aquí a conciencia la regla de «nunca
   recargar dentro de una escala»: con la ventana imposible no se puede teclear,
   así que no hay nada nuevo que perder, lo escrito ya está en el almacén y en
   el servidor, y el remedio del usuario —cerrar la app a mano— es un reinicio
   más duro. No se recarga dos veces en diez minutos, y al volver queda dicho
   en el diario que la sesión viene de una recarga automática.

Además, mientras siga rota se apunta una línea cada 30 s con los segundos y los
empujones que lleva, para no volver a quedarnos a oscuras.

### Lo que falta por saber

Qué dispara la saturación. El 18/12 el móvil tenía **una llamada en curso**
(6:53 en la isla dinámica de la captura), y iOS reajusta la ventana cuando
aparece y desaparece la barra de llamada en una app anclada a la pantalla de
inicio. Si el 20/12 también había llamada, tenemos el disparador y se puede
reproducir a voluntad.

## La fase 1, comprobada con datos reales (21/12/2026)

Con el usuario `pruebas@devavel.com` (rol de administrador) se trabajó una
escala de prueba entera por pantalla, como un agente: W40000/W40001, Wizz Air,
A321, parking T14, y las once bodegas rellenadas igual que la W46729 del 20/12
—diez NIL y un contenido—. Escala `2fda8d7f-77b5-40bf-a161-1f0294ead11a`.

### El cotejo

```
campos en el JSON:  11
anotaciones:        11
bloques:            bodegas 11
autores:            Pruebas
discrepancias:      ninguna
```

`anotado_en` 07:45:11 y `creado_en` 07:45:49: 38 segundos, que es lo que pasó
entre tocar el campo y pulsar guardar. Las dos horas sirven para lo que se
puso cada una.

### La corrección

Se cambió la bodega 33 de `1DAA 1BG DAA` a `3DAA 2BG DAA` y se guardó:

| Dónde | Qué quedó |
|---|---|
| JSON (`field_values`) | sólo `3DAA 2BG DAA` — el valor anterior se perdió |
| `anotaciones` | **las dos**, 07:45:41 y 07:46:42, cada una con su autor |

Once campos en el JSON y doce anotaciones. Y el segundo guardado insertó **una
sola** fila, no once otra vez: la marca de agua no repite lo ya anotado.

### Que no se puede reescribir el historial

Era lo único de la migración que se estaba dando por bueno sin medir, porque
con la tabla vacía no se podía probar. Con filas de verdad, y desde una sesión
**de administrador**:

```
PATCH  valor = 'MANIPULADO'  → 200 []   (ninguna fila afectada)
DELETE                       → 200 []   (ninguna fila afectada)
fila después: NIL, intacta. Total: 12.
```

Sin políticas de UPDATE ni DELETE, con RLS activo esas operaciones no ven
ninguna fila. Ni siquiera un administrador puede cambiar ni borrar una
anotación, que es exactamente lo que se buscaba.

**Ojo con el 200.** PostgREST responde «éxito» con lista vacía, no un error:
quien diera por hecho que 200 significa borrado se equivocaría. Es el mismo
patrón de siempre —Supabase no lanza, devuelve— y aquí sale a favor, pero hay
que recordarlo si algún día se escribe código que borre algo.

### Lo que NO se probó

El camino sin conexión, en pantalla. Que la marca de agua no se salte nada sí
está comprobado en vivo (el segundo guardado insertó una sola fila), pero que
**no avance cuando la inserción falla** sigue comprobado sólo por pruebas
unitarias, no contra el servidor.

### Restos

Quedan en la base de datos, bajo el usuario de pruebas, la escala
`2fda8d7f-77b5-40bf-a161-1f0294ead11a` y sus doce anotaciones. Las anotaciones
no se pueden borrar desde la app, a propósito: hace falta un SQL a mano.

## Firmar el trabajo de otro (21/12/2026)

Lo encontró la comprobación de la fase 2 contra el servidor, no una prueba
unitaria: al abrir la escala de pruebas desde un segundo aparato, el guardado
reanotó las once bodegas enteras.

```
wizz-hold-a32111  "NIL"  anotado 07:45:11  creado 07:45:49  Android 14
wizz-hold-a32111  "NIL"  anotado 07:45:11  creado 13:30:44  escritorio   ← duplicado
```

Diez filas duplicadas exactas y una sola nueva de verdad. La causa inmediata
es la marca de agua, que vive en el almacén local y por tanto no existe en un
aparato que nunca ha anotado esa escala.

Eso por sí solo es ruido. **Lo grave era la firma:** `registrarAnotaciones`
ponía como autor a quien está guardando, no a quien escribió el campo. Hoy no
podía pasar entre personas porque RLS esconde las escalas ajenas, pero la fase
5 abre la lectura: a partir de ahí, abrir la escala de un compañero le habría
puesto tu nombre a su trabajo, y la fase 2 lo pintaría en pantalla con todas
las letras. Es exactamente lo contrario de para lo que existe el registro.

Arreglado en v4.939: un campo firmado por otra persona no se anota nunca. La
base de datos tampoco lo habría dejado —la política «firmar lo propio» exige
`autor_id = auth.uid()`—, así que el filtro evita además que una sola fila
ajena tumbe la inserción entera.

**Lo que enseña:** las pruebas unitarias de la fase 1 pasaban todas, y el
cotejo con datos reales dio cero discrepancias. El fallo sólo aparece con DOS
aparatos, que es justo lo que la fase 1 no tenía cómo probar. Un modelo nuevo
no se valida del todo hasta que se usa desde donde se va a usar.

### Y los duplicados, en la v4.940

Un móvil sin marca para esa escala le pregunta antes al servidor qué pares
`(campo, hora)` tiene ya, y manda sólo lo que falte. Con marca no pregunta: la
marca sólo avanza cuando la inserción entró, así que es de fiar.

Se descartó la solución fácil —poner la marca a la hora más alta del servidor—
porque pierde datos: un campo escrito sin cobertura a las 10:00 y todavía sin
anotar desaparecería del registro si la marca saltara a las 10:05 por una
anotación hecha desde otro aparato. Comparar par a par no se deja nada.

La hora se compara en milisegundos, no en texto: el servidor la devuelve con su
propio formato y dos textos distintos pueden ser el mismo instante.

Comprobado en vivo el 21/12/2026 borrando la marca y volviendo a guardar:

```
sin marca:  1 GET (¿qué tienes ya?) + 1 POST de UNA fila   23 → 24
con marca:  sin GET,                  1 POST de UNA fila   24 → 25
```

Antes del arreglo, el primer guardado metía doce filas. Siguen en la tabla los
diez duplicados creados antes del arreglo; sólo se pueden quitar con SQL a
mano, porque la tabla no tiene política de borrado a propósito.

---

## El bloqueo que no existió (21/12/2026)

**Qué pasó:** en el diario de la escala `89610c4f`, la primera con el registro
por bloques encendido en rampa, apareció esto:

```
21/12 17:14:48 [bloqueo] /turnaround/89610c4f… — la ventana se quedó en
               440x-33554432px (visible -33554432px) — imposible […] Empujando.
```

El mismo `-2^25` saturado del 20/12. Y sin embargo el usuario trabajó la escala
entera —de 17:11 a 18:57— sin notar absolutamente nada.

**Cómo se supo que era falso**, sin más datos que el propio diario:

1. **No salió ninguna línea de seguimiento.** Desde la v4.935 un episodio real
   apunta «la ventana sigue rota tras N s» cada 30 s y recarga al minuto. No
   hay ni una, ni recarga: el vigilante midió **una sola vez** y se le pararon
   los relojes.
2. **Lo siguiente que dijo fue «la sesión anterior llevaba 17 min en segundo
   plano»**, y esa frase sale únicamente cuando el último latido registró la
   página **oculta** (`latido.ts`, rama `!ultimo.visible`).
3. **El 20/12, que sí fue real, dijo la rama contraria:** «el hilo principal
   seguía vivo hasta hace 2 s» — app **visible**, cerrada a mano por el usuario.

Las tres señales apuntan al mismo sitio: iOS devolvió una ventana saturada
**justo al suspender la app**. WebKit congela la maquetación de una pestaña
dormida y puede dar cero o su tope por abajo sin que haya nada roto.

**El arreglo (v4.941):** `sePuedeMedir(document)`. Con la página oculta no se
mide, no se apunta, no se empuja y —lo importante de verdad— **no se recarga**.
Una recarga automática a espaldas del usuario con el móvil en el bolsillo
habría sido mucho peor que el aviso falso. Y si la app se duerme con un
episodio abierto, el episodio se descarta en vez de arrastrar el reloj: si no,
al volver diría «rota 17 min» una ventana sana desde el primer fotograma.

**Lo que se pierde:** un bloqueo real que empiece y se quede dormido deja de
contarse. No importa: **para estorbar hay que estar mirando**.

**Lo que enseña, y es lo caro:** en la cabecera de `ventanaRota.ts` estaba
escrito, con todas las letras, *«aquí no hay falsos positivos que puedan
estorbar a nadie trabajando»*. Era un razonamiento correcto sobre una premisa
incompleta —una ventana sana **y a la vista** no mide cero— y la coletilla que
faltaba tardó tres episodios en aparecer. Un detector que sólo se ha visto
acertar no está validado; hace falta verlo **fallar** para saber dónde están
sus bordes.

Y una lección de método que vale para todo el diario: **el silencio también es
un dato**. Lo que delató el falso positivo no fue ninguna línea, fue la
ausencia de las líneas que un episodio real habría escrito. Por eso se añadió
el aviso cada 30 s en la v4.935 — y por eso valía la pena.

---

## Guardar bloqueado por una foto a medias (21/12/2026)

**Qué pasó**, en el diario de la escala `980aa28a`:

```
12:48:52 [error]    Background upload error: Fetch is aborted
12:49:10 [guardado] Guardar bloqueado: 2 subida(s) a medias
12:52:19 [error]    Background upload error: Fetch is aborted
```

Con la cobertura de plataforma yendo y viniendo, dos fotos se abortaron a
medias y **el botón Guardar dejó de funcionar**. El agente dejó la escala
abierta a propósito, fiándose de la copia del móvil. Sus palabras: *«yo en ese
caso dejé la app ahí porque sé que la app guardaría en local la info»*.

Y tenía razón. **Eso es justo lo que delata el fallo: el motivo del bloqueo ya
no era cierto.**

### El bloqueo protegía algo que ya estaba protegido tres veces

El `return` llevaba ahí dos años con este razonamiento: *«la miniatura de un
adjunto es una previsualización local; guardar ahora lo dejaría fuera de la
escala»*. Pero entretanto se añadieron tres redes que lo desmienten:

1. **El guardado inmediato al cambiar los adjuntos** (`TurnaroundForm.tsx`,
   efecto sobre `adjuntos`): cuando la subida termina, la lista de URLs cambia
   y la escala **se guarda entera sola**. La foto entra se hubiera guardado
   antes o no.
2. **El borrador del móvil** (`flushDraft`), que corre siempre.
3. **La copia en IndexedDB** más «Recuperar archivos».

O sea: el bloqueo no salvaba la foto —ya estaba salvada por tres vías— y a
cambio costaba **lo único que no se recupera, que son las horas de una escala
en puerta**.

**El arreglo (v4.942):** se avisa, y se guarda. El toast dice cuántos archivos
siguen subiendo y que entran solos al terminar.

### Y por qué no abrió la válvula de seguridad

Había una válvula desde el 03/12 —soltar el contador si llevaba más de 3 min
atascado— y **no abrió**. Medía mal: miraba *el tiempo que el contador llevaba
quieto*, no la edad de cada subida. Con **dos** fotos en vuelo se turnaban para
reiniciar el plazo, así que el contador nunca llegaba a estar tres minutos
quieto y la subida atascada no se soltaba jamás.

Ahora `uploadTracker` guarda **la hora de inicio de cada subida** y suelta las
que pasan de tres minutos, se mueva lo que se mueva a su lado. Hay una prueba
que reproduce el caso de dos fotos y que con el código viejo falla.

**Lo que enseña:** una protección que se escribió cuando el resto no existía
puede quedarse obsoleta sin que nadie la toque, y entonces ya no protege: sólo
estorba. Y una válvula de seguridad **que nunca ha llegado a abrir no está
probada**: la del 03/12 pasaba sus pruebas y llevaba 18 días sin servir para
nada, porque todas las pruebas eran de una sola subida.

## La W61701 (22/12/2026): lo que enseñó la primera escala real con las horas

La primera escala de verdad con el interruptor de la fase 3 encendido. Wizz en
puerta, 08:21 a 10:57, 33 filas en el registro. El cotejo contra la escala
salió **limpio**: las 15 claves de hora anotadas coincidían una a una con lo
que tenía `times`, y la corrección en vivo quedó escrita tal como pasó —09:37
en Inicio Carga, borrado once segundos después, y la misma hora puesta en
Inicio Descarga, que era su sitio.

Pero una cosa es que lo anotado sea correcto y otra que esté todo.

### 1. Tres horas que no llegaron al registro

2ª Muelle (10:17), 3ª Muelle (10:24) y Cierre Puertas Bodega (10:32) estaban en
la escala y no en el registro.

`anotarBloques` pedía la rejilla con `getTimeFieldsForAirline`, que es **el
selector heredado**: hoy sólo lo usan FedEx y Amazon, y para el resto la
pantalla se pinta con `getArrivalFields` + `getDepartureFields`. Los dos
listados llevaban años separados. El PDF ya había pagado exactamente este
error —le faltaban entre 7 y 11 campos por aerolínea— y de ahí nació
`getEscalaTimeFields`, con su comentario explicándolo.

O sea que el aviso estaba escrito, en el mismo fichero, cinco líneas más
abajo de la función que elegí. **No basta con que una trampa esté
documentada: hay que leer la documentación antes de elegir, no después de
caerse.**

Los muelles de más son harina de otro costal: 2ª, 3ª y 4ª no están en
*ningún* selector, porque la pantalla los añade con el botón «+» que cuelga de
1ª Muelle. El registro se los añade ahora por su cuenta. **El PDF sigue sin
exportarlos** — queda apuntado.

### 2. Seis filas que no decían nada

Avi de llegada «no», avi de salida «no», acu «no», asu «no», correo «no»,
cargo «no». Seis filas en la primera pasada de cada escala, para decir que
seis casillas están como nacen.

Una casilla sin marcar no es un dato. Ahora `false` sale vacío, igual que una
hora borrada, y desmarcar una que estaba marcada **sí** deja su fila: eso sí
es un dato, dice «ya no». Lo que no deja fila es lo que nunca estuvo.

### 3. Un duplicado entre 33

`wizz-hold-a32132 = 16BY`, dos veces, el mismo `anotado_en` al milisegundo.

La marca de agua y la pregunta al servidor comparan con lo que **ya está**
anotado; ninguna de las dos mira la tanda contra sí misma. Si `valores` trae
dos veces el mismo campo con el mismo instante, salen dos filas de un solo
`insert` y no hay marca que lo pare. Campo más instante es la identidad de una
anotación, así que ahora se manda una sola por llave.

Esto tapa el duplicado que nace dentro de un guardado. El que naciera de dos
guardados a la vez sólo lo cierra del todo un índice único en la base, y eso
va aparte.

### 4. «Error saving: [object Object]»

09:21:34. La escala W61701 tiene `created_at` a las 09:21:34.579: **el INSERT
entró y el formulario lo dio por fallido.** Es el escenario del 17/12 que
duplicaba escalas, y esta vez no duplicó nada —no hay más que una fila
W61701 del 22/12— porque la escala se crea con el identificador que ya tiene
el móvil y el reintento choca con la clave primaria. La red de seguridad del
17/12 hizo su trabajo.

Lo que no se puede saber es **qué** falló, porque el diario escribió «[object
Object]». `decirElFallo` existe desde el 06/12 para esto exacto, y estaba
usado en un solo sitio de toda la app; el enganche de `console.error` —que es
por donde entra casi todo lo que se lee de un fallo— seguía con su propio
`JSON.stringify` y no tenía ni una prueba. Además `decirElFallo` se fiaba del
mensaje de cualquier `Error`, y un `Error` también puede traer de mensaje el
resultado de pegar un objeto a un texto.

**La lección:** un arreglo que no se aplica en todas partes no es un arreglo,
es una nota. Y la pieza por la que entra la información es justo la última que
se queda sin pruebas, porque parece fontanería.

## Los duplicados no eran de la tanda: eran de dos guardados a la vez (22/12/2026)

El día entero, cuatro escalas. La primera lectura —una sola escala, un solo
duplicado— apuntaba a que la tanda se repetía a sí misma, y así se arregló.
Con las cuatro escalas delante, eso era falso.

| Escala | Filas | De más |
|---|---|---|
| W61701 | 33 | 1 |
| A3700 | 30 | 1 |
| EW9510 | 5 | 0 |
| PC1101 | 68 | **10** |

Lo que lo deja probado es el `creado_en` del servidor, que dice cuándo entró
cada fila. En la PC1101, cuatro horas con el mismo `anotado_en` aparecen tres
veces:

```
13:22:50.141  gpuOn · stairsTime · unloadingEnd · firstBag
13:22:50.235  gpuOn · stairsTime · unloadingEnd · firstBag     ← 94 ms después
13:29:03.780  gpuOn · stairsTime · unloadingEnd · firstBag     ← 6 MINUTOS después
```

Tres inserciones distintas de las mismas cuatro filas. Y en la W61701, el par
está a 71 ms. **Son dos cosas, no una.**

### Lo de los milisegundos: dos guardados a la vez

`registrarAnotaciones` puede entrar dos veces a la vez —autoguardado y
guardado a mano, o el efecto de los adjuntos— y las dos leen la misma marca
de agua, preguntan al servidor lo mismo y ninguna ve lo que la otra está a
punto de insertar. La marca no puede pararlo porque todavía no ha subido.

Ahora se ponen en fila por escala: el segundo espera y lee la marca ya movida.
No se descarta, se espera, porque el segundo puede llevar un campo que el
primero no llevaba.

### Lo de los seis minutos: la marca de agua bajaba

Para volver a mandar algo seis minutos después, la marca tenía que haber
retrocedido por debajo de ese instante. Y retrocedía:

```ts
guardarMarca(escalaId, marcaMasAlta(candidatos, marca));   // escribía siempre
```

Dos guardados simultáneos leen la misma marca y cada uno escribe al terminar
la más alta **de sus propios candidatos**. Si el que termina el último llevaba
menos campos, o más viejos, su marca es más baja y **pisaba la buena**. A
partir de ahí, todo lo que quedaba entre las dos marcas volvía a mandarse.

Ahora la marca no retrocede, y se impide donde no hay forma de saltárselo:
dentro de `guardarMarca`.

### Y por qué el índice único no se podía crear todavía

Era lo primero que iba a hacerse en la base, y habría atascado el registro.

Un `insert` de Postgres es todo o nada: **una sola fila que ya estuviera
tumbaría la tanda entera**, la marca no avanzaría, y las filas nuevas de esa
misma tanda no entrarían nunca. La protección contra duplicados habría
provocado un atasco permanente, y encima sólo en las escalas que ya tuvieran
uno.

Por eso ahora se manda con `upsert` + `ignoreDuplicates` (`on conflict do
nothing`): las que ya están se ignoran, las nuevas entran, y la tabla sigue
sin necesitar permiso de UPDATE. **El orden importa: primero la app, después
el índice.**

**La lección:** un duplicado y veintidós duplicados no son el mismo fallo. Con
una escala, la explicación más simple encajaba y era la equivocada; lo que la
descartó fue mirar el `creado_en`, o sea **cuándo lo recibió el servidor**, no
cuándo dice el móvil que se escribió. Al diagnosticar concurrencia, la hora
del que la sufre vale menos que la del que la ve llegar.

## La W9001 (22/12/2026): lo que enseñó la primera escala de prueba

Escala inventada en producción con el usuario `pruebas@devavel.com`, Wizz
Air A321, doce horas y los interruptores del registro encendidos. Salió
bien lo que se iba a comprobar y salieron tres cosas que no se buscaban.

**Lo que se comprobó y está bien.** `tiempos.dock2`, `tiempos.dock3` y
`tiempos.cargoDoorsClosed` dejan su fila. Catorce filas, trece campos,
**cero duplicadas** con el índice único puesto. Ninguna fila de «no»: de
las siete casillas de sí/no de la escala, las seis que nadie tocó no
dejaron nada, y la que se marcó y se desmarcó dejó dos filas, `sí` y
luego vacía, con veintiún segundos entre una y otra.

**1. El interruptor está apagado en cada aparato nuevo.** La primera
pasada no anotó ni una fila, y no era un fallo del código:
`tiempos-al-registro` vive en el `localStorage` de cada móvil y nace
apagado. El móvil del usuario lo tiene encendido; cualquier otro, no. O
sea que hoy el registro de horas sólo existe en los aparatos donde
alguien lo encendió a mano, y eso la fase 5 no lo soporta.

**2. `pushBackTime` tampoco salía en ninguna rejilla.** La escala guardó
`pushBackTime: "10:30"` y el registro no tenía la fila. Lo añade
`getPushBackField()`, una función suelta que ningún selector llama —
exactamente el mismo agujero que los muelles, encontrado una semana
después y por el mismo método: comparar lo que hay en la escala contra lo
que hay en el registro, campo a campo.

**3. La protección apagaba el registro entero.** Al saltar, el guardado
automático se iba con un `return` antes de llamar a `anotarBloques`, así
que mientras el aviso estaba puesto no se anotaba nada de nada. En la
A3700 y la W61701 del 22/12 eso fueron dos horas de trabajo que no
llegaron a ninguna parte. No tenía por qué: `anotaciones` sólo añade
filas, nunca borra ni pisa ninguna, y por construcción no puede causar el
daño del que esa protección defiende.

**La lección.** Un campo que la pantalla añade por su cuenta no existe
para nada que lea la rejilla — ni el PDF, ni el registro. Van tres:
`dock2`, `dock3` y `pushBackTime`. La forma de encontrarlos no es leer
código, es coger una escala real y restar.

## La auditoría de campos (23/12/2026): lo que no llegaba al papel

Se repasó, campo por campo, qué registra la app y qué sale por cada salida:
el registro por bloques, el PDF de la escala y la hoja de Control de Rampa.
No a ojo: cruzando las 86 claves con dato real de las 1.595 escalas de
producción contra lo que cada salida sabe pedir.

**El patrón.** La pantalla tiene varios botones «+» que añaden campos sobre la
marcha —muelles, jardineras, ristras, reediciones de la LIR—. Ninguno de esos
campos está declarado en ninguna rejilla: los inventa la pantalla al pulsar.
Cada salida se había ido enterando de unos y no de otros, y **ninguna de las
tres los tenía todos**:

| Familia | Escalas con dato | Registro | PDF | Control Rampa |
|---|---:|:---:|:---:|:---:|
| Muelles 2ª-4ª | **264** | sí | **NO** | **NO** |
| Jardineras 2ª-6ª | 9 | **NO** | sí | sí |
| Ristras 2ª-4ª (Amazon) | — | **NO** | sí | **NO** |
| Reediciones de LIR | 13 | **NO** | sí | sí |
| Recuento de un sí/no | 7 | sí | **NO** | sí |
| Datos y horas del ACU | 8 | **NO** | **NO** | **NO** |

Doscientas sesenta y cuatro escalas tenían una hora de 2º Muelle que **no ha
salido nunca en un documento**. Se arregló en el registro el 22/12 y el propio
código dejó escrito que el PDF arrastraba el mismo hueco; nadie fue a taparlo.

**Y dos que se imprimían mal, en todas las aerolíneas.** El ACU tiene su
propio `type`, y el PDF sólo trataba `boolean` y `boolean-text`: todo lo demás
caía en la rama de texto. Con un booleano dentro, esa rama imprime **`true`**.
Lo mismo con Tránsitos. Y cuando no había, en vez de «NO» ponía «—».

**Lo que se hizo.** Una sola función, `camposQueCuelgan`, que dice qué cuelga
de cada campo, y la usan las tres salidas. Es la misma decisión que se tomó en
su día cuando el PDF dejó de tener su lista propia y pasó a llamar a
`getEscalaTimeFields`. De paso, las filas de horas del PDF salieron a una
función con nombre para poder probarlas: hasta ese día no tenían ni una
prueba, y es el sitio donde se decide qué datos de la escala acaban en papel.

**La lección, que es la de siempre y van tres veces.** Dos listas que deben
decir lo mismo acaban diciendo cosas distintas. No se arregla sincronizándolas;
se arregla dejando una. Y el método para encontrarlo no es leer el código: es
sacar de la base de datos las claves que tienen dato de verdad y restar.
