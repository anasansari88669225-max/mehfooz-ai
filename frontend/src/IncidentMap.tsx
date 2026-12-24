import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet.heat';
import { MapContainer, Marker, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import { Crosshair, Layers2, MapPin, Satellite } from 'lucide-react';
import type { Incident, Severity } from './api';
import { severities, severityOrder } from './presentation';

const center: L.LatLngTuple = [24.8944, 67.0563];
const weights: Record<Severity, number> = { critical: 1, high: 0.82, medium: 0.54, low: 0.25 };
const icons = Object.fromEntries(severityOrder.map((severity) => [
  severity,
  L.divIcon({
    html: `<span class="map-pin-dot map-pin-${severity}"></span>`,
    className: 'map-pin',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  }),
])) as Record<Severity, L.DivIcon>;

type MappedIncident = Incident & { latitude: number; longitude: number };

function MapViewport({ pins, fitRequest }: { pins: MappedIncident[]; fitRequest: number }) {
  const map = useMap();
  const lastFit = useRef(0);
  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (lastFit.current === fitRequest) return;
    lastFit.current = fitRequest;
    if (!pins.length) {
      map.setView(center, 11);
      return;
    }
    map.fitBounds(pins.map(({ latitude, longitude }) => [latitude, longitude]), { padding: [46, 46], maxZoom: 14 });
  }, [fitRequest, map, pins]);
  return null;
}

function HeatLayer({ pins }: { pins: MappedIncident[] }) {
  const map = useMap();
  useEffect(() => {
    const values: [number, number, number][] = pins
      .filter((incident) => incident.status !== 'resolved')
      .map((incident) => [incident.latitude, incident.longitude, weights[incident.analysis.severity]]);
    const layer = L.heatLayer(values, {
      radius: 29, blur: 23, minOpacity: 0.5, maxZoom: 13,
      gradient: { 0.15: '#1ee5b8', 0.45: '#f4d16d', 0.7: '#fd9758', 1: '#ff5c76' },
    }).addTo(map);
    return () => { map.removeLayer(layer); };
  }, [map, pins]);
  return null;
}

export function IncidentMap({ incidents, onSelect }: { incidents: Incident[]; onSelect: (id: string) => void }) {
  const [heat, setHeat] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const pins = useMemo(() => incidents.filter((incident): incident is MappedIncident =>
    incident.latitude !== null && incident.longitude !== null), [incidents]);

  return (
    <section className="panel map-panel" aria-labelledby="map-title">
      <header className="panel-heading">
        <div className="panel-title"><span className="panel-symbol"><MapPin size={17} /></span><h2 id="map-title">Karachi incident map</h2></div>
        <div className="map-controls">
          <button className={`button button-small ${heat ? 'button-selected' : 'button-secondary'}`} type="button"
            aria-pressed={heat} onClick={() => setHeat(!heat)}><Layers2 size={15} /> Risk heatmap</button>
          <button className="icon-button small" type="button" aria-label="Fit map to reported locations" title="Fit map to reported locations"
            onClick={() => setFitRequest((last) => last + 1)}><Crosshair size={17} /></button>
        </div>
      </header>
      <div className="map-frame">
        <MapContainer center={center} zoom={11} minZoom={7} zoomControl={false} scrollWheelZoom={false} className="map" aria-label="Interactive map of reported incidents in Karachi">
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            className="map-tiles" eventHandlers={{ tileerror: () => setTileError(true) }} />
          <ZoomControl position="bottomright" />
          <MapViewport pins={pins} fitRequest={fitRequest} />
          {heat && <HeatLayer pins={pins} />}
          {pins.map((incident) => (
            <Marker key={incident.tracking_id} position={[incident.latitude, incident.longitude]} icon={icons[incident.analysis.severity]}
              title={incident.title} alt={`${incident.title}. Open incident review`}
              eventHandlers={{ click: () => onSelect(incident.tracking_id) }} />
          ))}
        </MapContainer>
        {tileError && <div className="map-offline" role="status"><Satellite size={13} /> Basemap unavailable · incident pins remain visible</div>}
        {pins.length === 0 && <div className="map-offline"><MapPin size={13} /> No reports with coordinates in this view</div>}
      </div>
      <div className="map-footer">
        <div className="severity-legend">{severityOrder.map((severity) => (
          <span key={severity}><i style={{ backgroundColor: severities[severity].color }} />{severities[severity].label}</span>
        ))}</div>
        <span className="readout">{pins.length} MAPPED</span>
      </div>
    </section>
  );
}
