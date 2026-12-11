import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Layer, Marker, Source, useMap } from "react-map-gl/maplibre";

import useLayers from "../../../hooks/use-layers";
import { CLUSTER_LAYERS } from "../../../static/constants";

const Marker1: any = Marker;

const DEFAULT_CLUSTER_MARKER_ICON =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="38" viewBox="0 0 28 38"><path d="M14 1C7.373 1 2 6.373 2 13c0 8.5 12 23 12 23s12-14.5 12-23c0-6.627-5.373-12-12-12z" fill="#FF0000" stroke="#991B1B" stroke-width="1.5"/><circle cx="14" cy="13" r="4.5" fill="#FFFFFF"/></svg>`
  );

const ClusterLayer = ({ mapRef }) => {
  const { current: map } = useMap();
  const { mp, markerDetails, layer } = useLayers();
  const [selectedMarkerCoordinates, setSelectedMarkerCoordinates] = useState<
    [number, number] | null
  >(null);

  const selectedLayerIds = useMemo(
    () => layer.selectedLayers.map((l) => l?.id).filter(Boolean),
    [layer.selectedLayers]
  );

  useEffect(() => {
    const mapInstance = mapRef?.current;
    if (!mapInstance) return;

    const moveClusterLayersToTop = () => {
      [
        CLUSTER_LAYERS.CLUSTERS,
        CLUSTER_LAYERS.CLUSTER_COUNT,
        CLUSTER_LAYERS.UNCLUSTERED_POINTS,
      ].forEach((id) => {
        if (mapInstance.getLayer(id)) {
          mapInstance.moveLayer(id);
        }
      });
    };

    moveClusterLayersToTop();
    mapInstance.on("styledata", moveClusterLayersToTop);

    return () => {
      mapInstance.off("styledata", moveClusterLayersToTop);
    };
  }, [mapRef, selectedLayerIds]);

  // Filter data to remove selected marker or cluster
  const geoJson = useMemo(() => {
    if (!markerDetails?.id || !mp?.clusterMarkers?.features) {
      return mp.clusterMarkers;
    }

    return {
      ...mp.clusterMarkers,
      features: mp.clusterMarkers.features.filter((f) => {
        const { id, cluster, cluster_id } = f.properties || {};
        return (
          id !== markerDetails.id &&
          (!cluster || cluster_id !== markerDetails.id)
        );
      }),
    };
  }, [mp.clusterMarkers, markerDetails?.id]);

  const ensureLocationImage = useCallback(() => {
    if (!map || map.hasImage("location")) return;

    const img = new Image(28, 38);
    img.onload = () => {
      if (map.hasImage("location")) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 28;
        canvas.height = 38;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, 28, 38);
          map.addImage("location", ctx.getImageData(0, 0, 28, 38));
        } else {
          map.addImage("location", img);
        }
        map.triggerRepaint?.();
      } catch (err) {
        console.error("Failed to register cluster marker icon:", err);
      }
    };
    img.src = DEFAULT_CLUSTER_MARKER_ICON;
  }, [map]);

  // Load the custom marker icon once and re-add if a style load/change clears sprites
  useEffect(() => {
    if (!map) return;

    ensureLocationImage();

    const handleStyleImageMissing = (e: { id: string }) => {
      if (e.id === "location") {
        ensureLocationImage();
      }
    };

    map.on("load", ensureLocationImage);
    map.on("styledata", ensureLocationImage);
    map.on("styleimagemissing", handleStyleImageMissing);
    return () => {
      map.off("load", ensureLocationImage);
      map.off("styledata", ensureLocationImage);
      map.off("styleimagemissing", handleStyleImageMissing);
    };
  }, [map, ensureLocationImage]);

  // Update selected marker coordinates
  useEffect(() => {
    if (!markerDetails?.id) {
      setSelectedMarkerCoordinates(null);
      return;
    }

    const feature = mp?.clusterMarkers?.features?.find(
      (f) => f.properties?.id === markerDetails?.id
    );
    if (feature?.geometry?.coordinates) {
      setSelectedMarkerCoordinates(
        feature.geometry.coordinates as [number, number]
      );
    }
  }, [markerDetails?.id, mp?.clusterMarkers?.features]);

  return (
    <>
      <Source
        id="points"
        type="geojson"
        data={geoJson}
        cluster={true}
        clusterMaxZoom={14}
        clusterRadius={50}
      >
        <Layer
          id={CLUSTER_LAYERS.CLUSTERS}
          type="circle"
          filter={["has", "point_count"]}
          paint={{
            "circle-color": [
              "step",
              ["get", "point_count"],
              "#008cff",
              50,
              "#ffbf00",
              100,
              "#ff0000",
            ],
            "circle-radius": [
              "step",
              ["get", "point_count"],
              20,
              100,
              30,
              750,
              40,
            ],
          }}
        />
        <Layer
          id={CLUSTER_LAYERS.CLUSTER_COUNT}
          type="symbol"
          filter={["has", "point_count"]}
          layout={{
            "text-field": "{point_count_abbreviated}",
            "text-size": 12,
          }}
        />
        <Layer
          id={CLUSTER_LAYERS.UNCLUSTERED_POINTS}
          type="symbol"
          filter={["!", ["has", "point_count"]]}
          layout={{
            "icon-image": "location",
            "icon-size": 0.85,
            "icon-anchor": "bottom",
            "icon-allow-overlap": true,
          }}
        />
      </Source>
      {selectedMarkerCoordinates && (
        <Marker1
          longitude={selectedMarkerCoordinates[0]}
          latitude={selectedMarkerCoordinates[1]}
          anchor="bottom"
          style={{ cursor: "pointer" }}
        >
          <div className="bounce-animation">
            <img src={DEFAULT_CLUSTER_MARKER_ICON} alt="Selected Marker" />
          </div>
        </Marker1>
      )}
    </>
  );
};

export default ClusterLayer;
