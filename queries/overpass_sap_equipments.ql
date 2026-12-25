// BAQUIANO - F3B equipment, bridge, and ford acquisition (OSM)
// Technical bbox (S,W,N,E): 6.15,-75.72,6.30,-75.58
// Classification: PROVISIONAL_TECHNICAL_BBOX (not an official boundary)
// Scope:
//   - Education: amenity=school|college|university|kindergarten
//   - Health: amenity=hospital|clinic
//   - Bridges: man_made=bridge or linear bridge=* (excluding bridge=no)
//   - Fords: ford=* (excluding ford=no)
// Excluded deliberately: waterway/hydrography, additional highway ways, buildings.
// Output: out body center geom (no personal metadata; 'out meta' is not used).

[out:json]
[timeout:180]
[maxsize:134217728];

(
  nwr["amenity"~"^(school|college|university|kindergarten)$"](6.15,-75.72,6.30,-75.58);
  nwr["amenity"~"^(hospital|clinic)$"](6.15,-75.72,6.30,-75.58);
  nwr["man_made"="bridge"](6.15,-75.72,6.30,-75.58);
  way["bridge"]["bridge"!="no"](6.15,-75.72,6.30,-75.58);
  nwr["ford"]["ford"!="no"](6.15,-75.72,6.30,-75.58);
);

out body center geom;
