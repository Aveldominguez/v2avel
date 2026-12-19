import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { installPwaResumeRecovery } from "./lib/pwaResume";
import { registerAppServiceWorker } from "./lib/registerSW";
import { pruneDrafts } from "./lib/turnaroundDraft";
import { aplicarClasesTema, igualarTemaDeLaCasa } from "./lib/theme";
import { engancharDiario } from "./lib/diario";
import { vigilarPantallaApagada } from "./lib/desbloquear";
import { vigilarToques } from "./lib/registroDeToques";
import { vigilarVentanaRota } from "./lib/ventanaRota";
import { revisarMarcaDeInstalacion } from "./lib/marcaDeInstalacion";
import { vigilarSubidasAtascadas } from "./lib/uploadTracker";
import { latir, revisarLatidoAnterior } from "./lib/latido";
import { anotar } from "./lib/diario";

// El diario, lo PRIMERO de todo: si algo revienta durante el arranque, es
// justo lo que luego nadie puede reconstruir. Ver src/lib/diario.ts.
engancharDiario();

// La red contra el fallo que obligaba a cerrar la app: si la página se queda
// apagada sin ningún diálogo abierto, se vuelve a encender sola.
// Ver src/lib/desbloquear.ts.
vigilarPantallaApagada();

// Si los toques llegan y no pasa nada, queda apuntado con lo que había bajo el
// dedo. Es lo único que no se había mirado nunca de la pantalla muerta.
// Ver src/lib/registroDeToques.ts.
vigilarToques();

// La pantalla que se ve entera y no responde a nada: el 18/12 la ventana del
// navegador midió -62px de alto y no había dónde aterrizara un toque. Esto lo
// detecta y empuja a WebKit a rehacerla. Ver src/lib/ventanaRota.ts.
vigilarVentanaRota();

// El 19/12 la app arrancó con el diario vacío y sin latido: todo el
// almacenamiento local había desaparecido, y con él la prueba del fallo.
// Esto distingue "se borró la app" de "iOS tiró los datos".
// Ver src/lib/marcaDeInstalacion.ts.
void revisarMarcaDeInstalacion();

// El pulso: deja constancia de que la app seguía viva. Si muere del todo, el
// vigilante de congelaciones no llega a avisar nunca porque no vuelve a
// ejecutarse; esto lo cuenta al arrancar. Ver src/lib/latido.ts.
revisarLatidoAnterior();
latir();

// Un contador de subidas atascado deja el botón Guardar inservible el resto
// de la escala. Ver src/lib/uploadTracker.ts.
vigilarSubidasAtascadas((texto) => anotar("guardado", texto));

// El tema se aplica ANTES del primer render, para que las rutas sin botón de
// tema (p. ej. el formulario) no parpadeen con el aspecto equivocado.
// igualarTemaDeLaCasa pone a todo el mundo en el tema de la casa la primera
// vez; después manda lo que cada uno elija.
aplicarClasesTema(igualarTemaDeLaCasa());

installPwaResumeRecovery();
registerAppServiceWorker();

// Los borradores de escalas que se abrieron y se dejaron a medias no se
// borraban nunca y acababan llenando el almacén del navegador; a partir de ahí
// dejaba de guardarse el borrador de la escala en curso, en silencio.
try { pruneDrafts(); } catch { /* almacén no disponible */ }

// El indicador de carga que pinta index.html antes de que exista nada de
// esto. Se quita a mano: createRoot no garantiza vaciar lo que ya hubiera
// dentro del contenedor.
const raiz = document.getElementById("root")!;
// La app ha arrancado: se desactiva el vigilante de index.html y se quita el
// indicador de carga. Si esto no llega a ejecutarse, el vigilante salta y
// explica lo que pasa en vez de dejar la pantalla en blanco.
(window as unknown as { __appMontada?: boolean }).__appMontada = true;
(window as unknown as { __cancelarVigilante?: () => void }).__cancelarVigilante?.();
document.getElementById("arranque")?.remove();

createRoot(raiz).render(<App />);
