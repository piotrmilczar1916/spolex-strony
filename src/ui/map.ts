import buffer from '@turf/buffer';
import { lineString } from '@turf/helpers';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { LngLat, Route } from '../types';

maplibregl.setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const SATELLITE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const POLAND: [LngLat, LngLat] = [[14.1, 49.0], [24.2, 54.9]];
const empty = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });

/** Jedna pinezka = jedna lokalizacja firmy (siedziba albo zakład). */
export interface FirmPin {
  id: string;
  lngLat: LngLat;
  color: string;
  near: boolean;
  plant: boolean;
  selected: boolean;
  active: boolean;
  /** Numer „po drodze” (0 = bez numeru). */
  order: number;
}

export interface MapView {
  map: maplibregl.Map;
  ready: Promise<void>;
  showRoute(route: Route | null, corridor: LngLat[] | null, maxKm: number): void;
  showFirms(pins: FirmPin[]): void;
  showEnds(origin: LngLat | null, dest: LngLat | null, destFirmId?: string): void;
  fitRoute(route: Route, bottomPad: number): void;
  flyTo(p: LngLat, bottomPad?: number): void;
  setSatellite(on: boolean): void;
  /** Tryb wskazywania miejsca: następne stuknięcie w mapę zwraca współrzędne. */
  pickPoint(cb: ((p: LngLat) => void) | null): void;
}

export function createMap(el: HTMLElement, onFirmClick: (id: string) => void): MapView {
  const map = new maplibregl.Map({
    container: el,
    style: STYLE,
    bounds: POLAND,
    fitBoundsOptions: { padding: 20 },
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
  });
  map.touchZoomRotate.disableRotation();
  let picker: ((p: LngLat) => void) | null = null;

  const ready = new Promise<void>((resolve) => {
    map.on('load', () => {
      // polskie nazwy na mapie (gdy dostępne), zamiast angielskich
      for (const layer of map.getStyle().layers ?? []) {
        if (layer.type === 'symbol' && map.getLayoutProperty(layer.id, 'text-field')) {
          map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:pl'], ['get', 'name'], ['get', 'name_int']]);
        }
      }
      map.addSource('sat', { type: 'raster', tiles: [SATELLITE], tileSize: 256, maxzoom: 19, attribution: 'Zdjęcia: Esri, Maxar, Earthstar Geographics' });
      map.addSource('corridor', { type: 'geojson', data: empty() });
      map.addSource('route', { type: 'geojson', data: empty() });
      map.addSource('firms', { type: 'geojson', data: empty() });
      map.addSource('ends', { type: 'geojson', data: empty() });
      // satelita pod napisami, żeby nazwy miejscowości i dróg zostały widoczne
      const firstSymbol = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id;
      map.addLayer({ id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } }, firstSymbol);
      map.addLayer({ id: 'corridor', type: 'fill', source: 'corridor', paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.08 } });
      map.addLayer({ id: 'corridor-edge', type: 'line', source: 'corridor', paint: { 'line-color': '#1a73e8', 'line-opacity': 0.3, 'line-width': 1, 'line-dasharray': [2, 2] } });
      map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8 } });
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1a73e8', 'line-width': 5 } });
      map.addLayer({
        id: 'firms-far', type: 'circle', source: 'firms', filter: ['==', ['get', 'near'], false],
        paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 2.5, 10, 4.5], 'circle-color': '#aab2bb', 'circle-opacity': 0.55, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 },
      });
      map.addLayer({
        id: 'firms-near', type: 'circle', source: 'firms', filter: ['==', ['get', 'near'], true],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'],
            5, ['case', ['get', 'active'], 12, ['>', ['get', 'order'], 0], 9, 5.5],
            10, ['case', ['get', 'active'], 15, ['>', ['get', 'order'], 0], 12, 8]],
          'circle-color': ['case', ['get', 'plant'], '#ffffff', ['get', 'color']],
          'circle-stroke-color': ['case', ['get', 'selected'], '#111418', ['get', 'plant'], ['get', 'color'], '#ffffff'],
          'circle-stroke-width': ['case', ['get', 'selected'], 3.5, ['get', 'plant'], 3, 2],
        },
      });
      map.addLayer({
        id: 'firms-order', type: 'symbol', source: 'firms', filter: ['all', ['==', ['get', 'near'], true], ['>', ['get', 'order'], 0]],
        layout: { 'text-field': ['to-string', ['get', 'order']], 'text-size': 11, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': ['case', ['get', 'plant'], ['get', 'color'], '#ffffff'] },
      });
      map.addLayer({
        id: 'ends', type: 'circle', source: 'ends',
        paint: { 'circle-radius': 8, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 },
      });
      for (const layer of ['ends', 'firms-near', 'firms-far']) {
        map.on('click', layer, (e: MapLayerMouseEvent) => {
          if (picker) return;
          const id = e.features?.[0]?.properties?.id;
          if (id) onFirmClick(id);
        });
        map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
      }
      map.on('click', (e) => {
        if (!picker) return;
        const cb = picker;
        picker = null;
        map.getCanvas().style.cursor = '';
        cb([e.lngLat.lng, e.lngLat.lat]);
      });
      resolve();
    });
  });

  const src = (id: string) => map.getSource(id) as GeoJSONSource | undefined;

  return {
    map,
    ready,
    showRoute(route, corridor, maxKm) {
      src('route')?.setData(route ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.coords } } : empty());
      const poly = corridor && corridor.length > 1 ? buffer(lineString(corridor), maxKm, { units: 'kilometers', steps: 6 }) : null;
      src('corridor')?.setData(poly ?? empty());
    },
    showFirms(pins) {
      src('firms')?.setData({
        type: 'FeatureCollection',
        features: pins
          .slice()
          .sort((a, b) => Number(a.near) - Number(b.near) || Number(a.active) - Number(b.active))
          .map((p) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: p.lngLat },
            properties: { id: p.id, near: p.near, color: p.color, plant: p.plant, selected: p.selected, active: p.active, order: p.order },
          })),
      });
    },
    showEnds(origin, dest, destFirmId) {
      const feats: GeoJSON.Feature[] = [];
      if (origin) feats.push({ type: 'Feature', properties: { color: '#111418' }, geometry: { type: 'Point', coordinates: origin } });
      if (dest) feats.push({ type: 'Feature', properties: { color: '#d93025', id: destFirmId ?? null }, geometry: { type: 'Point', coordinates: dest } });
      src('ends')?.setData({ type: 'FeatureCollection', features: feats });
    },
    fitRoute(route, bottomPad) {
      const b = new maplibregl.LngLatBounds();
      route.coords.forEach((c) => b.extend(c));
      map.fitBounds(b, { padding: { top: 170, bottom: bottomPad + 30, left: 30, right: 30 }, duration: 700 });
    },
    flyTo(p, bottomPad = 0) {
      map.easeTo({ center: p, zoom: Math.max(map.getZoom(), 9), duration: 500, padding: { top: 170, bottom: bottomPad, left: 0, right: 0 } });
    },
    setSatellite(on) {
      ready.then(() => map.setLayoutProperty('sat', 'visibility', on ? 'visible' : 'none'));
    },
    pickPoint(cb) {
      picker = cb;
      map.getCanvas().style.cursor = cb ? 'crosshair' : '';
    },
  };
}
