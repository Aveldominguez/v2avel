// Auto-incremented on each publish (+0.1 per release)
export const APP_VERSION = '4.946';

// Changelog for the current version — update this with each meaningful change
export const APP_CHANGELOG: string[] = [
  "Los informes tienen su propio sitio. En el panel hay un apartado «Informes» con buscador y filtros por fecha, autor y si van ligados a una escala o no.",
  "Los 11 informes que había escritos dentro de las escalas ya se pueden consultar. Estaban guardados, pero enterrados: para encontrar uno había que ir abriendo escalas de una en una.",
  "El informe suelto tiene ahora un campo «Sobre quién», para los que tratan de un trabajador y de un hecho aislado, sin escala.",
  "Un informe ya no lo puede borrar quien lo escribió, sólo un administrador. Corregirlo sí. Un informe es una constancia y no debería poder desaparecer.",
  "El 2º, 3º y 4º Muelle ya salen en el PDF de la escala y en la hoja de Control de Rampa. No salían en ninguno de los dos: hay 264 escalas con una hora de 2º Muelle que nunca ha llegado a un papel.",
  "El ACU imprimía «true» en el PDF. Ahora pone SÍ con sus datos y sus horas de puesta y retirada, que tampoco se imprimían. Pasaba en todas las aerolíneas.",
  "Tránsitos también imprimía «true», y nunca decía cuántos. Ahora pone SÍ o NO y debajo el recuento.",
  "El registro apunta ahora las jardineras 2ª a 6ª, las ristras de Amazon, las reediciones de la LIR y los datos del ACU y del ASU. Se le escapaban: sólo vigilaba los muelles.",
  "Por dentro: los campos del botón «+» se piden desde un solo sitio, así que el registro, el PDF y la hoja de Control de Rampa ya no pueden volver a conocer cada uno una lista distinta.",
];
