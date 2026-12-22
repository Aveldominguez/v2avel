// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.943';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Se acabaron las anotaciones repetidas. Dos guardados a la vez se ponen en fila en vez de mandar lo mismo los dos, y lo ya anotado no puede volver a mandarse.",
  "Las horas del 2º y el 3º muelle y el cierre de puertas de bodega ya dejan su fila en el registro. Se quedaban fuera.",
  "Las casillas de sí/no que nadie toca dejan de llenar el registro: sólo se anota lo que se marca, y desmarcar sigue anotándose.",
  "Cuando algo falla, el diario dice qué falló. Había fallos que sólo dejaban escrito «objeto» y no servían para nada.",
];
