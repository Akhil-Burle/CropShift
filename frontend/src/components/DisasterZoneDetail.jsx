import { useParams, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Circle, CircleMarker, Popup } from 'react-leaflet';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import 'leaflet/dist/leaflet.css';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4002';

export default function DisasterZoneDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [zone, setZone] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/disaster-zones`);
        if (res.ok) {
          const zones = await res.json();
          const found = zones.find((z) => z._id === id);
          if (found) {
            setZone(found);
          } else {
            setError('Disaster zone not found');
          }
        }
      } catch (e) {
        setError(e.message || 'Failed to load');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  if (loading) return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading...</div>;
  if (error || !zone) return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white text-red-400">{error || 'Not found'}</div>;

  const center = zone.center?.coordinates ? [zone.center.coordinates[1], zone.center.coordinates[0]] : [12.9716, 77.5946];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 to-slate-900 text-white">
      <div className="max-w-6xl mx-auto px-4 py-6">
        <button onClick={() => navigate('/')} className="flex items-center gap-2 text-slate-300 hover:text-white mb-6">
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </button>

        <div className="grid grid-cols-3 gap-6">
          <div className="col-span-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6 mb-6">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle className="h-5 w-5 text-orange-400" />
                    <h1 className="text-3xl font-bold">{zone.name}</h1>
                  </div>
                  <p className="text-slate-400">{zone.hazardType}</p>
                </div>
                <div className="text-right">
                  <div className="text-sm text-slate-400">Severity</div>
                  <div className="text-3xl font-bold text-orange-400">{zone.severity}/5</div>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-slate-400">Radius</p>
                  <p className="mt-1 text-lg font-semibold">{zone.radiusKm} km</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Status</p>
                  <p className="mt-1 text-lg font-semibold">{zone.active ? 'Active' : 'Inactive'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Source</p>
                  <p className="mt-1 text-lg font-semibold">{zone.source}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Created</p>
                  <p className="mt-1 text-lg font-semibold">{new Date(zone.createdAt).toLocaleTimeString()}</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 h-96">
              <MapContainer center={center} zoom={12} scrollWheelZoom className="h-full w-full rounded-xl">
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <Circle
                  center={center}
                  radius={zone.radiusKm * 1000}
                  pathOptions={{
                    color: '#fb7185',
                    fillColor: '#fca5ac',
                    fillOpacity: 0.15,
                    weight: 2,
                    dashArray: '8 4',
                  }}
                >
                  <Popup>
                    <div className="text-sm">
                      <p className="font-semibold">{zone.name}</p>
                      <p className="text-xs text-slate-600">{zone.radiusKm} km radius</p>
                    </div>
                  </Popup>
                </Circle>
                <CircleMarker
                  center={center}
                  radius={8}
                  pathOptions={{ color: '#ef4444', fillColor: '#dc2626', fillOpacity: 1 }}
                >
                  <Popup>Epicenter</Popup>
                </CircleMarker>
              </MapContainer>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-sm font-semibold mb-3">Details</p>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-slate-400">ID</p>
                  <p className="text-slate-200 break-all font-mono text-xs">{zone._id}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Coordinates</p>
                  <p className="text-slate-200 text-xs">{center[0].toFixed(4)}, {center[1].toFixed(4)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Blocked Nodes</p>
                  <p className="text-slate-200">{zone.blockedRoadNodes?.length || 0} nodes</p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="text-sm font-semibold mb-3">Timeline</p>
              <div className="space-y-2 text-xs">
                <div>
                  <p className="text-slate-400">Started</p>
                  <p className="text-slate-200">{new Date(zone.createdAt).toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-slate-400">Updated</p>
                  <p className="text-slate-200">{new Date(zone.updatedAt).toLocaleString()}</p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
