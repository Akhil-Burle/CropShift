from __future__ import annotations

from typing import Any

import networkx as nx
from fastapi import FastAPI, HTTPException

from routing import calculate_safe_route, build_restricted_graph, load_graph
from schemas import RouteRequest, RouteResponse

app = FastAPI(title='CropShift Routing Service', version='0.1.0')

# A placeholder graph is kept in-memory for scaffolding. In production this should be
# loaded from OSMnx on startup, cached, and refreshed on a schedule.
GRAPH_CACHE: dict[str, Any] = {'graph': None}


@app.on_event('startup')
def initialize_graph() -> None:
    try:
        GRAPH_CACHE['graph'] = load_graph('Nairobi, Kenya')
    except Exception:
        GRAPH_CACHE['graph'] = nx.MultiDiGraph()


@app.get('/health')
def health() -> dict[str, str]:
    return {'ok': 'true', 'service': 'cropshift-routing-service'}


@app.post('/route', response_model=RouteResponse)
def route(request: RouteRequest) -> RouteResponse:
    graph = GRAPH_CACHE.get('graph')
    if graph is None:
        raise HTTPException(status_code=503, detail='Routing graph is not initialized')

    if graph.number_of_nodes() == 0:
        return RouteResponse(
            route_found=False,
            route_type='fallback',
            avoided_nodes=list(request.blocked_nodes),
            metadata={'reason': 'graph_unavailable'},
        )

    return calculate_safe_route(graph, request)


@app.post('/graph/restrict')
def restrict_graph(payload: dict[str, Any]) -> dict[str, Any]:
    graph = GRAPH_CACHE.get('graph')
    if graph is None:
        raise HTTPException(status_code=503, detail='Routing graph is not initialized')

    restricted = build_restricted_graph(
        graph,
        payload.get('blocked_nodes', []),
        payload.get('blocked_edges', []),
    )

    return {
        'nodes': restricted.number_of_nodes(),
        'edges': restricted.number_of_edges(),
    }
