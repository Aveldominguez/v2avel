import { useToast } from "@/hooks/use-toast";
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "@/components/ui/toast";

export function Toaster() {
  const { toasts } = useToast();

  return (
    /*
     * `duration` explícito: los avisos se quitan SOLOS.
     *
     * El agente no puede estar buscando una X diminuta con el minuto contado
     * encima. Cinco segundos sobran para leer «sincronizado» o «sin servidor»,
     * y si se pierde uno no pasa nada: la franja de la cabecera cuenta el
     * estado permanente, que es lo que de verdad importa.
     */
    <ToastProvider duration={5000}>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && <ToastDescription>{description}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport />
    </ToastProvider>
  );
}
