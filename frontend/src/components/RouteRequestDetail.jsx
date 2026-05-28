import { useParams, useNavigate } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polyline, CircleMarker, Popup } from 'react-leaflet';
import { ArrowLeft, MapPin, Play, Square, Truck } from 'lucide-react';
import useLiveTrucks from '../hooks/useLiveTrucks';
import { addCommandLog } from '../utils/commandCenterLog';
import {
  calculateSimulationEta,
  formatSimulationSpeedLabel,
  getSimulationSpeedFactor,
  subscribeSimulationSpeedFactor,
} from '../utils/simulationSpeed';
import 'leaflet/dist/leaflet.css';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4002';

function getStatusColor(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'routed') return 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30';
  if (s === 'processing') return 'bg-blue-500/15 text-blue-200 border-blue-500/30';
  if (s === 'failed') return 'bg-red-500/15 text-red-200 border-red-500/30';
  return 'bg-slate-500/15 text-slate-200 border-slate-500/30';
}

function normalizeTruckStatus(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'in-transit' || value === 'in_transit' || value === 'moving') return 'in_transit';
  if (value === 'queued' || value === 'pending') return 'queued';
  if (value === 'arrived') return 'arrived';
  if (value === 'completed' || value === 'done') return 'completed';
  if (value === 'simulated') return 'simulated';
  return value || 'unknown';
}

function getTruckStatusColor(status) {
  const normalized = normalizeTruckStatus(status);
  if (normalized === 'in_transit') return 'border-cyan-400/30 bg-cyan-500/10 text-cyan-100';
  if (normalized === 'arrived') return 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100';
  if (normalized === 'completed') return 'border-slate-400/30 bg-slate-500/10 text-slate-100';
  if (normalized === 'queued') return 'border-amber-400/30 bg-amber-500/10 text-amber-100';
  if (normalized === 'simulated') return 'border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-100';
  return 'border-white/10 bg-white/5 text-slate-200';
}

export default function RouteRequestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState(null);
  const [warehouse, setWarehouse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startingTracking, setStartingTracking] = useState(false);
  const [trackingStarted, setTrackingStarted] = useState(false);
  const [toast, setToast] = useState(null);
  const { trucks: liveTrucks, connected: wsConnected } = useLiveTrucks();
  const [rerouting, setRerouting] = useState(false);
  const [simulationSpeedFactor, setSimulationSpeedFactor] = useState(() => getSimulationSpeedFactor());

  useEffect(() => {
    async function load() {
      try {
        const resReq = await fetch(`${API_BASE_URL}/api/route-requests`);
        if (resReq.ok) {
          const reqs = await resReq.json();
          const found = reqs.find((r) => r._id === id);
          if (found) {
            setRequest(found);

            const resWh = await fetch(`${API_BASE_URL}/api/warehouses`);
            if (resWh.ok) {
              const warehouses = await resWh.json();
              const wh = warehouses.find((w) => w._id === found.destinationWarehouseId);
              if (wh) setWarehouse(wh);
            }
          } else {
            setError('Route request not found');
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

  useEffect(() => {
    const unsubscribe = subscribeSimulationSpeedFactor(setSimulationSpeedFactor);
    return unsubscribe;
  }, []);

  const liveTruck = useMemo(() => {
    if (!request?.truckId) {
      return null;
    }

    return liveTrucks.find((truck) => String(truck.truckId) === String(request.truckId)) || null;
  }, [liveTrucks, request?.truckId]);

  const etaTimeRemaining = useMemo(() => {
    const etaDate = request?.etaAt ? new Date(request.etaAt) : null;
    return etaDate ? Math.max(0, Math.round((etaDate - new Date()) / 1000 / 60)) : null;
  }, [request?.etaAt]);

  const routeSimulation = useMemo(() => {
    const routeSummary = request?.metadata?.routeSummary || {};
    const originalMinutes = Number.isFinite(Number(routeSummary.originalEstimatedTravelTimeMin))
      ? Number(routeSummary.originalEstimatedTravelTimeMin)
      : Number.isFinite(Number(request?.metadata?.originalEstimatedTravelTimeMin))
        ? Number(request.metadata.originalEstimatedTravelTimeMin)
        : Number.isFinite(Number(request?.estimatedTravelTimeMin))
          ? Number(request.estimatedTravelTimeMin)
          : null;
    const adjustedMinutes = Number.isFinite(Number(request?.estimatedTravelTimeMin))
      ? Number(request.estimatedTravelTimeMin)
      : originalMinutes;
    const speedFactor = Number.isFinite(Number(routeSummary.simulationSpeedFactor))
      ? Number(routeSummary.simulationSpeedFactor)
      : Number.isFinite(Number(request?.metadata?.simulationSpeedFactor))
        ? Number(request.metadata.simulationSpeedFactor)
        : 1;

    return {
      originalMinutes,
      adjustedMinutes,
      speedFactor,
      reduction: originalMinutes !== null ? calculateSimulationEta(originalMinutes, speedFactor) : null,
    };
  }, [request]);

  const liveProgress = useMemo(() => {
    if (!request) return 0;

    const travelTime = Number(request.estimatedTravelTimeMin || request.metadata?.routeSummary?.estimatedTravelTimeMin || 0);
    const etaRemaining = Number.isFinite(Number(liveTruck?.etaMinRemaining)) ? Number(liveTruck.etaMinRemaining) : null;

    if (etaRemaining !== null && travelTime > 0) {
      return Math.max(0, Math.min(100, (1 - etaRemaining / travelTime) * 100));
    }

    if (normalizeTruckStatus(liveTruck?.status) === 'arrived') {
      return 100;
    }

    return 0;
  }, [liveTruck?.etaMinRemaining, liveTruck?.status, request]);

  if (loading) return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading...</div>;
  if (error || !request) return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white text-red-400">{error || 'Not found'}</div>;

  const origin = request.origin?.coordinates ? [request.origin.coordinates[1], request.origin.coordinates[0]] : [12.9716, 77.5946];
  const destination = warehouse?.location?.coordinates ? [warehouse.location.coordinates[1], warehouse.location.coordinates[0]] : origin;
  const center = [(origin[0] + destination[0]) / 2, (origin[1] + destination[1]) / 2];

  const routePolyline = request.metadata?.routeSummary?.polyline || [[origin[1], origin[0]], [destination[1], destination[0]]];
  const polylinePositions = routePolyline.map((point) => (typeof point === 'object' && point.length === 2 ? [point[1], point[0]] : point));

  const handleStartTracking = async () => {
    if (!request.metadata?.routeSummary) {
      setToast({ type: 'error', message: 'Route data not available' });
      return;
    }

    try {
      setStartingTracking(true);
      const response = await fetch(`${API_BASE_URL}/api/start-truck-simulation/${request._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          polyline: request.metadata.routeSummary.polyline,
          estimatedTravelTimeMin: request.metadata.routeSummary.originalEstimatedTravelTimeMin || request.metadata.routeSummary.estimatedTravelTimeMin,
          speedFactor: simulationSpeedFactor,
        }),
      });

      if (!response.ok) throw new Error('Failed to start tracking');
      await response.json();
      setTrackingStarted(true);
      setToast({ type: 'success', message: `Truck ${request.truckId} tracking started at ${formatSimulationSpeedLabel(simulationSpeedFactor)}` });
      addCommandLog(`Started tracking ${request.truckId} at ${formatSimulationSpeedLabel(simulationSpeedFactor)}`, 'success', {
        routeRequestId: request._id,
        speedFactor: simulationSpeedFactor,
      });
    } catch (err) {
      setToast({ type: 'error', message: err.message || 'Failed to start tracking' });
      addCommandLog(`Failed to start tracking for ${request.truckId}: ${err.message || 'unknown error'}`, 'error');
    } finally {
      setStartingTracking(false);
    }
  };

  const handleStopTracking = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/stop-truck-simulation/${encodeURIComponent(request.truckId)}`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Failed to stop tracking');
      }

      setTrackingStarted(false);
      setToast({ type: 'success', message: `Truck ${request.truckId} tracking stopped` });
      addCommandLog(`Stopped tracking ${request.truckId}`, 'info');
    } catch (err) {
      setToast({ type: 'error', message: err.message || 'Failed to stop tracking' });
      addCommandLog(`Failed to stop tracking for ${request.truckId}: ${err.message || 'unknown error'}`, 'error');
    }
  };

  const handleCreateDangerZone = async () => {
    try {
      setRerouting(true);
      const response = await fetch(`${API_BASE_URL}/api/route-requests/${request._id}/reroute-for-danger-zone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ radiusKm: 3, speedFactor: simulationSpeedFactor }),
      });

      if (!response.ok) {
        throw new Error('Failed to reroute truck');
      }

      const payload = await response.json();
      setToast({ type: 'success', message: `Danger zone added and route rebuilt at ${formatSimulationSpeedLabel(simulationSpeedFactor)}` });
      addCommandLog(`Created danger zone for ${request.truckId} and rebuilt route`, 'warning', {
        ...payload,
        speedFactor: simulationSpeedFactor,
      });

      const refreshed = await fetch(`${API_BASE_URL}/api/route-requests`);
      if (refreshed.ok) {
        const list = await refreshed.json();
        const updated = list.find((item) => item._id === request._id);
        if (updated) {
          setRequest(updated);
        }
      }
    } catch (err) {
      setToast({ type: 'error', message: err.message || 'Failed to create danger zone' });
      addCommandLog(`Danger zone reroute failed for ${request.truckId}: ${err.message || 'unknown error'}`, 'error');
    } finally {
      setRerouting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 to-slate-900 text-white">
      <div className="mx-auto max-w-6xl px-4 py-6">
        <button onClick={() => navigate('/')} className="mb-6 flex items-center gap-2 text-slate-300 hover:text-white">
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </button>

        <div className="grid grid-cols-3 gap-6">
          <div className="col-span-2">
            <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <Truck className="h-5 w-5 text-cyan-400" />
                    <h1 className="text-3xl font-bold">{request.truckId}</h1>
                  </div>
                  <p className="text-slate-400">{request.cargoType} • {request.cargoWeightKg} kg</p>
                </div>
                <div className={`rounded-full border px-4 py-2 text-sm font-semibold ${getStatusColor(request.routingStatus)}`}>
                  {request.routingStatus}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-4 gap-4">
                <div>
                  <p className="text-xs text-slate-400">Travel Time</p>
                  <p className="mt-1 text-lg font-semibold">{request.estimatedTravelTimeMin ? `${Math.max(0, Math.round(request.estimatedTravelTimeMin))} min` : '—'}</p>
                  {routeSimulation.reduction && routeSimulation.reduction.speedFactor > 1 ? (
                    <p className="mt-1 text-[11px] text-slate-400">
                      Reduced from {routeSimulation.reduction.baseMinutes} min by {formatSimulationSpeedLabel(routeSimulation.reduction.speedFactor)} simulation.
                    </p>
                  ) : null}
                </div>
                <div>
                  <p className="text-xs text-slate-400">Priority</p>
                  <p className="mt-1 text-lg font-semibold capitalize">{request.priority}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">ETA</p>
                  <p className="mt-1 text-lg font-semibold">{etaTimeRemaining !== null ? `${etaTimeRemaining} min` : '—'}</p>
                  {routeSimulation.reduction && routeSimulation.reduction.speedFactor > 1 ? (
                    <p className="mt-1 text-[11px] text-slate-400">
                      Simulation speed: {formatSimulationSpeedLabel(routeSimulation.reduction.speedFactor)}
                    </p>
                  ) : null}
                </div>
                <div>
                  <p className="text-xs text-slate-400">Created</p>
                  <p className="mt-1 text-lg font-semibold">{new Date(request.createdAt).toLocaleTimeString()}</p>
                </div>
              </div>
            </div>

            <div className="h-96 rounded-2xl border border-white/10 bg-white/5 p-4">
              <MapContainer center={center} zoom={12} scrollWheelZoom className="h-full w-full rounded-xl">
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <Polyline positions={polylinePositions} pathOptions={{ color: '#38bdf8', weight: 4, opacity: 0.8 }} />
                <CircleMarker center={origin} radius={7} pathOptions={{ color: '#10b981', fillColor: '#34d399', fillOpacity: 1 }}>
                  <Popup>Start</Popup>
                </CircleMarker>
                <CircleMarker center={destination} radius={7} pathOptions={{ color: '#06b6d4', fillColor: '#22d3ee', fillOpacity: 1 }}>
                  <Popup>Destination</Popup>
                </CircleMarker>

                {liveTruck?.position ? (
                  <>
                    <Polyline
                      positions={[[origin[0], origin[1]], [liveTruck.position.lat, liveTruck.position.lng]]}
                      pathOptions={{ color: '#c084fc', weight: 4, dashArray: '8 8', opacity: 0.9 }}
                    />
                    <CircleMarker
                      center={[liveTruck.position.lat, liveTruck.position.lng]}
                      radius={8}
                      pathOptions={{ color: '#c084fc', fillColor: '#a855f7', fillOpacity: 1, weight: 3 }}
                    >
                      <Popup>
                        <div className="space-y-1 text-xs">
                          <p className="font-semibold">{request.truckId}</p>
                          <p>{normalizeTruckStatus(liveTruck.status)}</p>
                          <p>{Number.isFinite(Number(liveTruck.etaMinRemaining)) ? `${Math.max(0, Math.round(liveTruck.etaMinRemaining))} min ETA` : 'ETA unknown'}</p>
                        </div>
                      </Popup>
                    </CircleMarker>
                  </>
                ) : null}
              </MapContainer>
            </div>
          </div>

          <aside className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="mb-3 text-sm font-semibold">Route Info</p>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-slate-400">Origin</p>
                  <p className="text-xs text-slate-200">{origin[0].toFixed(4)}, {origin[1].toFixed(4)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Destination</p>
                  <p className="text-xs text-slate-200">{destination[0].toFixed(4)}, {destination[1].toFixed(4)}</p>
                </div>
                {warehouse && (
                  <div>
                    <p className="text-xs text-slate-400">Warehouse</p>
                    <p className="text-slate-200">{warehouse.name}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">Live tracking</p>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] ${wsConnected ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100' : 'border-amber-500/30 bg-amber-500/10 text-amber-100'}`}>
                  {wsConnected ? 'Connected' : 'Connecting'}
                </span>
              </div>

              <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/50 p-3 text-xs text-slate-300">
                <p className="text-slate-400">Simulation speed</p>
                <p className="mt-1 font-semibold text-white">{formatSimulationSpeedLabel(simulationSpeedFactor)}</p>
                <p className="mt-1 text-slate-400">New tracking starts use this multiplier.</p>
              </div>

              <div className="mt-3 space-y-3">
                <div className="rounded-lg border border-white/10 bg-slate-900/50 p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-400">Truck</p>
                      <p className="font-semibold">{request.truckId}</p>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${getTruckStatusColor(liveTruck?.status || request.routingStatus)}`}>
                      {normalizeTruckStatus(liveTruck?.status || request.routingStatus)}
                    </span>
                  </div>

                  <div className="mt-3 h-2 rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 via-cyan-400 to-emerald-400" style={{ width: `${liveProgress}%` }} />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-300">
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2">
                      <p className="text-slate-400">Driver</p>
                      <p>{request.metadata?.driver?.name || 'N/A'}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2">
                      <p className="text-slate-400">ETA</p>
                      <p>{Number.isFinite(Number(liveTruck?.etaMinRemaining)) ? `${Math.max(0, Math.round(liveTruck.etaMinRemaining))} min` : `${etaTimeRemaining ?? '—'} min`}</p>
                      {routeSimulation.reduction && routeSimulation.reduction.speedFactor > 1 ? (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Reduced by {formatSimulationSpeedLabel(routeSimulation.reduction.speedFactor)} simulation.
                        </p>
                      ) : null}
                    </div>
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2">
                      <p className="text-slate-400">Position</p>
                      <p>{liveTruck?.position ? `${liveTruck.position.lat.toFixed(4)}, ${liveTruck.position.lng.toFixed(4)}` : 'No live position'}</p>
                    </div>
                    <div className="rounded-lg border border-white/10 bg-slate-950/60 p-2">
                      <p className="text-slate-400">Progress</p>
                      <p>{Math.round(liveProgress)}%</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {!trackingStarted && !liveTruck ? (
                      <button
                        onClick={handleStartTracking}
                        disabled={startingTracking}
                        className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-500 px-3 py-2 text-xs font-semibold text-white transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Play className="h-4 w-4" />
                        {startingTracking ? 'Starting...' : 'Start tracking'}
                      </button>
                    ) : (
                      <button
                        onClick={handleStopTracking}
                        className="inline-flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-100 transition hover:bg-red-500/20"
                      >
                        <Square className="h-4 w-4" />
                        Stop tracking
                      </button>
                    )}

                    {liveTruck ? (
                      <span className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
                        Auto-tracked live
                      </span>
                    ) : null}

                    <button
                      onClick={handleCreateDangerZone}
                      disabled={rerouting}
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {rerouting ? 'Rebuilding route...' : 'Create danger zone'}
                    </button>

                    {liveTruck?.position ? (
                      <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
                        <MapPin className="h-4 w-4" />
                        Live location active
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-4">
              <p className="mb-3 text-sm font-semibold">Timeline</p>
              <div className="space-y-2 text-xs">
                <div>
                  <p className="text-slate-400">Created</p>
                  <p className="text-slate-200">{new Date(request.createdAt).toLocaleString()}</p>
                </div>
                {request.etaAt ? (
                  <div>
                    <p className="text-slate-400">Expected Arrival</p>
                    <p className="text-slate-200">{new Date(request.etaAt).toLocaleString()}</p>
                  </div>
                ) : null}
                <div>
                  <p className="text-slate-400">Last Updated</p>
                  <p className="text-slate-200">{new Date(request.updatedAt).toLocaleString()}</p>
                </div>
              </div>
            </div>

            {request.notes && (
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <p className="mb-2 text-sm font-semibold">Notes</p>
                <p className="text-xs text-slate-300">{request.notes}</p>
              </div>
            )}

            {toast && (
              <div
                className={`rounded-xl px-4 py-3 text-sm ${
                  toast.type === 'error'
                    ? 'border border-red-500/30 bg-red-500/10 text-red-100'
                    : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
                }`}
              >
                {toast.message}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}