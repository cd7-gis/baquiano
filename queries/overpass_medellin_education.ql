// BAQUIANO - D1-A Municipal Education Acquisition (OSM)
// Technical bbox (S,W,N,E): 6.15,-75.72,6.38,-75.47
// Classification: PROVISIONAL_TECHNICAL_BBOX (encompasses Medellin municipal boundary; not an official boundary)
// Scope:
//   - Education only: amenity=school|college|university|kindergarten
//   - Elements: node, way, relation (nwr)
// Excluded deliberately: health, bridges, fords, highways, buildings.
// Output: out body center geom (no personal metadata; 'out meta' is not used).

[out:json]
[timeout:60];

(
  nwr["amenity"="school"](6.15,-75.72,6.38,-75.47);
  nwr["amenity"="college"](6.15,-75.72,6.38,-75.47);
  nwr["amenity"="university"](6.15,-75.72,6.38,-75.47);
  nwr["amenity"="kindergarten"](6.15,-75.72,6.38,-75.47);
);

out body center geom;
