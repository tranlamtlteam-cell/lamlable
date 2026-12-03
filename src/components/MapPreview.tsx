import { MapContainer, TileLayer, Marker } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const defaultIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

interface MapPreviewProps {
  lat: number;
  lng: number;
  className?: string;
}

// Lightweight Leaflet/OSM preview – no API key required
export function MapPreview({ lat, lng, className = "" }: MapPreviewProps) {
  return (
    <div className={`rounded-lg overflow-hidden border ${className}`}>
      <MapContainer
        center={[lat, lng]}
        zoom={16}
        style={{ width: "100%", height: "12rem" }}
        scrollWheelZoom={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={[lat, lng]} icon={defaultIcon} />
      </MapContainer>
    </div>
  );
}
