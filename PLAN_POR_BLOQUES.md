# De una escala entera a bloques con autor

Plan para que la app deje de funcionar como un formulario que se envía y pase
a funcionar como un registro: muchas anotaciones pequeñas, cada una con su
autor, que varias personas meten a la vez desde varios móviles y que se van
viendo según se escriben.

Escrito el 20/12/2026. Nada de esto se toca sin aprobar la fase.

---

## 1. Por qué hay que cambiarlo

No es una preferencia de diseño. Son tres cosas medidas.

### Una escala es una sola fila con un bloque JSON dentro

La escala W46729 de esta mañana, leída del servidor:

```
field_values (lista JSON de 11 campos):  52.937 bytes
```

### Cada campo reescribe la escala entera

`src/hooks/useTurnarounds.ts`, `updateTurnaround`:

```sql
UPDATE turnarounds
   SET flight_number = …, times = …, field_values = <los 52 KB enteros>, observations = …
 WHERE id = '30151736-…'
```

Los once campos de bodega que se rellenaron entre las 09:09:48 y las 09:11:15
del 20/12 fueron **once reescrituras completas**. No hay control de
concurrencia: sólo `.eq('id', id)`. Si dos móviles guardan a la vez, el segundo
pisa al primero entero y en silencio, y ninguno de los dos se entera.

### Una escala pertenece a una persona

Políticas vigentes sobre `public.turnarounds` (migración
`20260529115305_…`): ver, crear, actualizar y borrar **sólo las propias**, con
`auth.uid() = user_id`. Los administradores ven y actualizan todas
(`20260208081619_…`). O sea que hoy un segundo agente no puede ni *leer* la
escala que está rellenando otro.

### Y el autor ya está cableado y vacío

`updatedBy` existe en `FieldValue` (`src/types/turnaround.ts:177`), se arrastra
por `useTurnarounds`, por `useOfflineSync` y por `TurnaroundForm`… y **no se
escribe en ningún sitio**. En la escala de esta mañana, los once campos salen
sin autor.

### Resumen

Trabajar desde dos sitios a la vez no es difícil hoy: es imposible por tres
sitios distintos a la vez. El permiso no deja, el modelo de datos no deja, y la
forma de guardar destruiría el trabajo del otro.

La app está construida como un **editor de documentos** —un formulario grande
que es tuyo y que se envía— cuando el trabajo es un **registro**.

---

## 2. A dónde vamos

Una tabla nueva, una fila por anotación, **sólo se inserta, nunca se
modifica**. Una corrección es una fila nueva que anula a la anterior.

```
anotaciones
  id            uuid
  escala_id     uuid      → turnarounds(id)
  bloque        text      'bodegas' | 'tiempos' | 'equipos' | 'personal' | …
  campo         text      el fieldDefinitionId de hoy
  valor         text
  autor_id      uuid      por defecto auth.uid() — no lo pone el móvil
  autor_nombre  text      el display_name del perfil, congelado al escribir
  creado_en     timestamptz cuándo llegó al servidor
  anotado_en    timestamptz cuándo lo escribió el agente en su móvil
  anula_a       uuid null → anotaciones(id), si es una corrección
  dispositivo   text null  para cruzar con el diario cuando algo falle
```

`anotado_en` y `creado_en` no son lo mismo y la diferencia importa: con la cola
sin conexión pueden ir horas entre una y otra. **Qué valor vale lo decide
`anotado_en`**, la hora del móvil, porque lo que el agente escribió después es
lo que manda, llegue cuando llegue.

Lo que sale de ahí, casi de regalo:

- **Dos o tres sitios a la vez.** Dos personas en campos distintos no comparten
  fila: no pueden chocar. En el mismo campo salen dos filas, vale la última por
  `creado_en`, y **se ven las dos y de quién es cada una**.
- **El autor de cada cosa**, en la fila, imposible de perder. Y `autor_id` lo
  pone la base de datos con `auth.uid()`, no el móvil: no se puede falsear.
- **Se va viendo mientras se registra.** Realtime de Supabase sobre la tabla
  filtrado por `escala_id`.
- **Historial gratis.** Qué había antes, quién lo cambió y cuándo, sin
  reconstruirlo a mano como ahora.
- **Sin conexión, bien.** Una cola de inserciones se reproduce en cualquier
  orden y nunca entra en conflicto. La cola de hoy reproduce reescrituras
  completas, que es justo lo que no se puede fusionar.
- La fila de `turnarounds` se queda con lo que identifica la escala: vuelo,
  fecha, aerolínea, puesto. Pequeña.

### De paso, la ventana

El fallo del 18 y el 20 de diciembre (ver `HISTORIAL_DE_FALLOS.md`) es que
WebKit publica un alto de ventana imposible y entonces los toques no aterrizan
en ningún sitio. La app no lo provoca, pero **se expone de más**: 47 usos de
`h-screen`/`min-h-screen` (o sea `100vh`), 13 elementos `fixed`/`sticky`, 12
con `backdrop-filter`. Todo eso se mide contra el viewport.

Una página en flujo normal —el documento desplazándose con el cuerpo, sin
paneles de alto fijo, sin barras flotando por encima— se sigue viendo mal si
WebKit satura, pero **los toques siguen llegando**, porque el acierto del dedo
se calcula contra el documento. Al partir el formulario en bloques, cada bloque
pasa a ser su propia pantalla en flujo normal. El arreglo de la ventana y el
cambio de arquitectura van en la misma dirección, y por eso se hacen juntos.

---

## 3. Las fases

Cada una se publica sola y no rompe lo anterior. Ninguna empieza sin aprobar.

### Fase 0 — Que el autor empiece a acumularse (sin tocar la base de datos)

**Hecha y publicada el 20/12/2026 (v4.936).**

Rellenar `updatedBy` con el id de quien escribe, en los dos únicos sitios donde
se construye un `FieldValue`: `AirlineTabs.handleFieldChange` y
`AirEstWeightBalance`. El id se toma de un firmante que el proveedor de sesión
mantiene al día, así no hay que pasar props por medio formulario.

- No hay migración, no hay columna nueva, no cambia nada en pantalla.
- A partir de la publicación, **cada campo que se toque queda firmado**.
- Es reversible: si molestara, se deja de escribir y ya está.

Lo que **no** resuelve: el id lo pone el móvil, así que todavía es declarativo.
En la fase 1 lo pone la base de datos.

### Fase 1 — La tabla, los permisos y el tiempo real, escribiendo en paralelo

**Hecha el 21/12/2026 (v4.937). Falta ejecutar la migración.**

- Migración con la tabla `anotaciones`, sus índices y sus políticas:
  `supabase/migrations/20261221090000_anotaciones_por_bloque.sql`. **A ejecutar
  a mano.** Hasta que no se ejecute, la app intenta anotar, la base de datos lo
  rechaza y no pasa nada más: el guardado de siempre sigue igual.
- Cada guardado de campo **inserta su anotación y además sigue escribiendo el
  bloque de siempre** (`src/lib/anotaciones.ts`). Para los agentes no cambia
  nada.
- Realtime encendido y callado (`src/hooks/useAnotacionesEnVivo.ts`): lo que
  llegue de otro móvil se deja en el diario, sin pintar nada. Suscribirse es la
  mitad difícil; pintar es la fácil.
- La comprobación de que las dos escrituras coinciden está en
  `src/utils/cotejarAnotaciones.ts`.

**Qué cubre esta fase y qué no.** Sólo lo que hoy vive en `field_values`: los
bloques `bodegas`, `equipaje` y `pesos`. Las horas van en su propia columna
(`times`) y los equipos, el personal y la meteo ya tienen sus propias tablas;
esos entran en la fase 3.

**Cómo sabe qué anotar, sin guardar un «antes».** Comparar con una copia
anterior es justo lo que ya falla hoy: dos móviles con copias distintas. Como
cada campo lleva su `updatedAt`, basta con una marca de agua por escala en el
móvil y mandar lo que sea más nuevo. Si la inserción falla, **la marca no
avanza** y se reintenta en el siguiente guardado. Eso es lo que está probado con
más cuidado: que un error de Supabase —que llega devuelto, no lanzado— no mueva
la marca y se lleve por delante las anotaciones de esos campos para siempre.

### Para cerrar la fase 1

1. ~~Ejecutar la migración.~~ Hecho el 21/12/2026.
2. ~~Trabajar una escala normal.~~ Hecho con el usuario de pruebas.
3. ~~Cotejar las dos escrituras con datos reales.~~ **Cero discrepancias en
   los 11 campos.** Ver «La fase 1, comprobada con datos reales» en
   `HISTORIAL_DE_FALLOS.md`.

**Fase 1 cerrada el 21/12/2026.** Queda sin probar contra el servidor un solo
camino: que la marca de agua no avance cuando la inserción falla. Está cubierto
por pruebas unitarias.

Borrador de la migración (a ejecutar a mano, no se crea todavía):

```sql
create table public.anotaciones (
  id           uuid primary key default gen_random_uuid(),
  escala_id    uuid not null references public.turnarounds(id) on delete cascade,
  bloque       text not null,
  campo        text not null,
  valor        text not null default '',
  autor_id     uuid not null default auth.uid() references auth.users(id),
  autor_nombre text,
  creado_en    timestamptz not null default now(),
  anula_a      uuid references public.anotaciones(id),
  dispositivo  text
);

create index anotaciones_por_escala on public.anotaciones (escala_id, creado_en desc);
create index anotaciones_por_campo  on public.anotaciones (escala_id, campo, creado_en desc);

alter table public.anotaciones enable row level security;

-- Insertar: sólo en nombre propio.
create policy "firmar lo propio" on public.anotaciones
  for insert to authenticated with check (autor_id = auth.uid());

-- Leer: de momento, igual de estrecho que hoy (el dueño de la escala y los
-- administradores). Se abre en la fase 5, no antes.
create policy "leer las de mis escalas" on public.anotaciones
  for select to authenticated using (
    exists (select 1 from public.turnarounds t
             where t.id = escala_id and t.user_id = auth.uid())
  );

-- Nadie modifica ni borra una anotación: el registro es sólo de inserción.
```

### Fase 2 — Leer de la tabla nueva en un solo bloque — ESCRITA (v4.938)

Bodegas, que es el más pesado (529 compartimentos definidos en
`src/data/compartmentDefinitions.ts`). Se pinta desde `anotaciones`, con el
nombre del autor al lado de cada valor que no sea tuyo.

- Detrás de un interruptor: si algo sale raro en jornada, se vuelve al bloque
  JSON sin publicar nada.
- Aquí se ve por primera vez el comportamiento de blog.

| Qué | Dónde |
|---|---|
| El interruptor, con apagado por defecto | `src/lib/interruptores.ts` |
| Encenderlo y apagarlo desde el móvil | `src/components/admin/InterruptoresCard.tsx` |
| Leer el bloque y escuchar lo que llegue | `src/hooks/useBodegasDelRegistro.ts` |
| Mezclar registro y pantalla, y firmar | `src/lib/bodegasDelRegistro.ts` |
| Pintar el nombre bajo el campo | `src/components/turnaround/CompartmentsTable.tsx` |

**La regla que sostiene la fase: la anotación sólo gana si es más nueva que lo
que hay en pantalla.** Nunca al revés. Lo que el agente acaba de teclear y
todavía no se ha anotado es más nuevo que cualquier anotación anterior, así que
no se lo pisa nada; y a la misma hora empata y se queda lo de pantalla, porque
una anotación y el `updatedAt` de su campo salen del mismo toque.

La mezcla es sólo para PINTAR. Lo que se guarda sigue saliendo de `fieldValues`:
si la mezcla entrara en la escritura, una fila que llegara a destiempo acabaría
guardada como si la hubiera tecleado este móvil.

**Interruptor de aparato, no de cuenta.** Vive en el almacén local. El móvil que
dé problemas se apaga solo, sin tocar a los demás y sin necesitar cobertura para
bajarse una versión nueva — que es justo lo que no hay cuando hace falta.

**Comprobada contra el servidor el 21/12/2026** con el usuario de pruebas, en
la escala `2fda8d7f`:

| Comprobación | Resultado |
|---|---|
| Apagado | sin chip, sin firmas, **cero peticiones** a `anotaciones` |
| Encendido | **una sola** petición, chip `registro · 12` |
| Las once bodegas | idénticas, bodega 33 con `3DAA 2BG DAA`, total 5 |
| Escribir encima (`7BG FASE2`) | **no se pisó**: el registro tenía `NIL` más viejo |
| El interruptor del panel | guarda `sí` y la pantalla cambia sin recargar |

Y encontró un fallo de la fase 1: ver «Firmar el trabajo de otro» en
`HISTORIAL_DE_FALLOS.md`.

Los duplicados entre aparatos **también están arreglados** (v4.940): sin marca,
el móvil pregunta al servidor qué pares `(campo, hora)` tiene ya y manda sólo lo
que falte. Comprobado en vivo borrando la marca y volviendo a guardar: un GET y
un POST de **una fila**, donde antes entraban doce.

### Fase 3 — Bloque a bloque, y cada bloque su pantalla

Tiempos, equipos, personal, meteo, incidencias. Cada bloque que se migra deja
de ser un trozo del formulario de 2.063 líneas y pasa a ser su propia pantalla
en flujo normal, sin `100vh` ni barras fijas por encima.

`src/pages/TurnaroundForm.tsx` son 2.063 líneas **sin una sola prueba**. Cada
bloque que salga de ahí sale con las suyas.

#### Primer paso: las horas entran en el registro (v4.942)

Ningún bloque puede mudarse a su propia pantalla mientras sus datos no existan
en el registro, porque la pantalla nueva no va a leer del JSON de la escala.
Así que lo primero de la fase 3 es para las horas lo que la fase 1 fue para las
bodegas: **escribirlas en paralelo**, sin cambiar nada en pantalla.

Y resultó que las horas no son como las bodegas. Una bodega ya era un
`FieldValue`, con su `updatedAt` y su `updatedBy`; la fase 1 pudo anotarla tal
cual. **Las horas no saben cuándo se escribieron**: `times` es un objeto plano
de unas noventa claves que se reescribe entero y donde sólo está el valor. Sin
el cuándo no hay registro, porque lo que decide qué vale es `anotado_en`.

| Fichero | Qué hace |
|---|---|
| `src/lib/tiemposDelRegistro.ts` | Puro. Compara las horas de ahora con las de la última vez (`MemoriaDeTiempos`, en el almacén del móvil) y saca `FieldValue` con el id `tiempos.<clave>` |
| `src/lib/anotaciones.ts` | El bloque `tiempos`, reconocido por el prefijo |
| `src/lib/interruptores.ts` | El interruptor `tiempos-al-registro`, apagado por defecto |
| `src/pages/TurnaroundForm.tsx` | `anotarBloques` recibe las horas y, con el interruptor encendido, las añade |

Que salga como `FieldValue` es la decisión que lo sostiene todo: **la marca de
agua, la pregunta al servidor para no repetir, el filtro de no firmar lo ajeno
y el cotejo funcionan con las horas sin tocar una línea.**

Reglas que se fijaron con pruebas (39 en el módulo):

- Una hora que **no cambia conserva su instante**. Si volviera con la hora de
  ahora, pasaría por delante de la marca de agua en cada guardado y el registro
  se llenaría de filas idénticas: los duplicados del 21/12, otra vez.
- Una hora **borrada se anota**, con el valor vacío. Borrar una hora mal
  apuntada es media faena del turno, y si no se anotara el registro seguiría
  enseñando lo que el agente quitó.
- Una hora que **nunca tuvo valor no se anota**: serían ochenta filas vacías
  por escala.
- Una hora que **ya no está en la rejilla se conserva**: cambiar de modelo de
  avión a media escala no puede borrar del registro lo que se apuntó cuando sí
  se pedía.

**Lo que este paso NO resuelve, y está escrito en la cabecera del módulo:** la
memoria es de este aparato, así que un cambio que yo veo podría haberlo hecho
otra persona y aquí se firmaría con mi nombre. Hoy da igual —el RLS no deja a
nadie entrar en la escala de otro—, pero **el día que la fase 5 abra la lectura
esto se queda corto** y las horas necesitarán autoría de verdad. Con las
bodegas ese fallo sólo apareció cuando hubo dos aparatos; aquí se sabe de
antemano.

#### Probado en rampa: la W61701 del 22/12/2026 (v4.943)

Primera escala real con el interruptor encendido. Wizz en puerta, 33 filas,
17 de horas. **El cotejo salió limpio**: las 15 claves anotadas coincidían una
a una con lo que tenía `times`, y la corrección en vivo quedó escrita tal como
pasó —Inicio Carga a las 09:37, borrado once segundos después, y esa misma
hora puesta en Inicio Descarga, que era su sitio—. Eso es exactamente lo que
la fase 3 tenía que demostrar: que el registro cuenta la escala.

Y salió lo que no se ve en las pruebas:

| Lo que apareció | Por qué | Arreglado en |
|---|---|---|
| Tres horas sin fila: 2ª Muelle, 3ª Muelle, Cierre Puertas Bodega | La rejilla se pedía con `getTimeFieldsForAirline`, el selector **heredado**; la pantalla usa `getEscalaTimeFields` | v4.943 |
| Seis filas de sí/no en «no» por escala | Una casilla sin marcar no es un dato; ahora `false` sale vacío | v4.943 |
| **22 filas duplicadas** en 4 escalas (10 de ellas en la PC1101) | **Dos guardados a la vez**, más una marca de agua que podía retroceder | v4.943 |

Los muelles de más (2ª, 3ª, 4ª) no los lista **ningún** selector: la pantalla
los añade con el botón «+» de 1ª Muelle. El registro se los añade por su
cuenta; **el PDF sigue sin exportarlos**, y eso se arregla en su sitio.

#### Y la base de datos, en este orden

El índice único iba a ser lo primero y habría sido un error. **Primero la app,
después la limpieza, y el índice el último.**

Con la v4.942 todavía en el móvil, un `insert` al que el índice rechace una
sola fila tumba la tanda entera —en Postgres o entran todas o ninguna—, la
marca no avanza y las filas nuevas de esa tanda no entran nunca. La protección
provocaría el atasco. La v4.943 manda con `on conflict do nothing`, y por eso
tiene que estar arriba antes.

Y el índice **no se puede crear mientras haya duplicados**: hay 22 filas de
más en 206 (10 de la escala de pruebas del 21/12, 12 de las escalas del 22).
Las del 21/12 se guardaban como prueba del fallo; esa prueba ya está escrita
en `HISTORIAL_DE_FALLOS.md`, que es donde tiene que vivir.

```sql
-- 1. Sobra todo menos la primera de cada (escala, campo, instante).
with sobran as (
  select id from (
    select id, row_number() over (
      partition by escala_id, campo, anotado_en order by creado_en, id
    ) as n
    from public.anotaciones
  ) t where n > 1
)
delete from public.anotaciones where id in (select id from sobran);

-- 2. Y ya no vuelve a pasar, venga de donde venga.
create unique index if not exists anotaciones_una_por_campo_e_instante
  on public.anotaciones (escala_id, campo, anotado_en);
```

### Fase 4 — Dejar de escribir el bloque JSON

Cuando todos los bloques leen y escriben anotaciones, se deja de escribir
`field_values`. La columna se queda un tiempo como está, de sólo lectura, por
si hay que mirar atrás. La fila de la escala encoge a lo que la identifica.

### Fase 5 — Permisos

Quién lee una escala, quién escribe en ella, quién la cierra. Es lo último a
propósito: abrir la lectura antes de que el modelo esté en su sitio sería
abrirla sobre el modelo viejo.

---

## 4. Riesgos y cómo se vuelve atrás

| Riesgo | Cómo se corta |
|---|---|
| La doble escritura dobla las peticiones en jornada | La anotación es una inserción de unos cientos de bytes frente a una reescritura de 52 KB: baja el tráfico, no lo sube |
| Una fase deja la app inservible en rampa | Cada fase va detrás de interruptor y se publica fuera de hora punta |
| Se pierde trabajo durante la migración | La doble escritura mantiene el bloque JSON intacto hasta la fase 4 |
| Discrepancia entre las dos escrituras | La fase 1 no se cierra sin la comprobación que las compara campo por campo |
| Realtime consume datos de más en el móvil | Se suscribe sólo a la escala abierta, y sólo con servidor alcanzable |

Regla que no cambia: todo campo nuevo va a la base de datos por escala, entra
en la protección de recuperación y funciona con el código de salida (o el de
llegada y salida).
