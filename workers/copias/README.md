# Copias de seguridad fuera de Supabase

Saca los datos de Supabase y los deja **cifrados** en un cubo de R2, que es
otro proveedor. Lo dispara el reloj de Cloudflare: diaria, semanal y mensual.

## Por qué, en una línea

Las copias que hace Supabase están dentro de Supabase. No protegen del caso
del que hay que protegerse: que el problema sea la propia cuenta. Una copia
que vive en la misma casa que el original no es una copia de seguridad.

## Desplegarlo (lo lanzas tú, desde tu terminal)

**Siempre con `--config ./wrangler.toml`.** Sin eso wrangler se va a buscar el
`wrangler.jsonc` de la raíz —el de la app— aunque estés metido en esta
carpeta, y acabas redesplegando la app. Es la misma trampa que en `fotos`.

Estando en `workers/copias`:

**1. Crear el cubo.** En jurisdicción European Union, igual que el de fotos.
Aquí importa más, porque una copia lleva los datos de toda la plantilla:

    npx wrangler r2 bucket create v2avel-copias --jurisdiction eu

**2. Generar la clave de cifrado.** Sale por pantalla una sola vez:

    node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

Guárdala en tu gestor de contraseñas **antes** de seguir. Si se pierde, las
copias no se pueden abrir, y entonces no son copias de nada.

**3. Dar de alta los secretos.** Te los pide uno a uno y no quedan en git:

    npx wrangler secret put SUPABASE_SERVICE_ROLE --config ./wrangler.toml
    npx wrangler secret put COPIAS_CLAVE          --config ./wrangler.toml
    npx wrangler secret put ESTADO_SECRETO        --config ./wrangler.toml

`SUPABASE_SERVICE_ROLE` está en el panel de Supabase, en *Project Settings →
API*. Se salta todas las políticas de fila: es la única forma de leer las
tablas enteras, y por eso vive sólo aquí y nunca en la app.

`ESTADO_SECRETO` es cualquier cosa larga que te inventes. Sin él, `/estado` no
contesta a nadie.

**4. Publicar:**

    npx wrangler deploy --config ./wrangler.toml

Tiene que nombrar `v2avel-copias (eu)` entre los bindings y los tres relojes.
Si en vez de eso habla de `assets` o de `dist`, ha cogido la configuración
equivocada: páralo.

**5. Probar una copia a mano, sin esperar a mañana:**

    npx wrangler dev --remote --test-scheduled --config ./wrangler.toml

y en otra terminal, con el puerto que diga («Ready on http://localhost:8788»):

    curl --max-time 580 "http://localhost:8788/__scheduled?cron=0+1+*+*+*"

`/__scheduled` **sólo existe bajo `wrangler dev --test-scheduled`**. Contra el
Worker desplegado no hay forma de disparar el reloj a mano: ahí se espera a la
hora o se mira `/estado`.

El resultado NO sale en el `curl`, que contesta «Ran scheduled event» tanto si
la copia ha ido bien como si ha reventado. Sale en la terminal del servidor, y
tiene que ser una línea como
`[copias] diaria 2026-12-23: 29067 filas, 44.4 MB, 28 tablas`.

Si sale `FALLÓ la copia`, el mensaje dice exactamente qué ha pasado. Y si no
sale ninguna de las dos, mira que no tengas **dos servidores abiertos** en
puertos distintos y hayas disparado contra el que no es: pasa, y despista un
buen rato.

**6. Blindar las mensuales contra borrados.** Esto es lo que hace que un fallo
de hoy no se coma la copia buena del mes pasado:

    npx wrangler r2 bucket lock add v2avel-copias mensuales-intocables copias/mensual/ \
      --retention-indefinite -J eu

Los *bucket locks* bloquean sobrescrituras y borrados pero **no** impiden
subir objetos nuevos, que es justo lo que necesitamos.

**7. Podar las diarias**, que si no se acumulan:

    npx wrangler r2 bucket lifecycle add v2avel-copias caducar-diarias copias/diaria/ \
      --expire-days 30 -J eu

Si una regla de caducidad y un bloqueo se pisan, **gana el bloqueo**. Por eso
el bloqueo va sobre `copias/mensual/` y la caducidad sobre `copias/diaria/`:
cada uno en su prefijo y no se estorban.

## Vigilar que siguen saliendo

    curl -H "x-copias-clave: <ESTADO_SECRETO>" https://copias-v2avel.<...>.workers.dev/estado

Devuelve la última copia de cada cadencia, y dice «(a medias)» si le falta la
marca `COMPLETA`. **Unas copias que fallan en silencio son peor que ninguna**,
porque se cuenta con ellas: merece la pena mirar esto de vez en cuando.

## Abrir una copia sin tocar la base de datos

Esto es lo que lo separa de restaurar. Para contestar «qué pasó en marzo» no
hay que machacar lo de hoy.

Bájatela y ábrela. La clave se pide por teclado y no se ve: así no se queda
en el historial. Hazlo en una terminal de verdad, no pegándola en un chat.

    node scripts/bajar-copia.ts --carpeta copias/diaria/2026-12-24T0100

    # Qué lleva y qué no
    node scripts/leer-copia.ts --carpeta copias-descargadas/diaria/2026-12-24T0100 --manifiesto

    # Las escalas de aquel día, en CSV para Excel
    node scripts/leer-copia.ts --carpeta copias-descargadas/diaria/2026-12-24T0100 \
        --tabla turnarounds --csv

El lector **no sabe conectarse a Supabase**: no tiene el código para hacerlo.
Así no hay forma de que una equivocación con los parámetros acabe escribiendo
en producción.

Si renombraste la carpeta al bajarla, el fichero no se abre (la ruta entra en
la comprobación). Se arregla diciéndole cuál era:

    node scripts/leer-copia.ts --carpeta ~/Descargas/lo-de-marzo \
        --ruta-original copias/diaria/2026-03-01 --manifiesto

## Restaurar, el día malo

**Siempre en un proyecto de Supabase nuevo y vacío, nunca encima del que hay.**

1. Crea el proyecto y pásale, en orden de nombre, todo `supabase/migrations/`.
   Eso levanta las tablas, las políticas y las funciones.
2. Baja la copia (arriba) y conviértela en SQL:

       node scripts/restaurar-copia.ts --carpeta copias-descargadas/diaria/2026-12-24T0100

3. Ejecútalo con `psql` contra el proyecto NUEVO. Va en una sola transacción:
   o entra entero y cuadra con el manifiesto, o no entra nada.
4. **Borra el `.sql`**: lleva los datos de la plantilla sin cifrar.
5. A mano: la contraseña de ARION, las cuentas de acceso, las funciones de
   `supabase/functions` y la tarea de `pg_cron` que sincroniza ARION cada 15
   minutos (`sync-arion-every-15min`), que no está en las migraciones porque
   lleva una credencial dentro.

El SQL se protege solo: si donde lo ejecutas ya hay escalas o usuarios, se
niega y no toca nada.

## Qué protege esto y qué no

| | |
|---|---|
| Se pierde el proyecto de Supabase | **Cubierto.** Las copias están en Cloudflare. |
| Alguien borra una tabla o lanza un `UPDATE` sin `WHERE` | **Cubierto** desde la copia de la noche anterior. |
| Se filtra el acceso al cubo | **Los ficheros son ilegibles:** van cifrados y la clave no está ahí. |
| Alguien con acceso al cubo quiere destruir el histórico | **Cubierto en las mensuales** por el bloqueo del paso 6. |
| Se pierde la clave de cifrado | **NO cubierto.** Las copias no se pueden abrir. Guárdala fuera. |
| Hace falta recuperar las cuentas de acceso | **NO cubierto.** Ver abajo. |
| Hacen falta las fotos | **NO cubierto.** Están en el cubo de fotos. |

### Lo que NO entra, y es a propósito

- **Las cuentas de acceso.** Viven en el esquema `auth` de Supabase y esta vía
  sólo ve `public`. Al restaurar, `profiles` y `user_roles` apuntarían a
  cuentas que hay que volver a crear. Para eso hace falta la exportación
  propia de Supabase, que es otra tarea pendiente.
- **Las credenciales de ARION.** Una copia filtrada de hace dos años daría
  acceso a ARION. Se vuelven a escribir a mano al restaurar: es un minuto.
  Son dos sitios: `arion_credentials`, que no se copia, y la columna `password`
  de `arion_config`, que va vacía. **Las copias hechas antes de desplegar ese
  cambio sí llevan la segunda**, cifrada.
- **Las fotos.** Están en `v2avel-fotos` y en Storage. La copia guarda las
  rutas, no las imágenes.
- **`scheduled_flights` en la diaria y la semanal.** Son 150 MB de los 215 de
  toda la base de datos y es la caché de ARION, que se rellena entera cada
  día. A diario serían 4,5 GB al mes por datos que se regeneran solos. Va en
  la mensual: doce fotos al año por si ARION deja de servir esa ventana.

### Y una cosa que no se puede hacer

No existe en R2 un permiso de **sólo escritura**: lo más cerrado es «leer y
escribir». Así que no se puede dar al Worker una credencial que suba y no
pueda leer. Lo que hay en su lugar:

- El cubo se enlaza por dentro de Cloudflare, así que **no hay ninguna
  credencial de R2 en ninguna parte** que se pueda filtrar.
- El Worker **no tiene ninguna ruta para bajarse una copia**. La única que
  contesta es `/estado`, y devuelve fechas.
- Las copias van cifradas, así que leerlas sin la clave no sirve de nada.
- Las mensuales están bloqueadas contra borrado.

## Lo que falta por hacer

**Probar una restauración con una copia real.** El 24/12/2026 se ensayó el
camino entero en local con datos inventados: 9.425 filas en 29 tablas, y las
29 salieron iguales. Falta hacerlo con una copia de verdad, en un proyecto de
Supabase aparte. Es lo que más se salta todo el mundo y lo único que convierte
una copia en un seguro.
