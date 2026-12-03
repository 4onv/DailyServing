# Waterloo campus map data

The December 3, 2026 extract covers the main Waterloo campus from Ron Eydt Village to Claudette Millar Hall, including Columbia Icefield. The offline map contains 882 building outlines, 1,772 pedestrian and cycle path segments, 755 road segments, 354 green spaces, 62 water features and 11 rail segments. It includes 60 named campus building anchors. The basemap and anchors work without a location fix or a tile server.

## Sources and accuracy

- © OpenStreetMap contributors. The geographic data in [campus-basemap.js](www/campus-basemap.js) and the building anchors in [campus-data.js](www/campus-data.js) are distributed under the Open Database License 1.0. The map uses a clipped, simplified extract in WGS84 coordinates. The visual basemap includes nearby streets for orientation. [OpenStreetMap copyright](https://www.openstreetmap.org/copyright) · [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- University of Waterloo Food Services identifies each dining outlet’s building. All 28 outlets in the bundled dining directory resolve to 15 buildings. Outlets that share a building share a pin. Building names shown to diners follow Food Services, including DPL for Dana Porter Library and EXP for Health Expansion. [Food Services locations and hours](https://uwaterloo.ca/food-services/locations-and-hours)
- Each anchor is a point inside its mapped footprint. For Village 1 and Ron Eydt Village, the anchor identifies the central building. The 15 dining anchors were independently cross-checked with Waterloo’s building directory and are within 46 metres of its reference points. Distances to buildings are straight-line estimates. Door locations, stairs, accessible entrances and walking routes can change how far someone actually travels. [Waterloo building directory](https://github.com/uWaterloo/Datasets/blob/13b12688c7c74b78fba679511c3ffeae11c7f10d/Buildings/Buildings.csv) · [Official campus map](https://uwaterloo.ca/map/)

## Rebuild the extract

The optional maintainer script requests a fixed campus rectangle from the OpenStreetMap map API. Its input limits are longitude −80.558 to −80.535 and latitude 43.463 to 43.481. It retains public map geometry and the fields used by the interface, and joins venue IDs using Food Services building codes. Run it from the repository root with Python 3 and Shapely 2.x. A saved OSM XML file may be passed as its first argument to reproduce an existing extract.

```sh
python -m pip install "shapely==2.1.2"
python scripts/refresh-campus-map.py
```
