var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/cifrado.ts
var MARCA = "V2AVELC1";
var MARCA_BYTES = 8;
var IV_BYTES = 12;
var texto = new TextEncoder();
async function claveDesdeBase64(b64) {
  const limpio = (b64 ?? "").trim();
  if (!limpio) throw new Error("falta la clave de cifrado de las copias");
  let bruto;
  try {
    const binario = atob(limpio);
    bruto = Uint8Array.from(binario, (c) => c.charCodeAt(0));
  } catch {
    throw new Error("la clave de cifrado no est\xE1 en base64");
  }
  if (bruto.length !== 32) {
    throw new Error(`la clave de cifrado tiene que ser de 32 bytes y es de ${bruto.length}`);
  }
  return crypto.subtle.importKey("raw", bruto, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
__name(claveDesdeBase64, "claveDesdeBase64");
async function cifrar(clave, datos, atado) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: texto.encode(atado) },
      clave,
      datos
    )
  );
  const sobre = new Uint8Array(MARCA_BYTES + IV_BYTES + cifrado.length);
  sobre.set(texto.encode(MARCA), 0);
  sobre.set(iv, MARCA_BYTES);
  sobre.set(cifrado, MARCA_BYTES + IV_BYTES);
  return sobre;
}
__name(cifrar, "cifrar");

// src/volcado.ts
var TODAS = ["diaria", "semanal", "mensual"];
var SOLO_MENSUAL = ["mensual"];
var TABLAS = [
  /*
   * 45 MB y JSONB enorme en cada fila (`times` y `field_values` rondan los
   * 60 campos). De 200 en 200: a 500 se junta medio volcado en memoria y el
   * Worker tiene 128 MB contados.
   */
  { nombre: "turnarounds", clave: "id", en: TODAS, porPagina: 400 },
  /*
   * 150 MB, el 70% de toda la base de datos, y SÓLO en la copia mensual.
   *
   * Es la caché de ARION: la sincronización la rellena entera cada día con
   * los ~9.660 vuelos de su ventana, así que no es un histórico, es una foto
   * de lo que ARION sirve hoy. Copiarla a diario serían 4,5 GB al mes de R2
   * por datos que se regeneran solos, y con eso la copia de lo que SÍ es
   * irrepetible —las escalas— saldría más cara y más lenta sin ganar nada.
   *
   * Va en la mensual y no en ninguna porque, aun siendo reproducible desde
   * ARION, si un día ARION deja de servir esa ventana no habría forma de
   * saber qué vuelos había. Doce fotos al año es un precio razonable por eso.
   */
  { nombre: "scheduled_flights", clave: "id", en: SOLO_MENSUAL, porPagina: 1e3 },
  { nombre: "flight_cpm_data", clave: "id", en: TODAS, porPagina: 5e3 },
  { nombre: "ac_load_sheet_data", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "ac_bulk_data", clave: "id", en: TODAS, porPagina: 1e3 },
  // El trabajo de los agentes. Pequeñas y nada reproducibles: van siempre.
  { nombre: "anotaciones", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "informes", clave: "id", en: TODAS, porPagina: 500 },
  { nombre: "escala_personal", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "escala_meteo", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "issue_reports", clave: "id", en: TODAS, porPagina: 500 },
  { nombre: "turnaround_history", clave: "id", en: TODAS, porPagina: 200 },
  // Equipos.
  { nombre: "equipment_state", clave: "unit_id", en: TODAS, porPagina: 1e3 },
  { nombre: "equipment_activity_log", clave: "id", en: TODAS, porPagina: 5e3 },
  { nombre: "equipment_review_sessions", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "equipment_review_checks", clave: "session_id,unit_id", en: TODAS, porPagina: 1e3 },
  // Quién es quién. Sin esto, al restaurar no se sabe de quién es cada escala.
  { nombre: "profiles", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "user_roles", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "user_module_access", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "admin_managed_users", clave: "id", en: TODAS, porPagina: 1e3 },
  // Catálogos: pequeños, pero rehacerlos a mano es un día de trabajo.
  { nombre: "catalog_airlines", clave: "code", en: TODAS, porPagina: 1e3 },
  { nombre: "catalog_aircraft_models", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "catalog_compartments", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "catalog_holds", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "catalog_load_codes", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "catalog_equipment_units", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "catalog_equipment_categories", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "catalog_time_field_overrides", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "pending_airlines", clave: "id", en: TODAS, porPagina: 1e3 },
  { nombre: "arion_config", clave: "id", en: TODAS, porPagina: 1e3 }
];
var FUERA = [
  {
    tabla: "arion_credentials",
    porque: "Son credenciales. Meterlas en un fichero que vive a\xF1os fuera de aqu\xED es crear un problema, no resolverlo: una copia filtrada de hace dos a\xF1os dar\xEDa acceso a ARION. Al restaurar se vuelven a escribir a mano, que es un minuto."
  },
  {
    tabla: "standalone_reports",
    porque: "Vac\xEDa y a punto de borrarse: los informes est\xE1n en `informes`."
  }
];
var tablasDe = /* @__PURE__ */ __name((cadencia) => TABLAS.filter((t) => t.en.includes(cadencia)), "tablasDe");
var selloDe = /* @__PURE__ */ __name((ahora) => `${ahora.toISOString().slice(0, 10)}T${ahora.toISOString().slice(11, 13)}${ahora.toISOString().slice(14, 16)}`, "selloDe");
var carpetaDe = /* @__PURE__ */ __name((sello, cadencia) => `copias/${cadencia}/${sello}`, "carpetaDe");
var rutaDePagina = /* @__PURE__ */ __name((sello, cadencia, tabla, pagina) => `${carpetaDe(sello, cadencia)}/${tabla}/${String(pagina).padStart(4, "0")}.ndjson.enc`, "rutaDePagina");
var rutaDelManifiesto = /* @__PURE__ */ __name((sello, cadencia) => `${carpetaDe(sello, cadencia)}/manifiesto.json.enc`, "rutaDelManifiesto");
var rutaDeCompleta = /* @__PURE__ */ __name((sello, cadencia) => `${carpetaDe(sello, cadencia)}/COMPLETA`, "rutaDeCompleta");
var aNdjson = /* @__PURE__ */ __name((filas) => filas.map((f) => JSON.stringify(f)).join("\n") + (filas.length ? "\n" : ""), "aNdjson");
var AVISOS = [
  "Las cuentas de acceso viven en el esquema `auth` de Supabase y NO salen aqu\xED: esta copia se saca por la API de datos, que s\xF3lo ve `public`. Al restaurar, `profiles` y `user_roles` apuntar\xE1n a cuentas que hay que volver a crear. Para las cuentas hace falta la exportaci\xF3n propia de Supabase.",
  "Las fotos no est\xE1n aqu\xED: viven en el cubo de R2 `v2avel-fotos` y en Storage. Esta copia guarda las rutas, no las im\xE1genes.",
  "Las credenciales de ARION est\xE1n fuera a prop\xF3sito (ver `fuera`)."
];

// src/index.ts
function cadenciaDe(cron) {
  const campos = cron.trim().split(/\s+/);
  const diaDelMes = campos[2] ?? "*";
  const diaDeLaSemana = campos[4] ?? "*";
  if (diaDelMes !== "*") return "mensual";
  if (diaDeLaSemana !== "*") return "semanal";
  return "diaria";
}
__name(cadenciaDe, "cadenciaDe");
var hoy = /* @__PURE__ */ __name((ahora = /* @__PURE__ */ new Date()) => ahora.toISOString().slice(0, 10), "hoy");
async function traerPagina(env, tabla, desde, pedirTotal) {
  const url = `${env.SUPABASE_URL}/rest/v1/${tabla.nombre}?select=*&order=${encodeURIComponent(tabla.clave)}&limit=${tabla.porPagina}&offset=${desde}`;
  const r = await fetch(url, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE}`,
      Accept: "application/json",
      Prefer: pedirTotal ? "count=exact" : "count=none"
    }
  });
  if (!r.ok) {
    throw new Error(`${tabla.nombre}: ${r.status} ${(await r.text()).slice(0, 300)}`);
  }
  const filas = await r.json();
  if (!Array.isArray(filas)) throw new Error(`${tabla.nombre}: la respuesta no es una lista`);
  const rango = r.headers.get("content-range") ?? "";
  const total = pedirTotal ? Number(rango.split("/")[1]) : Number.NaN;
  return { filas, total };
}
__name(traerPagina, "traerPagina");
async function volcarTabla(env, clave, sello, cadencia, tabla) {
  let desde = 0;
  let pagina = 0;
  let filas = 0;
  let bytes = 0;
  let total = Number.NaN;
  for (; ; ) {
    const { filas: lote, total: cuantas } = await traerPagina(env, tabla, desde, pagina === 0);
    if (pagina === 0) total = cuantas;
    if (lote.length === 0) break;
    const ruta = rutaDePagina(sello, cadencia, tabla.nombre, pagina);
    const sobre = await cifrar(clave, new TextEncoder().encode(aNdjson(lote)), ruta);
    await env.COPIAS.put(ruta, sobre);
    filas += lote.length;
    bytes += sobre.length;
    pagina += 1;
    desde += lote.length;
    if (Number.isFinite(total) && filas >= total) break;
  }
  if (Number.isFinite(total) && filas !== total) {
    throw new Error(
      `${tabla.nombre}: la base de datos dice ${total} filas y se han copiado ${filas}`
    );
  }
  return { tabla: tabla.nombre, filas, paginas: pagina, bytes, esperadas: Number.isFinite(total) ? total : null };
}
__name(volcarTabla, "volcarTabla");
async function hacerCopia(env, cadencia, ahora = /* @__PURE__ */ new Date()) {
  const clave = await claveDesdeBase64(env.COPIAS_CLAVE);
  const fecha = hoy(ahora);
  const sello = selloDe(ahora);
  const empezada = ahora.toISOString();
  const tablas = [];
  for (const tabla of tablasDe(cadencia)) {
    tablas.push(await volcarTabla(env, clave, sello, cadencia, tabla));
  }
  const manifiesto = {
    version: 1,
    fecha,
    sello,
    cadencia,
    empezada,
    terminada: (/* @__PURE__ */ new Date()).toISOString(),
    tablas,
    fuera: FUERA,
    avisos: AVISOS
  };
  const rutaMan = rutaDelManifiesto(sello, cadencia);
  await env.COPIAS.put(
    rutaMan,
    await cifrar(clave, new TextEncoder().encode(JSON.stringify(manifiesto, null, 2)), rutaMan)
  );
  await env.COPIAS.put(rutaDeCompleta(sello, cadencia), new TextEncoder().encode(manifiesto.terminada));
  return manifiesto;
}
__name(hacerCopia, "hacerCopia");
var src_default = {
  async scheduled(evento, env) {
    const cadencia = cadenciaDe(evento.cron);
    try {
      const m = await hacerCopia(env, cadencia);
      const filas = m.tablas.reduce((s, t) => s + t.filas, 0);
      const mb = (m.tablas.reduce((s, t) => s + t.bytes, 0) / 1024 / 1024).toFixed(1);
      console.log(`[copias] ${cadencia} ${m.fecha}: ${filas} filas, ${mb} MB, ${m.tablas.length} tablas`);
    } catch (e) {
      console.error(`[copias] FALL\xD3 la copia ${cadencia}:`, e instanceof Error ? e.message : e);
      throw e;
    }
  },
  /**
   * Lo único que contesta por HTTP: si la última copia está o no.
   *
   * No devuelve datos ni enlaces, sólo la fecha de la última marca
   * `COMPLETA`, para poder vigilar desde fuera que las copias siguen
   * saliendo. Unas copias que fallan en silencio son peor que ninguna,
   * porque se cuenta con ellas.
   */
  async fetch(peticion, env) {
    const ruta = new URL(peticion.url).pathname;
    if (ruta !== "/estado") return new Response("no", { status: 404 });
    const dado = peticion.headers.get("x-copias-clave") ?? "";
    if (!env.ESTADO_SECRETO || dado !== env.ESTADO_SECRETO) {
      return new Response("no", { status: 404 });
    }
    const salida = {};
    for (const cadencia of ["diaria", "semanal", "mensual"]) {
      const lista = await env.COPIAS.list({ prefix: `copias/${cadencia}/`, delimiter: "/" });
      const ultima = lista.delimitedPrefixes.sort().at(-1) ?? null;
      if (!ultima) {
        salida[cadencia] = null;
        continue;
      }
      const completa = await env.COPIAS.head(`${ultima}COMPLETA`);
      salida[cadencia] = completa ? ultima.split("/")[2] : `${ultima.split("/")[2]} (a medias)`;
    }
    return Response.json(salida, { headers: { "cache-control": "no-store" } });
  }
};

// ../../../../../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-scheduled.ts
var scheduled = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  const url = new URL(request.url);
  if (url.pathname === "/__scheduled") {
    const cron = url.searchParams.get("cron") ?? "";
    await middlewareCtx.dispatch("scheduled", { cron });
    return new Response("Ran scheduled event");
  }
  const resp = await middlewareCtx.next(request, env);
  if (request.headers.get("referer")?.endsWith("/__scheduled") && url.pathname === "/favicon.ico" && resp.status === 500) {
    return new Response(null, { status: 404 });
  }
  return resp;
}, "scheduled");
var middleware_scheduled_default = scheduled;

// .wrangler/tmp/bundle-C4gkzG/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_scheduled_default
];
var middleware_insertion_facade_default = src_default;

// ../../../../../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-C4gkzG/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  cadenciaDe,
  middleware_loader_entry_default as default,
  hacerCopia
};
//# sourceMappingURL=index.js.map
