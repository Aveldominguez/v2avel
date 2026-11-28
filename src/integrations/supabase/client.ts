// Generado en su día por la plantilla. Ya NO es automático: lleva la puerta
// alternativa y la clave de sesión fija, que no se pueden regenerar.
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { CLAVE_DE_SESION, urlDeSupabase } from '@/config/puertas';

/*
 * La dirección se decide AL ARRANCAR, una sola vez.
 *
 * Puede ser la de siempre o la del servidor propio, según lo que el agente
 * haya elegido en Ajustes. Por eso cambiar de puerta obliga a recargar la
 * app: esta conexión se crea aquí y ya no se vuelve a crear.
 */
const SUPABASE_URL = urlDeSupabase();
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/*
 * TOPE DE ESPERA PARA TODO LO QUE HABLE CON EL SERVIDOR.
 *
 * Una petición sin tope no falla: se queda. Y mientras se queda, la cola de
 * subidas no avanza, el botón de Guardar se niega a funcionar porque cree que
 * hay un adjunto a medias, y desde fuera parece que la app «no hace nada».
 * En una oficina eso dura un segundo; en rampa, con media barra de cobertura,
 * puede durar minutos — o no acabar nunca.
 *
 * Se pone aquí, en la puerta por la que pasan TODAS las llamadas, en vez de
 * ir añadiéndolo petición por petición y olvidarse de la mitad.
 *
 * Dos topes, porque no es lo mismo pedir una fila que subir una foto:
 * una consulta que tarda 20 s no va a contestar nunca, pero una hoja de carga
 * de 2 MB por un 3G de una barra tarda eso y más, y cortarla sería tirar el
 * trabajo del agente.
 */
const TOPE_CONSULTA_MS = 20_000;
const TOPE_SUBIDA_MS = 120_000;

const conTope: typeof fetch = (entrada, opciones) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
  const esAlmacen = url.includes('/storage/v1/');
  const tope = esAlmacen ? TOPE_SUBIDA_MS : TOPE_CONSULTA_MS;

  // Si quien llama ya trae su propio corte, manda el suyo: hay sitios que
  // cancelan a propósito (la comprobación de conectividad, por ejemplo).
  if (opciones?.signal) return fetch(entrada, opciones);

  const ctrl = new AbortController();
  const reloj = setTimeout(() => ctrl.abort(), tope);
  return fetch(entrada, { ...opciones, signal: ctrl.signal }).finally(() => clearTimeout(reloj));
};

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  global: { fetch: conTope },
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
    /*
     * Fijada a mano a propósito. Sin esto, la librería la deduce del nombre
     * del servidor, y al cambiar de puerta buscaría la sesión en otro sitio
     * y echaría al agente de la app. Ver `CLAVE_DE_SESION`.
     */
    storageKey: CLAVE_DE_SESION,
  }
});