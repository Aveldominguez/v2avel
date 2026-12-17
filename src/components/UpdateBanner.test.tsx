import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UpdateBanner } from './UpdateBanner';

/*
  Este componente va montado en TODA la app, por encima de las rutas. Si revienta
  al pintar, no se queda en blanco el banner: se queda en blanco la aplicación
  entera. De ahí esta prueba, que no mira el aspecto sino que no se cae.
*/

vi.mock('@/config/version', () => ({ APP_VERSION: '4.919', APP_CHANGELOG: [] }));

const estadoFalso = {
  updating: false,
  updateAvailable: false,
  remoteVersion: '',
  remoteChangelog: [] as string[],
  checkForUpdate: vi.fn(),
  applyUpdate: vi.fn(),
};

vi.mock('@/hooks/useAppUpdate', () => ({ useAppUpdate: () => estadoFalso }));
vi.mock('@/hooks/useOnlineStatus', () => ({
  useOnlineStatus: () => ({ isOnline: true, connectivity: 'online' as const }),
}));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  Object.assign(estadoFalso, {
    updating: false, updateAvailable: false, remoteVersion: '', remoteChangelog: [],
  });
});
afterEach(() => vi.restoreAllMocks());

describe('el banner de actualización', () => {
  it('sin versión nueva no pinta nada y no se cae', () => {
    const { container } = render(<UpdateBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('con versión nueva enseña el aviso y el botón', () => {
    Object.assign(estadoFalso, { updateAvailable: true, remoteVersion: '4.920' });
    render(<UpdateBanner />);
    expect(screen.getByText(/Nueva versión v4\.920 disponible/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Actualizar/ })).toBeTruthy();
  });

  it('borra el intento apuntado en cuanto esa versión ya está corriendo', () => {
    localStorage.setItem('v2avel.actualizacion.intentada', '4.919');
    render(<UpdateBanner />);
    expect(localStorage.getItem('v2avel.actualizacion.intentada')).toBe(null);
  });

  it('mantiene el intento si seguimos en una versión anterior: eso frena el bucle', () => {
    localStorage.setItem('v2avel.actualizacion.intentada', '4.930');
    render(<UpdateBanner />);
    expect(localStorage.getItem('v2avel.actualizacion.intentada')).toBe('4.930');
  });
});
