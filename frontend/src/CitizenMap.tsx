import { useEffect, useState } from 'react';
import { Crosshair, Layers, MapPin } from 'lucide-react';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents, ZoomControl } from 'react-leaflet';

const karachi: L.LatLngTuple = [24.887, 67.064];
const pin = L.divIcon({
  className: 'incident-pin', html: '<span></span>', iconSize: [40, 54], iconAnchor: [20, 54],
});

type Props = {
  latitude: string;
  longitude: string;
  locked: boolean;
  onPick: (latitude: number, longitude: number) => void;
};

function disableMapClick(node: HTMLElement | null) {
  if (node) L.DomEvent.disableClickPropagation(node);
}

function Controls({ latitude, longitude, locked, onPick }: Props) {
  const map = useMap();
  const [color, setColor] = useState(false);
  const lat = Number(latitude);
  const lng = Number(longitude);
  const placed = Boolean(latitude && longitude && Math.abs(lat) <= 90 && Math.abs(lng) <= 180);
  useMapEvents({
    click(event) {
      if (!locked) onPick(event.latlng.lat, event.latlng.wrap().lng);
    },
  });
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  useEffect(() => {
    if (placed) map.panTo([lat, lng], { animate: false });
  }, [map, placed, lat, lng]);
  useEffect(() => {
    map.getContainer().classList.toggle('street-color', color);
  }, [map, color]);

  return <>
    {placed && <Marker icon={pin} position={[lat, lng]} draggable={!locked} title="Incident location"
      eventHandlers={{ dragend(event) {
        const point = event.target.getLatLng().wrap();
        onPick(point.lat, point.lng);
      } }} />}
    <div className="map-actions" ref={disableMapClick}>
      <button aria-label="Toggle map color" aria-pressed={color} onClick={() => setColor(!color)}><Layers size={20}/></button>
      <button aria-label="Recenter map" onClick={() => map.setView(placed ? [lat, lng] : karachi, 13)}><Crosshair size={20}/></button>
    </div>
    {!placed && !locked && <button className="target-pin" ref={disableMapClick}
      onClick={() => { const point = map.getCenter().wrap(); onPick(point.lat, point.lng); }}>
      <b>Drop pin here</b><span className="incident-pin"><span/></span>
    </button>}
  </>;
}

export function CitizenMap(props: Props) {
  const [failed, setFailed] = useState(false);
  return <div className="street">
    <MapContainer center={karachi} zoom={13} minZoom={4} zoomControl={false} className="street-map">
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        eventHandlers={{ tileerror: () => setFailed(true), tileload: () => setFailed(false) }}/>
      <ZoomControl position="bottomright"/>
      <Controls {...props}/>
    </MapContainer>
    <div className="city"><MapPin size={16}/>{failed ? 'Map tiles unavailable' : 'Karachi, Pakistan'}</div>
  </div>;
}
