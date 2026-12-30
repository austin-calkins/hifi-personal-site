"""Builds the stage 3 models: the desk and the two monitor casings.

Run from the repository root:

    blender --background --factory-startup --python blender/stage3.py

It writes public/models/<name>.glb and blender/stage3.blend, replacing both.
If you edit the .blend by hand, export from Blender and stop rerunning this.

Open the .blend to see the desk's Bevel and Mirror modifiers, which are left
unapplied, and its UVs and wood texture in the UV Editing workspace.
"""

import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stage2 import DESK_TOP, LAYOUT, ROOT, box, cylinder, join, material  # noqa: E402

DESK_CENTER = (0.0, 1.45, 0.0)
# The wood texture covers this many metres along and across the grain.
WOOD_ALONG, WOOD_ACROSS = 1.6, 0.4


def wood_image(width=1024, height=256):
    """Draws a plank texture with the grain running along U."""
    random = np.random.default_rng(11)

    def noise(cells_x, cells_y):
        """Smooth random values from 0 to 1, stretched over the image."""
        grid = random.random((cells_y + 1, cells_x + 1))
        x = np.linspace(0, cells_x, width, endpoint=False)
        y = np.linspace(0, cells_y, height, endpoint=False)
        xi, yi = x.astype(int), y.astype(int)
        xf, yf = x - xi, (y - yi)[:, None]
        low = grid[yi][:, xi] * (1 - xf) + grid[yi][:, xi + 1] * xf
        high = grid[yi + 1][:, xi] * (1 - xf) + grid[yi + 1][:, xi + 1] * xf
        return low * (1 - yf) + high * yf

    # Growth rings: stripes across the plank, bent by slow noise.
    v = np.linspace(0, 1, height, endpoint=False)[:, None]
    rings = np.abs(np.sin((v * 14 + noise(5, 6) * 2.2) * np.pi)) ** 6
    shade = noise(3, 4) * 0.6 + noise(14, 90) * 0.4
    fine = noise(120, 256) - 0.5

    light = np.array([0x9a, 0x65, 0x39]) / 255
    dark = np.array([0x55, 0x33, 0x1c]) / 255
    mix = np.clip(rings * 0.55 + (shade - 0.5) * 0.9 + 0.2, 0, 1)[..., None]
    rgb = np.clip(light * (1 - mix) + dark * mix + fine[..., None] * 0.07, 0, 1)

    image = bpy.data.images.new("desk_wood", width, height)
    rgba = np.dstack([rgb, np.ones((height, width))]).astype(np.float32)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def textured(name, image, roughness):
    mat = bpy.data.materials.new(name)
    shader = mat.node_tree.nodes["Principled BSDF"]
    texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
    texture.image = image
    mat.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = roughness
    return mat


def unwrap(obj, grain, offset):
    """Box-projects UVs so the grain follows the `grain` axis (0, 1 or 2)."""
    mesh = obj.data
    uvs = mesh.uv_layers.new(name="UVMap").data
    for face in mesh.polygons:
        facing = max(range(3), key=lambda i: abs(face.normal[i]))
        # On end faces the grain axis is the one being looked along.
        u = grain if facing != grain else (grain + 1) % 3
        v = next(i for i in range(3) if i not in (facing, u))
        for loop in face.loop_indices:
            co = mesh.vertices[mesh.loops[loop].vertex_index].co
            uvs[loop].uv = (co[u] / WOOD_ALONG + offset[0],
                            co[v] / WOOD_ACROSS + offset[1])


def bevel(obj, width):
    modifier = obj.modifiers.new("Bevel", "BEVEL")
    modifier.width = width
    modifier.segments = 2
    modifier.limit_method = "ANGLE"


def desk():
    wood = textured("desk_wood", wood_image(), 0.55)
    frame = textured("desk_frame_wood", bpy.data.images["desk_wood"], 0.7)
    iron = material("desk_iron", "#2a2a2e", 0.45)
    random = np.random.default_rng(3)
    parts = []

    def place(obj, name):
        # Vertices are relative to the desk's center, so Mirror works around it.
        obj.name = obj.data.name = name
        obj.location = DESK_CENTER
        parts.append(obj)
        return obj

    def timber(name, size, center, grain, mat=frame, width=0.006):
        obj = box(size, center, mat)
        unwrap(obj, grain, random.random(2))
        bevel(obj, width)
        return place(obj, name)

    def mirror(obj, x=False, y=False):
        modifier = obj.modifiers.new("Mirror", "MIRROR")
        modifier.use_axis = (x, y, False)

    # Five planks, 1.9 wide and 0.75 deep, with a narrow gap between them.
    depth, gap, thick = 0.75, 0.002, 0.045
    plank = (depth - 4 * gap) / 5
    for i in range(5):
        y = -depth / 2 + plank / 2 + i * (plank + gap)
        timber(f"desk_plank_{i + 1}", (1.9, plank, thick),
               (0, y, DESK_TOP - thick / 2), 0, wood, 0.005)

    under = DESK_TOP - thick
    mirror(timber("desk_leg", (0.09, 0.09, under), (0.85, 0.29, under / 2), 2,
                  width=0.01), x=True, y=True)
    mirror(timber("desk_side_rail", (0.04, 0.49, 0.08), (0.85, 0, under - 0.04), 1), x=True)
    mirror(timber("desk_side_stretcher", (0.04, 0.49, 0.05), (0.85, 0, 0.14), 1), x=True)
    timber("desk_back_rail", (1.61, 0.035, 0.08), (0, 0.29, under - 0.04), 0)
    timber("desk_back_stretcher", (1.61, 0.04, 0.07), (0, 0.29, 0.14), 0)

    # Iron bolt heads on the front of each front leg.
    bolt = cylinder(0.012, 0.008, (0.85, -0.338, under - 0.04), iron, axis="Y", segments=12)
    mirror(place(bolt, "desk_bolt"), x=True)

    return parts


def monitor(name):
    """A casing and stand with its stand base at the origin, facing -Y.

    The screen is drawn by the site: 0.62 x 0.35, centered at Z 0.29,
    Y -0.016. Nothing here may come in front of it.
    """
    plastic = material(f"{name}_plastic", "#17171a", 0.45)
    metal = material(f"{name}_metal", "#4a4d55", 0.35)
    led = material(f"{name}_led", "#3fd0ff", 0.4, emission=2.0)

    parts = [
        # Bezel, with a taller chin below the screen. Its front is at Y -0.015.
        box((0.644, 0.026, 0.386), (0, -0.002, 0.284), plastic, bevel=0.005),
        # Rear housing.
        box((0.42, 0.024, 0.24), (0, 0.022, 0.27), plastic, bevel=0.01, segments=3),
        # Power light on the chin.
        box((0.014, 0.002, 0.004), (0.29, -0.0155, 0.102), led),
        # Neck, hinge and foot.
        box((0.05, 0.018, 0.25), (0, 0.045, 0.135), metal, bevel=0.005),
        cylinder(0.022, 0.07, (0, 0.04, 0.25), plastic, axis="X"),
        box((0.24, 0.17, 0.012), (0, 0.015, 0.006), metal, bevel=0.005),
    ]
    return [join(name, parts, (0, 0, 0))]


def export(name, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public" / "models" / f"{name}.glb"),
        export_format="GLB", use_selection=True, export_apply=True,
        export_image_format="JPEG", export_image_quality=85)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    models = {"desk": desk()}
    for name in ("monitor_left", "monitor_right"):
        models[name] = monitor(name)

    for name, objects in models.items():
        export(name, objects)

    # In the .blend, stand the monitors where the site puts them.
    for name, side in (("monitor_left", -1), ("monitor_right", 1)):
        obj = models[name][0]
        place = LAYOUT["monitors"]
        obj.location = Vector((side * place["x"], -place["z"], DESK_TOP))
        obj.rotation_euler.z = -side * place["turn"]

    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "stage3.blend"),
                                compress=True)


main()
