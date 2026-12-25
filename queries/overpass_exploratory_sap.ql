// BAQUIANO - consulta exploratoria OSM
// AOI: 6.15,-75.75,6.30,-75.55  (S,W,N,E)
// Clasificacion: PROVISIONAL_EXPLORATORY_AOI
//   - NO es un limite oficial
//   - NO representa una delimitacion verificada del corregimiento
//   - NO demuestra cobertura de las ocho veredas
//   - PUEDE incluir territorio externo al area de interes
//
// Nota de alcance: se excluyen deliberadamente highway=residential y highway=service.
// Motivo: dominan el tejido urbano del borde occidental de Medellin incluido en el
// rectangulo y no aportan a la pregunta exploratoria (caminos rurales y peatonales).
// Podran incorporarse en una adquisicion posterior autorizada.
//
// Salida: out body geom -> id, nodes[], geometry[] y todos los tags, sin metadatos
// personales de colaboradores (no se usa 'out meta').

[out:json]
[timeout:180]
[maxsize:268435456];

way
  ["highway"~"^(path|track|footway|bridleway|steps|unclassified)$"]
  (6.15,-75.75,6.30,-75.55);

out body geom;
