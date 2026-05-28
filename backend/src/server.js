import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { createServer } from 'http';

import { connectDatabase } from './config/db.js';
import disasterRoutes from './routes/disasterRoutes.js';
import { DisasterZone, RouteRequest, Warehouse } from './models/index.js';
import { LiveTruckBroadcaster } from './utils/truckBroadcaster.js';
import { TruckSimulator } from './utils/truckSimulator.js';
import { applySimulationSpeedFactor, normalizeSimulationSpeedFactor } from './utils/simulationSpeed.js';

dotenv.config();

const app = express();
const port = process.env.PORT || 4002;
const mongoUri = process.env.MONGO_URI;

app.use(cors());
app.use(express.json());

app.get('/health', (_request, response) => {
  response.json({ ok: true, service: 'cropshift-backend' });
});

app.get('/api/warehouses', async (_request, response, next) => {
  try {
    const warehouses = await Warehouse.find().sort({ updatedAt: -1 });
    response.json(warehouses);
  } catch (error) {
    next(error);
  }
});

app.get('/api/disaster-zones', async (_request, response, next) => {
  try {
    const zones = await DisasterZone.find({ active: true }).sort({ severity: -1 });
    response.json(zones);
  } catch (error) {
    next(error);
  }
});

app.post('/api/route-requests', async (request, response, next) => {
  try {
    const body = { ...request.body };
    const simulationSpeedFactor = normalizeSimulationSpeedFactor(
      body.speedFactor ?? body.simulationSpeedFactor ?? body.metadata?.simulationSpeedFactor,
      1
    );

    // If caller included a route summary in metadata, compute ETA
    if (body.metadata && body.metadata.routeSummary && body.metadata.routeSummary.estimatedTravelTimeMin) {
      const originalMinutes = Number(
        body.metadata.routeSummary.originalEstimatedTravelTimeMin || body.metadata.routeSummary.estimatedTravelTimeMin || 0
      );
      const minutes = applySimulationSpeedFactor(originalMinutes, simulationSpeedFactor);
      if (Number.isFinite(minutes) && minutes > 0) {
        body.estimatedTravelTimeMin = minutes;
        body.etaAt = new Date(Date.now() + minutes * 60 * 1000);
        body.metadata = {
          ...body.metadata,
          simulationSpeedFactor,
          originalEstimatedTravelTimeMin: originalMinutes,
          routeSummary: {
            ...body.metadata.routeSummary,
            estimatedTravelTimeMin: minutes,
            originalEstimatedTravelTimeMin: originalMinutes,
            simulationSpeedFactor,
          },
        };
      }
    }

    const createdRequest = await RouteRequest.create(body);
    response.status(201).json(createdRequest);
  } catch (error) {
    next(error);
  }
});

app.get('/api/route-requests', async (_request, response, next) => {
  try {
    const reqs = await RouteRequest.find().sort({ createdAt: -1 }).limit(200).lean();
    response.json(reqs);
  } catch (error) {
    next(error);
  }
});

// List trucks (route requests) with driver info and destination details
app.get('/api/trucks', async (_request, response, next) => {
  try {
    const reqs = await RouteRequest.find()
      .sort({ createdAt: -1 })
      .limit(500)
      .populate('destinationWarehouseId', 'name code location')
      .lean();

    const trucks = reqs.map((r) => ({
      id: r._id,
      truckId: r.truckId,
      status: r.routingStatus,
      etaAt: r.etaAt,
      estimatedTravelTimeMin: r.estimatedTravelTimeMin,
      cargoWeightKg: r.cargoWeightKg,
      destination: r.destinationWarehouseId,
      origin: r.origin,
      metadata: r.metadata,
      createdAt: r.createdAt,
    }));

    response.json(trucks);
  } catch (error) {
    next(error);
  }
});

// Start a truck simulation by truckId (convenience endpoint)
app.post('/api/start-truck-simulation-by-truck/:truckId', async (request, response, next) => {
  try {
    const { truckId } = request.params;
    const found = await RouteRequest.findOne({ truckId }).lean();
    if (!found) {
      return response.status(404).json({ message: 'RouteRequest for truck not found' });
    }

    // Build a simple linear polyline from origin to destination
    const origin = found.origin?.coordinates || [77.5946, 12.9716];
    const destWarehouse = await Warehouse.findById(found.destinationWarehouseId).lean();
    const dest = destWarehouse?.location?.coordinates || origin;
    const speedFactor = normalizeSimulationSpeedFactor(request.body?.speedFactor ?? found.metadata?.simulationSpeedFactor, 1);

    // create points as {lat,lng}
    const createLine = (s, d, steps = 40) => {
      const [sLng, sLat] = s;
      const [dLng, dLat] = d;
      const points = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        points.push({ lat: sLat + (dLat - sLat) * t, lng: sLng + (dLng - sLng) * t });
      }
      return points;
    };

    const polyline = createLine(origin, dest, 60);
    const estimatedTravelTimeMin = applySimulationSpeedFactor(
      Number(found.metadata?.routeSummary?.originalEstimatedTravelTimeMin || found.estimatedTravelTimeMin || found.metadata?.estimatedTravelTimeMin || 30),
      speedFactor
    );

    if (!simulator) {
      return response.status(500).json({ message: 'Simulator not initialized' });
    }

    await simulator.startSimulation(found._id, polyline, estimatedTravelTimeMin);
    response.json({ message: 'Server simulation started', truckId: found.truckId, routeRequestId: found._id });
  } catch (error) {
    next(error);
  }
});

app.use('/api', disasterRoutes);

app.use((error, _request, response, _next) => {
  const statusCode = error.statusCode || 500;
  response.status(statusCode).json({
    message: error.message || 'Unexpected server error',
  });
});

// Global truck broadcaster and simulator instances
let broadcaster = null;
let simulator = null;

// Endpoint to start truck simulation for a route request
app.post('/api/start-truck-simulation/:routeRequestId', async (request, response, next) => {
  try {
    const { routeRequestId } = request.params;
    const { polyline } = request.body;
    const speedFactor = normalizeSimulationSpeedFactor(request.body?.speedFactor ?? 1, 1);
    const baseMinutes = Number(request.body?.originalEstimatedTravelTimeMin ?? request.body?.estimatedTravelTimeMin ?? 30);
    const estimatedTravelTimeMin = applySimulationSpeedFactor(baseMinutes, speedFactor);

    if (!simulator) {
      throw new Error('Simulator not initialized');
    }

    await simulator.startSimulation(routeRequestId, polyline, estimatedTravelTimeMin);
    response.json({ message: 'Truck simulation started', routeRequestId });
  } catch (error) {
    next(error);
  }
});

// Endpoint to stop truck simulation
app.post('/api/stop-truck-simulation/:truckId', async (request, response, next) => {
  try {
    const { truckId } = request.params;

    if (!simulator) {
      throw new Error('Simulator not initialized');
    }

    simulator.stopSimulation(truckId);
    response.json({ message: 'Truck simulation stopped', truckId });
  } catch (error) {
    next(error);
  }
});

// Endpoint to seed database with test data
app.post('/api/seed', async (request, response, next) => {
  try {
    const warehouses = [
      {
        name: 'Central Hub',
        type: 'Cold',
        location: { type: 'Point', coordinates: [77.5946, 12.9716] }, // Bengaluru center
        totalCapacityMT: 1000,
        currentStockMT: 450,
        status: 'Operational',
      },
      {
        name: 'North Warehouse',
        type: 'Dry',
        location: { type: 'Point', coordinates: [77.6, 13.1] }, // North
        totalCapacityMT: 500,
        currentStockMT: 250,
        status: 'Operational',
      },
      {
        name: 'South Warehouse',
        type: 'FCI',
        location: { type: 'Point', coordinates: [77.5, 12.8] }, // South
        totalCapacityMT: 750,
        currentStockMT: 600,
        status: 'Operational',
      },
      {
        name: 'East Warehouse',
        type: 'Cold',
        location: { type: 'Point', coordinates: [77.8, 12.95] }, // East
        totalCapacityMT: 600,
        currentStockMT: 300,
        status: 'Operational',
      },
      {
        name: 'West Warehouse',
        type: 'Dry',
        location: { type: 'Point', coordinates: [77.3, 12.95] }, // West
        totalCapacityMT: 550,
        currentStockMT: 400,
        status: 'Operational',
      },
      {
        name: 'NE Corner Hub',
        type: 'FCI',
        location: { type: 'Point', coordinates: [77.75, 13.05] }, // Northeast
        totalCapacityMT: 800,
        currentStockMT: 500,
        status: 'Operational',
      },
    ];

    await Warehouse.deleteMany({});
    const createdWarehouses = await Warehouse.insertMany(warehouses);

    response.json({
      message: 'Database seeded successfully',
      warehousesCreated: createdWarehouses.length,
    });
  } catch (error) {
    next(error);
  }
});

async function startServer() {
  await connectDatabase(mongoUri);

  // Create HTTP server for WebSocket support
  const httpServer = createServer(app);

  // Initialize WebSocket broadcaster and truck simulator
  broadcaster = new LiveTruckBroadcaster(httpServer);
  simulator = new TruckSimulator(broadcaster);

  // Make broadcaster available to controllers if needed
  app.locals.broadcaster = broadcaster;
  app.locals.simulator = simulator;

  httpServer.listen(port, () => {
    console.log(`CropShift backend listening on port ${port} with WebSocket support`);
  });

  // Graceful shutdown
  process.on('SIGINT', () => {
    simulator.stopAllSimulations();
    httpServer.close(() => {
      console.log('Server closed');
      process.exit(0);
    });
  });
}

startServer().catch((error) => {
  console.error('Failed to start backend:', error);
  process.exit(1);
});
