import { defaultViewState } from "@biodiv-platform/naksha-commons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import MapGL, {
  FullscreenControl,
  MapRef,
  NavigationControl,
  Popup,
  ScaleControl,
} from "react-map-gl/maplibre";
import { config } from "maplibre-gl";
import { tw } from "twind";

import useLayers from "../../hooks/use-layers";
import { HoveredMarker } from "../../interfaces";
import { CLUSTER_LAYERS } from "../../static/constants";
import { getFeatureBBox } from "../../utils/grid";
import InfoBar from "../infobar";
import Sidebar from "../sidebar";
import { initMaplibreWorker } from "../../utils/setup-maplibre";
import Cluster from "./cluster";
import { MapLayer } from "./layers";
import MarkersList from "./markers-list";
import HoverPopup from "./popup";
import ResetViewControl from "./reset-view-control";

const NavControl: any = NavigationControl;

/** How long the attribution stays open before folding behind its (i) button */
const ATTRIBUTION_VISIBLE_MS = 5000;
const Pop: any = Popup;

export default function Map() {
  const mapRef = useRef<MapRef | null>(null);
  const {
    mp,
    layer,
    hover,
    query,
    markerDetails,
    setMarkerDetails,
    showLayerHoverPopup,
  } = useLayers();

  const hasClusterMarkers = Boolean(mp.clusterMarkers?.features);
  const [hoveredMarker, setHoveredMarker] = useState<HoveredMarker | null>(
    null
  );
  const [hoveredMarkerData, setHoveredMarkerData] = useState<
    Record<string, any>
  >({});
  const hoveredMarkerDataRef = useRef<Record<string, any>>({});
  useEffect(() => {
    hoveredMarkerDataRef.current = hoveredMarkerData;
  }, [hoveredMarkerData]);

  const interactiveLayerIds = useMemo(
    () =>
      hasClusterMarkers
        ? [CLUSTER_LAYERS.CLUSTERS, CLUSTER_LAYERS.UNCLUSTERED_POINTS]
        : undefined,
    [hasClusterMarkers]
  );

  const [workerUrl, setWorkerUrl] = useState<string | undefined>(
    mp.workerUrl ||
      (typeof window !== "undefined"
        ? config.WORKER_URL || "/maplibre-gl-worker.mjs"
        : undefined)
  );

  useEffect(() => {
    initMaplibreWorker(mp.workerUrl).then(setWorkerUrl);
  }, [mp.workerUrl]);

  const viewState = useMemo(
    () => mp.defaultViewState || defaultViewState,
    [mp.defaultViewState]
  );

  // popup pinned by clicking a feature of a layer that has `onClick`
  const [clickPopup, setClickPopup] = useState<any>();

  useEffect(() => setClickPopup(undefined), [layer.selectedIds.join(",")]);

  const onMapClick = React.useCallback(
    async (e) => {
      const { features, lngLat } = e;

      if (hasClusterMarkers && features && features.length) {
        const feature = features[0];
        if (feature.layer.id === CLUSTER_LAYERS.CLUSTERS) {
          const clusterId = feature.properties.cluster_id;
          const mapSource = mapRef.current?.getSource("points") as any;

          if (mapSource?.getClusterExpansionZoom) {
            try {
              const zoom = await mapSource.getClusterExpansionZoom(clusterId);
              mapRef.current?.easeTo({
                center: lngLat,
                zoom,
                duration: 500,
              });
            } catch (err) {}
          }
          query.setClickedLngLat(undefined);
          layer.setSelectedFeatures([]);
          setMarkerDetails({ values: [], titlesValues: [] });
          return;
        }

        if (feature.layer.id === CLUSTER_LAYERS.UNCLUSTERED_POINTS) {
          query.setClickedLngLat(undefined);
          layer.setSelectedFeatures([]);
          try {
            const data = await mp.hoverFunction?.(feature.properties.id);
            setMarkerDetails(
              data
                ? { id: feature.properties.id, ...data }
                : { values: [], titlesValues: [] }
            );
          } catch (error) {
            console.error("Error fetching marker details:", error);
            setMarkerDetails({ values: [], titlesValues: [] });
          }
          return;
        }
      }

      const topLayer = layer.selectedLayers[0];

      if (!topLayer?.onClick) {
        query.setClickedLngLat(lngLat);
      } else {
        const feature = e.target.queryRenderedFeatures(e.point, {
          layers: [topLayer.id],
        })[0];
        setClickPopup(
          feature && {
            lngLat,
            content: topLayer.onClick({
              bbox: getFeatureBBox(feature),
              feature,
              layerId: topLayer.id,
            }),
          }
        );
      }

      if (hasClusterMarkers) {
        setMarkerDetails({ values: [], titlesValues: [] });
      }
    },
    [
      layer,
      query,
      hasClusterMarkers,
      mp.hoverFunction,
      setMarkerDetails,
    ]
  );

  const rafRef = React.useRef<number | null>(null);

  const handleOnMouseMove = React.useCallback(
    (event) => {
      if (hasClusterMarkers) {
        const { features } = event;
        const canvas = mapRef.current?.getCanvas() as
          | HTMLCanvasElement
          | undefined;
        if (features && features.length) {
          const feature = features[0];
          if (feature.layer.id === CLUSTER_LAYERS.UNCLUSTERED_POINTS) {
            if (canvas) canvas.style.cursor = "pointer";
            const featureId = feature.properties?.id;
            setHoveredMarker({
              lngLat: feature.geometry.coordinates as [number, number],
              properties: feature.properties,
            });
            if (
              featureId &&
              mp.hoverFunction &&
              !hoveredMarkerDataRef.current[featureId]
            ) {
              Promise.resolve(mp.hoverFunction(featureId))
                .then((data) => {
                  if (data) {
                    setHoveredMarkerData((prevData) => ({
                      ...prevData,
                      [featureId]: data,
                    }));
                  }
                })
                .catch((err) => {
                  console.error("Error fetching hovered marker data:", err);
                });
            }
          } else if (feature.layer.id === CLUSTER_LAYERS.CLUSTERS) {
            if (canvas) canvas.style.cursor = "pointer";
            setHoveredMarker(null);
          } else {
            if (canvas) canvas.style.cursor = "default";
            setHoveredMarker(null);
          }
        } else {
          if (canvas) canvas.style.cursor = "default";
          setHoveredMarker(null);
        }
      }

      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        hover.onHover(event);
      });
    },
    [hasClusterMarkers, hover, mp.hoverFunction]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // MapLibre opens its compact attribution once the map's credits are known (sometimes only after
  // a slow source has loaded) and folds it on the first drag. Also fold it ATTRIBUTION_VISIBLE_MS
  // after it has opened, unless the user has used the (i) button: the credit is seen first, then
  // tucked away, as the OSM attribution guidelines allow.
  const foldRef = React.useRef<{
    timer?: ReturnType<typeof setTimeout>;
    observer?: MutationObserver;
  }>({});

  const onMapLoad = React.useCallback(
    (e) => {
      if (!mp.collapseAttribution) return;

      const attribution = e.target
        .getContainer()
        .querySelector(".maplibregl-ctrl-attrib");
      if (!attribution) return;

      let userToggled = false;
      // capture runs before MapLibre's own click handler toggles the attribution
      attribution
        .querySelector(".maplibregl-ctrl-attrib-button")
        ?.addEventListener(
          "click",
          () => {
            userToggled = true;
          },
          { capture: true, once: true }
        );

      const isOpen = () =>
        attribution.classList.contains("maplibregl-compact-show");
      const foldLater = () => {
        foldRef.current.timer = setTimeout(() => {
          if (!userToggled)
            attribution.classList.remove("maplibregl-compact-show");
        }, ATTRIBUTION_VISIBLE_MS);
      };

      if (isOpen()) {
        foldLater();
        return;
      }
      // not open yet: wait for MapLibre to open it. The observer only reads, then stops.
      const observer = new MutationObserver(() => {
        if (!isOpen()) return;
        observer.disconnect();
        foldLater();
      });
      observer.observe(attribution, {
        attributes: true,
        attributeFilter: ["class"],
      });
      foldRef.current.observer = observer;
    },
    [mp.collapseAttribution]
  );

  useEffect(
    () => () => {
      const { timer } = foldRef.current;
      if (timer) clearTimeout(timer);
      foldRef.current.observer?.disconnect();
    },
    []
  );

  return (
    <div className={tw`h-full w-full relative bg-gray-100`}>
      {mp.loadToC && <Sidebar />}
      {(markerDetails?.id ||
        markerDetails?.values?.length > 0 ||
        layer?.selectedFeatures?.length > 0) && <InfoBar />}
      <MapGL
        id="mapl"
        ref={mapRef}
        workerUrl={workerUrl}
        cursor="default"
        initialViewState={viewState}
        style={{ width: "100%", height: "100%" }}
        mapStyle={layer.mapStyle}
        minZoom={mp.minZoom}
        maxZoom={layer.maxZoom}
        onClick={onMapClick}
        onMouseMove={handleOnMouseMove}
        interactiveLayerIds={interactiveLayerIds}
        attributionControl={
          mp.collapseAttribution ? { compact: true } : undefined
        }
        onLoad={onMapLoad}
      >
        {/* bottom controls stack upwards, so the first added sits lowest */}
        {mp.showScaleControl && <ScaleControl position="bottom-right" />}
        {mp.showResetControl && (
          <ResetViewControl viewState={viewState} position="bottom-right" />
        )}
        <NavControl
          position="bottom-right"
          showZoom={true}
          showCompass={true}
        />

        {mp.showFullscreenControl && (
          <FullscreenControl position="bottom-right" />
        )}
        <MarkersList />
        {hasClusterMarkers && (
          <Cluster
            mapRef={mapRef}
            hoveredMarker={hoveredMarker}
            hoveredMarkerData={hoveredMarkerData}
          />
        )}
        {layer.selectedLayers.map((_l, index) => {
          const beforeId = index > 0 ? layer.selectedIds[index - 1] : undefined;

          return <MapLayer key={_l.id} layer={_l} beforeId={beforeId} />;
        })}

        {clickPopup ? (
          <Pop
            latitude={clickPopup.lngLat.lat}
            longitude={clickPopup.lngLat.lng}
            closeOnClick={false}
            onClose={() => setClickPopup(undefined)}
            maxWidth="320px"
          >
            {clickPopup.content}
          </Pop>
        ) : (
          showLayerHoverPopup && <HoverPopup key="popup" />
        )}
      </MapGL>
    </div>
  );
}
