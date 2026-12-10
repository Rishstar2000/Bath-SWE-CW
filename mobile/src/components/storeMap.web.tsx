import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { colors } from '@/theme';

export type MapStore = { id: string; name: string; chainName: string | null; lat: number; lng: number };

type Props = {
  center: { lat: number; lng: number };
  stores: MapStore[];
  selectedId: string | null;
  route: [number, number][] | null;
  onSelect: (id: string) => void;
  height: number;
};

function pin(label: string, on: boolean) {
  return L.divIcon({
    className: '',
    html: `<div style="transform:translate(-50%,-100%);display:inline-block;white-space:nowrap;font:700 12px DMSans_700Bold,sans-serif;padding:3px 7px;border-radius:4px;background:${on ? colors.beet : '#fff'};color:${on ? '#fff' : colors.ink};border:1.5px solid ${on ? colors.beet : colors.ink};box-shadow:0 1px 0 rgba(0,0,0,.08)">${label.replace(/[<>&"]/g, '')}</div>`,
    iconSize: [0, 0],
  });
}

export default function StoreMap({ center, stores, selectedId, route, onSelect, height }: Props) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([center.lat, center.lng], 14);
    // Standard OpenStreetMap tiles, greyed in CSS (global.css) so the pins carry the colour.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'scran-tiles',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => {
      map.current?.remove();
      map.current = null;
    };
    // The map is built once. Later centre changes pan it in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    map.current?.setView([center.lat, center.lng], map.current.getZoom());
  }, [center.lat, center.lng]);

  useEffect(() => {
    const g = layer.current;
    if (!g || !map.current) return;
    g.clearLayers();
    L.circleMarker([center.lat, center.lng], { radius: 7, color: '#fff', weight: 3, fillColor: colors.focus, fillOpacity: 1 }).addTo(g).bindTooltip('You');
    if (route) L.polyline(route, { color: colors.beet, weight: 5, opacity: 0.9 }).addTo(g);
    for (const s of stores) {
      L.marker([s.lat, s.lng], { icon: pin(s.chainName ?? s.name, s.id === selectedId), keyboard: true, title: s.name, zIndexOffset: s.id === selectedId ? 1000 : 0 })
        .on('click', () => onSelect(s.id))
        .addTo(g);
    }
    if (route && route.length > 1) map.current.fitBounds(L.latLngBounds(route), { padding: [40, 40] });
  }, [stores, selectedId, route, center.lat, center.lng, onSelect]);

  // Frame the user and the nearest shops whenever the shop list changes.
  useEffect(() => {
    if (!map.current || !stores.length) return;
    const pts: [number, number][] = [[center.lat, center.lng], ...stores.slice(0, 6).map((s) => [s.lat, s.lng] as [number, number])];
    map.current.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 16 });
  }, [stores, center.lat, center.lng]);

  return <div ref={el} style={{ height, width: '100%', borderRadius: 16, overflow: 'hidden', border: `1px solid ${colors.line}`, zIndex: 0 }} />;
}
