import { Warehouse } from '../models/Warehouse.js';
import { getSafeRoutePolyline } from '../utils/routingBridge.js';

function toRadians(radiusKm) {
  return radiusKm / 6378.1;
}

export async function triggerDisaster(req, res, next) {
  try {
    const { latitude, longitude, radiusKm, sourceLatitude, sourceLongitude, destinationLatitude, destinationLongitude } = req.body;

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

    const affectedResult = await Warehouse.updateMany(
      {
        location: {
          $geoWithin: {
            $centerSphere: [disasterCenter.coordinates, disasterRadiusRadians],
          },
        },
      },
      {
        $set: { status: 'Danger_Zone' },
      }
    );

    const safeWarehouses = await Warehouse.aggregate([
      {
        $geoNear: {
          near: disasterCenter,
          distanceField: 'distanceMeters',
          spherical: true,
          minDistance: parsedRadiusKm * 1000,
          query: {
            status: 'Operational',
            $expr: {
              $lt: ['$currentStockMT', '$totalCapacityMT'],
            },
          },
        },
      },
      {
        $addFields: {
          distanceKm: {
            $divide: ['$distanceMeters', 1000],
          },
        },
      },
      {
        $project: {
          distanceMeters: 0,
        },
      },
    ]);

    const routeSource =
      Number.isFinite(Number(sourceLatitude)) && Number.isFinite(Number(sourceLongitude))
        ? {
            latitude: Number(sourceLatitude),
            longitude: Number(sourceLongitude),
          }
        : {
            latitude: parsedLatitude,
            longitude: parsedLongitude,
          };

    const selectedDestination =
      Number.isFinite(Number(destinationLatitude)) && Number.isFinite(Number(destinationLongitude))
        ? {
            latitude: Number(destinationLatitude),
            longitude: Number(destinationLongitude),
          }
        : safeWarehouses[0]
          ? {
              latitude: safeWarehouses[0].location.coordinates[1],
              longitude: safeWarehouses[0].location.coordinates[0],
            }
          : null;

    let routePolyline = [];
    let routeSummary = null;

    if (selectedDestination) {
      const routeResult = await getSafeRoutePolyline(routeSource, selectedDestination);
      routePolyline = Array.isArray(routeResult?.polyline) ? routeResult.polyline : [];
      routeSummary = {
        distanceKm: routeResult?.distanceKm ?? null,
        estimatedTravelTimeMin: routeResult?.estimatedTravelTimeMin ?? null,
        destination: routeResult?.destination ?? selectedDestination,
      };
    }

    return res.status(200).json({
      message: 'Disaster triggered and warehouses updated successfully',
      affectedWarehouses: affectedResult.modifiedCount,
      safeWarehouses,
      routePolyline,
      routeSummary,
    });
  } catch (error) {
    return next(error);
  }
}
