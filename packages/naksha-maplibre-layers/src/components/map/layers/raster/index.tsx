import React, { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";
import useLayers from "../../../../hooks/use-layers";
import { GeoserverLayer } from "../../../../interfaces";
import { normalizeBBox } from "../../../../utils/naksha";

export default function RasterLayer({
  data,
  beforeId,
}: {
  data: GeoserverLayer;
  beforeId?;
}) {
  const { mp } = useLayers();
  const workspace = mp?.geoserver?.workspace || "biodiv";
  const tileSize = data.tileSize || data.source?.tileSize || 256;
  const minzoom = data.minzoom ?? data.source?.minzoom;
  const maxzoom = data.maxzoom ?? data.source?.maxzoom;

  const sourceBounds = useMemo(() => {
    if (
      Array.isArray(data.source?.bounds) &&
      data.source.bounds.length === 4 &&
      data.source.bounds.every(
        (val) => typeof val === "number" && Number.isFinite(val)
      )
    ) {
      const [w, s, e, n] = data.source.bounds;
      if (w >= -180 && e <= 180 && w <= e && s >= -90 && n <= 90 && s <= n) {
        return [w, s, e, n] as [number, number, number, number];
      }
    }
    const normalized = normalizeBBox(data.bbox);
    if (normalized) {
      const [[w, s], [e, n]] = normalized;
      return [w, s, e, n] as [number, number, number, number];
    }
    return undefined;
  }, [data.bbox, data.source?.bounds]);

  const defaultTileUrl = mp?.geoserver?.endpoint
    ? `${mp.geoserver.endpoint}/wms?bbox={bbox-epsg-3857}&format=image/png&service=WMS&version=1.1.1&request=GetMap&srs=EPSG:3857&width=${tileSize}&height=${tileSize}&transparent=true&layers=${workspace}:${data.id}`
    : undefined;

  const tiles =
    data.source?.tiles?.length && !data.source.tiles[0]?.includes("@pbf")
      ? data.source.tiles
      : defaultTileUrl
      ? [defaultTileUrl]
      : undefined;

  if (!tiles) return null;

  return (
    <Source
      id={data.id}
      type="raster"
      tiles={tiles}
      tileSize={tileSize}
      {...(minzoom !== undefined ? { minzoom } : {})}
      {...(maxzoom !== undefined ? { maxzoom } : {})}
      {...(sourceBounds ? { bounds: sourceBounds } : {})}
    >
      <Layer
        id={data.id}
        beforeId={beforeId}
        type="raster"
        layout={{ visibility: "visible" }}
        paint={{}}
        {...(minzoom !== undefined ? { minzoom } : {})}
        {...(maxzoom !== undefined ? { maxzoom } : {})}
      />
    </Source>
  );
}
