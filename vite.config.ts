import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";
import fs from "fs";


const VERSION_FILE = path.resolve(__dirname, 'src/config/version.ts');
const VERSION_JSON_FILE = path.resolve(__dirname, 'public/version.json');
// Accepts both `major.minor` (e.g. '3.0') and legacy `major.minor.patch` (e.g. '2.0.281')
const VERSION_REGEX = /APP_VERSION\s*=\s*'(\d+)\.(\d+)(?:\.(\d+))?'/;
const CHANGELOG_REGEX = /APP_CHANGELOG:\s*string\[\]\s*=\s*\[([\s\S]*?)\];/;

function readVersionSource() {
  const source = fs.readFileSync(VERSION_FILE, 'utf-8');
  const versionMatch = source.match(VERSION_REGEX);

  if (!versionMatch) {
    throw new Error('APP_VERSION no encontrado en src/config/version.ts');
  }

  const changelogMatch = source.match(CHANGELOG_REGEX);
  // Acepta comillas simples y dobles. Antes sólo leía las simples y, al
  // escribir el changelog con dobles, version.json salía con la lista VACÍA
  // sin avisar: la versión se publicaba y nadie veía los cambios.
  const changelog = changelogMatch
    ? [...changelogMatch[1].matchAll(/(['"])((?:\\.|(?!\1)[^\\])*)\1/g)]
        .map((m) => m[2].replace(/\\(.)/g, '$1'))
    : [];

  const major = Number(versionMatch[1]);
  const minor = Number(versionMatch[2]);

  return {
    source,
    version: `${major}.${minor}`,
    major,
    minor,
    changelog,
  };
}

function writeVersionFiles(version: string, source: string, changelog: string[]) {
  const nextSource = source.replace(/APP_VERSION\s*=\s*'[^']+'/, `APP_VERSION = '${version}'`);
  fs.writeFileSync(VERSION_FILE, nextSource, 'utf-8');
  fs.writeFileSync(VERSION_JSON_FILE, `${JSON.stringify({ version, changelog }, null, 2)}\n`, 'utf-8');
}

/**
 * Deja `public/version.json` igual que `src/config/version.ts`. NO sube la
 * versión: eso lo hace `npm run version:subir`, a propósito, al publicar.
 */
function syncVersionFiles() {
  const { source, version, changelog } = readVersionSource();
  writeVersionFiles(version, source, changelog);
}

/*
 * El número de versión NO sube solo.
 *
 * Hasta el 18/12/2026 este complemento vigilaba `src/` con el servidor de
 * desarrollo arrancado y subía la versión en uno con CADA fichero guardado.
 * Ese mismo día, una sesión de pruebas en el navegador con cinco retoques
 * encima publicó la 4.928 cuando lo trabajado era la 4.923: las versiones
 * 4.924 a 4.927 no han existido nunca.
 *
 * Y eso ya no es cosmético. La versión va sellada en el diario y se lee en
 * cada reporte de fallo: con saltos sin explicación, ver un móvil en la 4.921
 * y otro en la 4.928 no dice si se ha perdido algo por el camino o si es que
 * alguien tenía abierto el servidor de pruebas. Además inflaba el número con
 * trabajo a medias, que es justo lo que no se quiere numerar.
 *
 * Ahora la versión sube en un solo sitio y por voluntad de alguien:
 *
 *     npm run version:subir
 *
 * Aquí sólo se copia a `public/version.json`, que es de donde la leen los
 * móviles para saber que hay actualización.
 */
function syncAppVersion() {
  return {
    name: 'sync-app-version',
    buildStart() {
      syncVersionFiles();
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          /*
           * El ayudante de carga diferida de Vite es un módulo sintético y,
           * si no se le dice dónde va, Rollup lo mete donde le cuadra. Acabó
           * dentro del fichero del PDF, y como el arranque necesita el
           * ayudante, el arranque se traía los 612 KB del PDF aunque ya nadie
           * lo importara de forma directa. Se fija junto a React, que es el
           * único que siempre se carga.
           */
          if (id.includes('preload-helper')) return 'react';
          if (!id.includes('node_modules')) return;
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('dompurify')) return 'pdf';
          if (id.includes('jszip')) return 'jszip';
          if (id.includes('html5-qrcode')) return 'qrcode';
          if (id.includes('recharts') || id.includes('d3-')) return 'charts';
          if (id.includes('@radix-ui')) return 'radix';
          if (id.includes('react-day-picker') || id.includes('date-fns')) return 'dates';
          if (id.includes('lucide-react')) return 'icons';
          if (id.includes('@supabase')) return 'supabase';
          if (id.includes('react-dom') || id.includes('react-router') || id.includes('scheduler')) return 'react';
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
  plugins: [
    react(),
    syncAppVersion(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      devOptions: { enabled: false },
      includeAssets: ['favicon.ico', 'favicon.jpeg', 'robots.txt', 'icons/*.png'],
      filename: 'sw.js',
      workbox: {
        /*
         * Lo que se guarda de antemano es el armazón: lo que hace falta para
         * que la app arranque y se pueda trabajar sin cobertura.
         *
         * Fuera quedan las pantallas de administración y sus librerías
         * (catálogos, copias de seguridad, gráficas), que se usan sentado y
         * con wifi. Antes se guardaban 45 ficheros y 4,3 MB, y el móvil se
         * los traía ENTEROS en cada actualización, compitiendo con lo que
         * estuvieras haciendo.
         *
         * El PDF y el lector de códigos SÍ se siguen guardando aunque ya no
         * se carguen al arrancar: son de plataforma y tienen que funcionar
         * sin cobertura. Que no se carguen de inicio y que estén guardados
         * son dos cosas distintas, y aquí interesan las dos.
         */
        globPatterns: ['**/*.{css,html,ico,png,jpeg,svg,woff2}', 'assets/*.js'],
        globIgnores: [
          'assets/AdminPanel-*.js',
          'assets/CatalogManager-*.js',
          'assets/jszip-*.js',
          'assets/charts-*.js',
          /*
           * La lista de aeropuertos son 170 KB comprimidos y sólo hace falta
           * al tocar un código. Precargarla obligaría a TODOS a bajársela en
           * cada actualización, trabajen o no con ella. Se queda fuera del
           * armazón: se baja la primera vez que se usa y la caché de
           * 'assets-bajo-demanda' la conserva a partir de ahí.
           */
          'assets/aeropuertos-*.js',
        ],
        navigateFallbackDenylist: [/^\/~oauth/],
        runtimeCaching: [
          {
            // La comprobación de conectividad lleva `_probe` y NO se cachea: si
            // se respondiera desde la caché, diríamos que hay servidor justo
            // cuando no lo hay. Ver src/lib/backendReachability.ts.
            /*
             * Las DOS puertas, no sólo Supabase.
             *
             * Esta regla miraba únicamente `supabase.co`. Cuando la app
             * empezó a poder salir por el servidor propio (`api.devavel.com`),
             * dejó de casar sin que nadie se diera cuenta, y con ella se
             * perdieron las dos cosas que trae: el corte a segundo y medio
             * —que hace tirar de la copia local en vez de quedarse esperando—
             * y la caché de respuestas que permite seguir trabajando sin
             * cobertura.
             *
             * Resultado en rampa: por esa puerta la app era más lenta, se
             * quedaba colgada mucho más tiempo y encima sin red de seguridad.
             * Las tres a la vez, y en silencio.
             */
            urlPattern: ({ url }) =>
              (url.hostname.includes('supabase.co') || url.hostname === 'api.devavel.com')
              && !url.searchParams.has('_probe')
              && !url.searchParams.has('_vigia'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api-cache',
              /*
               * Metro y medio, no cinco.
               *
               * La app guarda copia local de casi todo (sesión, permisos,
               * escalas, catálogo), así que tirar de ella es barato. Con
               * cinco segundos, al volver a la app con la cobertura todavía
               * reconectándose —entrando en la terminal, por ejemplo— cada
               * consulta se quedaba esperando ese tiempo antes de rendirse,
               * y en el arranque hay varias seguidas.
               */
              networkTimeoutSeconds: 1.5,
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 2 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Lo excluido del precache (administración) se guarda al usarlo:
            // así la primera visita necesita red, pero las siguientes no.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'assets-bajo-demanda',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
      manifest: false,
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
