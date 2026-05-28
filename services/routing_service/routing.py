from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

import networkx as nx

try:
    import osmnx as ox
except ImportError:  # pragma: no cover - the service can still be imported for scaffolding.
    ox = None

from schemas import Coordinate, RouteResponse, RouteStep, WarehouseCandidate

DEFAULT_SPEED_KPH = 35.0


@dataclass(frozen=True)
class RouteCandidate:
    warehouse: WarehouseCandidate | None
    route: list[int]
    distance_km: float


def load_graph(place_name: str):
    if ox is None:
        raise RuntimeError('osmnx is required to load road networks')

    return ox.graph_from_place(place_name, network_type='drive')


def nearest_node(graph, coordinate: Coordinate) -> int:
    if ox is None:
        raise RuntimeError('osmnx is required to resolve nearest nodes')

    return ox.distance.nearest_nodes(graph, X=coordinate.longitude, Y=coordinate.latitude)


def build_restricted_graph(graph, blocked_nodes: Iterable[int], blocked_edges: Iterable[tuple[int, int]]):
    restricted = graph.copy()
    restricted.remove_nodes_from(set(blocked_nodes))
    restricted.remove_edges_from(set(blocked_edges))
    return restricted


def shortest_route(graph, origin: Coordinate, destination: Coordinate, blocked_nodes=None, blocked_edges=None):
    blocked_nodes = blocked_nodes or []
    blocked_edges = blocked_edges or []
    restricted_graph = build_restricted_graph(graph, blocked_nodes, blocked_edges)

    origin_node = nearest_node(restricted_graph, origin)
    destination_node = nearest_node(restricted_graph, destination)

    route = nx.shortest_path(restricted_graph, origin_node, destination_node, weight='length')
    distance_m = nx.shortest_path_length(restricted_graph, origin_node, destination_node, weight='length')

    return route, distance_m / 1000.0


def route_to_steps(graph, node_ids: list[int]) -> list[RouteStep]:
    steps: list[RouteStep] = []

    for node_id in node_ids:
        node_data = graph.nodes[node_id]
        steps.append(
            RouteStep(
                node_id=node_id,
                latitude=node_data['y'],
                longitude=node_data['x'],
            )
        )

    return steps


def choose_best_warehouse(origin: Coordinate, warehouses: list[WarehouseCandidate]) -> WarehouseCandidate | None:
    viable_warehouses = [warehouse for warehouse in warehouses if warehouse.available_capacity > 0]
    if not viable_warehouses:
        return None

    def score(candidate: WarehouseCandidate) -> tuple[float, float]:
        distance_score = candidate.distance_km if candidate.distance_km is not None else float('inf')
        capacity_penalty = -candidate.available_capacity
        return (distance_score, capacity_penalty)

    return min(viable_warehouses, key=score)


def calculate_safe_route(graph, request) -> RouteResponse:
    best_warehouse = choose_best_warehouse(request.origin, request.warehouse_candidates)

    if best_warehouse is None:
        return RouteResponse(
            route_found=False,
            route_type='fallback',
            avoided_nodes=list(request.blocked_nodes),
            metadata={'reason': 'no_warehouse_with_available_capacity'},
        )

    try:
        route, distance_km = shortest_route(
            graph=graph,
            origin=request.origin,
            destination=best_warehouse.location,
            blocked_nodes=request.blocked_nodes,
            blocked_edges=request.blocked_edges,
        )
    except nx.NetworkXNoPath:
        return RouteResponse(
            route_found=False,
            route_type='fallback',
            warehouse_id=best_warehouse.warehouse_id,
            warehouse_name=best_warehouse.name,
            avoided_nodes=list(request.blocked_nodes),
            metadata={'reason': 'no_path_found'},
        )

    steps = route_to_steps(graph, route)
    estimated_time_min = (distance_km / DEFAULT_SPEED_KPH) * 60.0 if distance_km else None

    return RouteResponse(
        route_found=True,
        route_type='warehouse',
        warehouse_id=best_warehouse.warehouse_id,
        warehouse_name=best_warehouse.name,
        total_distance_km=distance_km,
        estimated_travel_time_min=estimated_time_min,
        steps=steps,
        avoided_nodes=list(request.blocked_nodes),
        metadata={
            'cargo_type': request.cargo_type,
            'truck_id': request.truck_id,
            'warehouse_capacity_remaining': best_warehouse.available_capacity,
        },
    )
