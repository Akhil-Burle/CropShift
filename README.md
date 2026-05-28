# CropShift

CropShift is a disaster management and agricultural logistics platform that reroutes agricultural trucks away from disaster zones to safe warehouses with available capacity.

## Scaffolded Services

- Backend: Node.js/Express with MongoDB and GeoJSON warehouse and disaster-zone schemas.
- Routing service: Python microservice using OSMnx and NetworkX to avoid blocked disaster nodes.
- Frontend: React dashboard planned for map visualization with Leaflet or Mapbox.

## Current Layout

- `backend/` - Express app, MongoDB connection, and Mongoose models.
- `services/routing_service/` - FastAPI routing microservice and safe-route logic.

## Next Steps

1. Wire the backend route-planning endpoint to the Python service.
2. Add warehouse capacity ingestion from FlexSim simulation output.
3. Scaffold the React dashboard and map visualization layer.

