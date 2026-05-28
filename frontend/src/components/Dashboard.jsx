import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Clock3,
  Factory,
  MapPinned,
  Route,
  RefreshCcw,
  ShieldAlert,
  SignalHigh,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { Circle, CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import useLiveTrucks from '../hooks/useLiveTrucks';
import { addCommandLog, clearCommandLogs, subscribeCommandLogs } from '../utils/commandCenterLog';
import {
  calculateSimulationEta,
  formatSimulationSpeedLabel,
  getSimulationSpeedFactor,
  setSimulationSpeedFactor,
  subscribeSimulationSpeedFactor,
} from '../utils/simulationSpeed';
import 'leaflet/dist/leaflet.css';

const INDIA_CENTER = [22.9734, 78.6569];
const DEFAULT_RADIUS_KM = 18;
const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4002';

function clampPercent(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}

function toFixedNumber(value, digits = 1) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : Number(0).toFixed(digits);
}

function formatLogValue(value) {
  if (value === null || value === undefined) {
    return '—';
  }

  if (Array.isArray(value)) {
    return value.map((item) => formatLogValue(item)).join(', ');
  }

  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, entryValue]) => `${key}: ${formatLogValue(entryValue)}`)
      .join(' · ');
  }

  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : toFixedNumber(value);
  }

  return String(value);
}

function getStatusMeta(status) {
  const normalized = String(status || '').toLowerCase();

  if (normalized === 'danger_zone') {
    return {
      label: 'Danger Zone',
      marker: '#ef4444',
      badge: 'border-red-500/30 bg-red-500/10 text-red-100',
    };
  }

  if (normalized === 'full') {
    return {
      label: 'Full',
      marker: '#f59e0b',
      badge: 'border-amber-500/30 bg-amber-500/10 text-amber-100',
    };
  }

  return {
    label: 'Operational',
    marker: '#22c55e',
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100',
  };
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

function getTruckStatusMeta(status) {
  const normalized = normalizeTruckStatus(status);

  if (normalized === 'in_transit') {
    return { label: 'In transit', badge: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-100', marker: '#38bdf8' };
  }

  if (normalized === 'arrived') {
    return { label: 'Arrived', badge: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100', marker: '#34d399' };
  }

  if (normalized === 'completed') {
    return { label: 'Completed', badge: 'border-slate-400/30 bg-slate-500/10 text-slate-100', marker: '#94a3b8' };
  }

  if (normalized === 'queued') {
    return { label: 'Queued', badge: 'border-amber-400/30 bg-amber-500/10 text-amber-100', marker: '#fbbf24' };
  }

  if (normalized === 'simulated') {
    return { label: 'Simulated', badge: 'border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-100', marker: '#c084fc' };
  }

  return { label: normalized || 'Unknown', badge: 'border-white/10 bg-white/5 text-slate-200', marker: '#a855f7' };
}

function getTruckProgress(truck) {
  const etaMinRemaining = Number.isFinite(Number(truck.etaMinRemaining)) ? Number(truck.etaMinRemaining) : null;
  const totalMinutes = Number.isFinite(Number(truck.estimatedTravelTimeMin)) ? Number(truck.estimatedTravelTimeMin) : null;

  if (etaMinRemaining !== null && totalMinutes && totalMinutes > 0) {
    return clampPercent((1 - etaMinRemaining / totalMinutes) * 100);
  }

  if (normalizeTruckStatus(truck.status) === 'arrived') {
    return 100;
  }

  return 0;
}

function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="fixed bottom-6 right-6 z-[999] flex max-w-sm flex-col gap-3">
      {toasts.map((toast) => {
        const bgClass =
          toast.type === 'error'
            ? 'bg-red-600/90 border-red-400/70'
            : toast.type === 'success'
              ? 'bg-emerald-600/90 border-emerald-400/70'
              : 'bg-slate-700/90 border-slate-500/70';

        return (
          <div key={toast.id} className={`rounded-xl border px-4 py-3 text-sm text-white shadow-2xl backdrop-blur ${bgClass}`}>
            <div className="flex items-start gap-3">
              <span className="flex-1">{toast.message}</span>
              <button type="button" onClick={() => onDismiss(toast.id)} className="text-white/90 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MapClickBridge({ onMapClick }) {
  const map = useMap();

  useEffect(() => {
    map.on('click', onMapClick);
    return () => {
      map.off('click', onMapClick);
    };
  }, [map, onMapClick]);

  return null;
}

function MapFocusBridge({ focusedWarehouse }) {
  const map = useMap();

  useEffect(() => {
    const coordinates = focusedWarehouse?.location?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length !== 2) {
      return;
    }

    map.flyTo([coordinates[1], coordinates[0]], 8, { duration: 0.8 });
  }, [focusedWarehouse, map]);

  return null;
}

function MapDispatchBoundsBridge({ dispatchOrders, enabled }) {
  const map = useMap();

  useEffect(() => {
    if (!enabled || !Array.isArray(dispatchOrders) || dispatchOrders.length === 0) {
      return;
    }

    const boundsPoints = [];

    for (const dispatch of dispatchOrders) {
      const sourceCoordinates = dispatch.sourceLocation?.coordinates;
      const destinationCoordinates = dispatch.destinationLocation?.coordinates;

      if (Array.isArray(sourceCoordinates) && sourceCoordinates.length === 2) {
        boundsPoints.push([sourceCoordinates[1], sourceCoordinates[0]]);
      }

      if (Array.isArray(destinationCoordinates) && destinationCoordinates.length === 2) {
        boundsPoints.push([destinationCoordinates[1], destinationCoordinates[0]]);
      }
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(boundsPoints, {
        padding: [45, 45],
        maxZoom: 8,
      });
    }
  }, [dispatchOrders, enabled, map]);

  return null;
}

function MapVisualLayer({ warehouses, epicenter, disasterRadiusKm, dispatchOrders, onMapClick, onWarehouseClick, trucks, focusedWarehouse, autoFitRoutes }) {
  return (
    <MapContainer
      center={INDIA_CENTER}
      zoom={5}
      minZoom={4}
      scrollWheelZoom
      className="h-full min-h-[40rem] w-full rounded-[2rem] border border-white/10"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      <MapClickBridge onMapClick={onMapClick} />
    <MapFocusBridge focusedWarehouse={focusedWarehouse} />
    <MapDispatchBoundsBridge dispatchOrders={dispatchOrders} enabled={autoFitRoutes} />

      {epicenter ? (
        <>
          <Circle
            center={[epicenter.lat, epicenter.lng]}
            radius={disasterRadiusKm * 1000}
            pathOptions={{
              color: '#f97316',
              weight: 2,
              fillColor: '#fb7185',
              fillOpacity: 0.12,
              dashArray: '6 10',
            }}
          />
          <CircleMarker
            center={[epicenter.lat, epicenter.lng]}
            radius={11}
            pathOptions={{ color: '#fb7185', fillColor: '#f43f5e', fillOpacity: 1, weight: 2 }}
          >
            <Popup>
              <div className="space-y-1 text-xs">
                <p className="font-semibold">Disaster epicenter</p>
                <p>
                  {toFixedNumber(epicenter.lat, 5)}, {toFixedNumber(epicenter.lng, 5)}
                </p>
              </div>
            </Popup>
          </CircleMarker>
        </>
      ) : null}

      {dispatchOrders.map((dispatch, index) => {
        const sourceCoordinates = dispatch.sourceLocation?.coordinates;
        const destinationCoordinates = dispatch.destinationLocation?.coordinates;

        if (!Array.isArray(sourceCoordinates) || sourceCoordinates.length !== 2) {
          return null;
        }

        if (!Array.isArray(destinationCoordinates) || destinationCoordinates.length !== 2) {
          return null;
        }

        const hue = (index * 37) % 360;

        return (
          <Polyline
            key={`${dispatch.sourceWarehouseId}-${dispatch.destinationWarehouseId}-${index}`}
            positions={[
              [sourceCoordinates[1], sourceCoordinates[0]],
              [destinationCoordinates[1], destinationCoordinates[0]],
            ]}
            pathOptions={{
              color: `hsl(${hue}, 90%, 60%)`,
              weight: 3,
              opacity: 0.85,
              dashArray: '8 8',
            }}
          >
            <Popup>
              <div className="space-y-1 text-xs">
                <p className="font-semibold">
                  {dispatch.sourceName} to {dispatch.destinationName}
                </p>
                <p>{toFixedNumber(dispatch.cargoWeight_MT)} MT</p>
                <p>{dispatch.trucksNeeded} trucks</p>
                <p>{toFixedNumber(dispatch.distanceKm)} km</p>
              </div>
            </Popup>
          </Polyline>
        );
      })}

      {warehouses.map((warehouse) => {
        const coordinates = warehouse.location?.coordinates;
        if (!Array.isArray(coordinates) || coordinates.length !== 2) {
          return null;
        }

        const statusMeta = getStatusMeta(warehouse.status);

        return (
          <CircleMarker
            key={String(warehouse._id || warehouse.id)}
            center={[coordinates[1], coordinates[0]]}
            radius={8}
            pathOptions={{
              color: statusMeta.marker,
              fillColor: statusMeta.marker,
              fillOpacity: 0.85,
              weight: 2,
            }}
            eventHandlers={{ click: () => onWarehouseClick(String(warehouse._id || warehouse.id)) }}
          >
            <Popup>
              <div className="space-y-1 text-xs">
                <p className="font-semibold">{warehouse.name}</p>
                <p>{warehouse.type}</p>
                <p>
                  {toFixedNumber(warehouse.currentStockMT)} / {toFixedNumber(warehouse.totalCapacityMT)} MT
                </p>
                <p>Safe limit: {toFixedNumber(warehouse.safeStockLimitMT)} MT</p>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}

      {trucks.map((truck) => (
        <CircleMarker
          key={truck.truckId}
          center={[truck.position.lat, truck.position.lng]}
          radius={7}
          pathOptions={{
            color: getTruckStatusMeta(truck.status).marker,
            fillColor: getTruckStatusMeta(truck.status).marker,
            fillOpacity: 0.95,
            weight: 3,
          }}
        >
          <Popup>
            <div className="space-y-1 text-xs">
              <p className="font-semibold">{truck.truckId}</p>
              <p>Status: {getTruckStatusMeta(truck.status).label}</p>
              {truck.routeLabel ? <p>{truck.routeLabel}</p> : null}
              <p>Progress: {toFixedNumber(getTruckProgress(truck), 0)}%</p>
              {truck.etaMinRemaining !== null ? <p>ETA: {truck.etaMinRemaining} min</p> : null}
            </div>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}

function WarehouseCapacityRow({ warehouse, selected, onSelect }) {
  const statusMeta = getStatusMeta(warehouse.status);
  const stockPercent =
    Number(warehouse.totalCapacityMT) > 0
      ? clampPercent((Number(warehouse.currentStockMT) / Number(warehouse.totalCapacityMT)) * 100)
      : 0;
  const targetCeiling = Math.max(0, Number(warehouse.totalCapacityMT || 0) - 100);
  const headroom = Math.max(0, targetCeiling - Number(warehouse.currentStockMT || 0));

  return (
    <button
      type="button"
      onClick={() => onSelect(String(warehouse._id || warehouse.id))}
      className={`w-full rounded-2xl border p-4 text-left transition ${
        selected ? 'border-cyan-400/60 bg-cyan-500/10' : 'border-white/10 bg-slate-950/60 hover:border-white/20 hover:bg-slate-900/80'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-white">{warehouse.name}</p>
          <p className="mt-1 text-xs text-slate-400">{warehouse.code || 'NA'} | {warehouse.type}</p>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badge}`}>{statusMeta.label}</span>
      </div>

      <div className="mt-3 h-2 rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400" style={{ width: `${stockPercent}%` }} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-300">
        <div>
          <p className="text-slate-400">Current stock</p>
          <p>{toFixedNumber(warehouse.currentStockMT)} MT</p>
        </div>
        <div>
          <p className="text-slate-400">Headroom to cap-100</p>
          <p>{toFixedNumber(headroom)} MT</p>
        </div>
      </div>
    </button>
  );
}

export default function Dashboard() {
  const [warehouses, setWarehouses] = useState([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(true);
  const [loadingSimulation, setLoadingSimulation] = useState(false);
  const [error, setError] = useState('');
  const [epicenter, setEpicenter] = useState(null);
  const [disasterRadiusKm, setDisasterRadiusKm] = useState(DEFAULT_RADIUS_KM);
  const [dispatchOrders, setDispatchOrders] = useState([]);
  const [affectedBreakdown, setAffectedBreakdown] = useState([]);
  const [summary, setSummary] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [focusedWarehouseId, setFocusedWarehouseId] = useState('');
  const [routeSourceFilterId, setRouteSourceFilterId] = useState('');
  const [affectedSortMode, setAffectedSortMode] = useState('pending');
  const [lastTriggeredAt, setLastTriggeredAt] = useState('');
  const [expandedDispatchKey, setExpandedDispatchKey] = useState('');
  const [simulatedTrucks, setSimulatedTrucks] = useState([]);
  const simulatedTimersRef = useMemo(() => ({}), []);
  const [truckModal, setTruckModal] = useState(null);
  const [commandLogs, setCommandLogs] = useState([]);
  const logScrollRef = useRef(null);
  const dashboardOpenLoggedRef = useRef(false);
  const [simulationSpeedFactor, setSimulationSpeedFactorState] = useState(() => getSimulationSpeedFactor());

  const { trucks, connected: wsConnected } = useLiveTrucks();

  const mergedTrucks = useMemo(() => {
    return [...(trucks || []), ...(simulatedTrucks || [])];
  }, [trucks, simulatedTrucks]);

  const dispatchByTruckId = useMemo(() => {
    const map = new Map();

    dispatchOrders.forEach((dispatch) => {
      if (!Array.isArray(dispatch.trucks)) return;

      dispatch.trucks.forEach((truck) => {
        if (truck?.truckNumber) {
          map.set(String(truck.truckNumber), dispatch);
        }
      });
    });

    return map;
  }, [dispatchOrders]);

  const enrichedTrucks = useMemo(() => {
    return mergedTrucks
      .map((truck) => {
        const dispatch = dispatchByTruckId.get(String(truck.truckId));
        const routeSummary = dispatch?.routeSummary || dispatch?.metadata?.routeSummary || null;
        const etaMinRemaining = Number.isFinite(Number(truck.etaMinRemaining))
          ? Number(truck.etaMinRemaining)
          : Number.isFinite(Number(truck.etaAt))
            ? Math.max(0, Math.round((new Date(truck.etaAt).getTime() - Date.now()) / 60000))
            : null;
        const estimatedTravelTimeMin = Number.isFinite(Number(truck.estimatedTravelTimeMin))
          ? Number(truck.estimatedTravelTimeMin)
            : Number(dispatch?.metadata?.estimatedTravelTimeMin || 0);
        const originalEstimatedTravelTimeMin = Number.isFinite(Number(routeSummary?.originalEstimatedTravelTimeMin))
          ? Number(routeSummary.originalEstimatedTravelTimeMin)
          : Number.isFinite(Number(dispatch?.metadata?.originalEstimatedTravelTimeMin))
            ? Number(dispatch.metadata.originalEstimatedTravelTimeMin)
            : Number.isFinite(Number(estimatedTravelTimeMin)) && Number(estimatedTravelTimeMin) > 0
              ? Number(estimatedTravelTimeMin)
              : null;
        const dispatchSpeedFactor = Number.isFinite(Number(routeSummary?.simulationSpeedFactor))
          ? Number(routeSummary.simulationSpeedFactor)
          : Number.isFinite(Number(dispatch?.metadata?.simulationSpeedFactor))
            ? Number(dispatch.metadata.simulationSpeedFactor)
            : 1;

        return {
          ...truck,
          truckId: String(truck.truckId),
          status: normalizeTruckStatus(truck.status),
          etaMinRemaining,
          estimatedTravelTimeMin,
          progress: getTruckProgress({ ...truck, etaMinRemaining, estimatedTravelTimeMin }),
          routeLabel:
            dispatch
              ? `${dispatch.sourceName} → ${dispatch.destinationName}`
              : 'Live route',
          driverName: truck.driver?.name || '',
          driverPhone: truck.driver?.phone || '',
          sourceWarehouseId: dispatch?.sourceWarehouseId || '',
          destinationWarehouseId: dispatch?.destinationWarehouseId || '',
          originalEstimatedTravelTimeMin,
          simulationSpeedFactor: dispatchSpeedFactor,
        };
      })
      .sort((left, right) => {
        const statusOrder = { in_transit: 0, queued: 1, simulated: 1, arrived: 2, completed: 3, unknown: 4 };
        const leftOrder = statusOrder[left.status] ?? 4;
        const rightOrder = statusOrder[right.status] ?? 4;

        if (leftOrder !== rightOrder) {
          return leftOrder - rightOrder;
        }

        return new Date(right.lastUpdated || 0).getTime() - new Date(left.lastUpdated || 0).getTime();
      });
  }, [dispatchByTruckId, mergedTrucks]);

  const truckStats = useMemo(() => {
    const stats = {
      total: enrichedTrucks.length,
      active: 0,
      inTransit: 0,
      queued: 0,
      arrived: 0,
      completed: 0,
      urgent: 0,
      avgEta: 0,
    };

    const etaValues = [];

    enrichedTrucks.forEach((truck) => {
      const status = normalizeTruckStatus(truck.status);
      if (status !== 'completed') {
        stats.active += 1;
      }
      if (status === 'in_transit') stats.inTransit += 1;
      if (status === 'queued') stats.queued += 1;
      if (status === 'arrived') stats.arrived += 1;
      if (status === 'completed') stats.completed += 1;

      if (Number.isFinite(Number(truck.etaMinRemaining))) {
        const eta = Number(truck.etaMinRemaining);
        etaValues.push(eta);
        if (eta <= 20 && status !== 'completed') {
          stats.urgent += 1;
        }
      }
    });

    if (etaValues.length) {
      stats.avgEta = etaValues.reduce((sum, value) => sum + value, 0) / etaValues.length;
    }

    return stats;
  }, [enrichedTrucks]);

  const pushToast = useCallback((type, message) => {
    const id = Date.now() + Math.random();
    setToasts((previous) => [...previous, { id, type, message }]);
    setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 5000);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const selectedWarehouse = useMemo(() => {
    if (!selectedWarehouseId) {
      return null;
    }

    return warehouses.find((warehouse) => String(warehouse._id || warehouse.id) === selectedWarehouseId) || null;
  }, [selectedWarehouseId, warehouses]);

  const focusedWarehouse = useMemo(() => {
    if (!focusedWarehouseId) {
      return null;
    }

    return warehouses.find((warehouse) => String(warehouse._id || warehouse.id) === focusedWarehouseId) || null;
  }, [focusedWarehouseId, warehouses]);

  const visibleDispatchOrders = useMemo(() => {
    if (!routeSourceFilterId) {
      return dispatchOrders;
    }

    return dispatchOrders.filter(
      (order) => String(order.sourceWarehouseId) === routeSourceFilterId
    );
  }, [dispatchOrders, routeSourceFilterId]);

  const sortedAffectedBreakdown = useMemo(() => {
    const rows = [...affectedBreakdown];

    rows.sort((left, right) => {
      const leftPending = Number(left.pendingMT || 0);
      const rightPending = Number(right.pendingMT || 0);
      const leftTrucks = Number(left.trucksRequired || 0);
      const rightTrucks = Number(right.trucksRequired || 0);

      if (affectedSortMode === 'trucks') {
        if (rightTrucks !== leftTrucks) {
          return rightTrucks - leftTrucks;
        }

        return rightPending - leftPending;
      }

      if (rightPending !== leftPending) {
        return rightPending - leftPending;
      }

      return rightTrucks - leftTrucks;
    });

    return rows;
  }, [affectedBreakdown, affectedSortMode]);

  const totalCapacity = useMemo(
    () => warehouses.reduce((sum, warehouse) => sum + Number(warehouse.totalCapacityMT || 0), 0),
    [warehouses]
  );
  const totalStock = useMemo(
    () => warehouses.reduce((sum, warehouse) => sum + Number(warehouse.currentStockMT || 0), 0),
    [warehouses]
  );
  const dangerCount = useMemo(
    () => warehouses.filter((warehouse) => String(warehouse.status || '').toLowerCase() === 'danger_zone').length,
    [warehouses]
  );

  const loadWarehouses = useCallback(async () => {
    try {
      setLoadingWarehouses(true);
      const response = await fetch(`${API_BASE_URL}/api/warehouses`);
      if (!response.ok) {
        throw new Error('Failed to fetch warehouses');
      }

      const data = await response.json();
      setWarehouses(Array.isArray(data) ? data : []);
    } catch (fetchError) {
      setError(fetchError.message || 'Unable to load warehouse data');
      pushToast('error', fetchError.message || 'Unable to load warehouse data');
    } finally {
      setLoadingWarehouses(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadWarehouses();
    if (!dashboardOpenLoggedRef.current) {
      addCommandLog('Dashboard opened', 'info');
      dashboardOpenLoggedRef.current = true;
    }
  }, [loadWarehouses]);

  useEffect(() => {
    const unsubscribe = subscribeCommandLogs(setCommandLogs);
    return unsubscribe;
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeSimulationSpeedFactor(setSimulationSpeedFactorState);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [commandLogs]);

  const handleMapClick = useCallback((event) => {
    if (!event?.latlng) {
      return;
    }

    setEpicenter({ lat: event.latlng.lat, lng: event.latlng.lng });
    addCommandLog(`Epicenter selected at ${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)}`, 'info');
  }, []);

  const handleTriggerDisaster = useCallback(async () => {
    const point = epicenter || { lat: INDIA_CENTER[0], lng: INDIA_CENTER[1] };

    try {
      setLoadingSimulation(true);
      setError('');

      const response = await fetch(`${API_BASE_URL}/api/trigger-disaster`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: point.lat,
          longitude: point.lng,
          radiusKm: disasterRadiusKm,
          speedFactor: simulationSpeedFactor,
        }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Failed to simulate disaster');
      }

      const payload = await response.json();
      setDispatchOrders(Array.isArray(payload.dispatchOrders) ? payload.dispatchOrders : []);
      setSimulatedTrucks([]);
      setAffectedBreakdown(Array.isArray(payload.affectedBreakdown) ? payload.affectedBreakdown : []);
      setRouteSourceFilterId('');
      setSummary(payload.summary || null);
      setLastTriggeredAt(new Date().toLocaleString());
      addCommandLog(
        `Disaster simulated: ${payload.summary?.totalTrucksRequired || 0} trucks across ${payload.summary?.totalRoutes || 0} routes`,
        'warning',
        {
          ...payload.summary,
          speedFactor: simulationSpeedFactor,
        }
      );

      if (Array.isArray(payload.warehouses) && payload.warehouses.length > 0) {
        setWarehouses(payload.warehouses);
      } else {
        await loadWarehouses();
      }

      pushToast('success', `Simulation completed with ${payload.dispatchOrders?.length || 0} dispatch routes`);
    } catch (simulationError) {
      setError(simulationError.message || 'Simulation failed');
      pushToast('error', simulationError.message || 'Simulation failed');
      addCommandLog(`Disaster simulation failed: ${simulationError.message || 'unknown error'}`, 'error');
    } finally {
      setLoadingSimulation(false);
    }
  }, [disasterRadiusKm, epicenter, loadWarehouses, pushToast, simulationSpeedFactor]);

  useEffect(() => {
    return () => {
      // cleanup any running simulated timers when component unmounts
      try {
        Object.values(simulatedTimersRef).forEach((id) => clearInterval(id));
      } catch (e) {
        // ignore
      }
    };
  }, [simulatedTimersRef]);

  function createLinearPositions(sourceCoord, destCoord, steps = 30) {
    const [sLng, sLat] = sourceCoord;
    const [dLng, dLat] = destCoord;
    const pos = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pos.push({ lat: sLat + (dLat - sLat) * t, lng: sLng + (dLng - sLng) * t });
    }
    return pos;
  }

  const startSimulatedTracking = useCallback((dispatchKey, truck, sourceLocation, destinationLocation) => {
    const key = `${dispatchKey}::${truck.truckNumber}`;

    // avoid double-start
    if (simulatedTimersRef[key]) return;

    const sourceCoord = sourceLocation?.coordinates || [0, 0];
    const destCoord = destinationLocation?.coordinates || [0, 0];
    const path = createLinearPositions(sourceCoord, destCoord, 50);
    let idx = 0;

    setSimulatedTrucks((prev) => {
      const existing = prev.find((t) => t.truckId === key);
      if (existing) return prev;
      return [
        ...prev,
        {
          truckId: key,
          label: truck.truckNumber,
          driver: truck.driver,
          position: path[0],
          status: 'simulated',
          etaMinRemaining: Math.round(path.length / 2),
        },
      ];
    });

    const timer = setInterval(() => {
      idx += 1;
      setSimulatedTrucks((prev) => prev.map((t) => {
        if (t.truckId !== key) return t;
        const nextPos = path[Math.min(idx, path.length - 1)];
        return {
          ...t,
          position: nextPos,
          etaMinRemaining: Math.max(0, Math.round((path.length - idx) / 2)),
          status: idx >= path.length - 1 ? 'arrived' : 'in_transit',
        };
      }));

      if (idx >= path.length - 1) {
        clearInterval(simulatedTimersRef[key]);
        delete simulatedTimersRef[key];
      }
    }, 600);

    simulatedTimersRef[key] = timer;
  }, [simulatedTimersRef]);

  const stopSimulatedTracking = useCallback((dispatchKey, truck) => {
    const key = `${dispatchKey}::${truck.truckNumber}`;
    const timer = simulatedTimersRef[key];
    if (timer) {
      clearInterval(timer);
      delete simulatedTimersRef[key];
    }
    setSimulatedTrucks((prev) => prev.filter((t) => t.truckId !== key));
  }, [simulatedTimersRef]);

  const handleReset = useCallback(async () => {
    setDispatchOrders([]);
    setAffectedBreakdown([]);
    setRouteSourceFilterId('');
    setFocusedWarehouseId('');
    setSummary(null);
    setError('');
    setLastTriggeredAt('');
    pushToast('info', 'Scenario view reset');
    await loadWarehouses();
  }, [loadWarehouses, pushToast]);

  const selectedWarehouseHeadroom = useMemo(() => {
    if (!selectedWarehouse) {
      return 0;
    }

    return Math.max(
      0,
      Number(selectedWarehouse.totalCapacityMT || 0) - 100 - Number(selectedWarehouse.currentStockMT || 0)
    );
  }, [selectedWarehouse]);

  const handleSimulationSpeedChange = useCallback((event) => {
    const nextValue = setSimulationSpeedFactor(event.target.value);
    setSimulationSpeedFactorState(nextValue);
    addCommandLog(`Simulation speed set to ${formatSimulationSpeedLabel(nextValue)}`, 'info', {
      speedFactor: nextValue,
      etaCompression: `${Math.round((1 - 1 / nextValue) * 100)}%`,
    });
  }, []);

  const speedPreview = useMemo(() => calculateSimulationEta(459, simulationSpeedFactor), [simulationSpeedFactor]);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_0%_0%,rgba(56,189,248,0.12),transparent_30%),radial-gradient(circle_at_100%_0%,rgba(34,197,94,0.10),transparent_24%),linear-gradient(140deg,#030712_0%,#0f172a_45%,#111827_100%)] text-white">
      <div className="mx-auto flex min-h-screen max-w-[1800px] flex-col gap-5 px-4 py-4 lg:px-6">
        <header className="rounded-[2rem] border border-white/10 bg-slate-900/50 p-6 shadow-[0_30px_90px_-35px_rgba(2,6,23,0.9)] backdrop-blur-xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs text-cyan-100">
                <Factory className="h-3.5 w-3.5" />
                CropShift India Command Center
              </div>
              <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Nationwide disaster logistics dashboard</h1>
              <p className="mt-2 text-sm text-slate-300">
                Evacuate stock above each warehouse safe limit and redistribute to nearby safe warehouses up to capacity minus 100 MT.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3">
                <p className="text-xs text-slate-400">Warehouses</p>
                <p className="text-xl font-bold">{warehouses.length}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3">
                <p className="text-xs text-slate-400">Stock</p>
                <p className="text-xl font-bold">{toFixedNumber(totalStock)} MT</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3">
                <p className="text-xs text-slate-400">Capacity</p>
                <p className="text-xl font-bold">{toFixedNumber(totalCapacity)} MT</p>
              </div>
              <div className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3">
                <p className="text-xs text-red-200/80">Danger Zone</p>
                <p className="text-xl font-bold text-red-100">{dangerCount}</p>
              </div>
            </div>
          </div>
        </header>

        <section className="grid gap-5 lg:grid-cols-[360px,1fr]">
          <aside className="rounded-[2rem] border border-white/10 bg-slate-900/50 p-5 backdrop-blur-xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">Disaster controls</p>
                <p className="text-xs text-slate-400">Click on map to set epicenter then simulate.</p>
              </div>
              <ShieldAlert className="h-5 w-5 text-amber-300" />
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                  <span>Impact radius</span>
                  <span>{disasterRadiusKm} km</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="100"
                  value={disasterRadiusKm}
                  onChange={(event) => setDisasterRadiusKm(Number(event.target.value))}
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-cyan-400"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                  <span>Simulation speed</span>
                  <span>{formatSimulationSpeedLabel(simulationSpeedFactor)}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="100"
                  step="1"
                  value={simulationSpeedFactor}
                  onChange={handleSimulationSpeedChange}
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-fuchsia-400"
                />
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span>1x</span>
                  <span>10x</span>
                  <span>100x</span>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-slate-400">
                  Applies to new simulations and route rebuilds. Example: {speedPreview ? `${toFixedNumber(speedPreview.baseMinutes)} min` : '459.0 min'} becomes {speedPreview ? `${toFixedNumber(speedPreview.adjustedMinutes)} min` : '45.9 min'} at {formatSimulationSpeedLabel(simulationSpeedFactor)}.
                </p>
              </div>

              <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                <p>
                  Epicenter:{' '}
                  {epicenter
                    ? `${toFixedNumber(epicenter.lat, 4)}, ${toFixedNumber(epicenter.lng, 4)}`
                    : 'Not selected (default India center)'}
                </p>
              </div>

              <button
                type="button"
                disabled={loadingSimulation}
                onClick={handleTriggerDisaster}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 via-orange-500 to-amber-400 px-5 py-3 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <AlertTriangle className="h-4 w-4" />
                {loadingSimulation ? 'Simulating...' : 'Simulate Disaster'}
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10"
              >
                <RefreshCcw className="h-4 w-4" />
                Reset View
              </button>
            </div>

            {summary ? (
              <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/70 p-4">
                <p className="text-sm font-semibold">Dispatch summary</p>
                <div className="mt-3 space-y-2 text-xs text-slate-300">
                  <div className="flex items-center justify-between">
                    <span>Evacuation required</span>
                    <span>{toFixedNumber(summary.totalEvacuationRequiredMT)} MT</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Dispatched</span>
                    <span>{toFixedNumber(summary.totalDispatchedMT)} MT</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Undistributed</span>
                    <span>{toFixedNumber(summary.undistributedPayload_MT)} MT</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Total trucks</span>
                    <span>{summary.totalTrucksRequired || 0}</span>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-xs text-slate-300">
              <div className="flex items-center justify-between">
                <span>Live truck stream</span>
                <span className={wsConnected ? 'text-emerald-300' : 'text-amber-300'}>{wsConnected ? 'Connected' : 'Connecting'}</span>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span>Tracked trucks</span>
                <span>{trucks.length}</span>
              </div>
              {lastTriggeredAt ? <p className="mt-2 text-slate-400">Last simulation: {lastTriggeredAt}</p> : null}
            </div>
          </aside>

          <div className="rounded-[2.2rem] border border-white/10 bg-slate-900/50 p-3 shadow-[0_35px_100px_-35px_rgba(2,6,23,0.95)] backdrop-blur-xl">
            <div className="grid h-full min-h-[40rem] gap-4 lg:grid-cols-[2fr,1fr]">
              <div className="relative min-h-[40rem]">
                <div className="pointer-events-none absolute left-7 top-7 z-[450] flex flex-wrap gap-2">
                  <div className="pointer-events-auto rounded-full border border-white/20 bg-slate-900/80 px-3 py-1 text-[11px] font-medium text-slate-100 backdrop-blur">
                    Routes: {visibleDispatchOrders.length}
                  </div>
                  {routeSourceFilterId ? (
                    <button
                      type="button"
                      onClick={() => setRouteSourceFilterId('')}
                      className="pointer-events-auto rounded-full border border-cyan-300/40 bg-cyan-500/20 px-3 py-1 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/30"
                    >
                      Show all routes
                    </button>
                  ) : null}
                </div>
                <MapVisualLayer
                  warehouses={warehouses}
                  epicenter={epicenter}
                  disasterRadiusKm={disasterRadiusKm}
                  dispatchOrders={visibleDispatchOrders}
                  onMapClick={handleMapClick}
                  onWarehouseClick={setSelectedWarehouseId}
                  trucks={enrichedTrucks}
                  focusedWarehouse={focusedWarehouse}
                  autoFitRoutes={Boolean(routeSourceFilterId)}
                />
              </div>

              <aside className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/70">
                <div className="border-b border-white/10 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">Warehouse Capacity Feed</p>
                      <p className="mt-1 text-xs text-slate-400">Nationwide stock, safe limit and headroom</p>
                    </div>
                    <Warehouse className="h-4 w-4 text-cyan-300" />
                  </div>
                </div>

                {selectedWarehouse ? (
                  <div className="border-b border-white/10 bg-cyan-500/10 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{selectedWarehouse.name}</p>
                        <p className="mt-1 text-xs text-slate-300">{selectedWarehouse.address || 'No address available'}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedWarehouseId('')}
                        className="rounded-lg border border-white/10 p-1.5 text-slate-200 hover:bg-white/10"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-200">
                      <div className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                        <p className="text-slate-400">Type</p>
                        <p>{selectedWarehouse.type}</p>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                        <p className="text-slate-400">Status</p>
                        <p>{getStatusMeta(selectedWarehouse.status).label}</p>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                        <p className="text-slate-400">Safe stock limit</p>
                        <p>{toFixedNumber(selectedWarehouse.safeStockLimitMT)} MT</p>
                      </div>
                      <div className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                        <p className="text-slate-400">Headroom to cap-100</p>
                        <p>{toFixedNumber(selectedWarehouseHeadroom)} MT</p>
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="max-h-[40rem] space-y-3 overflow-y-auto p-4">
                  {loadingWarehouses ? (
                    <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3 text-sm text-slate-300">
                      Loading warehouses...
                    </div>
                  ) : (
                    warehouses.map((warehouse) => (
                      <WarehouseCapacityRow
                        key={String(warehouse._id || warehouse.id)}
                        warehouse={warehouse}
                        selected={selectedWarehouseId === String(warehouse._id || warehouse.id)}
                        onSelect={setSelectedWarehouseId}
                      />
                    ))
                  )}
                </div>

                <div className="border-t border-white/10 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">Fleet tracker</p>
                      <p className="text-xs text-slate-400">Live trucks and route progress</p>
                    </div>
                    <SignalHigh className={`h-4 w-4 ${wsConnected ? 'text-emerald-300' : 'text-amber-300'}`} />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                      <p className="text-slate-400">Live trucks</p>
                      <p className="mt-1 text-lg font-bold">{truckStats.total}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                      <p className="text-slate-400">In transit</p>
                      <p className="mt-1 text-lg font-bold text-cyan-200">{truckStats.inTransit}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                      <p className="text-slate-400">Arrived</p>
                      <p className="mt-1 text-lg font-bold text-emerald-200">{truckStats.arrived}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                      <p className="text-slate-400">Urgent</p>
                      <p className="mt-1 text-lg font-bold text-amber-200">{truckStats.urgent}</p>
                    </div>
                  </div>

                  <div className="mt-4 max-h-[34rem] space-y-2 overflow-y-auto pr-1">
                    {enrichedTrucks.map((truck) => {
                      const statusMeta = getTruckStatusMeta(truck.status);
                      const dispatch = dispatchByTruckId.get(String(truck.truckId));

                      return (
                        <div key={truck.truckId} className="rounded-2xl border border-white/10 bg-slate-950/70 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <Truck className="h-4 w-4 text-fuchsia-300" />
                                <p className="truncate text-sm font-semibold text-white">{truck.truckId}</p>
                              </div>
                              <p className="mt-1 truncate text-[11px] text-slate-400">{truck.routeLabel}</p>
                            </div>
                            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badge}`}>{statusMeta.label}</span>
                          </div>

                          <div className="mt-3 h-2 rounded-full bg-white/10">
                            <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400" style={{ width: `${truck.progress || 0}%` }} />
                          </div>

                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{truck.driverName || 'Driver not available'}</span>
                            <span>{Number.isFinite(Number(truck.etaMinRemaining)) ? `${Math.max(0, Math.round(truck.etaMinRemaining))} min ETA` : 'ETA unknown'}</span>
                          </div>

                          {Number.isFinite(Number(truck.originalEstimatedTravelTimeMin)) && truck.simulationSpeedFactor > 1 ? (
                            <p className="mt-1 text-[11px] text-slate-500">
                              Reduced from {toFixedNumber(truck.originalEstimatedTravelTimeMin)} min by {formatSimulationSpeedLabel(truck.simulationSpeedFactor)} simulation.
                            </p>
                          ) : null}

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {dispatch ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setRouteSourceFilterId(String(dispatch.sourceWarehouseId));
                                  setSelectedWarehouseId(String(dispatch.sourceWarehouseId));
                                  setFocusedWarehouseId(String(dispatch.sourceWarehouseId));
                                  setExpandedDispatchKey(`${dispatch.sourceWarehouseId}-${dispatch.destinationWarehouseId}-0`);
                                }}
                                className="rounded-lg border border-cyan-300/40 bg-cyan-500/15 px-2 py-1 text-[11px] text-cyan-100 hover:bg-cyan-500/25"
                              >
                                Focus route
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => {
                                if (!dispatch) return;
                                const truckObj = dispatch.trucks?.find((item) => String(item.truckNumber) === String(truck.truckId));
                                if (truckObj) {
                                  setTruckModal({ truck: truckObj, order: dispatch });
                                }
                              }}
                              disabled={!dispatch}
                              className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Details
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Fleet pulse</p>
                <p className="mt-1 text-lg font-semibold">{truckStats.active} active trucks</p>
              </div>
              <Activity className="h-5 w-5 text-cyan-300" />
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Avg ETA</p>
                <p className="mt-1 text-lg font-semibold">{truckStats.avgEta ? `${toFixedNumber(truckStats.avgEta)} min` : '—'}</p>
              </div>
              <Clock3 className="h-5 w-5 text-amber-300" />
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Routes tracked</p>
                <p className="mt-1 text-lg font-semibold">{dispatchOrders.length}</p>
              </div>
              <Route className="h-5 w-5 text-fuchsia-300" />
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Map focus</p>
                <p className="mt-1 text-lg font-semibold">{selectedWarehouse ? selectedWarehouse.name : 'Choose a warehouse'}</p>
              </div>
              <MapPinned className="h-5 w-5 text-emerald-300" />
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
            <p className="text-sm font-semibold">Recent dispatch orders</p>
            {routeSourceFilterId ? (
              <div className="mt-2 flex items-center justify-between rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
                <span>
                  Filtered by source: {affectedBreakdown.find((x) => String(x.sourceWarehouseId) === routeSourceFilterId)?.sourceName || 'Selected warehouse'}
                </span>
                <button
                  type="button"
                  onClick={() => setRouteSourceFilterId('')}
                  className="rounded-md border border-cyan-300/40 px-2 py-1 hover:bg-cyan-500/20"
                >
                  Clear
                </button>
              </div>
            ) : null}
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto text-xs">
              {visibleDispatchOrders.length ? (
                visibleDispatchOrders.map((order, index) => {
                  const key = `${order.sourceWarehouseId}-${order.destinationWarehouseId}-${index}`;
                  const expanded = expandedDispatchKey === key;

                  return (
                    <div key={key} className="rounded-xl border border-white/10 bg-slate-950/70 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium">{order.sourceName} to {order.destinationName}</p>
                          <p className="mt-1 text-slate-400">{toFixedNumber(order.distanceKm)} km</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">{toFixedNumber(order.cargoWeight_MT)} MT</p>
                          <p className="text-slate-400">{order.trucksNeeded} trucks</p>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="text-xs text-slate-400">Route metadata</div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedDispatchKey((cur) => (cur === key ? '' : key))}
                            className="rounded-md border border-white/15 px-2 py-1 text-[11px] hover:bg-white/10"
                          >
                            {expanded ? 'Hide trucks' : 'Show trucks'}
                          </button>
                        </div>
                      </div>

                      {expanded ? (
                        <div className="mt-3 space-y-2 border-t border-white/5 pt-3">
                          {Array.isArray(order.trucks) && order.trucks.length ? (
                            order.trucks.map((truck) => (
                              <div key={truck.truckNumber} className="flex items-center justify-between rounded-md border border-white/5 bg-slate-900/40 p-2 text-xs">
                                <div>
                                  <p className="font-medium">{truck.truckNumber}</p>
                                  <p className="text-slate-400">{truck.driver?.name} • {truck.driver?.phone}</p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-100">
                                    Auto-tracked
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setTruckModal({ truck, order })}
                                    className="rounded-md border px-2 py-1 text-[11px] hover:bg-white/10"
                                  >
                                    Details
                                  </button>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className="text-slate-400 text-xs">No trucks data for this dispatch</p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <p className="text-slate-400">No dispatches yet. Trigger a simulation to generate routes.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">Affected warehouses evacuation</p>
              <div className="inline-flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAffectedSortMode('pending')}
                  className={`rounded-full border px-2 py-1 ${affectedSortMode === 'pending' ? 'border-cyan-300/60 bg-cyan-500/20 text-cyan-100' : 'border-white/15 text-slate-300 hover:bg-white/10'}`}
                >
                  Pending desc
                </button>
                <button
                  type="button"
                  onClick={() => setAffectedSortMode('trucks')}
                  className={`rounded-full border px-2 py-1 ${affectedSortMode === 'trucks' ? 'border-cyan-300/60 bg-cyan-500/20 text-cyan-100' : 'border-white/15 text-slate-300 hover:bg-white/10'}`}
                >
                  Trucks desc
                </button>
              </div>
            </div>
            <div className="mt-3 max-h-64 overflow-auto">
              {sortedAffectedBreakdown.length ? (
                <table className="w-full text-left text-xs text-slate-200">
                  <thead className="sticky top-0 bg-slate-900/95 text-slate-400">
                    <tr>
                      <th className="px-2 py-2 font-medium">Warehouse</th>
                      <th className="px-2 py-2 font-medium">Required</th>
                      <th className="px-2 py-2 font-medium">Dispatched</th>
                      <th className="px-2 py-2 font-medium">Pending</th>
                      <th className="px-2 py-2 font-medium">Trucks</th>
                      <th className="px-2 py-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedAffectedBreakdown.map((item) => (
                      <tr key={String(item.sourceWarehouseId)} className={`border-t border-white/10 ${routeSourceFilterId === String(item.sourceWarehouseId) ? 'bg-cyan-500/10' : ''}`}>
                        <td className="px-2 py-2 align-top">
                          <p className="font-medium text-white">{item.sourceName}</p>
                          <p className="text-[11px] text-slate-400">Safe: {toFixedNumber(item.sourceSafeLimitMT)} MT</p>
                        </td>
                        <td className="px-2 py-2">{toFixedNumber(item.evacuationRequiredMT)} MT</td>
                        <td className="px-2 py-2 text-emerald-300">{toFixedNumber(item.dispatchedMT)} MT</td>
                        <td className={`px-2 py-2 ${Number(item.pendingMT) > 0 ? 'text-amber-300' : 'text-slate-300'}`}>
                          {toFixedNumber(item.pendingMT)} MT
                        </td>
                        <td className="px-2 py-2">{item.trucksRequired || 0}</td>
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const sourceId = String(item.sourceWarehouseId);
                                setSelectedWarehouseId(sourceId);
                                setFocusedWarehouseId(sourceId);
                                pushToast('info', `Focused map on ${item.sourceName}`);
                              }}
                              className="rounded-md border border-white/15 px-2 py-1 text-[11px] hover:bg-white/10"
                            >
                              Focus
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const sourceId = String(item.sourceWarehouseId);
                                setRouteSourceFilterId((current) => (current === sourceId ? '' : sourceId));
                              }}
                              className={`rounded-md border px-2 py-1 text-[11px] ${routeSourceFilterId === String(item.sourceWarehouseId) ? 'border-cyan-300/60 bg-cyan-500/20 text-cyan-100' : 'border-white/15 hover:bg-white/10'}`}
                            >
                              {routeSourceFilterId === String(item.sourceWarehouseId) ? 'Unfilter' : 'Filter'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-slate-400">No affected warehouse data yet. Run a simulation.</p>
              )}
            </div>
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.2fr,0.8fr]">
          <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">Command Log</p>
                <p className="text-xs text-slate-400">Live operational feed with auto-scroll</p>
              </div>
              <button
                type="button"
                onClick={() => clearCommandLogs()}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
              >
                Clear log
              </button>
            </div>

            <div
              ref={logScrollRef}
              className="mt-4 h-64 overflow-y-auto rounded-2xl border border-white/10 bg-black/60 p-4 font-mono text-[11px] leading-5 text-emerald-200 shadow-inner"
            >
              {commandLogs.length ? (
                commandLogs.map((entry) => {
                  const colorClass =
                    entry.level === 'error'
                      ? 'text-red-300'
                      : entry.level === 'warning'
                        ? 'text-amber-200'
                        : entry.level === 'success'
                          ? 'text-emerald-200'
                          : 'text-cyan-200';

                  return (
                    <div key={entry.id} className="mb-2 border-b border-white/5 pb-2 last:mb-0 last:border-b-0 last:pb-0">
                      <div className="flex items-center justify-between gap-3">
                        <span className={`uppercase tracking-[0.25em] ${colorClass}`}>{entry.level}</span>
                        <span className="text-slate-500">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <p className="mt-1 text-slate-100">{entry.message}</p>
                      {entry.meta && Object.keys(entry.meta).length ? (
                        <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-400">
                          {Object.entries(entry.meta).map(([key, value]) => (
                            <span key={`${entry.id}-${key}`} className="rounded-full border border-white/10 bg-white/5 px-2 py-1">
                              <span className="text-slate-500">{key}</span>: {formatLogValue(value)}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <div className="flex h-full items-center justify-center text-slate-500">Waiting for events...</div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
            <p className="text-sm font-semibold">Operational summary</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-200">
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-slate-400">Live trucks</p>
                <p className="mt-1 text-lg font-bold">{truckStats.total}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-slate-400">In transit</p>
                <p className="mt-1 text-lg font-bold text-cyan-200">{truckStats.inTransit}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-slate-400">Urgent</p>
                <p className="mt-1 text-lg font-bold text-amber-200">{truckStats.urgent}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="text-slate-400">Routes tracked</p>
                <p className="mt-1 text-lg font-bold">{dispatchOrders.length}</p>
              </div>
            </div>
          </div>
        </section>

        {error ? (
          <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-100">{error}</div>
        ) : null}
      </div>

      <ToastStack toasts={toasts} onDismiss={removeToast} />
      {/* Truck detail modal */}
      {truckModal ? (
        <div className="fixed inset-0 z-[1000] flex items-end justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setTruckModal(null)} />
          <div className="relative z-[1010] mb-8 w-full max-w-2xl rounded-2xl bg-slate-900/80 border border-white/10 p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-slate-300">Truck details</p>
                <h3 className="mt-1 text-lg font-semibold">{truckModal.truck.truckNumber}</h3>
                <p className="text-xs text-slate-400">{truckModal.truck.driver?.name} • {truckModal.truck.driver?.phone}</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setTruckModal(null)} className="rounded-md border px-2 py-1">Close</button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-200">
              <div className="rounded-lg border border-white/5 bg-slate-800/40 p-3">
                <p className="text-xs text-slate-400">Driver license</p>
                <p>{truckModal.truck.driver?.license || '-'}</p>
              </div>
              <div className="rounded-lg border border-white/5 bg-slate-800/40 p-3">
                <p className="text-xs text-slate-400">Assigned route</p>
                <p>{truckModal.order.sourceName} → {truckModal.order.destinationName}</p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-100">
                Trucks are auto-tracked by default. Use route detail to inspect reroutes.
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
