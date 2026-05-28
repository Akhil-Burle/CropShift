import WebSocket, { WebSocketServer } from 'ws';

export class LiveTruckBroadcaster {
  constructor(server) {
    this.wss = new WebSocketServer({ server });
    this.clients = new Set();
    this.trucks = new Map();

    this.wss.on('connection', (ws) => {
      this.clients.add(ws);

      // Send current truck positions to new client
      ws.send(JSON.stringify({
        type: 'init',
        trucks: Array.from(this.trucks.values()),
      }));

      ws.on('close', () => {
        this.clients.delete(ws);
      });
    });
  }

  // Update a truck's position and broadcast to all clients
  updateTruckPosition(truckId, latitude, longitude, status = 'in-transit', etaMinRemaining = null) {
    const truck = {
      truckId,
      position: { lat: latitude, lng: longitude },
      status,
      etaMinRemaining,
      lastUpdated: new Date().toISOString(),
    };

    this.trucks.set(truckId, truck);

    // Broadcast update to all connected clients
    const msg = JSON.stringify({
      type: 'truck-update',
      truck,
    });

    this.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  }

  completeTruck(truckId) {
    this.trucks.delete(truckId);

    const msg = JSON.stringify({
      type: 'truck-completed',
      truckId,
    });

    this.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(msg);
      }
    });
  }

  getAllTrucks() {
    return Array.from(this.trucks.values());
  }
}

export default LiveTruckBroadcaster;
