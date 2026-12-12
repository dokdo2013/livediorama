"""Build every LiveDiorama vehicle model:  blender -b -P tools/models/build_all.py [-- road rail ships aircraft]"""
import sys, os, importlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ldm

ldm.reset()
only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for mod in ("road", "rail", "ships", "aircraft", "landmarks", "seoul284", "busan_bridge", "sydney_bridge", "opera_house", "erasmus_bridge", "cranes", "changi", "gru", "istanbul", "cdg", "fra", "jfk", "towers_a", "panama_canal", "la_bridges", "nyc_gct", "london_stp", "koehlbrand_bridge", "stonecutters_bridge", "elbphilharmonie", "rail_landmarks_b", "busan_passenger_terminal", "yard_equipment"):
    if only and mod not in only:
        continue
    try:
        m = importlib.import_module(mod)
    except ModuleNotFoundError as e:
        if e.name == mod:
            print("skip", mod)
            continue
        raise
    m.build()
