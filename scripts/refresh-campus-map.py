"""Rebuild the offline campus layers with Python 3 and Shapely 2.x.

Usage: python scripts/refresh-campus-map.py [path/to/local-campus.osm]
The default source is the public OpenStreetMap map API. No key is needed.
"""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from urllib.request import Request, urlopen

from shapely import make_valid
from shapely.geometry import LineString, Polygon, box, mapping
from shapely.ops import linemerge, polygonize, unary_union

ROOT = Path(__file__).resolve().parent.parent
WEST, SOUTH, EAST, NORTH = -80.558, 43.463, -80.535, 43.481
CLIP = box(WEST, SOUTH, EAST, NORTH)
API = f"https://api.openstreetmap.org/api/0.6/map?bbox={WEST},{SOUTH},{EAST},{NORTH}"

# Building references on mapped footprints, with current Food Services aliases.
CODES = set("""AL B1 B2 BMH C2 CGR CIF CMH COM CPH CSB DC DPL DWE E2 E3 E5 E6 EC1 EC2
EC3 EC4 EC5 ECH EIT ERC ESC EV1 EV2 EV3 EXP FED GH GSC HH HS LHI M3 MC MHR MKV
ML NH OPT PAC PAS PHY PSE QNC RCH REN REV SCH SLC STC TC UC UTD UWP V1""".split())
ALIASES = {"LIB": ("DPL", "Dana Porter Library"), "AHS": ("EXP", "Health Expansion")}
# These footprints do not carry a short building ref in the OSM source.
BY_NAME = {"Mathematics 3": "M3", "Claudette Millar Hall": "CMH"}
GREEN_LAND = {"grass", "forest", "meadow", "recreation_ground", "village_green"}
GREEN_LEISURE = {"park", "garden", "golf_course", "nature_reserve"}
MAJOR_ROADS = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified",
               "residential", "living_street", "service", "busway"}
PATHS = {"footway", "cycleway", "path", "steps", "pedestrian", "bridleway"}


def classify(tags):
    if tags.get("building") not in {None, "no"}:
        return "building"
    if tags.get("leisure") == "pitch":
        return "pitch"
    if tags.get("amenity") == "parking" and tags.get("parking") not in {"underground", "multi-storey"}:
        return "parking"
    if tags.get("area:highway") or tags.get("area") == "yes" and tags.get("highway") == "pedestrian":
        return "paving"
    if tags.get("natural") == "water" or "waterway" in tags:
        return "water"
    if tags.get("landuse") in GREEN_LAND or tags.get("leisure") in GREEN_LEISURE or tags.get("natural") in {"grassland", "wood", "scrub", "wetland"}:
        return "green"
    if tags.get("railway") in {"rail", "light_rail"}:
        return "rail"
    if tags.get("highway") in MAJOR_ROADS:
        return "road"
    if tags.get("highway") in PATHS:
        return "path"
    return None


def geometries(geometry):
    if geometry.geom_type in {"LineString", "Polygon"}:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from geometries(part)


def quantized(coordinates):
    if isinstance(coordinates[0], (float, int)):
        return [round(x, 6) for x in coordinates]
    return [quantized(part) for part in coordinates]


def write_export(filename, header, exports):
    parts = [header]
    for name, value in exports.items():
        if isinstance(value, dict) and value.get("type") == "FeatureCollection":
            # One map feature per line keeps diffs localized and the release small.
            features = ",\n".join(json.dumps(feature, separators=(",", ":")) for feature in value["features"])
            body = '{"type":"FeatureCollection","features":[\n' + features + '\n]}'
        elif name in {"campusTrees", "campusPlaces"}:
            body = "[\n" + ",\n".join(json.dumps(v, ensure_ascii=False, separators=(",", ":")) for v in value) + "\n]"
        else:
            body = json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True)
        parts.append(f"export const {name} = {body};")
    filename.write_text("\n\n".join(parts) + "\n", encoding="utf-8", newline="\n")


def place_labels(named):
    """Store several true positions so a long street can be labelled in different viewports."""
    result = []
    for (kind, name), shapes in sorted(named.items()):
        positions = []
        polygons = [part for part in shapes if part.geom_type == "Polygon"]
        lines = [part for part in shapes if part.geom_type == "LineString"]
        if polygons:
            point = max(polygons, key=lambda part: part.area).representative_point()
            positions.append([round(point.x, 6), round(point.y, 6), 0])
        elif lines:
            for line in sorted(geometries(linemerge(lines)), key=lambda part: -part.length):
                count = max(1, math.ceil(line.length / .0015))
                for n in range(count):
                    t = (n + .5) / count
                    point = line.interpolate(t, normalized=True)
                    a = line.interpolate(max(0, t - .23 / count), normalized=True)
                    b = line.interpolate(min(1, t + .23 / count), normalized=True)
                    angle = math.degrees(math.atan2(a.y-b.y, (b.x-a.x)*math.cos(math.radians(point.y))))
                    positions.append([round(point.x, 6), round(point.y, 6), round((angle+90) % 180 - 90)])
        if positions:
            result.append({"kind": kind, "name": name, "positions": positions})
    return result


def main():
    if len(sys.argv) > 1:
        root = ET.parse(sys.argv[1]).getroot()
    else:
        request = Request(API, headers={"User-Agent": "DailyServing campus map refresh (github.com/4onv/DailyServing)"})
        with urlopen(request, timeout=90) as response:
            root = ET.parse(response).getroot()

    nodes = {node.get("id"): (float(node.get("lon")), float(node.get("lat"))) for node in root.findall("node")}
    ways = {}
    for way in root.findall("way"):
        coords = [nodes.get(nd.get("ref")) for nd in way.findall("nd")]
        if len(coords) >= 2 and None not in coords:
            ways[way.get("id")] = (coords, {tag.get("k"): tag.get("v") for tag in way.findall("tag")})

    features, anchors = [], {}
    named = defaultdict(list)
    trees = [quantized(nodes[node.get("id")]) for node in root.findall("node")
             if node.find("tag[@k='natural'][@v='tree']") is not None
             and WEST <= nodes[node.get("id")][0] <= EAST and SOUTH <= nodes[node.get("id")][1] <= NORTH]

    def add(tags, geometry):
        kind = classify(tags)
        if not kind or geometry.is_empty or not geometry.intersects(CLIP):
            return
        if not geometry.is_valid:
            geometry = make_valid(geometry)
        clipped = geometry.intersection(CLIP)
        code = None
        if kind == "building":
            ref = BY_NAME.get(tags.get("name")) or tags.get("ref")
            code, name = ALIASES.get(ref, (ref, tags.get("name")))
            if code in CODES and name and geometry.area > 0:
                # An interior point works for a U-shaped footprint whose centroid lies outside.
                point = geometry.representative_point()
                if CLIP.covers(point):
                    anchors[code] = {"code": code, "name": name, "lat": round(point.y, 6), "lng": round(point.x, 6)}

        for part in geometries(clipped.simplify(0.000006, preserve_topology=True)):
            shape = mapping(part)
            properties = {"kind": kind}
            name = tags.get("name")
            if kind in {"road", "path", "water", "green", "pitch"} and name and name != "Break":
                named[kind, name].append(part)
            if kind == "building" and code in CODES:
                properties["code"] = code
            if kind == "road":
                properties["class"] = tags.get("service") or tags["highway"]
                if name == "Ring Road":
                    properties["class"] = "ring"
            if kind == "path":
                properties["class"] = tags.get("footway") or tags["highway"]
            if kind == "green":
                properties["class"] = tags.get("natural") or tags.get("leisure") or tags.get("landuse")
            if kind == "pitch":
                properties["sport"] = tags.get("sport", "")
            features.append({"type": "Feature", "properties": properties,
                             "geometry": {"type": shape["type"], "coordinates": quantized(shape["coordinates"])}})

    members_drawn = set()
    for relation in root.findall("relation"):
        tags = {tag.get("k"): tag.get("v") for tag in relation.findall("tag")}
        if tags.get("type") != "multipolygon" or not classify(tags):
            continue
        rings = {"outer": [], "inner": []}
        ids = []
        for member in relation.findall("member"):
            role, ref = member.get("role") or "outer", member.get("ref")
            if member.get("type") == "way" and role in rings and ref in ways:
                rings[role].append(LineString(ways[ref][0]))
                ids.append(ref)
        shell = unary_union(list(polygonize(rings["outer"])))
        if shell.is_empty:
            continue
        holes = unary_union(list(polygonize(rings["inner"])))
        add(tags, shell.difference(holes))
        members_drawn.update((way_id, classify(tags)) for way_id in ids)

    for ident, (coords, tags) in ways.items():
        kind = classify(tags)
        if not kind or (ident, kind) in members_drawn:
            continue
        if tags.get("indoor") == "yes" or tags.get("tunnel") == "building_passage" and tags.get("level") not in {None, "0"}:
            continue
        # Interior level-specific corridors are outside the outdoor basemap.
        if kind in {"path", "road"} and tags.get("level") not in {None, "0"}:
            continue
        area = kind in {"green", "building", "pitch", "parking", "paving"} or (kind == "water" and tags.get("natural") == "water")
        if area:
            if len(coords) >= 4 and coords[0] == coords[-1]:
                add(tags, Polygon(coords))
        else:
            add(tags, LineString(coords))

    snapshot = (ROOT/"www/waterloo-snapshot.js").read_text(encoding="utf-8")
    dining = json.loads(snapshot.split("export default ", 1)[1].strip().removesuffix(";"))["venues"]
    venues = {}
    for venue in dining:
        match = re.search(r"\(([^()]+)\)$", venue["location"])
        if match and match[1] in anchors:
            venues[venue["id"]] = match[1]
        else:
            print("Omitted outlet without a verified campus anchor:", venue["id"], file=sys.stderr)

    if not features or not {"V1", "SLC", "MKV", "REV", "DC", "CMH"}.issubset(anchors):
        raise ValueError("Incomplete campus extract. Existing map files retained.")
    header = "// OpenStreetMap contributors, ODbL 1.0. See MAP-DATA.md. Generated by scripts/refresh-campus-map.py."
    write_export(ROOT/"www/campus-data.js", header, {
        "campusBounds": [[SOUTH, WEST], [NORTH, EAST]], "campusBuildings": anchors, "venueBuildingCodes": venues})
    write_export(ROOT/"www/campus-basemap.js", header, {"campusFeatures": {"type": "FeatureCollection", "features": features},
                 "campusTrees": trees, "campusPlaces": place_labels(named)})
    print(f"{len(features)} map features, {len(anchors)} campus building anchors, {len(venues)} verified venue links.")


if __name__ == "__main__":
    main()
