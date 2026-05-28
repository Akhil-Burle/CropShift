# Routing Service

This microservice calculates safe truck routes that avoid disaster-blocked graph nodes and edges.

## Endpoints

- `GET /health` - service health check
- `POST /route` - compute a safe route to the best available warehouse
- `POST /graph/restrict` - inspect a graph after removing blocked nodes and edges

## Notes

- The service uses OSMnx for road graph loading and NetworkX for pathfinding.
- In production, replace the in-memory graph cache with a persisted cache or warm-start process.
- Warehouse capacity should be supplied from the backend or a FlexSim feed before route selection.
