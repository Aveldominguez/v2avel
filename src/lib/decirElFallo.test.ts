import { describe, it, expect } from 'vitest';
import { decirElFallo } from '@/lib/decirElFallo';

describe('decirElFallo', () => {
  it('saca el mensaje de un Error', () => {
    expect(decirElFallo(new Error('se cayó'))).toBe('se cayó');
  });

  it('entiende un error de Supabase, que no es un Error', () => {
    const texto = decirElFallo({ message: 'JWT expired', code: 'PGRST301', details: '', hint: '' });
    expect(texto).toContain('JWT expired');
    expect(texto).toContain('PGRST301');
    expect(texto).not.toContain('[object Object]');
  });

  it('nunca devuelve [object Object]', () => {
    expect(decirElFallo({ raro: true })).not.toContain('[object Object]');
    expect(decirElFallo(null)).not.toContain('[object Object]');
  });
});
