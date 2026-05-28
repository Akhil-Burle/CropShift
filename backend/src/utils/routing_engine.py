from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass
from typing import Optional

try:
    import osmnx as ox
    import networkx as nx
    OSMNX_AVAILABLE = True
except ImportError:
    OSMNX_AVAILABLE = False


@dataclass(frozen=True)
class Coordinate:
    latitude: float
    longitude: float


def haversine_km(start: Coordinate, end: Coordinate) -> float:
    earth_radius_km = 6371.0
    lat1 = math.radians(start.latitude)
    lat2 = math.radians(end.latitude)
    delta_lat = math.radians(end.latitude - start.latitude)
    delta_lng = math.radians(end.longitude - start.longitude)

    a = math.sin(delta_lat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lng / 2) ** 2
    return 2 * earth_radius_km * math.asin(math.sqrt(a))


def build_polyline(start: Coordinate, end: Coordinate, segments: int = 12) -> list[dict[str, float]]:
    """Fallback: build a simple curved line between start and end."""
    route = []
    for index in range(segments + 1):
        progress = index / segments
        curve_offset = math.sin(progress * math.pi) * 0.0025
        latitude = start.latitude + (end.latitude - start.latitude) * progress + curve_offset
        longitude = start.longitude + (end.longitude - start.longitude) * progress - curve_offset
        route.append({"lat": latitude, "lng": longitude})
    return route


def osmnx_route(start: Coordinate, end: Coordinate) -> Optional[dict]:
    """Use OSMnx/NetworkX to compute a real road-based route."""
    if not OSMNX_AVAILABLE:
        return None

    try:
        # Get the road network for Bengaluru area (expanded slightly)
        bbox = (13.3, 77.3, 12.7, 77.8)  # north, west, south, east
        graph = ox.graph_from_bbox(bbox[0], bbox[2], bbox[3], bbox[1], network_type='drive', simplify=True)

        # Get nearest nodes to origin and destination
        start_node = ox.nearest_nodes(graph, start.longitude, start.latitude)
        end_node = ox.nearest_nodes(graph, end.longitude, end.latitude)

        # Compute shortest path by length (in meters)
        route_nodes = nx.shortest_path(graph, start_node, end_node, weight='length')
        
        # Extract coordinates from route nodes
        polyline = []
        total_distance_m = 0
        for i, node_id in enumerate(route_nodes):
            node = graph.nodes[node_id]
            polyline.append({"lat": node['y'], "lng": node['x']})
            
            # Accumulate edge lengths
            if i < len(route_nodes) - 1:
                next_node_id = route_nodes[i + 1]
                edge_data = graph[node_id][next_node_id]
                if isinstance(edge_data, dict):
                    total_distance_m += edge_data.get('length', 0)
                else:
                    # Multi-edge case
                    for key in edge_data:
                        total_distance_m += edge_data[key].get('length', 0)

        total_distance_km = total_distance_m / 1000.0
        # Assume average speed of 35 km/h in urban area
        estimated_travel_time_min = (total_distance_km / 35.0) * 60.0 if total_distance_km > 0 else 0.0

        return {
            "routeFound": True,
            "distanceKm": round(total_distance_km, 3),
            "estimatedTravelTimeMin": round(estimated_travel_time_min, 1),
            "polyline": polyline,
            "source": {"latitude": start.latitude, "longitude": start.longitude},
            "destination": {"latitude": end.latitude, "longitude": end.longitude},
        }
    except Exception as e:
        # Fallback to simple route on any error
        return None


def main() -> int:
    if len(sys.argv) != 5:
        print(json.dumps({"routeFound": False, "error": "Expected source and destination coordinates"}))
        return 1

    try:
        source = Coordinate(latitude=float(sys.argv[1]), longitude=float(sys.argv[2]))
        destination = Coordinate(latitude=float(sys.argv[3]), longitude=float(sys.argv[4]))
    except ValueError:
        print(json.dumps({"routeFound": False, "error": "Coordinates must be numeric"}))
        return 1

    # Try OSMnx routing first; fall back to simple route
    result = osmnx_route(source, destination)
    if result:
        print(json.dumps(result))
        return 0

    # Fallback: use simple haversine route
    distance_km = haversine_km(source, destination)
    estimated_travel_time_min = (distance_km / 35.0) * 60.0 if distance_km else 0.0

    payload = {
        "routeFound": True,
        "distanceKm": round(distance_km, 3),
        "estimatedTravelTimeMin": round(estimated_travel_time_min, 1),
        "polyline": build_polyline(source, destination),
        "source": {"latitude": source.latitude, "longitude": source.longitude},
        "destination": {"latitude": destination.latitude, "longitude": destination.longitude},
    }

    print(json.dumps(payload))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

