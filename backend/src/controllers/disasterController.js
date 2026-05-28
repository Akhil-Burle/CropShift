import { DisasterZone, RouteRequest, Warehouse } from '../models/index.js';
import { getSafeRoutePolyline } from '../utils/routingBridge.js';
import { applySimulationSpeedFactor, normalizeSimulationSpeedFactor } from '../utils/simulationSpeed.js';

const TRUCK_CAPACITY_MT = 20;
const DESTINATION_BUFFER_MT = 100;
const DEFAULT_SAFE_STOCK_LIMIT_MT = 200;

function toRadians(radiusKm) {
  return radiusKm / 6378.1;
}

function roundTo2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getDispatchableToDestination(warehouse) {
  const targetMaxStock = Number(warehouse.totalCapacityMT || 0) - DESTINATION_BUFFER_MT;
  const currentStock = Number(warehouse.currentStockMT || 0);
  return Math.max(0, targetMaxStock - currentStock);
}

function getEvacuationNeed(warehouse) {
  const currentStock = Number(warehouse.currentStockMT || 0);
  const safeLimit = Number(warehouse.safeStockLimitMT ?? DEFAULT_SAFE_STOCK_LIMIT_MT);
  return Math.max(0, currentStock - safeLimit);
}

function buildDisasterGeometry(center, radiusKm, segments = 24) {
  const [centerLongitude, centerLatitude] = center.coordinates;
  const latitudeRadiusDegrees = radiusKm / 110.574;
  const longitudeRadiusDegrees = radiusKm / (111.32 * Math.max(0.1, Math.cos((centerLatitude * Math.PI) / 180)));
  const ring = [];

  for (let index = 0; index <= segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    ring.push([
      centerLongitude + Math.cos(angle) * longitudeRadiusDegrees,
      centerLatitude + Math.sin(angle) * latitudeRadiusDegrees,
    ]);
  }

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

function asCoordinatePair(point) {
  const coordinates = point?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length !== 2) {
    return null;
  }

  return {
    latitude: Number(coordinates[1]),
    longitude: Number(coordinates[0]),
  };
}

function normalizePolyline(polyline) {
  if (!Array.isArray(polyline)) {
    return [];
  }

  return polyline
    .map((point) => ({
      lat: Number(point?.lat ?? point?.latitude),
      lng: Number(point?.lng ?? point?.longitude),
    }))
    .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
}

function buildFallbackRouteSummary(startPoint, endPoint) {
  const polyline = normalizePolyline([
    { lat: startPoint.latitude, lng: startPoint.longitude },
    { lat: endPoint.latitude, lng: endPoint.longitude },
  ]);

  const deltaLat = endPoint.latitude - startPoint.latitude;
  const deltaLng = endPoint.longitude - startPoint.longitude;
  const distanceKm = Math.sqrt(deltaLat ** 2 + deltaLng ** 2) * 111;

  return {
    routeFound: true,
    distanceKm: roundTo2(distanceKm),
    estimatedTravelTimeMin: roundTo2((distanceKm / 35) * 60),
    polyline,
    source: startPoint,
    destination: endPoint,
  };
}

async function buildRouteSummary(startPoint, endPoint) {
  try {
    const summary = await getSafeRoutePolyline(startPoint, endPoint);
    if (summary && Array.isArray(summary.polyline) && summary.polyline.length) {
      return {
        ...summary,
        polyline: normalizePolyline(summary.polyline),
      };
    }
  } catch (error) {
    // fall through to fallback route
  }

  return buildFallbackRouteSummary(startPoint, endPoint);
}

function combineRouteSegments(firstSegment, secondSegment) {
  const left = normalizePolyline(firstSegment);
  const right = normalizePolyline(secondSegment);

  if (!left.length) return right;
  if (!right.length) return left;

  return [...left.slice(0, -1), ...right];
}

async function findNearestSafeWarehouses(sourceWarehouse, destinationIds) {
  if (!destinationIds.length) {
    return [];
  }

  return Warehouse.aggregate([
    {
      $geoNear: {
        near: {
          type: 'Point',
          coordinates: sourceWarehouse.location.coordinates,
        },
        distanceField: 'distanceMeters',
        spherical: true,
        query: {
          _id: { $in: destinationIds },
          status: 'Operational',
        },
      },
    },
    {
      $addFields: {
        distanceKm: { $divide: ['$distanceMeters', 1000] },
      },
    },
    {
      $project: {
        distanceMeters: 0,
      },
    },
  ]);
}

export async function triggerDisaster(req, res, next) {
  try {
    const { latitude, longitude, radiusKm } = req.body;
    const simulationSpeedFactor = normalizeSimulationSpeedFactor(
      req.body?.speedFactor ?? req.body?.simulationSpeedFactor ?? req.body?.metadata?.simulationSpeedFactor,
      1
    );

    const parsedLatitude = Number(latitude);
    const parsedLongitude = Number(longitude);
    const parsedRadiusKm = Number(radiusKm);

    if (
      Number.isNaN(parsedLatitude) ||
      Number.isNaN(parsedLongitude) ||
      Number.isNaN(parsedRadiusKm) ||
      parsedRadiusKm <= 0
    ) {
      return res.status(400).json({
        message: 'latitude, longitude, and radiusKm must be valid positive numbers',
      });
    }

    const disasterCenter = {
      type: 'Point',
      coordinates: [parsedLongitude, parsedLatitude],
    };

    const disasterRadiusRadians = toRadians(parsedRadiusKm);

    const affectedWarehouses = await Warehouse.find({
      location: {
        $geoWithin: {
          $centerSphere: [disasterCenter.coordinates, disasterRadiusRadians],
        },
      },
    }).lean();

    if (!affectedWarehouses.length) {
      return res.status(200).json({
        message: 'No warehouses found in the affected radius',
        affectedWarehouses: 0,
        dispatchOrders: [],
        affectedBreakdown: [],
        safeWarehouses: [],
        summary: {
          totalAffectedStockMT: 0,
          totalEvacuationRequiredMT: 0,
          totalDispatchedMT: 0,
          undistributedPayload_MT: 0,
          totalTrucksRequired: 0,
          totalRoutes: 0,
        },
      });
    }

    const affectedIds = affectedWarehouses.map((warehouse) => warehouse._id);

    await Warehouse.updateMany(
      { _id: { $in: affectedIds } },
      { $set: { status: 'Danger_Zone' } }
    );

    const allCandidateDestinations = await Warehouse.find({
      _id: { $nin: affectedIds },
      status: 'Operational',
    }).lean();

    const destinationState = new Map();
    for (const destination of allCandidateDestinations) {
      destinationState.set(String(destination._id), {
        ...destination,
        remainingReceivableMT: getDispatchableToDestination(destination),
      });
    }

    const dispatchOrders = [];
    const warehouseStockDelta = new Map();
    const affectedBreakdownState = new Map();

    let totalEvacuationRequiredMT = 0;
    let totalDispatchedMT = 0;
    let totalTrucksRequired = 0;

    for (const sourceWarehouse of affectedWarehouses) {
      const sourceId = String(sourceWarehouse._id);
      const sourceSafeLimitMT = Number(sourceWarehouse.safeStockLimitMT ?? DEFAULT_SAFE_STOCK_LIMIT_MT);
      let remainingToEvacuate = getEvacuationNeed(sourceWarehouse);

      affectedBreakdownState.set(sourceId, {
        sourceWarehouseId: sourceWarehouse._id,
        sourceName: sourceWarehouse.name,
        sourceCode: sourceWarehouse.code,
        sourceSafeLimitMT,
        stockBeforeMT: roundTo2(Number(sourceWarehouse.currentStockMT || 0)),
        evacuationRequiredMT: roundTo2(remainingToEvacuate),
        dispatchedMT: 0,
        pendingMT: 0,
        trucksRequired: 0,
        routeCount: 0,
      });

      totalEvacuationRequiredMT += remainingToEvacuate;

      if (remainingToEvacuate <= 0) {
        continue;
      }

      const activeDestinationIds = Array.from(destinationState.values())
        .filter((warehouse) => warehouse.remainingReceivableMT > 0)
        .map((warehouse) => warehouse._id);

      if (!activeDestinationIds.length) {
        continue;
      }

      const nearestSafeWarehouses = await findNearestSafeWarehouses(sourceWarehouse, activeDestinationIds);

      for (const destination of nearestSafeWarehouses) {
        if (remainingToEvacuate <= 0) {
          break;
        }

        const destinationId = String(destination._id);
        const destinationSnapshot = destinationState.get(destinationId);

        if (!destinationSnapshot || destinationSnapshot.remainingReceivableMT <= 0) {
          continue;
        }

        const transferableMT = Math.min(remainingToEvacuate, destinationSnapshot.remainingReceivableMT);

        if (transferableMT <= 0) {
          continue;
        }

        const dispatchMT = roundTo2(transferableMT);
        const trucksNeeded = Math.ceil(dispatchMT / TRUCK_CAPACITY_MT);

        const routeSummary = await buildRouteSummary(
          {
            latitude: sourceWarehouse.location.coordinates[1],
            longitude: sourceWarehouse.location.coordinates[0],
          },
          {
            latitude: destination.location.coordinates[1],
            longitude: destination.location.coordinates[0],
          }
        );

        dispatchOrders.push({
          sourceWarehouseId: sourceWarehouse._id,
          sourceName: sourceWarehouse.name,
          sourceCode: sourceWarehouse.code,
          sourceSafeLimitMT,
          sourceLocation: sourceWarehouse.location,
          destinationWarehouseId: destination._id,
          destinationName: destination.name,
          destinationCode: destination.code,
          destinationLocation: destination.location,
          routeSummary,
          cargoWeight_MT: dispatchMT,
          trucksNeeded,
          // generate simple test trucks with driver info
          trucks: Array.from({ length: trucksNeeded }).map((_, tIndex) => ({
            truckNumber: `EV-${String(sourceWarehouse.code || 'SRC').slice(0,3)}-${String(destination.code || 'DST').slice(0,3)}-${Date.now()}-${tIndex + 1}-${Math.floor(Math.random() * 9000) + 1000}`,
            driver: {
              name: ['Ravi Kumar', 'Sita Sharma', 'Amit Joshi', 'Radha Patel', 'Sunil Mehta'][Math.floor(Math.random() * 5)],
              phone: `+91${Math.floor(700000000 + Math.random() * 899999999)}`,
              license: `DL${Math.floor(100000 + Math.random() * 899999)}`,
            },
            status: 'queued',
            lastKnownLocation: sourceWarehouse.location,
          })),
          truckCapacity_MT: TRUCK_CAPACITY_MT,
          distanceKm: roundTo2(Number(destination.distanceKm || 0)),
          status: 'pending',
        });

        remainingToEvacuate = roundTo2(remainingToEvacuate - dispatchMT);
        destinationSnapshot.remainingReceivableMT = roundTo2(destinationSnapshot.remainingReceivableMT - dispatchMT);

        warehouseStockDelta.set(
          String(sourceWarehouse._id),
          roundTo2((warehouseStockDelta.get(String(sourceWarehouse._id)) || 0) - dispatchMT)
        );

        warehouseStockDelta.set(
          destinationId,
          roundTo2((warehouseStockDelta.get(destinationId) || 0) + dispatchMT)
        );

        totalDispatchedMT = roundTo2(totalDispatchedMT + dispatchMT);
        totalTrucksRequired += trucksNeeded;

        const breakdown = affectedBreakdownState.get(sourceId);
        if (breakdown) {
          breakdown.dispatchedMT = roundTo2(breakdown.dispatchedMT + dispatchMT);
          breakdown.trucksRequired += trucksNeeded;
          breakdown.routeCount += 1;
        }
      }

      const finalBreakdown = affectedBreakdownState.get(sourceId);
      if (finalBreakdown) {
        finalBreakdown.pendingMT = roundTo2(
          Math.max(0, finalBreakdown.evacuationRequiredMT - finalBreakdown.dispatchedMT)
        );
      }
    }

    const warehouseIdsToUpdate = Array.from(warehouseStockDelta.keys());

    if (warehouseIdsToUpdate.length) {
      const warehousesToUpdate = await Warehouse.find({ _id: { $in: warehouseIdsToUpdate } });

      const bulkUpdates = warehousesToUpdate.map((warehouse) => {
        const delta = Number(warehouseStockDelta.get(String(warehouse._id)) || 0);
        const nextStock = Math.max(0, roundTo2(Number(warehouse.currentStockMT || 0) + delta));
        const status = nextStock >= Number(warehouse.totalCapacityMT || 0) ? 'Full' : warehouse.status;

        return {
          updateOne: {
            filter: { _id: warehouse._id },
            update: {
              $set: {
                currentStockMT: nextStock,
                status,
              },
            },
          },
        };
      });

      if (bulkUpdates.length) {
        await Warehouse.bulkWrite(bulkUpdates);
      }
    }

    const undistributedPayloadMT = roundTo2(Math.max(0, totalEvacuationRequiredMT - totalDispatchedMT));

    const disasterZone = await DisasterZone.create({
      name: `Simulated - ${new Date().toISOString()}`,
      hazardType: 'other',
      severity: 4,
      center: disasterCenter,
      radiusKm: parsedRadiusKm,
      geometry: buildDisasterGeometry(disasterCenter, parsedRadiusKm),
      active: true,
      source: 'simulation',
      metadata: {
        totalAffectedWarehouses: affectedWarehouses.length,
        totalEvacuationRequiredMT,
        totalDispatchedMT,
        totalTrucksRequired,
        undistributedPayloadMT,
      },
      startAt: new Date(),
    });

    if (dispatchOrders.length) {
      // create one RouteRequest per truck so each truck can be tracked independently
          const routeRequests = [];

      for (const [dIndex, dispatch] of dispatchOrders.entries()) {
        const trucks = Array.isArray(dispatch.trucks) ? dispatch.trucks : [];
        const originalEstimatedTravelTimeMin = Number(dispatch.routeSummary?.originalEstimatedTravelTimeMin || dispatch.routeSummary?.estimatedTravelTimeMin || 0);
        const adjustedEstimatedTravelTimeMin = applySimulationSpeedFactor(originalEstimatedTravelTimeMin, simulationSpeedFactor);

        dispatch.originalEstimatedTravelTimeMin = originalEstimatedTravelTimeMin;
        dispatch.simulationSpeedFactor = simulationSpeedFactor;
        dispatch.routeSummary = {
          ...dispatch.routeSummary,
          originalEstimatedTravelTimeMin,
          estimatedTravelTimeMin: adjustedEstimatedTravelTimeMin,
          simulationSpeedFactor,
        };

        trucks.forEach((truck, tIndex) => {
          routeRequests.push({
            truckId: truck.truckNumber,
            origin: dispatch.sourceLocation,
            destinationWarehouseId: dispatch.destinationWarehouseId,
            cargoType: 'evacuation',
            cargoWeightKg: Math.round((dispatch.cargoWeight_MT / Math.max(1, trucks.length)) * 1000),
            priority: 'high',
            routingStatus: 'processing',
            notes: `Auto-created from disaster simulation ${disasterZone._id}`,
            estimatedTravelTimeMin: adjustedEstimatedTravelTimeMin,
            etaAt: new Date(Date.now() + adjustedEstimatedTravelTimeMin * 60 * 1000),
            metadata: {
              driver: truck.driver,
              sourceWarehouseId: dispatch.sourceWarehouseId,
              sourceName: dispatch.sourceName,
              destinationName: dispatch.destinationName,
              trucksNeeded: dispatch.trucksNeeded,
              distanceKm: dispatch.distanceKm,
              truckCapacityMT: TRUCK_CAPACITY_MT,
              routeSummary: dispatch.routeSummary,
              dispatchIndex: dIndex,
              truckIndex: tIndex,
              originalEstimatedTravelTimeMin,
              simulationSpeedFactor,
            },
          });
        });
      }

      if (routeRequests.length) {
        const createdRouteRequests = await RouteRequest.insertMany(routeRequests);

        const simulator = req.app?.locals?.simulator;
        if (simulator) {
          for (const createdRequest of createdRouteRequests) {
            const routeSummary = createdRequest.metadata?.routeSummary;
            if (!routeSummary || !Array.isArray(routeSummary.polyline) || !routeSummary.polyline.length) {
              continue;
            }

            // eslint-disable-next-line no-await-in-loop
            await simulator.startSimulation(createdRequest._id, routeSummary.polyline, routeSummary.estimatedTravelTimeMin);
          }
        }
      }
    }

    const latestWarehouses = await Warehouse.find().sort({ updatedAt: -1 }).lean();

    const safeWarehouses = Array.from(destinationState.values())
      .filter((warehouse) => warehouse.remainingReceivableMT > 0)
      .map((warehouse) => ({
        _id: warehouse._id,
        name: warehouse.name,
        code: warehouse.code,
        location: warehouse.location,
        remainingReceivableMT: roundTo2(warehouse.remainingReceivableMT),
      }));

    const affectedBreakdown = Array.from(affectedBreakdownState.values()).map((row) => ({
      ...row,
      stockAfterMT: roundTo2(Math.max(0, row.stockBeforeMT - row.dispatchedMT)),
    }));

    return res.status(200).json({
      message: 'Disaster triggered and evacuation plan generated',
      disasterZoneId: disasterZone._id,
      affectedWarehouses: affectedWarehouses.length,
      dispatchOrders,
      affectedBreakdown,
      safeWarehouses,
      routePolyline: [],
      warehouses: latestWarehouses,
      summary: {
        totalAffectedStockMT: roundTo2(
          affectedWarehouses.reduce((sum, warehouse) => sum + Number(warehouse.currentStockMT || 0), 0)
        ),
        totalEvacuationRequiredMT: roundTo2(totalEvacuationRequiredMT),
        totalDispatchedMT: roundTo2(totalDispatchedMT),
        undistributedPayload_MT: undistributedPayloadMT,
        totalTrucksRequired,
        totalRoutes: dispatchOrders.length,
        truckCapacityMT: TRUCK_CAPACITY_MT,
        destinationBufferMT: DESTINATION_BUFFER_MT,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function rerouteTruckForDangerZone(req, res, next) {
  try {
    const { routeRequestId } = req.params;
    const { radiusKm } = req.body;
    const simulationSpeedFactor = normalizeSimulationSpeedFactor(
      req.body?.speedFactor ?? req.body?.simulationSpeedFactor ?? 1,
      1
    );

    const parsedRadiusKm = Number(radiusKm || 3);
    if (!Number.isFinite(parsedRadiusKm) || parsedRadiusKm <= 0) {
      return res.status(400).json({ message: 'radiusKm must be a positive number' });
    }

    const routeRequest = await RouteRequest.findById(routeRequestId).populate('destinationWarehouseId', 'name location').lean();
    if (!routeRequest) {
      return res.status(404).json({ message: 'Route request not found' });
    }

    const sourcePoint = asCoordinatePair(routeRequest.origin);
    const destinationPoint = asCoordinatePair(routeRequest.destinationWarehouseId?.location);

    if (!sourcePoint || !destinationPoint) {
      return res.status(400).json({ message: 'Route endpoints are not valid' });
    }

    const existingRoute = normalizePolyline(routeRequest.metadata?.routeSummary?.polyline);
    const midpoint = existingRoute.length
      ? existingRoute[Math.floor(existingRoute.length / 2)]
      : { lat: (sourcePoint.latitude + destinationPoint.latitude) / 2, lng: (sourcePoint.longitude + destinationPoint.longitude) / 2 };

    const dangerZone = await DisasterZone.create({
      name: `Route danger zone - ${routeRequest.truckId}`,
      hazardType: 'route_block',
      severity: 3,
      center: {
        type: 'Point',
        coordinates: [midpoint.lng, midpoint.lat],
      },
      radiusKm: parsedRadiusKm,
      geometry: buildDisasterGeometry({ type: 'Point', coordinates: [midpoint.lng, midpoint.lat] }, parsedRadiusKm),
      active: true,
      source: 'manual-route-reroute',
      metadata: {
        routeRequestId: routeRequest._id,
        truckId: routeRequest.truckId,
      },
      startAt: new Date(),
    });

    const latShift = sourcePoint.latitude <= destinationPoint.latitude ? 0.035 : -0.035;
    const lngShift = sourcePoint.longitude <= destinationPoint.longitude ? 0.035 : -0.035;
    const detourPoint = {
      latitude: midpoint.lat + latShift,
      longitude: midpoint.lng + lngShift,
    };

    const firstSegment = await buildRouteSummary(sourcePoint, detourPoint);
    const secondSegment = await buildRouteSummary(detourPoint, destinationPoint);
    const reroutedPolyline = combineRouteSegments(firstSegment.polyline, secondSegment.polyline);

    const combinedDistanceKm = roundTo2(Number(firstSegment.distanceKm || 0) + Number(secondSegment.distanceKm || 0));
    const combinedEtaMin = roundTo2(Number(firstSegment.estimatedTravelTimeMin || 0) + Number(secondSegment.estimatedTravelTimeMin || 0));
    const adjustedCombinedEtaMin = applySimulationSpeedFactor(combinedEtaMin, simulationSpeedFactor);

    await RouteRequest.findByIdAndUpdate(routeRequestId, {
      $set: {
        routingStatus: 'processing',
        estimatedTravelTimeMin: adjustedCombinedEtaMin,
        etaAt: new Date(Date.now() + adjustedCombinedEtaMin * 60 * 1000),
        metadata: {
          ...(routeRequest.metadata || {}),
          simulationSpeedFactor,
          originalEstimatedTravelTimeMin: combinedEtaMin,
          routeSummary: {
            routeFound: true,
            distanceKm: combinedDistanceKm,
            estimatedTravelTimeMin: adjustedCombinedEtaMin,
            originalEstimatedTravelTimeMin: combinedEtaMin,
            simulationSpeedFactor,
            polyline: reroutedPolyline,
            source: firstSegment.source,
            destination: secondSegment.destination,
            reroutedAfterDangerZone: dangerZone._id,
          },
        },
      },
    });

    const simulator = req.app?.locals?.simulator;
    if (simulator) {
      simulator.stopSimulation(routeRequest.truckId);
      await simulator.startSimulation(routeRequestId, reroutedPolyline, adjustedCombinedEtaMin);
    }

    return res.status(200).json({
      message: 'Route rerouted after danger zone creation',
      dangerZoneId: dangerZone._id,
      routeRequestId,
      routeSummary: {
        distanceKm: combinedDistanceKm,
        estimatedTravelTimeMin: adjustedCombinedEtaMin,
        originalEstimatedTravelTimeMin: combinedEtaMin,
        simulationSpeedFactor,
        polyline: reroutedPolyline,
      },
    });
  } catch (error) {
    return next(error);
  }
}
