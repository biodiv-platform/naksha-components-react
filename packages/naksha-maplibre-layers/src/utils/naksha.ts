import {
  axGetGeoserverLayerStyle,
  axGetGeoserverLayerStyleList,
} from "../services/naksha";

/**
 * Reprojects EPSG:3857 (Spherical Mercator meters) coordinates to EPSG:4326 (WGS84 degrees)
 */
export const epsg3857To4326 = (x: number, y: number): [number, number] => {
  const lng = (x / 6378137.0) * (180 / Math.PI);
  const lat =
    (2 * Math.atan(Math.exp(y / 6378137.0)) - Math.PI / 2) * (180 / Math.PI);
  return [lng, lat];
};

/**
 * Normalizes any bounding box into valid WGS84 [[minLng, minLat], [maxLng, maxLat]]
 * - Accepts [[minX, minY], [maxX, maxY]] or [minX, minY, maxX, maxY]
 * - Reprojects from EPSG:3857 if coordinates are in meters
 * - Clamps latitudes to [-89.999999, 89.999999] and longitudes to [-180, 180]
 */
export const normalizeBBox = (
  bbox: any
): [[number, number], [number, number]] | null => {
  if (!bbox || !Array.isArray(bbox) || bbox.length === 0) return null;

  let x1: number, y1: number, x2: number, y2: number;

  if (
    Array.isArray(bbox[0]) &&
    Array.isArray(bbox[1]) &&
    bbox.length >= 2
  ) {
    x1 = Number(bbox[0][0]);
    y1 = Number(bbox[0][1]);
    x2 = Number(bbox[1][0]);
    y2 = Number(bbox[1][1]);
  } else if (bbox.length >= 4) {
    x1 = Number(bbox[0]);
    y1 = Number(bbox[1]);
    x2 = Number(bbox[2]);
    y2 = Number(bbox[3]);
  } else {
    return null;
  }

  if (![x1, y1, x2, y2].every(Number.isFinite)) {
    return null;
  }

  // Detect projected CRS (like EPSG:3857 in meters) if coordinates are outside degree ranges
  if (
    (Math.abs(x1) > 180.5 ||
      Math.abs(x2) > 180.5 ||
      Math.abs(y1) > 90.5 ||
      Math.abs(y2) > 90.5) &&
    [x1, y1, x2, y2].every((v) => Math.abs(v) <= 30000000)
  ) {
    const [lng1, lat1] = epsg3857To4326(x1, y1);
    const [lng2, lat2] = epsg3857To4326(x2, y2);
    x1 = lng1;
    y1 = lat1;
    x2 = lng2;
    y2 = lat2;
  }

  let minLng = Math.min(x1, x2);
  let maxLng = Math.max(x1, x2);
  let minLat = Math.min(y1, y2);
  let maxLat = Math.max(y1, y2);

  // Clamp to valid MapLibre / WGS84 range
  minLng = Math.max(-180, Math.min(180, minLng));
  maxLng = Math.max(-180, Math.min(180, maxLng));
  minLat = Math.max(-89.999999, Math.min(89.999999, minLat));
  maxLat = Math.max(-89.999999, Math.min(89.999999, maxLat));

  if (minLng === maxLng && minLat === maxLat) {
    minLng -= 0.001;
    maxLng += 0.001;
    minLat -= 0.001;
    maxLat += 0.001;
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
};

/**
 * Safely calls map.fitBounds with normalized bounding box and error catching
 */
export const safeFitBounds = (
  map: any,
  rawBbox: any,
  options: any = { padding: 40, duration: 1000 }
) => {
  if (!map || !rawBbox) return;
  const bbox = normalizeBBox(rawBbox);
  if (!bbox) return;
  try {
    map.fitBounds(bbox, options);
  } catch (e) {
    console.error("Failed to fitBounds:", e, rawBbox);
  }
};

/**
 * pre-processes layers list
 *
 */
export const parseGeoserverLayersXml = async (
  layers,
  nakshaApiEndpoint,
  geoserver,
  selectedLayers
) => {
  return Promise.all(
    (layers || []).map(async (l) => {
      const isAdded = selectedLayers?.includes(l.name);
      const isRaster = l.layerType?.toLowerCase() === "raster";
      const _l = {
        ...l,
        id: l.name,
        bbox: normalizeBBox(l.bbox) || l.bbox,
        thumbnail: nakshaApiEndpoint + l.thumbnail,
        source: {
          type: isRaster ? "raster" : "vector",
          scheme: "tms",
          tiles: isRaster
            ? undefined
            : [
                `${geoserver.endpoint}/gwc/service/tms/1.0.0/${geoserver.workspace}:${l.name}@EPSG%3A900913@pbf/{z}/{x}/{y}.pbf`,
              ],
        },
        data: { styles: [] },
        isAdded,
      };

      if (isAdded && !isRaster) {
        // if layer is already added pre-fetch its initial style in parallel
        const _ld = await getLayerStyle(_l, 0, nakshaApiEndpoint, geoserver);
        return { ..._l, data: _ld };
      }
      return _l;
    })
  );
};

/**
 * Gets geoserver vector based layer styles 💅 and caches it so won't be loaded again
 *
 * @param {GeoserverLayer} layer
 * @param {*} styleIndex
 * @param {*} nakshaApiEndpoint
 * @param {*} geoserver
 * @returns
 */
export const getLayerStyle = async (
  layer,
  styleIndex,
  nakshaApiEndpoint,
  geoserver
) => {
  const currentData = layer.data || { styles: [] };
  let layerName = currentData.layerName;
  let styles = currentData.styles ? [...currentData.styles] : [];
  let summaryColumn = currentData.summaryColumn;
  let titleColumn = currentData.titleColumn;
  let propertyMap = currentData.propertyMap;

  if (styles.length === 0) {
    const { success, data } = await axGetGeoserverLayerStyleList(
      layer.id,
      nakshaApiEndpoint
    );
    if (success && data) {
      layerName = data.layerName;
      styles = (data.styles || []).map((s: any) => ({ ...s }));
      summaryColumn = data.summaryColumn;
      titleColumn = data.titleColumn;
      propertyMap = Object.fromEntries(
        (data.styles || []).map((o: any) => [o.styleName, o.styleTitle])
      );
    }
  }

  // styles returns empty array for raster file
  if (styles[styleIndex] && !styles[styleIndex]?.colors) {
    const colors = await axGetGeoserverLayerStyle(
      layer.id,
      geoserver?.workspace,
      styles[styleIndex].styleName,
      nakshaApiEndpoint
    );
    styles[styleIndex] = {
      ...styles[styleIndex],
      colors,
    };
  }

  return {
    ...currentData,
    layerName,
    styles,
    summaryColumn,
    titleColumn,
    propertyMap,
    styleIndex,
  };
};
