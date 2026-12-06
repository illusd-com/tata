"use client";

import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";

export const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

type Segment = { lat: number; lng: number }[];

export function TrackMap({
  segments = [],
  pin,
  onPick,
}: {
  segments?: Segment[];
  pin?: { lat: number; lng: number } | null;
  onPick?: (point: { lat: number; lng: number }) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    let dead = false;
    let map: import("maplibre-gl").Map | null = null;
    (async () => {
      const maplibregl = await import("maplibre-gl");
      if (dead || !ref.current) return;
      const center = pin ? [pin.lng, pin.lat] : segments[0]?.[0] ? [segments[0][0].lng, segments[0][0].lat] : [121.0, 23.7];
      map = new maplibregl.Map({
        container: ref.current,
        style: MAP_STYLE,
        center: center as [number, number],
        zoom: pin || segments.length ? 12 : 6.4,
        attributionControl: { compact: true },
      });
      map.on("load", () => {
        if (!map) return;
        map.addSource("track", { type: "geojson", data: empty() });
        map.addLayer({
          id: "track-line",
          type: "line",
          source: "track",
          paint: { "line-color": "#E6D5BB", "line-width": 4, "line-opacity": 0.95 },
          layout: { "line-cap": "round", "line-join": "round" },
        });
        map.addSource("pin", { type: "geojson", data: empty() });
        map.addLayer({
          id: "pin",
          type: "circle",
          source: "pin",
          paint: { "circle-radius": 7, "circle-color": "#A5BDC9", "circle-stroke-width": 2, "circle-stroke-color": "#FAF6EB" },
        });
        draw(map, segments, pin);
      });
      map.on("click", (event) => {
        pickRef.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng });
      });
      mapRef.current = map;
    })();
    return () => {
      dead = true;
      map?.remove();
      mapRef.current = null;
    };
    // Create the map once. Updates go through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    draw(map, segments, pin);
  }, [segments, pin]);

  return (
    <div>
      <div className="map-wrap glass">
        <div ref={ref} className="map" />
      </div>
      <p className="tiny" style={{ marginTop: 6 }}>
        地圖 © OpenStreetMap 貢獻者 · OpenFreeMap
      </p>
    </div>
  );
}

function empty() {
  return { type: "FeatureCollection" as const, features: [] };
}

function draw(map: import("maplibre-gl").Map, segments: Segment[], pin?: { lat: number; lng: number } | null) {
  const track = map.getSource("track") as import("maplibre-gl").GeoJSONSource | undefined;
  const pins = map.getSource("pin") as import("maplibre-gl").GeoJSONSource | undefined;
  track?.setData({
    type: "Feature",
    properties: {},
    geometry: {
      type: "MultiLineString",
      coordinates: segments.filter((segment) => segment.length > 1).map((segment) => segment.map((p) => [p.lng, p.lat])),
    },
  });
  pins?.setData(
    pin
      ? { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [pin.lng, pin.lat] } }
      : empty(),
  );
  const coords = segments.flat().map((p) => [p.lng, p.lat] as [number, number]);
  if (pin) coords.push([pin.lng, pin.lat]);
  if (coords.length === 1) map.easeTo({ center: coords[0], zoom: 13 });
  if (coords.length > 1) {
    const lngs = coords.map((c) => c[0]);
    const lats = coords.map((c) => c[1]);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 36, maxZoom: 15, duration: 600 },
    );
  }
}
