"""Stage 11: bakes the room's lighting into light maps.

Run from the repository root, after any change to a model or a light:

    blender --background --factory-startup --python blender/bake.py

It reads the models in public/models/, gives each a second UV map and writes them
back, and writes the light maps to public/lightmaps/. It also saves
blender/bake.blend, the lit room as Cycles sees it, which is not committed.

On the way out, the meshes of each model that share a material are joined, so
that the site draws the room in fewer calls.

The stage scripts write models without the second UV map, so run this after them.

Things to look at in bake.blend:

- The "Light" UV map on each mesh, in the UV Editing workspace. Objects in the
  same group share one image, so their islands must not overlap.
- Set the viewport to Rendered to see what is being baked. The fire and the
  moon and lamp are separate lights, baked to separate images, so that the site
  can flicker the fire.

Units are metres and Z is up. A scene position (x, y, z) in Three.js is
(x, -z, y) here.
"""

import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "public" / "models"
MAPS = ROOT / "public" / "lightmaps"

# Sizes and places shared with the site, in its coordinates: (x, y, z) there is
# (x, -z, y) here.
LAYOUT = json.loads((ROOT / "src" / "scene" / "layout.json").read_text(encoding="utf-8"))
# Each group of models shares one pair of light maps, this many pixels square.
GROUPS = {name: (group["size"], group["models"]) for name, group in LAYOUT["lightMaps"]["groups"].items()}
# The brightest light a map can hold. Anything brighter is clipped to it.
RANGE = LAYOUT["lightMaps"]["range"]
SCREEN, MONITORS, RACK = LAYOUT["screen"], LAYOUT["monitors"], LAYOUT["rack"]

# Where the site puts models that are not exported where they stand: x, y, z, the
# turn about Z and the scale.
PLACES = {
    "monitor_left": ((-MONITORS["x"], -MONITORS["z"], LAYOUT["deskTop"]), MONITORS["turn"], 1.0),
    "monitor_right": ((MONITORS["x"], -MONITORS["z"], LAYOUT["deskTop"]), -MONITORS["turn"], 1.0),
    "server_rack": ((RACK["x"], -RACK["z"], 0.0), RACK["turn"], RACK["scale"]),
}
# Objects the site finds by name, which are not joined with the rest.
KEEP = {"flames", "fire_logs"}

# The lights of the room, which the site sees only through these maps. Strengths
# are in the units of Three.js lights.
MOON = {"color": "#bfd0ff", "strength": 1.2, "from": (-8, 10, 12)}
LAMP = {"color": "#ffb46b", "intensity": 4.0, "at": (-1.4, 0.9, 2.02)}
FIRE = {"color": "#ff7a2f", "intensity": 2.5, "at": (1.85, 1.25, 0.35)}
# The dim light of the night sky, which comes in through the window and the open
# back of the room.
SKY = {"color": "#a9bde6", "strength": 1.6}

# Add "-- 32" to the command for a quick, noisy bake while trying out lights.
SAMPLES = int(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else 512
STARTED = time.time()


def report(message):
    print(f"[{time.time() - STARTED:6.1f}s] {message}", flush=True)


def linear(hex_color):
    def channel(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return [channel(int(hex_color[i:i + 2], 16) / 255) for i in (1, 3, 5)]


def use_gpu():
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.get_devices()
        found = [d for d in preferences.devices if d.type == kind]
        if found:
            # Only the first. A processor's built-in graphics is listed too, and
            # sharing the work with it makes the bake slower.
            for device in preferences.devices:
                device.use = device == found[0]
            bpy.context.scene.cycles.device = "GPU"
            report(f"Baking on {found[0].name}")
            return
    report("No GPU found; baking on the CPU, which takes much longer")


def load(name):
    """Imports a model and stands it where the site does. Returns its meshes."""
    before = set(bpy.data.objects)
    # Exporting splits vertices along UV seams. Welding them again keeps the
    # islands whole, and stops the files growing each time this is run.
    bpy.ops.import_scene.gltf(filepath=str(MODELS / f"{name}.glb"), merge_vertices=True)
    objects = [o for o in bpy.data.objects if o not in before]
    if name in PLACES:
        location, turn, scale = PLACES[name]
        holder = bpy.data.objects.new(f"place_{name}", None)
        bpy.context.collection.objects.link(holder)
        holder.location, holder.rotation_euler.z, holder.scale = location, turn, (scale,) * 3
        for obj in objects:
            if not obj.parent:
                obj.parent = holder
    return [o for o in objects if o.type == "MESH"]


def prepare(obj):
    """Gives the object a mesh of its own with an empty "Light" UV map."""
    # Linked duplicates share a mesh, but each copy is lit differently.
    if obj.data.users > 1:
        obj.data = obj.data.copy()
    layers = obj.data.uv_layers
    while len(layers) > 1:  # from an earlier run
        layers.remove(layers[-1])
    if not layers:
        # So that the light map is the second set of UVs, as the site expects.
        layers.new(name="UVMap")
    layers.active = layers.new(name="Light")
    obj.data.update()


def unwrap(objects):
    """Lays out every face of `objects` in one square, without overlaps."""
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    # The light map is square, whatever the shape of the materials' own textures.
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0,
                             correct_aspect=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=0.0015, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def screens():
    """Stand-ins for the monitor screens, which block light but are not exported."""
    black = bpy.data.materials.new("screen_stand_in")
    black.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0, 0, 0, 1)
    for name in ("monitor_left", "monitor_right"):
        holder = bpy.data.objects[f"place_{name}"]
        mesh = bpy.data.meshes.new(f"screen_{name}")
        mesh.from_pydata([(x * SCREEN["width"] / 2, -SCREEN["z"], SCREEN["y"] + z * SCREEN["height"] / 2) for x, z in
                          ((-1, -1), (1, -1), (1, 1), (-1, 1))], [], [(0, 1, 2, 3)])
        mesh.materials.append(black)
        obj = bpy.data.objects.new(mesh.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = holder


def lights():
    """Returns the lights of each map: moon and lamp, and fire."""
    def add(name, kind, color, energy):
        data = bpy.data.lights.new(name, kind)
        data.color, data.energy = linear(color), energy
        obj = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(obj)
        return obj

    moon = add("moon", "SUN", MOON["color"], MOON["strength"])
    moon.rotation_euler = (-Vector(MOON["from"])).to_track_quat("-Z", "Y").to_euler()
    moon.data.angle = math.radians(1.5)

    # Three.js gives the intensity per steradian; Blender wants the whole power.
    lamp = add("lamp", "POINT", LAMP["color"], 4 * math.pi * LAMP["intensity"])
    lamp.location, lamp.data.shadow_soft_size = LAMP["at"], 0.04
    fire = add("fire", "POINT", FIRE["color"], 4 * math.pi * FIRE["intensity"])
    fire.location, fire.data.shadow_soft_size = FIRE["at"], 0.12

    world = bpy.data.worlds.new("night")
    bpy.context.scene.world = world
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (*linear(SKY["color"]), 1)

    def steady(on):
        moon.hide_render = lamp.hide_render = not on
        background.inputs["Strength"].default_value = SKY["strength"] if on else 0.0
        fire.hide_render = on

    return {"steady": lambda: steady(True), "fire": lambda: steady(False)}


def silence_glows():
    """Stops glowing parts from lighting the room, which the lights above do.

    Returns a function that puts the glow back, for the export.
    """
    changed = []
    for mat in bpy.data.materials:
        shader = mat.node_tree and mat.node_tree.nodes.get("Principled BSDF")
        if shader:
            strength = shader.inputs["Emission Strength"]
            changed.append((strength, strength.default_value))
            strength.default_value = 0.0

    def restore():
        for socket, value in changed:
            socket.default_value = value

    return restore


def joined(objects):
    """Copies of `objects` merged into as few objects as possible.

    Cycles bakes one object at a time, so hundreds of logs, stones and books
    would take hours. The copies stand in while baking, and the originals are
    what gets exported.
    """
    bpy.context.view_layer.update()
    merged = []
    for casts in (True, False):
        copies = []
        for obj in objects:
            if obj.visible_shadow != casts:
                continue
            copy = obj.copy()
            copy.data = obj.data.copy()
            copy.hide_render = False  # the original is hidden while it stands in
            bpy.context.collection.objects.link(copy)
            copy.parent = None
            copy.matrix_world = obj.matrix_world
            copies.append(copy)
        if not copies:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for copy in copies:
            copy.select_set(True)
        bpy.context.view_layer.objects.active = copies[0]
        if len(copies) > 1:
            bpy.ops.object.join()
        copies[0].data.uv_layers.active = copies[0].data.uv_layers["Light"]
        merged.append(copies[0])
    return merged


def bake(originals, image):
    """Bakes the light falling on `originals`, direct and bounced, into `image`."""
    for obj in originals:
        obj.hide_render = True
    objects = joined(originals)
    nodes = []
    for mat in {slot.material for obj in objects for slot in obj.material_slots}:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        mat.node_tree.nodes.active = node
        nodes.append((mat, node))
    # Without the color, so that the site's textures are not counted twice.
    for obj in objects:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        # The image starts empty, and each bake adds to it.
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"},
                            margin=3, margin_type="EXTEND", use_clear=False)
    for mat, node in nodes:
        mat.node_tree.nodes.remove(node)
    for obj in objects:
        bpy.data.meshes.remove(obj.data)
    for obj in originals:
        obj.hide_render = False


def smooth(pixels, covered):
    """Softens the noise left by the bake, without mixing in texels no face uses."""
    total, weight = np.zeros_like(pixels), np.zeros(covered.shape)
    for dy, dx, k in ((y, x, (2 - abs(y)) * (2 - abs(x))) for y in (-1, 0, 1) for x in (-1, 0, 1)):
        mask = np.roll(covered, (dy, dx), (0, 1)) * k
        total += np.roll(pixels, (dy, dx), (0, 1)) * mask[..., None]
        weight += mask
    return np.where(weight[..., None] > 0, total / np.maximum(weight, 1)[..., None], pixels)


def save(image, path):
    """Writes the bake as an 8-bit sRGB WebP holding the light divided by RANGE."""
    width, height = image.size
    pixels = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)
    covered = (pixels[..., 3] > 0).astype(np.float64)
    light = np.clip(smooth(pixels[..., :3], covered) / RANGE, 0, 1)
    encoded = np.where(light <= 0.0031308, light * 12.92, 1.055 * light ** (1 / 2.4) - 0.055)
    out = bpy.data.images.new(path.stem, width, height)
    rgba = np.dstack([encoded, np.ones((height, width))]).astype(np.float32)
    out.pixels.foreach_set(rgba.ravel())
    out.file_format = "WEBP"
    out.save(filepath=str(path), quality=90)
    bpy.data.images.remove(out)


def combine(name, objects):
    """Joins the meshes that can be drawn together, leaving one primitive for each
    material. Returns what there is to export.
    """
    kept = [obj for obj in objects if obj.name in KEEP]
    # Whether something casts a shadow is a property of the whole object. Sorted
    # before joining, which deletes all but one of each group.
    groups = {"static": [], "static_no_shadow": []}
    for obj in objects:
        if obj.name not in KEEP:
            groups["static_no_shadow" if obj.get("noShadow") else "static"].append(obj)
    for suffix, group in groups.items():
        if len(group) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            for obj in group:
                obj.select_set(True)
            bpy.context.view_layer.objects.active = group[0]
            bpy.ops.object.join()
            # Not the model's own name, which the site gives to the group holding it.
            group[0].name = group[0].data.name = f"{name}_{suffix}"
        kept += group[:1]
    return kept


def export(name, objects):
    for obj in objects:
        obj.parent = None  # back to the model's own coordinates
    bpy.context.view_layer.update()
    objects = combine(name, objects)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(MODELS / f"{name}.glb"), export_format="GLB", use_selection=True,
        export_extras=True, export_image_format="AUTO")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    use_gpu()

    models = {name: load(name) for _, names in GROUPS.values() for name in names}
    groups = {}
    for group, (size, names) in GROUPS.items():
        objects = [obj for name in names for obj in models[name]]
        for obj in objects:
            prepare(obj)
            # Set in the stage scripts, for things a light sits inside or behind.
            if obj.get("noShadow"):
                obj.visible_shadow = False
        unwrap(objects)
        report(f"Unwrapped {group}")
        groups[group] = (size, objects)

    screens()
    switches = lights()
    restore = silence_glows()
    MAPS.mkdir(parents=True, exist_ok=True)
    for kind, switch_on in switches.items():
        switch_on()
        for group, (size, objects) in groups.items():
            image = bpy.data.images.new(f"{group}_{kind}", size, size, alpha=True, float_buffer=True)
            image.generated_color = (0, 0, 0, 0)
            bake(objects, image)
            save(image, MAPS / f"{group}_{kind}.webp")
            report(f"Baked {group}_{kind}")

    # Saved while the models still stand in their places.
    for light in ("moon", "lamp", "fire"):
        bpy.data.objects[light].hide_render = False
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = SKY["strength"]
    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "blender" / "bake.blend"), compress=True)

    restore()
    for name, objects in models.items():
        export(name, objects)


# A failed script would otherwise leave Blender reporting success.
try:
    main()
except Exception:
    import traceback

    traceback.print_exc()
    sys.exit(1)
