import buffer from '@turf/buffer';
import { lineString } from '@turf/helpers';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Firm, LngLat, Route } from '../types';
import { PRIORITY_COLOR } from './dom';

maplibregl.setWorkerUrl(workerUrl);

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const POLAND: [LngLat, LngLat] = [[14.1, 49.0], [24.2, 54.9]];
const empty = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });

export interface MapView {
  map: maplibregl.Map;
  ready: Promise<void>;
  showRoute(route: Route | null, corridor: LngLat[] | null, maxKm: number): void;
  showFirms(all: Firm[], nearIds: Set<string>, selectedIds: string[], activeId: string | null): void;
  showEnds(origin: LngLat | null, dest: LngLat | null): void;
  fitRoute(route: Route, bottomPad: number): void;
  flyTo(p: LngLat, bottomPad?: number): void;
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

  const ready = new Promise<void>((resolve) => {
    map.on('load', () => {
      // polskie nazwy na mapie (gdy dostępne), zamiast angielskich
      for (const layer of map.getStyle().layers ?? []) {
        if (layer.type === 'symbol' && map.getLayoutProperty(layer.id, 'text-field')) {
          map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:pl'], ['get', 'name'], ['get', 'name_int']]);
        }
      }
      map.addSource('corridor', { type: 'geojson', data: empty() });
      map.addSource('route', { type: 'geojson', data: empty() });
      map.addSource('firms', { type: 'geojson', data: empty() });
      map.addSource('ends', { type: 'geojson', data: empty() });
      map.addLayer({ id: 'corridor', type: 'fill', source: 'corridor', paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.08 } });
      map.addLayer({ id: 'corridor-edge', type: 'line', source: 'corridor', paint: { 'line-color': '#1a73e8', 'line-opacity': 0.25, 'line-width': 1, 'line-dasharray': [2, 2] } });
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
            5, ['case', ['get', 'active'], 10, ['get', 'selected'], 8, 5.5],
            10, ['case', ['get', 'active'], 13, ['get', 'selected'], 11, 8]],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': ['case', ['get', 'selected'], '#111', '#fff'],
          'circle-stroke-width': ['case', ['get', 'selected'], 3, 2],
        },
      });
      map.addLayer({
        id: 'firms-order', type: 'symbol', source: 'firms', filter: ['>', ['get', 'order'], 0],
        layout: { 'text-field': ['to-string', ['get', 'order']], 'text-size': 11, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true },
        paint: { 'text-color': '#fff' },
      });
      map.addLayer({
        id: 'ends', type: 'circle', source: 'ends',
        paint: { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 },
      });
      for (const layer of ['firms-near', 'firms-far']) {
        map.on('click', layer, (e: MapLayerMouseEvent) => { const id = e.features?.[0]?.properties?.id; if (id) onFirmClick(id); });
        map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
      }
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
    showFirms(all, nearIds, selectedIds, activeId) {
      src('firms')?.setData({
        type: 'FeatureCollection',
        features: all.map((f) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: f.lngLat },
          properties: {
            id: f.id,
            near: nearIds.has(f.id),
            color: PRIORITY_COLOR[f.priority] ?? PRIORITY_COLOR[''],
            selected: selectedIds.includes(f.id),
            order: selectedIds.indexOf(f.id) + 1,
            active: f.id === activeId,
          },
        })),
      });
    },
    showEnds(origin, dest) {
      const feats: GeoJSON.Feature[] = [];
      if (origin) feats.push({ type: 'Feature', properties: { color: '#111' }, geometry: { type: 'Point', coordinates: origin } });
      if (dest) feats.push({ type: 'Feature', properties: { color: '#d93025' }, geometry: { type: 'Point', coordinates: dest } });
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
  };
}
