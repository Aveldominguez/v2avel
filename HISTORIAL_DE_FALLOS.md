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
