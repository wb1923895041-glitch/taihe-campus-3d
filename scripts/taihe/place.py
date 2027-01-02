"""Where a place on the globe lies in the world of the game: metres east and south of its middle. The plan of the campus (layout.ts) was measured
   from a satellite picture; OFF brings the outline of the school and the middle of 国泰路 in Overture onto it (about 10 m, the picture's own error)."""
import math, numpy as np, shapely
SPAN = 127500 # WORLD_SPAN in roadplan.ts
LON, LAT = 115.610154, 33.164604
MX = 111412.84 * math.cos(math.radians(LAT)) - 93.5 * math.cos(3 * math.radians(LAT)); MY = 111132.92 - 559.82 * math.cos(2 * math.radians(LAT))
OFF = (8, -10)
def P(g): return shapely.transform(g, lambda a: np.c_[(a[:, 0] - LON) * MX + OFF[0], -(a[:, 1] - LAT) * MY + OFF[1]])
