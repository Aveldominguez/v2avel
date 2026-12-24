# v2avel como plataforma de estación: jerarquía, permisos y módulos

Escrito el 23/12/2026, sobre datos reales de la base de datos de producción,
no sobre lo que parece desde el código.

## De dónde partimos, medido

| | |
|---|---|
| Escalas registradas | 1.595, desde el 30/12/2025 |
| Cuentas | 11 perfiles, todos aprobados · **3 administradores** |
| Agentes que la usan de verdad | **2 a 4 al día** |
| Vuelos que mueve la estación (ARION) | **101 al día** de media |
| Escalas que registra la app | **7,4 al día** · cobertura **~15%** (101 movimientos son unas 50 escalas; el ~7% del 23/12 comparaba escalas con movimientos) |
| `anotaciones` (registro por bloques) | 210 filas, 12 escalas, desde el 19/12 |
| `scheduled_flights` | 9.659 vuelos, sincronizados a diario |
| `AdminPanel.tsx` | 1.078 líneas, una columna |
| Ajustes de pantalla | 83 `sm:` · 30 `md:` · 10 `lg:` · 7 `xl:` · **0 `2xl:`** |

La app funciona y lleva un año haciéndolo. Lo que no tiene es alcance: siete
de cada cien vuelos de la estación. Ese número manda sobre todo lo demás.

## La jerarquía

Del dibujo del 23/12. **No es un árbol, es una malla**: Safety habla con
Consola, Consola con Formación, y Safety baja directo al supervisor de escala.

```
  Administrativo / programador        (lo ve y lo administra todo)
            │
          Plaza ──────────────► Formación
            │                       ▲
         Consola ◄────────────┬─────┘
            │                 │
            │              Safety
            ▼                 │
     Supervisor de escala ◄───┘
            │
        Carreteo
```

**Pendiente de aclarar:** en el dibujo pone PLAZA y en el texto «jefe de
rampa». Saber si es la misma persona o dos escalones.

## Los cinco módulos

| Módulo | Qué hace | Estado |
|---|---|---|
| **Consola** | Todos los vuelos del día en directo, los hechos y el histórico | Por hacer. Es el «turno en vivo» |
| **Formación** | Cursos y progreso de la plantilla; estadísticas semanales, mensuales, semestrales y anuales de la base de Madrid; horas y rendimiento por formador | **Existe aparte: `cursos-handling`. Se absorbe** |
| **Safety** | Formularios de inspección de escala, informes por periodo, y de ahí dónde reforzar formación | Por hacer |
| **Supervisor de carga** | Lo que se registra con el avión delante | **Es v2avel hoy** |
| **Carreteo** | Hora de inicio y fin de entrega de equipaje, **sin app instalada** | Por hacer |

## Lo que une a los cinco: dos objetos, y sólo dos

- **La escala.** Safety la inspecciona, Consola la vigila, el supervisor la
  rellena, el carreteo le estampa dos horas.
- **La persona.** Formación la forma, Safety mide cómo trabaja.

Si esos dos están bien hechos en la base de datos, los cinco módulos son
formularios e informes encima. Si no, son cinco apps que no se hablan.

### Usuario ≠ trabajador

Hoy son lo mismo: `profiles` tiene 11 filas, las once personas que entran en
la app. **A partir de aquí dejan de serlo.** Formación sigue a toda la
plantilla de Madrid, Safety mide a gente que no entra, y el carreteo se
quiere explícitamente sin cuenta.

Construir Formación sobre `profiles` obligaría a rehacerla entera el día que
entre el trabajador número 12.

**Y esto ya está resuelto**, en `cursos-handling`, el 09/11/2026: no copiar la
plantilla, buscar en vivo contra ARION (`employee-info`) y dar de alta a
alguien **sólo al asignarle su primer curso**, en una sola operación para que
no queden fichas huérfanas. Esa decisión vale para los tres módulos y se
conserva al absorber el proyecto.

## Permisos, no roles

Decidido el 23/12. Con una malla de seis escalones y módulos que seguirán
apareciendo, un enum de roles se muere al segundo departamento.

**Nivel 1 — módulos. Ya existe y está en producción.**

```
user_module_access  →  user_id · module (TEXT) · created_at
16 filas · 'rampa', 'equipos'
```

`module` es TEXT, no enum: **añadir un módulo es insertar una fila**. Ni
migración ni `ALTER TYPE`.

**Nivel 2 — permisos. Nuevo, misma forma.**

```
permisos_usuario  →  user_id · permiso (TEXT) · concedido_por · concedido_en
```

Más una función `tiene_permiso(uid, 'clave')` en `SECURITY DEFINER`, como las
dos que ya existen (`has_role`, `is_approved`), usada **por las políticas de
la base de datos y por la interfaz**. Misma fuente, misma respuesta.

`admin` se queda como rol en `user_roles` y **no se disuelve en un permiso**:
alguien tiene que poder conceder permisos, y no puede depender de uno que se
le pueda quitar.

### La regla que no se rompe

**Un permiso que sólo esconde un botón no es un permiso, es decoración.** El
permiso de verdad está en la política. Cada permiso nace con la suya, o no
nace. Consecuencia práctica: no se inventan cuarenta de golpe.

Los seis con los que se empieza:

| Permiso | Para qué |
|---|---|
| `escalas.ver_todas` | Ver escalas que no son suyas |
| `turno.ver` | Consola |
| `usuarios.gestionar` | Aprobar, bloquear, crear |
| `catalogos.gestionar` | Aerolíneas, modelos, bodegas |
| `mantenimiento` | Fotos, recuperación, interruptores, ARION |
| `registro.ver_todo` | El log de acciones |

Un coordinador pasa a ser «alguien con `turno.ver` y `escalas.ver_todas`».
Ya no hace falta inventar el rol.

## Consola se construye sobre ARION, no sobre las escalas

La decisión de diseño más importante del día, y la tomaron los datos.

Montada sobre `turnarounds`, un jefe de plaza abre la pantalla, ve 7 vuelos de
los 100 que ha movido su turno, y no vuelve. Sería una vista vacía en un 93%.

Montada sobre `scheduled_flights`, la tabla ya trae los ~100 vuelos del día
con parking, matrícula, tipo de avión, horarios y cinta, sincronizados solos.
Las escalas se superponen como una columna más: **este vuelo tiene escala,
este no**. El hueco de cobertura deja de ser el problema de la pantalla y pasa
a ser para lo que sirve: ver de un vistazo qué vuelos no ha registrado nadie.

El cruce por número de vuelo funciona (10 de 10 el 17/12, 7 de 8 el 22/12),
con días peores (2 de 4 el 21/12), así que hace falta una casilla «sin casar».

**Corrección a lo escrito antes:** el plan decía que enlazar el coordinador por
el nombre de ARION era inviable porque sólo la mitad de los vuelos lo traen.
Falso: entre el **85% y el 96%** los últimos cuatro días. El dato anterior
venía de un comentario de migración que medía diez vuelos de un día.

## La escala tiene que salir del JSON (fase 4)

`turnarounds` son diez columnas, y dos de ellas —`times` y `field_values`,
ambas `jsonb`— contienen todo: horas, matrícula, vuelo de salida, equipos,
personal, meteo, fotos, el LDM en crudo. Más de sesenta claves, y **todas las
escalas traen todas las claves**, usadas o no.

Eso explica de golpe:

- Que el guardado automático pudiera borrar horas: cada guardado reescribe el
  bloque entero. La protección existe por la forma del dato.
- Que `dock2`, `dock3` y `pushBackTime` se cayeran del registro.
- Que `parkingArrival` esté vacío en las 209 escalas del último mes. **OJO:
  esto NO significa que el parking no se guarde** —así lo decía este plan el
  23/12 y era falso—. El parking vive en la clave `tango`, rellena en 1.488
  de las 1.595 escalas, y el PDF la imprime como «Parking». Es un ejemplo de
  lo mismo: un nombre que no dice lo que guarda, dentro de un blob.

Safety quiere «informarse de cómo van los tiempos y qué carga de trabajo tiene
la escala». Eso es consultar la escala de otro, en vivo. Sobre un blob de
sesenta claves no se consulta: se adivina. **La fase 4 es requisito de Safety,
no limpieza.**

Columnas a promover: parking, matrícula, vuelo de salida, coordinador, tipo de
avión.

## El carreteo sin app

Un **enlace o QR por escala** que abre una página con dos botones: empieza
entrega, termina entrega. Sin instalar, sin cuenta, sin contraseña.

**La pega, aceptada a conciencia:** el enlace es la credencial. Quien lo tenga
puede estampar esas horas, y se reenvía solo. Se acota —válido para una escala
y unas horas, sólo dos botones, y queda registrado desde qué aparato se
pulsó— pero no se elimina.

Es además el único módulo que **sube la cobertura de datos de la escala**.

## Orden de trabajo

1. **Armazón de escritorio.** *Maqueta lista para revisar:
   `maquetas/escritorio.html`, con datos inventados.* Barra lateral, secciones como rutas, las
   tarjetas de hoy repartidas. Sin funciones nuevas, sin tocar la base de
   datos. Monitor grande fijo como referencia (24" o más).
2. **Consola**, sobre ARION, para los admin. Ya hay permisos de lectura.
3. **Fase 4**: la escala sale del JSON a columnas.
4. **Permisos**: tabla, función, las seis políticas, y la pantalla donde se
   marcan. Aquí entra el arreglo del `is_approved` en las políticas de admin.
5. **Formación**: absorber `cursos-handling`.
6. **Safety**: misma forma que Formación, así que mucho más barato.
7. **Carreteo**.
8. **Registro de acciones**, cuando `anotaciones` tenga un mes de datos.

Safety y Formación son la misma forma —formulario sobre alguien o algo, más
agregación por semana, mes, semestre y año—. **No se diseñan por separado.**

## Dos cosas abiertas que no son técnicas

**Medir a los formadores.** Horas, a quién forman, rendimiento. Es legítimo y
lo hace cualquier empresa, pero convierte esto en una herramienta de control
laboral, y eso en España tiene reglas: la gente debe saber que sus datos se
usan para evaluarla. «Son beta testers y están al tanto» cubre probar una app,
no una evaluación de desempeño. **Se habla con RRHH antes de construirlo.**

**El 7%.** Cinco módulos sobre una app que registra siete de cada cien vuelos
y que abren dos a cuatro personas al día. El riesgo real no es técnico: es
acabar con cinco cosas al 60% y ninguna que alguien use a diario. Se crece en
ancho cuando una esté viva de verdad. Falta saber si esos ~100 vuelos diarios
son todos de la compañía o sólo una parte.

## Antes de escribir código

Cada pantalla se maqueta primero aparte, clicable, y se mira a 1920 y 2560 de
verdad. Mover una columna en una maqueta cuesta un minuto; en producción
cuesta una versión y un susto.

---

## Copias de seguridad fuera de aquí

**Esto no es una mejora, es un seguro.** Hoy toda la operación vive en un solo
sitio: el proyecto de Supabase. Si ese proyecto se pierde, se suspende por un
impago, alguien borra una tabla sin querer o un `UPDATE` sin `WHERE` arrasa una
columna, **no hay de dónde sacarlo**. El plan de pago trae copias que hace
Supabase, pero están en Supabase: no protegen del caso en que el problema sea
la propia cuenta de Supabase. Una copia que vive en la misma casa que el
original no es una copia de seguridad.

Lo que ya existe en la app es una copia de las escalas **de un usuario**, que
se baja a mano. Eso no es un sistema de copias: depende de que alguien se
acuerde.

### Lo que tiene que haber

1. **Automáticas, sin que nadie se acuerde.** Diaria, semanal y mensual. Si
   hay que pulsar un botón, el día que haga falta no se habrá pulsado.
2. **Fuera de Supabase.** El destino tiene que ser otro proveedor: R2 de
   Cloudflare, que ya se usa para las fotos, es lo natural. Guardarlas donde
   está el original no sirve para el fallo del que hay que protegerse.
3. **De todos los usuarios, no de uno.** Lo que se restaura es la operación
   entera, no el trabajo de una persona.
4. **Legibles sin tocar la base de datos de verdad.** Esto es lo que lo
   distingue de una copia normal y es lo que pediste: poder abrir una copia de
   hace seis meses, consultarla y sacar informes de ella **sin escribir nada**
   en la base de datos en marcha. Restaurar encima es justo lo que no se puede
   hacer para contestar una pregunta.
5. **Probadas.** Una copia que nunca se ha restaurado no se sabe si sirve. Hay
   que restaurar una de verdad, de vez en cuando, y comprobar que sale lo que
   tiene que salir. Esto es lo que más se salta todo el mundo y es lo único
   que convierte una copia en un seguro.

### Cómo protegerla

Una copia de seguridad guarda los datos de toda la plantilla y de la
operación. Es, en sí misma, el fichero más sensible del proyecto:

- **Cifrada antes de salir**, no sólo cifrada en el destino. Si el destino se
  compromete, los ficheros tienen que ser ilegibles sin la clave.
- **La clave de cifrado, fuera del destino.** Guardarla al lado de la copia
  cifrada es como dejar la llave puesta.
- ~~**Sólo escritura desde la app.**~~ **No se puede: R2 no tiene un permiso
  de sólo escritura.** Lo escribí el 23/12 dándolo por hecho y es falso; lo
  más cerrado que da es «leer y escribir». En su lugar: el cubo se enlaza por
  dentro de Cloudflare, así que **no hay ninguna credencial de R2 que se pueda
  filtrar**, el Worker no tiene ninguna ruta para bajarse una copia, y contra
  la destrucción van los *bucket locks* del punto siguiente.
- **Retención, y que las antiguas no se puedan pisar.** Que un fallo de hoy
  no se coma la copia buena de ayer. Esto sí existe en R2 y se llama *bucket
  lock*: bloquea sobrescrituras y borrados pero deja subir objetos nuevos,
  que es exactamente lo que hace falta. Va sobre `copias/mensual/` de forma
  indefinida; las diarias caducan a los 30 días con una regla de ciclo de
  vida. Si las dos reglas se pisan, gana el bloqueo.
- **Sin claves de servicio en el navegador.** Las copias las hace un proceso
  del servidor (una función programada), nunca la app del móvil.

### Hecho el 23/12/2026

Está construido y probado: `workers/copias/`, con su README, y el lector en
`scripts/leer-copia.ts`. **Falta que lo despliegues tú** (crear el cubo, dar
de alta los tres secretos y poner el bloqueo), y falta lo de siempre: probar
una restauración de verdad en un proyecto aparte.

Dos cosas se decidieron al construirlo, mirando la base de datos:

- **`scheduled_flights` sólo va en la mensual.** Son 150 MB de los 215 de toda
  la base de datos y es la caché de ARION, que se rellena entera cada día. A
  diario serían 4,5 GB al mes de R2 por datos que se regeneran solos.
- **Las credenciales de ARION no van en ninguna copia.** Una copia filtrada de
  hace dos años daría acceso a ARION. Al restaurar se escriben a mano.

Y una limitación que hay que tener presente: **las cuentas de acceso no salen
aquí.** Viven en el esquema `auth` de Supabase y esta vía sólo ve `public`.
Hace falta además la exportación propia de Supabase.

### Cuándo

**Antes de meter departamentos nuevos.** Cuantos más datos entren —formación,
safety, informes—, más caro sale no tenerlas. Pero después de que la
estructura esté asentada, porque una copia de un esquema que va a cambiar la
semana que viene se restaura mal. Es decir: en cuanto cierre la fase de
permisos, y antes de Formación.
