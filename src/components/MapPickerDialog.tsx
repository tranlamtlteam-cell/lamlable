import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, MapPin, Search, Crosshair } from "lucide-react";
import { toast } from "sonner";
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { nominatimSearchSmart, nominatimReverse, type NominatimSearchResult } from "@/lib/osm-nominatim";

const DEFAULT_CENTER: [number, number] = [10.7769, 106.7009];

const defaultIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

interface MapPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialLat?: number | null;
  initialLng?: number | null;
  initialAddress?: string;
  onConfirm: (result: { lat: number; lng: number; address: string }) => void;
  title?: string;
  description?: string;
}

interface PickerInnerProps {
  coords: { lat: number; lng: number } | null;
  setCoords: (c: { lat: number; lng: number }) => void;
  panTo: { lat: number; lng: number; zoom?: number } | null;
}

function MapEvents({ setCoords }: { setCoords: (c: { lat: number; lng: number }) => void }) {
  useMapEvents({
    click(e) {
      setCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

function PanController({ target }: { target: { lat: number; lng: number; zoom?: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    map.flyTo([target.lat, target.lng], target.zoom ?? map.getZoom(), { duration: 0.5 });
  }, [target, map]);
  return null;
}

function DraggableMarker({ coords, setCoords }: PickerInnerProps) {
  const ref = useRef<L.Marker | null>(null);
  if (!coords) return null;
  return (
    <Marker
      position={[coords.lat, coords.lng]}
      icon={defaultIcon}
      draggable
      ref={(m) => {
        ref.current = m;
      }}
      eventHandlers={{
        dragend() {
          const m = ref.current;
          if (!m) return;
          const pos = m.getLatLng();
          setCoords({ lat: pos.lat, lng: pos.lng });
        },
      }}
    />
  );
}

export function MapPickerDialog({
  open,
  onOpenChange,
  initialLat,
  initialLng,
  initialAddress,
  onConfirm,
  title = "Chọn vị trí trên bản đồ",
  description = "Kéo pin hoặc tìm địa chỉ trên OpenStreetMap. Vị trí đúng để tính phí ship và chỉ đường cho shipper.",
}: MapPickerDialogProps) {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    initialLat != null && initialLng != null ? { lat: initialLat, lng: initialLng } : null
  );
  const [address, setAddress] = useState("");
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<NominatimSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [skipAutoSearch, setSkipAutoSearch] = useState(false);
  const [locating, setLocating] = useState(false);
  const [approximate, setApproximate] = useState(false);
  const [panTarget, setPanTarget] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);

  const updateAddress = useCallback(async (lat: number, lng: number) => {
    setResolvingAddress(true);
    try {
      const addr = await nominatimReverse(lat, lng);
      setAddress(addr ?? `${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    } catch {
      setAddress(`${lat.toFixed(6)}, ${lng.toFixed(6)}`);
    } finally {
      setResolvingAddress(false);
    }
  }, []);

  // When user picks a new point on the map / via marker drag
  const handleSetCoords = useCallback(
    (c: { lat: number; lng: number }) => {
      setCoords(c);
      setApproximate(false);
      updateAddress(c.lat, c.lng);
    },
    [updateAddress]
  );

  // Initial reverse-geocode or pre-fill search if opened with initialAddress
  useEffect(() => {
    if (!open) return;
    if (initialAddress && !searchQuery) {
      setSearchQuery(initialAddress);
    }
    if (coords && !address) {
      updateAddress(coords.lat, coords.lng);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Live autocomplete suggestions as the user types
  useEffect(() => {
    if (!open) return;
    if (skipAutoSearch) {
      setSkipAutoSearch(false);
      return;
    }
    const q = searchQuery.trim();
    if (q.length < 3) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const { results, approximate: isApprox } = await nominatimSearchSmart(q, 5);
        if (!cancelled) {
          setSearchResults(results);
          setApproximate(isApprox);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, searchQuery, skipAutoSearch]);

  const runSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const { results, approximate: isApprox, usedQuery } = await nominatimSearchSmart(searchQuery, 5);
      setSearchResults(results);
      setApproximate(isApprox);
      if (results.length === 0) {
        toast.info("Không tìm thấy địa chỉ. Hãy chọn vị trí trực tiếp trên bản đồ.");
      } else {
        // Auto-pick the best (top) result and flyTo it
        const top = results[0];
        const lat = Number(top.lat);
        const lng = Number(top.lon);
        setCoords({ lat, lng });
        setAddress(top.display_name);
        setPanTarget({ lat, lng, zoom: 17 });
        if (isApprox) {
          toast.warning(`Đã đến gần khu vực "${usedQuery}". Hãy kéo ghim đến đúng nhà bạn.`);
        }
      }
    } catch {
      toast.error("Lỗi khi tìm địa chỉ");
    } finally {
      setSearching(false);
    }
  };

  const pickResult = (r: NominatimSearchResult) => {
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    setSkipAutoSearch(true);
    setSearchQuery(r.display_name);
    setCoords({ lat, lng });
    setAddress(r.display_name);
    setPanTarget({ lat, lng, zoom: 17 });
    setSearchResults([]);
  };

  const useMyLocation = useCallback(async (silent = false) => {
    if (!navigator.geolocation) {
      if (!silent) toast.error("Trình duyệt không hỗ trợ GPS!");
      return;
    }
    if (locating) return;
    setLocating(true);

    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions.query({ name: "geolocation" });
        if (perm.state === "denied") {
          setLocating(false);
          if (!silent) toast.error("Trình duyệt chưa được cấp quyền vị trí.");
          return;
        }
      }
    } catch {
      // Ignore Permissions API errors on unsupported browsers
    }

    let settled = false;
    let failures = 0;

    const applyPos = (pos: GeolocationPosition) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      if (!settled) {
        settled = true;
        setLocating(false);
        setCoords({ lat, lng });
        setPanTarget({ lat, lng, zoom: 17 });
        updateAddress(lat, lng);
      }
    };

    const handleFailure = async (err: GeolocationPositionError) => {
      failures += 1;
      if (settled || failures < 2) return;
      settled = true;
      setLocating(false);
      if (silent) return;

      let denied = err.code === 1;
      try {
        if (navigator.permissions?.query) {
          const perm = await navigator.permissions.query({ name: "geolocation" });
          denied = perm.state === "denied";
        }
      } catch {
        // Keep err.code fallback
      }

      if (denied) {
        toast.error("Trình duyệt chưa được cấp quyền vị trí.");
      } else {
        toast.error("Không lấy được vị trí hiện tại. Vui lòng chọn trực tiếp trên bản đồ.");
      }
    };

    // Fast path: Wi-Fi / OS cached location (usually < 300ms)
    navigator.geolocation.getCurrentPosition(applyPos, handleFailure, {
      enableHighAccuracy: false,
      timeout: 4000,
      maximumAge: 300000,
    });

    // High-accuracy GPS path in parallel
    navigator.geolocation.getCurrentPosition(applyPos, handleFailure, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000,
    });
  }, [locating, updateAddress]);

  // Auto-locate immediately on open if geolocation permission is already granted and no coords yet
  useEffect(() => {
    if (!open || coords) return;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((perm) => {
        if (perm.state === "granted") {
          useMyLocation(true);
        }
      })
      .catch(() => { });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleConfirm = () => {
    if (!coords) {
      toast.error("Hãy chọn một vị trí!");
      return;
    }
    onConfirm({
      lat: coords.lat,
      lng: coords.lng,
      address: address || `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
    });
    onOpenChange(false);
  };

  const center: [number, number] = coords ? [coords.lat, coords.lng] : DEFAULT_CENTER;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 gap-0 overflow-hidden" aria-describedby={undefined}>
        <DialogHeader className="p-4 pb-2">
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="w-5 h-5" /> {title}
          </DialogTitle>
          <DialogDescription className="text-xs">{description}</DialogDescription>
        </DialogHeader>

        <div className="px-4 pb-2 space-y-2">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    runSearch();
                  }
                }}
                placeholder="Tìm địa chỉ trên OpenStreetMap..."
                className="pl-8"
              />
            </div>
            <Button type="button" variant="outline" size="sm" onClick={runSearch} disabled={searching}>
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Tìm"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => useMyLocation(false)} disabled={locating} title="Vị trí hiện tại">
              {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
            </Button>
          </div>
          {searchResults.length > 0 && (
            <div className="border rounded-md max-h-32 overflow-y-auto bg-popover">
              {searchResults.map((r, i) => (
                <button
                  key={i}
                  type="button"
                  className="block w-full text-left text-xs px-2 py-1.5 hover:bg-accent border-b last:border-0"
                  onClick={() => pickResult(r)}
                >
                  {r.display_name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative w-full h-[400px] bg-muted">
          <MapContainer center={center} zoom={coords ? 17 : 13} style={{ width: "100%", height: "100%" }}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapEvents setCoords={handleSetCoords} />
            <DraggableMarker coords={coords} setCoords={handleSetCoords} panTo={panTarget} />
            <PanController target={panTarget} />
          </MapContainer>
          <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-[400] bg-primary/90 text-primary-foreground text-xs font-medium px-3 py-1.5 rounded-full shadow-md flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5" /> Vui lòng kéo ghim đến đúng vị trí nhà bạn
          </div>
          {approximate && (
            <div className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 z-[400] bg-yellow-400/95 text-yellow-950 text-xs font-semibold px-3 py-1.5 rounded-md shadow-md max-w-[90%] text-center">
              ⚠️ Đã đến gần khu vực, vui lòng kéo ghim đến chính xác vị trí nhà bạn
            </div>
          )}
        </div>

        <div className="p-4 space-y-2 border-t">
          <div className="text-sm">
            <p className="text-xs text-muted-foreground mb-1">📌 Địa chỉ đã chọn:</p>
            <p className="font-medium text-foreground min-h-[1.5em]">
              {resolvingAddress ? (
                <span className="text-muted-foreground inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Đang tra địa chỉ...
                </span>
              ) : address || <span className="text-muted-foreground italic">Chưa chọn</span>}
            </p>
            {coords && (
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1">Hủy</Button>
            <Button onClick={handleConfirm} disabled={!coords || resolvingAddress} className="flex-1">
              Xác nhận
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
