export const es = {
  // Documento y cabecera
  'meta.title': 'BAQUIANO — Caminos escolares rurales',
  'meta.description':
    'BAQUIANO: información comunitaria sobre caminos escolares rurales. Ningún camino está verificado en campo.',
  'header.subtitle': 'Caminos escolares rurales · San Antonio de Prado',
  'header.statusBadge': 'Datos en este dispositivo',
  'header.ariaLanguage': 'Cambiar idioma',
  'lang.label': 'Idioma',
  'lang.es': 'ES',
  'lang.en': 'EN',
  'lang.esFull': 'Español',
  'lang.enFull': 'Inglés',

  // Estado de conectividad
  'conn.online': 'Con conexión',
  'conn.offline': 'Sin conexión — solo mapa local',
  'conn.baseUnavailable': 'Con conexión · mapa base no disponible',

  // Aviso de datos faltantes
  'notice.osmMissingTitle': 'Paquete OSM no disponible.',
  'notice.osmMissingBody':
    'No se encontró {path} en este entorno. No se muestra cartografía inventada para rellenar el vacío.',

  // Banner de procedencia
  'banner.title': 'Caminos aún no confirmados en terreno',
  'banner.bodyStart': 'Los caminos que ves provienen de',
  'banner.bodyMid': 'y no han sido comprobados en campo. Que un camino aparezca en el mapa',
  'banner.bodyStrong': 'no significa',
  'banner.bodyEnd': 'que exista hoy, que sea transitable, que sea seguro ni que se permita el paso.',
  'banner.note':
    'BAQUIANO no certifica transitabilidad ni permisos. La ausencia de datos no es un dato: si una etiqueta no aparece, se desconoce.',
  'banner.provenanceTitle': 'Procedencia de los datos',
  'banner.meta.source': 'Fuente',
  'banner.meta.sourceValue': '© OpenStreetMap contributors · ODbL 1.0',
  'banner.meta.osmBase': 'Base OSM',
  'banner.meta.osmBaseMissing': 'no declarada',
  'banner.meta.notLoaded': 'sin paquete cargado',
  'banner.meta.elements': 'Elementos',
  'banner.meta.integrity': 'Integridad',
  'banner.meta.integrityNotDemonstrated': 'Sin contraste externo de conteo',
  'banner.meta.integrityNA': 'no aplica',
  'banner.meta.queryArea': 'Área de consulta',
  'banner.meta.queryAreaValue': 'AOI exploratorio provisional, no oficial',

  // Mapa y controles
  'map.ariaLabel': 'Mapa de caminos',
  'map.baseLayerToggle': 'Cambiar fondo del mapa',
  'map.exploratoryAoiTooltip':
    'AOI exploratorio provisional. NO es un límite oficial ni delimita el corregimiento.',
  'map.pilotTooltip': '{name} (provisional, no oficial)',
  'map.provisionalTooltip': 'Lugar elegido. Aún no está guardado',
  'map.provisionalMarkerAria': 'Ubicación provisional',
  'map.reportMarkerTitle': '{label} — Reporte comunitario no verificado',
  'map.selectingInstruction': 'Toca el lugar del obstáculo',
  'map.cluster.tooltip': 'Lugares agrupados ({count}). Toca para acercar',
  'map.cluster.aria': 'Grupo de {count} lugares cercanos',
  'map.cluster.note': 'Agrupación visual para que el mapa sea legible; no es un único lugar.',
  'map.northAria': 'Norte geográfico hacia arriba',
  'map.northTitle': 'Norte hacia arriba',
  'map.quickLegendBtn': 'Leyenda',
  'map.quickLegendTitle': 'Guía rápida de símbolos',
  'map.quickLegendClose': 'Cerrar leyenda',

  // Pie de página
  'footer.osmOnline': 'Fondo OpenStreetMap activo · la red importada se dibuja encima.',
  'footer.osmOffline': 'Sin conexión: fondo oscuro, solo la red importada.',
  'footer.darkManual': 'Fondo oscuro elegido manualmente · solo la red importada.',
  'footer.attribution': '© OpenStreetMap contributors · ODbL 1.0',

  // Panel lateral y pestañas
  'panel.tabsAria': 'Secciones del panel',
  'panel.tabLayers': 'Capas y leyenda',
  'panel.tabReports': 'Reportes ({count})',
  'panel.tabStats': 'Análisis',
  'panel.hide': 'Ocultar panel',
  'panel.showMobile': 'Capas y reportes ({count})',
  'panel.extraLayersAria': 'Capas adicionales',
  'panel.extraLayersTitle': 'Capas independientes',
  'panel.layerReportsLabel': 'Reportes comunitarios',
  'panel.layerReportsHint': 'Solo en este dispositivo · Aún no confirmado',
  'panel.layerPilotName': 'El Salado — Área piloto provisional',
  'panel.layerPilotHint': 'Delimitación técnica provisional, no oficial',
  'panel.layerAoiName': 'Área de estudio técnica (rectángulo de consulta)',
  'panel.layerAoiHint': 'Recorte técnico de descarga OSM; oculto por defecto',
  'panel.equipmentsTitle': 'Lugares importantes y cruces (OSM)',
  'panel.equipmentsNote':
    'Los puntos muestran establecimientos educativos encontrados en los datos de OpenStreetMap. La ausencia de puntos no demuestra que no existan escuelas.',
  'panel.coverageMeta':
    'Educación consultada: {bbox} · Fecha OSM: {date}. Salud, puentes y pasos de agua: ámbito técnico 6.15,-75.72,6.30,-75.58.',
  'panel.coverageStateWithData': 'Área consultada con registros: puntos mostrados en el mapa.',
  'panel.coverageStateEmpty':
    'Área consultada sin registros: la consulta cubrió la zona pero no devolvió datos en OSM.',
  'panel.coverageStateOutside':
    'Área fuera del ámbito consultado: no hay cobertura de consulta para concluir.',
  'panel.coverageEduDate':
    'La capa educativa corresponde a OpenStreetMap con datos de referencia del 18-12-2026.',
  'panel.coverageMissingGeom':
    'Cuatro relaciones educativas de OpenStreetMap no pudieron representarse por falta de geometría utilizable.',
  'panel.equipmentsUnavailable': 'Paquete de lugares importantes OSM no disponible.',
  'panel.equipmentsEmpty': 'Sin registros en OSM para esta consulta.',
  'equip.education.label': 'Educación',
  'equip.education.hint': 'Escuelas, colegios, universidades y jardines',
  'equip.health.label': 'Salud',
  'equip.health.hint': 'Hospitales y clínicas documentados en OSM',
  'equip.bridge.label': 'Puentes',
  'equip.bridge.hint': 'Estructuras bridge y man_made=bridge en OSM',
  'equip.ford.label': 'Pasos de agua',
  'equip.ford.hint': 'Pasos de agua o quebrada y pasos de piedras registrados en OSM',

  // Grupos temáticos territoriales
  'group.admin.title': 'Grupo 1 · Contexto administrativo',
  'group.admin.note':
    'Cartografía de referencia local (DANE MGN 2024 y archivos locales de Medellín). Uso exclusivamente local.',
  'group.networks.title': 'Grupo 2 · Redes territoriales',
  'group.networks.note':
    'Fuentes viales e hídricas separadas. No se fusionan ni se infiere conectividad entre líneas cercanas.',
  'group.equipments.title': 'Grupo 3 · Lugares importantes y servicios',
  'group.equipments.note':
    'Clasificación educativa calculada por intersección espacial en EPSG:9377 contra polígonos locales de barrios y veredas. No certifica ruralidad oficial ni operación.',

  // Capas territoriales locales
  'terr.municipalities.label': 'Municipios (Antioquia)',
  'terr.municipalities.hint': 'DANE MGN 2024 · Medellín resaltado',
  'terr.comunas.label': 'Comunas (Medellín)',
  'terr.comunas.hint': 'Referencia local · 2025-04-19',
  'terr.corregimientos.label': 'Corregimientos (Medellín)',
  'terr.corregimientos.hint': 'Referencia local · 2025-04-19',
  'terr.barrios.label': 'Barrios y áreas urbanas (subtipo 1)',
  'terr.barrios.hint': '249 barrios + 22 áreas institucionales/expansión · 2014-12-17',
  'terr.veredas.label': 'Veredas y suelo corregimental (subtipo 2)',
  'terr.veredas.hint': '52 veredas + 9 cabeceras/expansión · 2014-12-17',
  'terr.localRoads.label': 'Calles y vías locales',
  'terr.localRoads.hint': 'Calles y vías locales · 2014-12-17 (sin fusionar con OSM)',
  'terr.hydrography.label': 'Ríos y quebradas',
  'terr.hydrography.hint': 'Drenajes principales y secundarios · 2014-12-17',
  'terr.unavailable': 'Capa local no disponible.',

  // Clasificación educativa
  'edu.rural.label': 'Educación rural (en veredas)',
  'edu.rural.hint': 'Dentro de polígonos de vereda (subtipo 2 numérico)',
  'edu.urban.label': 'Educación urbana (en barrios)',
  'edu.urban.hint': 'Dentro de polígonos de barrio (subtipo 1 numérico)',
  'edu.unclassified.label': 'Educación (no se pudo identificar su tipo)',
  'edu.unclassified.hint': 'Cabecera urbana, expansión o límite dentro de Medellín',
  'edu.neighbor.label': 'Municipios vecinos (fuera de Medellín)',
  'edu.neighbor.hint': 'Registros en el rectángulo técnico fuera de Medellín (ocultos por defecto)',
  'edu.neighbor.popupBadge': 'Municipio vecino (fuera de Medellín)',
  'edu.zone.rural': 'Educación rural (correspondencia espacial)',
  'edu.zone.urban': 'Educación urbana (correspondencia espacial)',
  'edu.zone.unclassified': 'No se pudo identificar su tipo',
  'edu.reason.WITHIN_VEREDA': 'Dentro de polígono de vereda',
  'edu.reason.VEREDA_SHARED_BOUNDARY': 'Límite compartido entre veredas',
  'edu.reason.WITHIN_BARRIO': 'Dentro de polígono de barrio',
  'edu.reason.BARRIO_SHARED_BOUNDARY': 'Límite compartido entre barrios',
  'edu.reason.OUTSIDE_MEDELLIN': 'Fuera del límite municipal de Medellín',
  'edu.reason.IN_MEDELLIN_NO_UNIT': 'En Medellín sin unidad de barrio/vereda',
  'edu.reason.IN_CORREGIMIENTO_URBAN_HEADER':
    'En área de crecimiento urbano de corregimiento (código AUC)',
  'edu.reason.IN_EXPANSION_AREA': 'En área de expansión urbana (código AE)',
  'edu.reason.IN_INSTITUTIONAL_AREA': 'En área institucional (código Inst)',
  'edu.reason.IN_UNNAMED_UNIT': 'En unidad sin nombre en la fuente (código SN)',
  'edu.reason.BOUNDARY_CONFLICT_VEREDA_BARRIO': 'Interseca vereda y barrio',
  'edu.reason.BOUNDARY_CONFLICT_VEREDA_SPECIAL': 'Interseca vereda y zona especial',
  'edu.reason.BOUNDARY_CONFLICT_BARRIO_SPECIAL': 'Interseca barrio y zona especial',
  'edu.reason.INVALID_GEOMETRY': 'Geometría inválida',

  // Popups de capas territoriales
  'popup.terr.code': 'Código',
  'popup.terr.area': 'Área',
  'popup.terr.length': 'Longitud',
  'popup.terr.updated': 'Actualización',
  'popup.terr.source': 'Fuente',
  'popup.terr.comuna': 'Comuna / correg.',
  'popup.terr.unitType': 'Tipo de unidad',
  'popup.terr.unit.vereda': 'Vereda',
  'popup.terr.unit.barrio': 'Barrio',
  'popup.terr.unit.urban_header': 'Cabecera urbana de corregimiento',
  'popup.terr.unit.expansion_area': 'Área de expansión',
  'popup.terr.unit.institutional': 'Polígono institucional',
  'popup.terr.unit.unnamed': 'Unidad sin nombre',
  'popup.terr.mpioTitle': 'Municipio · {dept}',
  'popup.terr.comunaTitle': 'Comuna',
  'popup.terr.corregTitle': 'Corregimiento',
  'popup.terr.localRoadTitle': 'Malla vial local',
  'popup.terr.localRoadScope': 'Clasificación',
  'popup.terr.localRoadStatus': 'Estado',
  'popup.terr.localRoadHierarchy': 'Jerarquía',
  'popup.terr.localRoadWarn':
    'Fuente local de referencia (2014). No se fusiona ni sustituye los caminos OSM.',
  'popup.terr.hydroTitle': 'Red hídrica local',
  'popup.terr.hydroHierarchy': 'Jerarquía',
  'popup.terr.hydroWarn':
    'Fuente local de referencia (2014). No indica caudal ni riesgo actual de creciente.',
  'popup.terr.localLicenseWarn':
    'Licencia no verificada en el archivo local: uso únicamente local, sin redistribución.',
  'popup.terr.daneWarn':
    'DANE MGN 2024. Uso con cita textual obligatoria, no comercial.',
  'popup.equip.classLabel': 'Clasificación',
  'popup.equip.unitLabel': 'Unidad territorial',
  'popup.equip.reasonLabel': 'Criterio espacial',

  // Leyenda y clases viales
  'legend.ariaLabel': 'Leyenda y capas',
  'legend.title': 'Leyenda y capas',
  'legend.noteStart': 'El color indica la',
  'legend.noteStrong': 'clasificación OSM',
  'legend.noteEnd': 'de la vía, no su seguridad ni su transitabilidad.',
  'legend.provenanceTitle': 'Procedencia',
  'legend.hydroSymbologyTitle': 'Simbología hidrográfica',
  'legend.hydroPrimaryLabel': 'Drenajes principales',
  'legend.hydroPrimaryHint': 'Línea azul gruesa (3 px), sin relleno',
  'legend.hydroSecondaryLabel': 'Drenajes secundarios',
  'legend.hydroSecondaryHint': 'Línea azul clara fina (1.5 px), sin relleno',
  'legend.hydroWaterBodyLabel': 'Cuerpos de agua confirmados',
  'legend.hydroWaterBodyHint': 'Polígono translúcido diferenciado (cuando aplique)',
  'terr.hydrography.excludedNote':
    'Se excluyeron {count} polígonos hidrográficos porque no se pudo confirmar que representen cuerpos de agua (atributos observados: {attrs}).',
  'legend.prov1Label': '1 · Cartografía importada',
  'legend.prov1Hint': 'OpenStreetMap, ODbL. Sin verificación de campo',
  'legend.prov2Label': '2 · Ejemplos ilustrativos',
  'legend.prov2Hint': 'Geometrías ficticias solo para mostrar la interfaz',
  'legend.prov3Label': '3 · Sin verificación de campo',
  'legend.prov3Hint': 'Aplica a todo lo importado. Ningún camino está validado',

  'highway.track.label': 'Pista rural (track)',
  'highway.track.hint': 'Vía rural, con frecuencia acceso a predios',
  'highway.path.label': 'Sendero (path)',
  'highway.path.hint': 'Camino no vehicular',
  'highway.bridleway.label': 'Camino de bestias',
  'highway.bridleway.hint': 'Camino apto para animales de carga o herradura',
  'highway.unclassified.label': 'Vía menor (unclassified)',
  'highway.unclassified.hint': 'Vía de conexión sin clasificar',
  'highway.footway.label': 'Camino peatonal (footway)',
  'highway.footway.hint': 'Andén o camino peatonal. Domina el tejido urbano',
  'highway.steps.label': 'Escaleras (steps)',
  'highway.steps.hint': 'Tramo escalonado',

  // Popups Leaflet
  'popup.osm.id': 'OSM way/{id}',
  'popup.osm.missing': 'sin dato',
  'popup.osm.warningTitle': 'Sin verificación de campo.',
  'popup.osm.warningBody':
    'La ausencia de etiquetas no significa acceso público ni transitable.',
  'popup.equip.osmId': 'OSM {type}/{id}',
  'popup.equip.unnamed': 'Sin nombre documentado',
  'popup.equip.typeLabel': 'Tipo OSM',
  'popup.equip.geometryLabel': 'Geometría',
  'popup.equip.geomPoint': 'Punto / centroide',
  'popup.equip.geomLine': 'Segmento lineal',
  'popup.equip.subtype.school': 'Escuela / colegio',
  'popup.equip.subtype.college': 'Institución técnica / college',
  'popup.equip.subtype.university': 'Universidad',
  'popup.equip.subtype.kindergarten': 'Jardín infantil',
  'popup.equip.subtype.hospital': 'Hospital',
  'popup.equip.subtype.clinic': 'Clínica / centro de salud',
  'popup.equip.subtype.bridge': 'Puente',
  'popup.equip.subtype.ford': 'Paso de agua',
  'popup.equip.subtype.steppingStones': 'Paso de piedras',
  'popup.equip.fordNote':
    'Cruce de agua registrado en el mapa abierto; su estado actual depende del clima y del terreno.',
  'popup.equip.steppingStonesNote':
    'Cruce sobre piedras dentro del agua; puede ser resbaloso o quedar cubierto cuando sube la quebrada.',
  'popup.equip.warningTitle': 'Procedencia: OpenStreetMap (ODbL 1.0).',
  'popup.equip.warningBody':
    'Registro colaborativo sin verificación de campo ni inventario oficial completo.',
  'popup.example.title': 'Ejemplo ilustrativo',
  'popup.example.nameA': 'Tramo ilustrativo A',
  'popup.example.nameB': 'Tramo ilustrativo B',
  'popup.example.nameC': 'Tramo ilustrativo C (bloqueado ficticio)',
  'popup.example.noteDefault': 'Geometría ficticia. No es un camino real.',
  'popup.example.noteBlocked':
    'Geometría ficticia. El estado «bloqueado» también es ilustrativo.',
  'popup.example.notOsm':
    'Este elemento no proviene de OSM ni de ninguna fuente oficial.',
  'popup.pilot.id': 'ID: {id}',
  'popup.pilot.provenanceLabel': 'Procedencia',
  'popup.pilot.provenanceValue': 'Delimitación técnica definida para el piloto BAQUIANO',
  'popup.pilot.boundsLabel': 'Límites',
  'popup.pilot.boundsValue': 'S {south}, O {west}, N {north}, E {east}',
  'popup.pilot.warning':
    'Área piloto provisional definida técnicamente para BAQUIANO. No representa un límite oficial, catastral ni administrativo y no debe interpretarse como delimitación oficial de una vereda.',
  'popup.report.id': 'ID: {id}',
  'popup.report.dateLabel': 'Fecha',
  'popup.report.descLabel': 'Descripción',
  'popup.report.noDesc': 'Sin descripción',
  'popup.report.animalContextLabel': 'Situación',
  'popup.report.animalKindLabel': 'Tipo de animal',
  'popup.report.noAnimalKind': 'No informado',
  'popup.report.stateLabel': 'Estado',
  'popup.report.stateValue': 'Solo en este dispositivo',
  'popup.report.warningTitle': 'Observación comunitaria aún no verificada.',
  'popup.report.warningBody':
    'Guardado únicamente en este navegador. No representa información oficial.',

  // Acciones comunes y avisos
  'action.createReport': 'Crear reporte',
  'action.cancel': 'Cancelar',
  'action.saveReport': 'Guardar reporte',
  'action.saving': 'Guardando…',
  'action.closeNotice': 'Cerrar aviso',
  'action.retry': 'Reintentar',
  'action.centerMap': 'Centrar en mapa',
  'action.delete': 'Eliminar',
  'action.deleting': 'Eliminando…',
  'action.confirm': 'Confirmar',
  'toast.reportSaved': 'Guardado en este dispositivo. Reporte comunitario — Aún no confirmado',
  'toast.reportSaveFailed': 'No se guardó. El reporte no aparece en el mapa',

  // Categorías de reporte
  'reportType.LANDSLIDE': 'Derrumbe',
  'reportType.FALLEN_TREE': 'Árbol caído',
  'reportType.FLOODING': 'Inundación',
  'reportType.DAMAGED_BRIDGE': 'Puente dañado',
  'reportType.BLOCKED_PATH': 'Camino obstruido',
  'reportType.ROAD_DAMAGE': 'Vía dañada',
  'reportType.ANIMAL_ON_PATH': 'Animal en la vía',
  'reportType.OTHER': 'Otro',

  // Formulario de reporte
  'form.title': 'Nuevo reporte comunitario',
  'form.draft': 'Borrador',
  'form.unsavedDraft': 'Borrador sin guardar.',
  'form.cancelAria': 'Cancelar reporte',
  'form.noticeStrong': 'Lugar elegido. Aún no está guardado.',
  'form.noticeBody':
    'Puedes tocar otro punto del mapa para mover el marcador provisional antes de guardar.',
  'form.locationAria': 'Ubicación seleccionada',
  'form.locationLabel': 'Ubicación seleccionada',
  'form.categoryLabel': 'Categoría',
  'form.categoryPlaceholder': 'Selecciona una categoría',
  'form.descriptionLabel': 'Descripción (opcional)',
  'form.descriptionPlaceholder':
    'Describe brevemente el obstáculo o referencia útil para la comunidad.',
  'form.descriptionHint':
    'No incluyas datos personales sensibles. Máximo {max} caracteres.',
  'form.disclaimerDevice': 'Solo en este dispositivo',
  'form.disclaimerUnverified': 'Reporte comunitario — Aún no confirmado',
  'form.validationCategory': 'Selecciona una categoría de obstáculo para guardar.',
  'form.validationAnimalContext': 'Selecciona la situación del animal para guardar.',
  'form.validationMaxLength': 'La descripción supera el máximo de {max} caracteres.',
  'form.animalContextLabel': 'Situación observada',
  'form.animalContextPlaceholder': 'Selecciona una situación',
  'form.animalKindLabel': 'Tipo de animal (opcional)',
  'form.animalKindPlaceholder': 'Ej.: perro, vaca, caballo…',
  'form.saveErrorTitle': 'No se guardó. El reporte no aparece en el mapa.',

  // Lista de reportes
  'list.title': 'Reportes guardados',
  'list.totalAria': '{count} reportes guardados',
  'list.noteStart': 'Registros creados en este dispositivo. Son',
  'list.noteStrong': 'reportes comunitarios aún no confirmados',
  'list.noteEnd': 'y no sustituyen información oficial.',
  'list.loading': 'Cargando reportes guardados en este dispositivo…',
  'list.loadErrorTitle': 'No se pudieron leer los reportes locales.',
  'list.emptyTitle': 'No hay reportes guardados',
  'list.emptyText':
    'Cuando registres un obstáculo en el mapa, aparecerá en esta lista y se conservará al recargar la página.',
  'list.confirmAria': 'Confirmar eliminación',
  'list.confirmQuestion': '¿Eliminar este reporte de este dispositivo?',
  'list.tagDevice': 'Solo en este dispositivo',
  'list.tagUnverified': 'Aún no confirmado',
  'list.noDesc': 'Sin descripción',
  'list.invalidDate': 'Fecha no válida',
  'animalContext.LOOSE_ANIMAL': 'Animal suelto.',
  'animalContext.RISK_BEHAVIOR': 'Comportamiento que requiere precaución.',
  'animalContext.TEMPORARY_CROSSING': 'Cruce momentáneo.',
  'animalContext.OTHER': 'Otra situación.',
  'animalContext.unspecified': 'Situación no especificada.',

  // Errores de almacenamiento local (IndexedDB)
  'store.error.UNAVAILABLE': 'IndexedDB no está disponible en este navegador.',
  'store.error.OPEN_ERROR': 'No se pudo abrir el almacenamiento local de reportes.',
  'store.error.BLOCKED':
    'La actualización de la base de datos local está bloqueada por otra pestaña.',
  'store.error.VALIDATION_ERROR': 'Los datos del reporte no pasaron la validación.',
  'store.error.DUPLICATE_ID':
    'Ya existe un reporte con este identificador. No se sobrescribió.',
  'store.error.WRITE_ERROR': 'No fue posible confirmar la escritura en IndexedDB.',
  'store.error.READ_ERROR': 'Error al leer los reportes guardados en este dispositivo.',
  'store.error.DELETE_ERROR': 'Error al eliminar el reporte en este dispositivo.',
  'store.error.DELETE_PREFIX': 'No se pudo eliminar el reporte: {detail}',
  'store.error.UNKNOWN': 'Error inesperado al acceder a la base de datos local.',

  'store.error.SYNC_ERROR':
    'No se pudo actualizar el estado de sincronización del reporte.',

  // Sincronización comunitaria (F6)
  'sync.title': 'Sincronización con el servidor',
  'sync.note':
    'Los reportes se guardan primero en este dispositivo. Con conexión se envían al servidor comunitario; sin conexión permanecen aquí.',
  'sync.button': 'Sincronizar ahora',
  'sync.running': 'Sincronizando…',
  'sync.offline': 'Sin conexión: los reportes siguen guardados en este dispositivo.',
  'sync.unavailable': 'La sincronización con el servidor no está configurada en esta versión.',
  'sync.resultNone': 'No hay reportes pendientes de envío.',
  'sync.resultPushed': 'Se enviaron {count} reportes al servidor.',
  'sync.resultPulled': 'Se recuperaron {count} reportes del servidor.',
  'sync.resultFailed': 'No se pudo sincronizar. Los reportes se conservan en este dispositivo.',
  'sync.resultPartial':
    'Sincronización parcial: {pushed} enviados y {failed} pendientes. Los pendientes se conservan en este dispositivo.',
  'sync.statusPendingLocal': 'Pendiente de sincronización',
  'sync.statusSynced': 'Sincronizado con el servidor',
  'sync.tagSynced': 'Sincronizado con el servidor',
  'sync.statusNote': 'Sincronizado no significa verificado en terreno.',
  'popup.report.syncLabel': 'Sincronización',
  'popup.report.warningBodySynced':
    'Confirmado por el servidor comunitario. Sigue sin verificación en terreno.',

  // Panel de análisis territorial descriptivo (F4)

  'stats.title': 'Análisis territorial descriptivo',
  'stats.intro':
    'Indicadores calculados sobre los conjuntos cargados, manteniendo cada fuente separada. No mide transitabilidad, seguridad ni conectividad funcional.',
  'stats.scopesTitle': 'Ámbitos territoriales',
  'stats.scope.medellin': 'Medellín — Marco municipal general (contexto administrativo)',
  'stats.scope.sap': 'San Antonio de Prado — Corregimiento de interés (comuna 80)',
  'stats.scope.elSalado': 'El Salado — Área piloto provisional (no oficial)',
  'stats.scope.aoi': 'Área de estudio — Rectángulo técnico de consulta OSM',
  'stats.meta.source': 'Fuente',
  'stats.meta.scope': 'Ámbito',
  'stats.meta.date': 'Fecha',
  'stats.meta.method': 'Método',
  'stats.meta.unit': 'Unidad',
  'stats.roads.title': 'Caminos OSM',
  'stats.roads.unavailable': 'Paquete de caminos OSM no disponible.',
  'stats.roads.totalWays': 'Vías registradas',
  'stats.roads.totalLength': 'Distancia aproximada',
  'stats.roads.byClassTitle': 'Cantidad y longitud por clase',
  'stats.roads.attributesTitle': 'Cobertura de atributos OSM',
  'stats.roads.withName': 'Con nombre (name)',
  'stats.roads.withSurface': 'Con superficie (surface)',
  'stats.roads.withAccess': 'Con acceso (access)',
  'stats.roads.attrWarning':
    'La ausencia de etiqueta indica falta de dato en OSM, no acceso libre ni buen estado.',
  'stats.roads.metaScope': 'Área consultada (6.15,-75.75,6.30,-75.55)',
  'stats.roads.metaMethod': 'Estimación de distancias sobre la superficie terrestre',
  'stats.roads.metaUnit': 'vías y km',
  'stats.equip.title': 'Lugares importantes y cruces (OSM)',
  'stats.equip.unavailable': 'Paquete de lugares importantes OSM no disponible.',
  'stats.equip.eduRural': 'Educación rural en Medellín (en veredas)',
  'stats.equip.eduUrban': 'Educación urbana en Medellín (en barrios)',
  'stats.equip.eduUnclassified': 'Educación en Medellín sin clasificación',
  'stats.equip.eduMedellinTotal': 'Total educativo dentro de Medellín',
  'stats.equip.eduOutside': 'Educación en municipios vecinos (fuera de Medellín)',
  'stats.equip.missingGeom': 'Relaciones educativas OSM sin geometría utilizable',
  'stats.equip.health': 'Salud (hospitales / clínicas)',
  'stats.equip.bridges': 'Puentes (estructuras OSM)',
  'stats.equip.fords': 'Pasos de agua (cruces OSM)',
  'stats.equip.sapNote':
    'En San Antonio de Prado (comuna 80): {rural} en veredas y {unclassified} donde no se pudo identificar su tipo (área urbana de corregimiento, expansión o límites).',
  'stats.equip.metaScope':
    'Educación: 6.15,-75.72,6.38,-75.47 · Salud/puentes/pasos: 6.15,-75.72,6.30,-75.58',
  'stats.equip.metaDateEdu': 'Educación OSM: 2026-12-18 · Salud/puentes/pasos: 2026-12-24',
  'stats.equip.metaMethod':
    'Conteo en el mapa abierto + cruce con el sistema de coordenadas de Colombia',
  'stats.equip.metaUnit': 'elementos (no equivalen a vías)',
  'stats.equip.warning':
    'Correspondencia espacial con polígonos de referencia. No certifica ruralidad oficial ni operación.',
  'stats.context.title': 'Contexto territorial local',
  'stats.context.mpios': 'Municipios (Antioquia · DANE MGN 2024)',
  'stats.context.comunasCorr': 'Comunas / Corregimientos (Medellín)',
  'stats.context.barriosVeredas': 'Barrios / Veredas oficiales (Medellín)',
  'stats.context.specialUnits':
    'Áreas especiales o sin nombre (crecimiento urbano, expansión, institucional, sin nombre)',
  'stats.context.subtypeNote':
    'Agrupación cartográfica por subtipo: {sub1} polígonos en subtipo 1 y {sub2} en subtipo 2 (total {total}).',
  'stats.context.hydro': 'Ríos y quebradas locales',
  'stats.context.localRoads': 'Calles y vías locales (sin fusionar con OSM)',
  'stats.context.metaSource': 'DANE MGN 2024 y archivos locales GeoMedellín',
  'stats.context.metaDate': '2014 / 2024 / 2025 (según capa)',
  'stats.context.metaMethod':
    'Conteo de elementos y suma de la longitud registrada en la fuente original',
  'stats.context.warning':
    'Las fuentes locales datan de 2014–2025 y no se suman con los caminos ni puentes OSM.',
  'stats.loading': 'Cargando conjuntos territoriales…',
  'stats.unavailable': 'No disponible',
  'stats.osmError': 'No se pudo cargar el paquete de caminos OSM en este entorno.',
  'stats.methodologyTitle': 'Metodología de los cálculos',
  'stats.methodologyBody':
    'Las distancias de caminos se estiman sobre la superficie terrestre a partir de los trazos del mapa abierto; la identificación de escuelas rurales y urbanas cruza cada punto con los polígonos de veredas y barrios usando el sistema de coordenadas oficial de Colombia. Cada indicador conserva su fuente, ámbito y limitaciones.',
  'stats.reports.title': 'Reportes comunitarios locales',
  'stats.reports.count': 'Reportes guardados en este dispositivo',
  'stats.reports.note':
    'Registros locales aún no confirmados; se mantienen separados de OSM y de las fuentes oficiales.',

  // Aviso permanente de uso responsable
  'safety.short': 'Caminos aún no confirmados en terreno',
  'safety.detailsLabel': 'Detalles',
  'safety.details':
    'Los datos disponibles no certifican la transitabilidad, seguridad, accesibilidad ni las condiciones actuales de los caminos. Es necesario verificar las condiciones en terreno.',
  'safety.notice':
    'BAQUIANO muestra información comunitaria y mapas abiertos como ayuda para conocer el territorio. Antes de desplazarte, verifica las condiciones del camino con tu comunidad.',

  // Ayuda contextual accesible
  'help.hint.aria': 'Más información sobre {topic}',
  'help.hint.close': 'Cerrar explicación',
  'help.hint.approxDistanceTitle': 'Distancia aproximada',
  'help.hint.approxDistanceBody':
    'Es la suma estimada de los trazos dibujados en el mapa abierto. Puede variar frente a lo que mides caminando por curvas, pendientes o tramos faltantes.',
  'help.hint.unclassifiedTitle': 'No se pudo identificar su tipo',
  'help.hint.unclassifiedBody':
    'Significa que el punto quedó fuera de Medellín, en un borde o en un polígono especial, y no hay certeza automática de si es rural o urbano.',
  'help.hint.reportTitle': 'Reporte comunitario',
  'help.hint.reportBody':
    'Es un aviso que guardas en este dispositivo sobre un derrumbe, árbol caído, puente dañado u otro obstáculo. Aún no ha sido confirmado en terreno.',
  'help.hint.studyAreaTitle': 'Área de estudio',
  'help.hint.studyAreaBody':
    'Es el rectángulo geográfico usado para descargar los datos del mapa abierto alrededor de San Antonio de Prado. No es un límite oficial.',
  'help.hint.groupedPlacesTitle': 'Lugares agrupados',
  'help.hint.groupedPlacesBody':
    'Cuando estás lejos en el mapa, los círculos con números agrupan varios lugares cercanos para que no se tapen entre sí. Toca el número para acercarte.',

  // Modal de guía y glosario
  'help.btn.guide': '¿Cómo funciona?',
  'help.btn.glossary': 'Glosario',
  'help.modal.title': 'Ayuda para leer el mapa',
  'help.modal.backToMap': 'Volver al mapa',
  'help.modal.tabsAria': 'Secciones de ayuda',
  'help.guide.intro':
    'Sigue estos pasos sencillos para entender el mapa, revisar caminos y guardar un reporte en tu dispositivo.',
  'help.guide.step1.title': '1. Mira dónde estás en el mapa',
  'help.guide.step1.body':
    'El mapa muestra caminos, ríos, escuelas y límites de Medellín y San Antonio de Prado. Puedes moverlo con el dedo o el ratón.',
  'help.guide.step2.title': '2. Acércate para ver lugares agrupados',
  'help.guide.step2.body':
    'Si ves un círculo con un número, significa que hay varios lugares juntos. Tócalo o usa el botón + para acercarte y ver cada ícono.',
  'help.guide.step3.title': '3. Reconoce qué significa cada ícono',
  'help.guide.step3.body':
    'Los colores y símbolos separan escuelas rurales, escuelas urbanas, centros de salud, puentes, pasos de agua y reportes comunitarios.',
  'help.guide.step4.title': '4. Toca un camino o lugar para ver su ficha',
  'help.guide.step4.body':
    'Al tocar una línea o ícono se abre una tarjeta con su nombre, procedencia y notas sobre lo que se sabe y lo que falta.',
  'help.guide.step5.title': '5. Prende o apaga capas en la lista lateral',
  'help.guide.step5.body':
    'En «Capas y leyenda» puedes ocultar o mostrar ríos, veredas, calles locales o escuelas para leer el mapa con menos carga visual.',
  'help.guide.step6.title': '6. Cambia entre mapa claro y fondo oscuro',
  'help.guide.step6.body':
    'Si tienes poca señal o prefieres contraste oscuro, usa el botón de cambio de fondo en el mapa para ver las líneas sobre fondo oscuro.',
  'help.guide.step7.title': '7. Reporta un obstáculo en el camino',
  'help.guide.step7.body':
    'Pulsa «Crear reporte», toca el punto exacto en el mapa, elige qué ocurrió y guarda. El aviso queda guardado en tu dispositivo.',
  'help.guide.step8.title': '8. Revisa la fuente antes de decidir',
  'help.guide.step8.body':
    'Un camino dibujado o un reporte comunitario aún no confirmado sirve de referencia, pero siempre conviene confirmar el estado con la comunidad.',

  'glossary.intro':
    'Palabras sencillas para entender los nombres que aparecen en el mapa, las fichas y los análisis.',
  'glossary.term1.name': 'Camino rural (track)',
  'glossary.term1.def': 'Carretera o trocha sin pavimentar usada para entrar a fincas, veredas o campos.',
  'glossary.term2.name': 'Sendero (path)',
  'glossary.term2.def': 'Camino angosto para ir a pie o en bicicleta donde normalmente no caben carros.',
  'glossary.term3.name': 'Camino de bestias (bridleway)',
  'glossary.term3.def': 'Camino tradicional pensado para paso de caballos, mulas o animales de carga.',
  'glossary.term4.name': 'Vía menor (unclassified)',
  'glossary.term4.def': 'Camino pequeño que conecta veredas o sectores sin ser una carretera principal.',
  'glossary.term5.name': 'Paso peatonal (footway)',
  'glossary.term5.def': 'Andén o sendero corto pensado solo para caminar, común en zonas pobladas.',
  'glossary.term6.name': 'Escaleras (steps)',
  'glossary.term6.def': 'Tramo de camino con escalones en laderas o pendientes fuertes.',
  'glossary.term7.name': 'Puente (bridge)',
  'glossary.term7.def': 'Estructura construida para pasar por encima de una quebrada, río o vía.',
  'glossary.term8.name': 'Paso de agua (ford)',
  'glossary.term8.def': 'Lugar donde el camino cruza directamente una quebrada o corriente de agua sin puente.',
  'glossary.term9.name': 'Paso de piedras (stepping stones)',
  'glossary.term9.def': 'Cruce sobre piedras puestas en el agua para pasar a pie cuando el nivel es bajo.',
  'glossary.term10.name': 'Escuela rural',
  'glossary.term10.def': 'Colegio o escuela ubicada dentro de una vereda de Medellín según el cruce geográfico.',
  'glossary.term11.name': 'Escuela urbana',
  'glossary.term11.def': 'Colegio o escuela ubicada dentro de un barrio de Medellín según el cruce geográfico.',
  'glossary.term12.name': 'Centro de salud',
  'glossary.term12.def': 'Hospital, clínica o puesto de salud registrado en el mapa abierto.',
  'glossary.term13.name': 'Vereda',
  'glossary.term13.def': 'División rural del municipio donde viven comunidades campesinas y se ubican fincas y caminos.',
  'glossary.term14.name': 'Barrio',
  'glossary.term14.def': 'Sector urbano de la ciudad o de una cabecera poblada.',
  'glossary.term15.name': 'Corregimiento',
  'glossary.term15.def': 'Territorio principalmente rural de Medellín que agrupa varias veredas, como San Antonio de Prado.',
  'glossary.term16.name': 'Comuna',
  'glossary.term16.def': 'División administrativa urbana de Medellín que agrupa varios barrios.',
  'glossary.term17.name': 'Río o quebrada',
  'glossary.term17.def': 'Corriente de agua natural dibujada como referencia; no muestra el caudal ni si está crecida hoy.',
  'glossary.term18.name': 'Calles y vías locales',
  'glossary.term18.def': 'Red de calles registrada en datos locales de Medellín; se muestra aparte de los caminos abiertos.',
  'glossary.term19.name': 'Reporte comunitario',
  'glossary.term19.def': 'Aviso de obstáculo guardado por una persona en este dispositivo para recordar o compartir lo visto.',
  'glossary.term20.name': 'Aún no confirmado',
  'glossary.term20.def': 'Dato que aparece en el mapa o en un reporte local, pero que todavía no ha sido verificado en terreno.',
  'glossary.term21.name': 'Área de estudio',
  'glossary.term21.def': 'Recorte geográfico usado para consultar datos en torno a San Antonio de Prado; no es un límite oficial.',
  'glossary.term22.name': 'Lugares agrupados',
  'glossary.term22.def': 'Círculo con un número que junta varios íconos cercanos cuando ves el mapa desde lejos.',
  'glossary.term23.name': 'OpenStreetMap (mapa abierto)',
  'glossary.term23.def': 'Mapa colaborativo creado por voluntarios; puede tener tramos muy buenos y otros desactualizados.',
} as const

export type TranslationKey = keyof typeof es
export type Dictionary = Record<TranslationKey, string>
