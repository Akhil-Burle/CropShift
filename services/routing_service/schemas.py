from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class Coordinate(BaseModel):
    longitude: float
    latitude: float


class WarehouseCandidate(BaseModel):
    warehouse_id: str = Field(..., description="Warehouse document id")
    name: str
    location: Coordinate
    available_capacity: float = Field(..., ge=0)
    total_capacity: float = Field(..., ge=0)
    distance_km: float | None = None


class RouteRequest(BaseModel):
    origin: Coordinate
    destination: Coordinate | None = None
    blocked_nodes: list[int] = Field(default_factory=list)
    blocked_edges: list[tuple[int, int]] = Field(default_factory=list)
    warehouse_candidates: list[WarehouseCandidate] = Field(default_factory=list)
    truck_id: str | None = None
    cargo_type: str | None = None
    cargo_weight_kg: float | None = Field(default=None, ge=0)
    disaster_zone_ids: list[str] = Field(default_factory=list)


class RouteStep(BaseModel):
    node_id: int
    latitude: float
    longitude: float


class RouteResponse(BaseModel):
    route_found: bool
    route_type: Literal['direct', 'warehouse', 'fallback']
    warehouse_id: str | None = None
    warehouse_name: str | None = None
    total_distance_km: float | None = None
    estimated_travel_time_min: float | None = None
    steps: list[RouteStep] = Field(default_factory=list)
    avoided_nodes: list[int] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
