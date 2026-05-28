import { RouteRequest, Warehouse } from '../models/index.js';

export class TruckSimulator {
  constructor(broadcaster) {
    this.broadcaster = broadcaster;
    this.simulationIntervals = new Map();
  }

  // Start simulating a truck moving along its route
  async startSimulation(routeRequestId, routePolyline, estimatedTravelTimeMin) {
    try {
      const req = await RouteRequest.findById(routeRequestId);
      if (!req) {
        console.error(`RouteRequest ${routeRequestId} not found`);
        return;
      }

      const truckId = req.truckId;
      const totalPoints = routePolyline && routePolyline.length > 0 ? routePolyline.length : 2;
      let currentIndex = 0;
      const totalDurationMs = (estimatedTravelTimeMin || 30) * 60 * 1000;
      const stepIntervalMs = Math.max(500, totalDurationMs / totalPoints);

      const firstPoint = Array.isArray(routePolyline) && routePolyline.length > 0 ? routePolyline[0] : { lat: 12.9716, lng: 77.5946 };
      this.broadcaster.updateTruckPosition(truckId, firstPoint.lat, firstPoint.lng, 'in-transit', Math.max(0, Math.round(estimatedTravelTimeMin || 30)));

      const interval = setInterval(async () => {
        if (currentIndex >= totalPoints) {
          // Trip complete
          clearInterval(interval);
          this.simulationIntervals.delete(truckId);
          this.broadcaster.completeTruck(truckId);

          // Update RouteRequest status
          await RouteRequest.findByIdAndUpdate(routeRequestId, {
            routingStatus: 'completed',
          });
          return;
        }

        // Get current position from polyline
        const polyline = Array.isArray(routePolyline) ? routePolyline : [];
        const point = polyline[Math.min(currentIndex, polyline.length - 1)] || { lat: 12.9716, lng: 77.5946 };
        const progress = currentIndex / totalPoints;
        const etaMinRemaining = Math.max(0, Math.round((1 - progress) * (estimatedTravelTimeMin || 30)));

        // Broadcast truck position
        this.broadcaster.updateTruckPosition(truckId, point.lat, point.lng, 'in-transit', etaMinRemaining);

        currentIndex++;
      }, stepIntervalMs);

      this.simulationIntervals.set(truckId, interval);
    } catch (error) {
      console.error('Error starting truck simulation:', error);
    }
  }

  stopSimulation(truckId) {
    const interval = this.simulationIntervals.get(truckId);
    if (interval) {
      clearInterval(interval);
      this.simulationIntervals.delete(truckId);
    }
  }

  stopAllSimulations() {
    this.simulationIntervals.forEach((interval) => clearInterval(interval));
    this.simulationIntervals.clear();
  }
}

export default TruckSimulator;
