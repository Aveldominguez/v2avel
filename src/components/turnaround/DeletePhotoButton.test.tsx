import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { DeletePhotoButton } from './DeletePhotoButton';

/**
 * El bloqueo de la app: borrar una foto deja la pantalla muerta.
 *
 * El botón de borrar vive DENTRO de la foto, y la foto está dentro de una
 * lista. Al confirmar, la foto desaparece de la lista… llevándose por delante
 * el propio diálogo que estaba abierto. El diálogo no se cierra: se esfuma.
 *
 * Y el diálogo, mientras está abierto, apaga el ratón y el dedo en TODA la
 * página (`document.body { pointer-events: none }`) para que no se pueda
 * tocar lo de debajo. Eso lo enciende al cerrarse. Si no llega a cerrarse,
 * nunca lo vuelve a encender: la escala se queda visible y completamente
 * muerta, sin un solo botón ni campo que responda. Sólo se arregla cerrando
 * y volviendo a abrir la app.
 */
const ListaConBorrado: React.FC = () => {
  const [fotos, setFotos] = useState(['a.jpg', 'b.jpg']);
  return (
    <div>
      {fotos.map((f, i) => (
        <div key={f}>
          <span>{f}</span>
          {/* Así es exactamente como se usa en la escala: el botón dentro
              del elemento que su propia confirmación hace desaparecer. */}
          <DeletePhotoButton onConfirm={() => setFotos(xs => xs.filter((_, j) => j !== i))} />
        </div>
      ))}
    </div>
  );
};

describe('DeletePhotoButton', () => {
  it('no deja la página muerta al borrar la foto que lo contiene', async () => {
    render(<ListaConBorrado />);

    const borrar = screen.getAllByRole('button')[0];
    await act(async () => { fireEvent.click(borrar); });

    // El diálogo está abierto: aquí el bloqueo de la página es correcto.
    expect(screen.getByText('¿Eliminar fotografía?')).toBeInTheDocument();

    const confirmar = screen.getByRole('button', { name: 'Eliminar' });
    await act(async () => { fireEvent.click(confirmar); });
    await act(async () => { await new Promise(r => setTimeout(r, 50)); });

    // La foto se ha ido…
    expect(screen.queryByText('a.jpg')).not.toBeInTheDocument();

    // …y la página tiene que seguir viva. Esto es lo que fallaba: el agente
    // veía la escala entera y no podía tocar nada.
    expect(document.body.style.pointerEvents).not.toBe('none');
  });
});
