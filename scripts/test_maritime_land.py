import unittest

from maritime_land import (
    assign_holes,
    classify,
    clip_polyline,
    clip_ring,
    coastline_land,
    is_sunken,
    is_underground,
    touches_water,
    multipolygon_rings,
    signed_area,
    open_ring,
)

RECT = (0.0, 0.0, 10.0, 10.0)


def land_at(land, water, x, y):
    return classify(x, y, [{"pts": r} for r in land], [{"pts": r} for r in water])


class Underground(unittest.TestCase):
    def test_tunnels_and_negative_layers_are_underground(self):
        self.assertTrue(is_underground({"tunnel": "yes"}))
        self.assertTrue(is_underground({"tunnel": "culvert"}))
        self.assertTrue(is_underground({"location": "underground"}))
        self.assertTrue(is_sunken({"layer": "-1"}))
        self.assertTrue(is_sunken({"layer": "-2;-1"}))
        self.assertFalse(is_sunken({"layer": "-1", "cutting": "yes"}))
        self.assertFalse(is_sunken({"layer": "-1", "tunnel": "yes"}))

    def test_sunken_way_is_dropped_only_over_water(self):
        land = [{"pts": [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]}]
        water = [{"pts": [[4, -1], [6, -1], [6, 11], [4, 11], [4, -1]]}]
        self.assertTrue(touches_water([[1, 5], [9, 5]], land, water))
        self.assertFalse(touches_water([[1, 5], [3, 5]], land, water))

    def test_surface_ways_stay(self):
        self.assertFalse(is_underground({}))
        self.assertFalse(is_underground({"tunnel": "no"}))
        self.assertFalse(is_underground({"layer": "1", "bridge": "yes"}))
        self.assertFalse(is_underground({"layer": "0"}))
        self.assertFalse(is_underground({"tunnel": "building_passage"}))


class Clipping(unittest.TestCase):
    def test_polyline_leaving_and_reentering_splits_in_two(self):
        runs = clip_polyline([[-5, 5], [5, 5], [5, 15], [8, 15], [8, 5], [15, 5]], RECT)
        self.assertEqual(len(runs), 2)
        self.assertEqual(runs[0][0], [0.0, 5.0])
        self.assertEqual(runs[1][-1], [10.0, 5.0])

    def test_ring_is_clipped_to_rect(self):
        ring = clip_ring([[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]], RECT)
        self.assertAlmostEqual(abs(signed_area(open_ring(ring))), 25.0)


class CoastlineLand(unittest.TestCase):
    def test_mainland_north_of_a_coast_running_west(self):
        # Land on the left: walking east along y=4 puts land to the north.
        land, water = coastline_land([[[-2, 4], [12, 4]]], RECT, default_land=False)
        self.assertEqual(land_at(land, water, 5, 8), "land")
        self.assertEqual(land_at(land, water, 5, 1), "water")

    def test_harbour_channel_cut_into_land_stays_water(self):
        # Coast runs east along y=3 but dips a channel north up to y=8 between x=4..6.
        coast = [[-2, 3], [4, 3], [4, 8], [6, 8], [6, 3], [12, 3]]
        land, water = coastline_land([coast], RECT, default_land=False)
        self.assertEqual(land_at(land, water, 5, 6), "water")  # inside the channel
        self.assertEqual(land_at(land, water, 2, 6), "land")
        self.assertEqual(land_at(land, water, 8, 6), "land")
        self.assertEqual(land_at(land, water, 5, 9), "land")  # head of the channel

    def test_island_ring_counter_clockwise_is_land(self):
        island = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]
        land, water = coastline_land([island], RECT, default_land=False)
        self.assertEqual(land_at(land, water, 5, 5), "land")
        self.assertEqual(land_at(land, water, 1, 1), "water")

    def test_two_pieces_close_along_the_box(self):
        # A strait running north-south: west bank coast goes north, east bank goes south.
        west = [[3, -2], [3, 12]]
        east = [[7, 12], [7, -2]]
        land, water = coastline_land([west, east], RECT, default_land=False)
        self.assertEqual(land_at(land, water, 1, 5), "land")
        self.assertEqual(land_at(land, water, 9, 5), "land")
        self.assertEqual(land_at(land, water, 5, 5), "water")

    def test_no_coastline_uses_default(self):
        land, water = coastline_land([], RECT, default_land=True)
        self.assertEqual(land_at(land, water, 5, 5), "land")
        land, water = coastline_land([], RECT, default_land=False)
        self.assertEqual(land_at(land, water, 5, 5), "water")


class WaterRelations(unittest.TestCase):
    def test_island_inside_river_multipolygon_stays_land(self):
        nodes = {1: [0, 0], 2: [10, 0], 3: [10, 10], 4: [0, 10], 5: [4, 4], 6: [6, 4], 7: [6, 6], 8: [4, 6]}
        ways = {"a": [1, 2, 3], "b": [3, 4, 1], "i": [5, 6, 7, 8, 5]}
        outers, inners = multipolygon_rings([("outer", "a"), ("outer", "b"), ("inner", "i")], ways)
        self.assertEqual(len(outers), 1)
        polys = assign_holes([[nodes[n] for n in o] for o in outers], [[nodes[n] for n in i] for i in inners])
        water = [{"pts": o, "holes": h} for o, h in polys]
        land = [{"pts": [[-1, -1], [11, -1], [11, 11], [-1, 11], [-1, -1]]}]
        self.assertEqual(classify(5, 5, land, water), "land")
        self.assertEqual(classify(2, 2, land, water), "water")


class BuildMapLayers(unittest.TestCase):
    """End to end on a tiny synthetic Overpass answer (no network)."""

    def answer(self):
        from fetch_maritime_scene import build_map_layers  # noqa: F401
        n = lambda i, lon, lat: {"type": "node", "id": i, "lon": lon, "lat": lat}
        w = lambda i, nds, **tags: {"type": "way", "id": i, "nodes": nds, "tags": tags}
        els = [
            # river 4..6 east, crossing the whole scene north-south
            n(1, 4, -1), n(2, 6, -1), n(3, 6, 11), n(4, 4, 11),
            # island inside the river (multipolygon inner ring)
            n(5, 4.8, 4.8), n(6, 5.2, 4.8), n(7, 5.2, 5.2), n(8, 4.8, 5.2),
            # an east-west road with a tunnel under the river, plus an on-land underpass
            n(10, 1, 3), n(11, 3.9, 3), n(12, 6.1, 3), n(13, 9, 3),
            n(20, 1, 7), n(21, 3, 7), n(22, 7, 7), n(23, 9, 7),
            w(100, [1, 2, 3]), w(101, [3, 4, 1]), w(102, [5, 6, 7, 8, 5]),
            {"type": "relation", "id": 900, "tags": {"type": "multipolygon", "natural": "water", "water": "river"},
             "members": [{"type": "way", "ref": 100, "role": "outer"}, {"type": "way", "ref": 101, "role": "outer"},
                         {"type": "way", "ref": 102, "role": "inner"}]},
            w(200, [10, 11], highway="primary"),
            w(201, [11, 12], highway="primary", tunnel="yes", layer="-1"),
            w(202, [12, 13], highway="primary"),
            w(210, [20, 21], highway="secondary", layer="-1"),   # underpass on land: kept
            w(211, [21, 22], highway="secondary", layer="-1"),   # sunken across the river: dropped
            w(220, [20, 23], railway="subway", tunnel="yes"),
        ]
        return {"elements": els}

    def test_tunnels_dropped_land_default_and_island_hole(self):
        from fetch_maritime_scene import build_map_layers
        cfg = {"bbox": (0, 0, 10, 10), "waterMode": "canal_waterways"}
        layers, stats = build_map_layers(self.answer(), cfg)
        land = layers["landPolygons"]
        water = layers["waterPolygons"]
        self.assertEqual(classify(2, 5, land, water), "land")
        self.assertEqual(classify(5, 2, land, water), "water")
        self.assertEqual(classify(5, 5, land, water), "land")  # island
        roads = [r["pts"] for r in layers["roads"]]
        self.assertEqual(len(roads), 3)  # two surface primaries + the on-land underpass
        self.assertFalse(any(touches_water(r, land, water) for r in roads))
        self.assertEqual(layers["railways"], [])
        self.assertEqual(stats["tunnelRoads"], 1)
        self.assertEqual(stats["tunnelRails"], 1)
        self.assertEqual(stats["sunkenOverWater"], 1)
        self.assertEqual(stats["waterHoles"], 1)


if __name__ == "__main__":
    unittest.main()
