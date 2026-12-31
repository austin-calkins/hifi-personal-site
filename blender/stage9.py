"""Builds the stage 9 model: the homelab server rack.

Run from the repository root:

    blender --background --factory-startup --python blender/stage9.py

It writes public/models/server_rack.glb and blender/stage9.blend, replacing both.
If you edit the .blend by hand, export from Blender (with "Apply Modifiers" on)
and stop rerunning this.

Things to look at in the .blend:

- Array modifiers: each rail has one square hole and the vents one slat, and the
  modifier repeats it. They are left unapplied.
- Linked duplicates: the disk shelf's 24 drive caddies share one mesh. Edit one
  in edit mode and they all change.

The status lights are not in the model. They blink, so they are code, in
src/scene/rack.ts, and the rack's size and units are in src/scene/layout.json.
Keep the front of each unit where it is, or the lights will sink into it or
float.

Units are metres and Z is up. The origin is the middle of the rack's base and
the front faces -Y. The site decides where it stands.
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stage2 import LAYOUT, ROOT, box, cylinder, join, loft, material  # noqa: E402

RACK = LAYOUT["rack"]
WIDTH, HEIGHT, DEPTH = RACK["width"], RACK["height"], RACK["depth"]
FRONT = -DEPTH / 2
FACE_W = 0.44
# Unit faces stop this far back from the front of the frame.
FACE_Y = FRONT + 0.01


def unit(name):
    """Where a unit's bottom is, how tall it is, and its middle."""
    bottom, height = RACK["units"][name]["y"], RACK["units"][name]["height"]
    return bottom, height, bottom + height / 2


def array(obj, count, step):
    """Repeats the object `count` times, `step` apart."""
    modifier = obj.modifiers.new("Array", "ARRAY")
    modifier.count = count
    modifier.use_relative_offset = False
    modifier.use_constant_offset = True
    modifier.constant_offset_displace = step
    return obj


def cable(points, mat, radius=0.0045, sides=8):
    """A tube along a smooth curve from the first point to the last."""
    a, b, c, d = (Vector(p) for p in points)

    def at(t):
        u = 1 - t
        return a * u ** 3 + b * 3 * u * u * t + c * 3 * u * t * t + d * t ** 3

    rings = []
    for i in range(17):
        t = i / 16
        ahead = at(min(t + 0.01, 1)) - at(max(t - 0.01, 0))
        turn = ahead.normalized().to_track_quat("Z", "Y")
        rings.append([at(t) + turn @ Vector((math.cos(k) * radius, math.sin(k) * radius, 0))
                      for k in (math.tau * n / sides for n in range(sides))])
    return loft(rings, mat)


def chassis(name, bottom, height, face, mats):
    """The box behind a unit's face, and the ears that hold it to the rails."""
    middle = bottom + height / 2
    parts = [box((FACE_W - 0.02, DEPTH - 0.04, height - 0.012), (0, 0.01, middle), mats["case"], bevel=0.002),
             box((FACE_W, 0.012, height - 0.008), (0, FACE_Y + 0.006, middle), face, bevel=0.0025)]
    for s in (-1, 1):
        for z in (-1, 1):
            parts.append(cylinder(0.004, 0.004, (s * 0.21, FACE_Y - 0.001, middle + z * (height / 2 - 0.014)),
                                  mats["metal"], axis="Y", segments=10))
    return join(name, parts, (0, 0, 0))


def frame(mats):
    parts = []
    for x in (-1, 1):
        for y in (-1, 1):
            parts.append(box((0.025, 0.025, HEIGHT - 0.02),
                             (x * (WIDTH / 2 - 0.0125), y * (DEPTH / 2 - 0.0125), HEIGHT / 2 + 0.01),
                             mats["frame"], bevel=0.003))
            parts.append(cylinder(0.018, 0.02, (x * (WIDTH / 2 - 0.03), y * (DEPTH / 2 - 0.03), 0.01),
                                  mats["case"], segments=16))
    for z in (0.05, HEIGHT - 0.0125):
        parts.append(box((WIDTH, DEPTH, 0.025), (0, 0, z), mats["frame"], bevel=0.004))
    out = [join("rack_frame", parts, (0, 0, 0))]

    # A rail down each side of the front, with a row of square holes.
    for i, s in enumerate((-1, 1)):
        rail = box((0.016, 0.004, 0.79), (s * 0.228, FRONT + 0.012, 0.47), mats["metal"])
        hole = box((0.007, 0.002, 0.007), (s * 0.228, FRONT + 0.0095, 0.095), mats["black"])
        rail.name, hole.name = f"rail_{i + 1}", f"rail_holes_{i + 1}"
        out += [rail, array(hole, 34, (0, 0, 0.0227))]
    return out


def vents(name, x, z, count, step, height, mats):
    slat = box((0.006, 0.003, height), (x, FACE_Y - 0.001, z), mats["black"])
    slat.name = name
    return array(slat, count, (step, 0, 0))


def ups(mats):
    bottom, height, z = unit("ups")
    parts = [chassis("ups", bottom, height, mats["ups"], mats),
             box((0.1, 0.004, 0.05), (-0.13, FACE_Y - 0.002, z + 0.012), mats["screen"], bevel=0.0015),
             cylinder(0.011, 0.006, (-0.13, FACE_Y - 0.003, z - 0.035), mats["metal"], axis="Y")]
    return parts + [vents("ups_vents", -0.04, z, 16, 0.012, 0.075, mats)]


def disk_shelf(mats):
    """A NetApp DS4246: 24 drive caddies, four across and six high."""
    bottom, height, middle = unit("shelf")
    parts = [chassis("disk_shelf", bottom, height, mats["face"], mats)]
    caddy = join("caddy_1", [
        box((0.085, 0.006, 0.032), (0, FACE_Y - 0.002, 0), mats["black"], bevel=0.0015),
        box((0.012, 0.006, 0.024), (-0.033, FACE_Y - 0.005, 0), mats["metal"], bevel=0.002),
        box((0.03, 0.003, 0.004), (-0.004, FACE_Y - 0.0055, 0.006), mats["metal"])], (0, 0, 0))
    for n in range(24):
        obj = caddy
        if n:
            obj = bpy.data.objects.new(f"caddy_{n + 1}", caddy.data)
            bpy.context.collection.objects.link(obj)
        obj.location = (-0.14 + (n % 4) * 0.092, 0, middle - 0.095 + (n // 4) * 0.038)
        parts.append(obj)
    return parts


def server(mats):
    """A Dell R720: two rows of drive bays and a small status screen."""
    bottom, height, middle = unit("server")
    parts = [chassis("server", bottom, height, mats["face"], mats)]
    detail = [box((0.05, 0.004, 0.022), (0.145, FACE_Y - 0.002, middle + 0.012), mats["screen"], bevel=0.0015),
              cylinder(0.007, 0.006, (0.145, FACE_Y - 0.003, middle - 0.024), mats["metal"], axis="Y")]
    for row in range(2):
        for column in range(4):
            x = -0.155 + column * 0.075
            z = middle - 0.027 + row * 0.054
            detail.append(box((0.069, 0.006, 0.048), (x, FACE_Y - 0.002, z), mats["black"], bevel=0.002))
            detail.append(box((0.045, 0.006, 0.007), (x, FACE_Y - 0.006, z + 0.012), mats["metal"], bevel=0.002))
    return parts + [join("server_front", detail, (0, 0, 0))]


def network(mats):
    """A 24-port switch, and a panel below it that the cables disappear into."""
    bottom, height, switch_z = unit("switch")
    panel_bottom, panel_height, panel_z = unit("cables")
    parts = [chassis("switch", bottom, height, mats["switch"], mats),
             chassis("cable_panel", panel_bottom, panel_height, mats["case"], mats),
             box((0.36, 0.004, 0.018), (0, FACE_Y - 0.001, panel_z), mats["black"])]
    ports = []
    for i in range(12):
        for z in (switch_z - 0.014, switch_z + 0.006):
            ports.append(box((0.018, 0.003, 0.013), (-0.17 + i * 0.026, FACE_Y - 0.001, z), mats["black"]))
    parts.append(join("ports", ports, (0, 0, 0)))

    cables = []
    for (start, end), color in zip(((0, 1), (2, 2), (4, 6), (7, 5), (9, 10), (11, 11)),
                                   ("blue", "yellow", "blue", "red", "yellow", "blue")):
        x0, x1 = -0.17 + start * 0.026, -0.17 + end * 0.026
        y, out, z = FACE_Y - 0.002, FACE_Y - 0.045, switch_z - 0.014
        cables.append(cable([(x0, y, z), (x0, out, z - 0.015),
                             (x1, out, panel_z + 0.015), (x1, y, panel_z)], mats[color]))
    parts.append(join("cables", cables, (0, 0, 0)))
    return parts


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = {name: material(f"rack_{name}", color, roughness) for name, color, roughness in (
        ("frame", "#474c58", 0.45), ("case", "#2a2d34", 0.55), ("metal", "#a9aebb", 0.35),
        ("black", "#0d0f12", 0.7), ("face", "#70788a", 0.5),
        ("switch", "#4a7096", 0.45), ("ups", "#545965", 0.6), ("screen", "#0d2a33", 0.15),
        ("blue", "#2f74c0", 0.5), ("yellow", "#d6a62b", 0.5), ("red", "#b0392f", 0.5))}

    parts = frame(mats) + ups(mats) + disk_shelf(mats) + server(mats) + network(mats)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public" / "models" / "server_rack.glb"),
        export_format="GLB", use_selection=True, export_apply=True)

    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "stage9.blend"),
                                compress=True)


main()
