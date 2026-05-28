from __future__ import annotations

import json
import math
import sys
from dataclasses import dataclass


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
    route = []
    for index in range(segments + 1):
                progress = index / segments
                curve_offset = math.sin(progress * math.pi) * 0.0025
                latitude = start.latitude + (end.latitude - start.latitude) * progress + curve_offset
                longitude = start.longitude + (end.longitude - start.longitude) * progress - curve_offset
                route.append({"lat": latitude, "lng": longitude})
    return route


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
