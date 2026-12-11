import "maplibre-gl/dist/maplibre-gl.css";

import { NakshaMaplibreLayers } from "@biodiv-platform/naksha-maplibre-layers";

import axios from "axios";
import React, { useEffect, useState } from "react";
import { tw } from "twind";

const Popup = (props) => {
  return (
    <div className={tw`max-w-[250px] overflow-auto`}>
      <button onClick={() => alert("Clicked")}>Clicked</button>
      <pre>{JSON.stringify(props, null, 2)}</pre>
    </div>
  );
};

const HoverPopup = ({ feature }) => (
  <div key={feature?.properties?.count}>
    {feature?.properties?.count} Observations
  </div>
);

const mapCenter = {
  latitude: 20.7,
  longitude: 79.05,
  bearing: 0,
  pitch: 0,
  zoom: 3.5,
};

const fetchGridData = async (geoProps) => {
  const params = {
    ...geoProps,
    view: "map",
    geoField: "location",
    userGroupList: 14,

    // taxon: 5275,
  };

  const response = await axios.post(
    `http://localhost:8010/proxy/observation-api/api/v1/observation/list/extended_observation/_doc`,
    {},
    { params }
  );
  console.info(
    "Geohash Aggregation Response:",
    response.data.geohashAggregation
  );
  return response.data.geohashAggregation;
};

const handleOnGeoserverLayerClick = (feat) => {
  console.debug("gs_clicked!", feat);
};

const mapStyles = [
  {
    text: "OSM",
    key: "0",
    style:
      "https://unpkg.com/maplibre-gl-styles@0.0.1/styles/osm-mapnik/v8/india.json",
  },
  {
    text: "Satellite",
    key: "1",
    style:
      "https://raw.githubusercontent.com/go2garret/maps/main/src/assets/json/arcgis_hybrid.json",
    maxZoom: 15.9,
  },
];

const onObservationGridHover = ({ feature }) => (
  <div>{feature?.properties?.count} Observations</div>
);

const CCA_API_ENDPOINT = "http://localhost:8010/proxy/cca-api/api";

const toGeoJSON = (points: Array<{ id: string | number; lat: number; lng: number }>) => ({
  type: "FeatureCollection",
  features: points.map((point) => ({
    type: "Feature",
    properties: { id: point.id },
    geometry: {
      type: "Point",
      coordinates: [point.lng, point.lat],
    },
  })),
});

const fetchMarkerInfo = async (markerId: string | number) => {
  const { data } = await axios.get(
    `${CCA_API_ENDPOINT}/v1/data/summary/${markerId}`
  );
  return data;
};

export default function NakshaMaplibreListPage() {
  const [clusterMarkers, setClusterMarkers] = useState<any>();

  useEffect(() => {
    axios
      .get(`${CCA_API_ENDPOINT}/v1/data/search/map`, {
        params: { language: "en", offset: 0, limit: 10 },
      })
      .then(({ data }) => {
        if (Array.isArray(data) && data.length > 0) {
          setClusterMarkers(toGeoJSON(data));
        }
      })
      .catch((err) => {
        console.error("Failed to fetch CCA map points:", err);
      });
  }, []);

  return (
    <div className={tw`h-[100vh] w-[100vw]`}>
      <NakshaMaplibreLayers
        defaultViewState={mapCenter}
        loadToC={true}
        showToC={true}
        managePublishing={true}
        clusterMarkers={clusterMarkers}
        hoverFunction={fetchMarkerInfo}
        nakshaApiEndpoint="http://localhost:8010/proxy/nakshaIntegrator-api/api"
        // nakshaEndpointToken={process.env.NEXT_PUBLIC_NAKSHA_TOKEN}
        geoserver={{
          endpoint: "http://localhost:8010/proxy/geoserver",
          store: "ibp",
          workspace: "biodiv",
        }}
        mapStyles={mapStyles}
        onLayerDownload={console.log}
        canLayerShare={true}
        // selectedLayers={["global-observations"]}
        // markers={[
        //   {
        //     latitude: 16.7289,
        //     longitude: 78.0122,
        //     colorHex: "07BEF1",
        //   },
        // ]}
        layers={[
          {
            id: "global-observations",
            title: "Observations",
            description: "All observations from this portal",
            attribution: "Portal and Contributors",
            tags: ["Global", "Observations"],
            source: { type: "grid", fetcher: fetchGridData },
            onHover: onObservationGridHover,
            data: {
              index: "extended_observation",
              type: "extended_records",
              geoField: "location",
              summaryColumn: ["count"],
              propertyMap: { count: "Count" },
            },
            zoomToFit: true,
          },
        ]}
      />
    </div>
  );
}
