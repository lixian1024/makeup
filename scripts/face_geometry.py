"""Geometry for local landmark overlays; ratios describe 2D image projections only."""
import math


def ordered_cycle(edges):
    graph = {}
    seen = set()
    for a, b in edges:
        edge = tuple(sorted((a, b)))
        if a == b or edge in seen:
            raise ValueError('Duplicate or self edge')
        seen.add(edge)
        graph.setdefault(a, []).append(b)
        graph.setdefault(b, []).append(a)
    if len(graph) < 3 or any(len(v) != 2 for v in graph.values()):
        raise ValueError('Contour must be a closed cycle')
    start = min(graph)
    result = [start]
    previous, current = start, min(graph[start])
    while current != start:
        if current in result:
            raise ValueError('Repeated vertex')
        result.append(current)
        following = next(v for v in graph[current] if v != previous)
        previous, current = current, following
    if len(result) != len(graph):
        raise ValueError('Disconnected contour')
    return result


def _points(points):
    result = [(float(x), float(y)) for x, y in points]
    if len(result) < 2 or not all(math.isfinite(v) for p in result for v in p):
        raise ValueError('Insufficient or nonfinite points')
    return result


def measure_projected(oval, eye_a, eye_b, lips):
    oval, eye_a, eye_b, lips = map(_points, (oval, eye_a, eye_b, lips))
    center = lambda pts: tuple(sum(p[i] for p in pts) / len(pts) for i in (0, 1))
    eyes = sorted((eye_a, eye_b), key=lambda pts: center(pts)[0])
    ca, cb = map(center, eyes)
    dx, dy = cb[0] - ca[0], cb[1] - ca[1]
    if math.hypot(dx, dy) < 1e-8:
        raise ValueError('Coincident eye centers')
    angle = math.atan2(dy, dx)
    c, s = math.cos(angle), math.sin(angle)
    def aligned(pts):
        return [(x*c+y*s, -x*s+y*c) for x, y in pts]
    def bounds(pts):
        return min(x for x,y in pts), min(y for x,y in pts), max(x for x,y in pts), max(y for x,y in pts)
    ob, ab, bb, lb = map(lambda p: bounds(aligned(p)), (oval, *eyes, lips))
    width, height = ob[2]-ob[0], ob[3]-ob[1]
    eye_width = ((ab[2]-ab[0])+(bb[2]-bb[0]))/2
    mouth_width = lb[2]-lb[0]
    gap = bb[0]-ab[2]
    if min(width, height, eye_width, mouth_width) <= 1e-8 or gap < 0:
        raise ValueError('Degenerate geometry')
    return dict(outline_height_width=height/width,
                eye_gap_mean_eye_width=gap/eye_width,
                mouth_width_outline_width=mouth_width/width,
                eye_line_roll_degrees=math.degrees(angle))


def project_to_report(points, crop, target):
    x0,y0,x1,y1 = crop
    tx,ty,w,h = target
    if min(x1-x0,y1-y0,w,h) <= 0:
        raise ValueError('Invalid image sizes')
    sx,sy = w/(x1-x0), h/(y1-y0)
    if not math.isclose(sx,sy,rel_tol=1e-8):
        raise ValueError('Photo must be resized proportionally')
    return [(tx+(x-x0)*sx,ty+(y-y0)*sy) for x,y in _points(points)]
