import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { MapContainer, TileLayer, Polyline, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getOrsRoute, type LatLng } from "@/lib/ors-directions";

// Fix Leaflet default marker icons (Vite asset issue)
const defaultIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

interface RouteMapProps {
  start: LatLng;
  end: LatLng;
  height?: number;
  className?: string;
  onRouteResolved?: (info: { distanceKm: number; durationMin: number }) => void;
}

function FitBounds({ points }: { points: LatLng[] }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [40, 40] });
  }, [map, points]);
  return null;
}

/**
 * Renders a Leaflet/OpenStreetMap map showing a driving route fetched from OpenRouteService.
 * Polyline style: #4285F4, weight 5.
 */
export function RouteMap({ start, end, height = 240, className, onRouteResolved }: RouteMapProps) {
  const [path, setPath] = useState<LatLng[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    getOrsRoute(start, end)
      .then((route) => {
        if (cancelled) return;
        setPath(route.path);
        onRouteResolved?.({ distanceKm: route.distanceKm, durationMin: route.durationMin });
        setLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        console.error("RouteMap error:", e);
        setError("Không vẽ được tuyến đường");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [start.lat, start.lng, end.lat, end.lng, onRouteResolved]);

  const fitPoints = path.length ? path : [start, end];

  return (
    <div className={className} style={{ position: "relative", width: "100%", height }}>
      <MapContainer
        center={[start.lat, start.lng]}
        zoom={13}
        style={{ width: "100%", height: "100%", borderRadius: "0.375rem" }}
        scrollWheelZoom={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={[start.lat, start.lng]} icon={defaultIcon} />
        <Marker position={[end.lat, end.lng]} icon={defaultIcon} />
        {path.length > 0 && (
          <Polyline
            positions={path.map((p) => [p.lat, p.lng] as [number, number])}
            pathOptions={{ color: "#4285F4", weight: 5, opacity: 0.8 }}
          />
        )}
        <FitBounds points={fitPoints} />
      </MapContainer>
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/60 z-[500] rounded-md">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 text-xs text-destructive z-[500] rounded-md">
          {error}
        </div>
      )}
    </div>
  );
}
