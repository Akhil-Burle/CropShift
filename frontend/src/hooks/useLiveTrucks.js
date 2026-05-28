import { useEffect, useState, useRef } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4002';
const WS_URL = API_BASE_URL.replace('http://', 'ws://').replace('https://', 'wss://');

function normalizeTruckStatus(status) {
  const value = String(status || '').toLowerCase();

  if (value === 'queued' || value === 'pending') return 'queued';
  if (value === 'in-transit' || value === 'in_transit' || value === 'moving') return 'in_transit';
  if (value === 'arrived') return 'arrived';
  if (value === 'completed' || value === 'done') return 'completed';
  if (value === 'simulated') return 'simulated';

  return value || 'unknown';
}

function normalizeTruck(truck) {
  if (!truck) return null;

  const truckId = String(truck.truckId || truck.id || truck.truckNumber || '').trim();
  if (!truckId) return null;

  const etaMinRemaining = Number.isFinite(Number(truck.etaMinRemaining)) ? Number(truck.etaMinRemaining) : null;
  const lastUpdated = truck.lastUpdated || truck.updatedAt || new Date().toISOString();

  return {
    ...truck,
    truckId,
    status: normalizeTruckStatus(truck.status),
    etaMinRemaining,
    lastUpdated,
    position: truck.position && Number.isFinite(Number(truck.position.lat)) && Number.isFinite(Number(truck.position.lng))
      ? { lat: Number(truck.position.lat), lng: Number(truck.position.lng) }
      : truck.position || null,
  };
}

export function useLiveTrucks() {
  const [trucks, setTrucks] = useState([]);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const shouldReconnectRef = useRef(true);
  const reconnectAttemptsRef = useRef(0);

  const connect = () => {
    try {
      const socket = new WebSocket(WS_URL);
      wsRef.current = socket;

      socket.onopen = () => {
        reconnectAttemptsRef.current = 0;
        setConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          if (data.type === 'init') {
            setTrucks(Array.isArray(data.trucks) ? data.trucks.map(normalizeTruck).filter(Boolean) : []);
            return;
          }

          if (data.type === 'truck-update') {
            const truck = normalizeTruck(data.truck);
            if (!truck) return;

            setTrucks((previous) => {
              const next = previous.filter((item) => item.truckId !== truck.truckId);
              next.push(truck);
              next.sort((left, right) => {
                const leftUpdated = new Date(left.lastUpdated || 0).getTime();
                const rightUpdated = new Date(right.lastUpdated || 0).getTime();
                return rightUpdated - leftUpdated;
              });
              return next;
            });
            return;
          }

          if (data.type === 'truck-completed') {
            const completedTruckId = String(data.truckId || '').trim();
            if (!completedTruckId) return;

            setTrucks((previous) => previous.filter((item) => item.truckId !== completedTruckId));
          }
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      };

      socket.onerror = () => {
        setConnected(false);
      };

      socket.onclose = () => {
        setConnected(false);

        if (!shouldReconnectRef.current) {
          return;
        }

        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
        }

        const delay = Math.min(15000, 1000 * (reconnectAttemptsRef.current + 1));
        reconnectAttemptsRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, delay);
      };
    } catch (error) {
      console.error('Failed to create WebSocket:', error);
    }
  };

  useEffect(() => {
    shouldReconnectRef.current = true;
    connect();

    return () => {
      shouldReconnectRef.current = false;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) {
        wsRef.current.close();
      }
    };
  }, []);

  return { trucks, connected };
}

export default useLiveTrucks;
