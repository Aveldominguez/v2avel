import { describe, it, expect, beforeEach } from 'vitest';
import { fijarFirmante, quienFirma, olvidarFirmante } from './autoria';

describe('autoria', () => {
  beforeEach(() => {
    olvidarFirmante();
  });

  it('sin sesión no firma nadie', () => {
    expect(quienFirma()).toBeUndefined();
  });

  it('firma con el id que le den', () => {
    fijarFirmante('41778992-28da-42e9-94ab-4d0b66164c62');
    expect(quienFirma()).toBe('41778992-28da-42e9-94ab-4d0b66164c62');
  });

  it('al cerrar sesión deja de firmar', () => {
    fijarFirmante('41778992-28da-42e9-94ab-4d0b66164c62');
    fijarFirmante(null);
    expect(quienFirma()).toBeUndefined();
  });

  it('un usuario sin id no deja un hueco raro', () => {
    fijarFirmante(undefined);
    expect(quienFirma()).toBeUndefined();
  });

  it('devuelve undefined, no null: es lo que espera updatedBy', () => {
    expect(quienFirma()).not.toBeNull();
    expect(quienFirma()).toBeUndefined();
  });

  it('cambiar de usuario cambia la firma', () => {
    fijarFirmante('uno');
    expect(quienFirma()).toBe('uno');
    fijarFirmante('dos');
    expect(quienFirma()).toBe('dos');
  });
});
