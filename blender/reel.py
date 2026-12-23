"""Make the six-second 9:16 VE-01 campaign from the editable Blender scene."""
import argparse
from pathlib import Path
import shutil
import subprocess
from math import radians, sin, cos, exp, pi
import bpy
from mathutils import Vector,Quaternion

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument('--source',type=Path,default=Path(__file__).resolve().parents[1]/'public/renders/vela.blend')
ap.add_argument('--frames',type=Path,required=True)
ap.add_argument('--out',type=Path)
ap.add_argument('--score',type=Path,help='Optional licensed audio file or existing reel with a six-second score')
ap.add_argument('--mini',type=Path,help='Also write a small web version')
ap.add_argument('--preview',action='store_true')
ap.add_argument('--metal',action='store_true',help='Use Apple Metal acceleration when available')
ap.add_argument('--width',type=int,default=540,choices=[270,360,540,720,1080])
ap.add_argument('--samples',type=int,default=3)
a = ap.parse_args()
a.frames.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(a.source.resolve()))
scene = bpy.context.scene
cam = scene.camera
root = bpy.data.objects['Bottle   /   VELA']
scene.cycles.samples = a.samples
if a.metal:
    cycles = bpy.context.preferences.addons['cycles'].preferences
    cycles.compute_device_type = 'METAL'
    cycles.refresh_devices()
    scene.cycles.device = 'GPU'
    scene.cycles.denoising_use_gpu = True
scene.cycles.max_bounces = 2
scene.cycles.use_adaptive_sampling = False
scene.render.use_persistent_data = True
scene.render.resolution_x = a.width
scene.render.resolution_y = a.width*16//9
scene.render.film_transparent = False
scene.render.image_settings.color_mode = 'RGB'
scene.render.fps = 24
scene.render.threads_mode = 'FIXED'
scene.render.threads = 6
cam.data.lens = 92.
cam.data.sensor_fit = 'AUTO'
cam.rotation_mode = 'QUATERNION'

def color(code):
    return tuple((int(code[j:j+2],16)/255)**2.2 for j in (1,3,5))

def flat(name,code):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    nodes.clear()
    shader = nodes.new('ShaderNodeEmission')
    shader.inputs[0].default_value = (*color(code),1)
    shader.inputs[1].default_value = 1.35
    output = nodes.new('ShaderNodeOutputMaterial')
    m.node_tree.links.new(shader.outputs[0],output.inputs['Surface'])
    return m

def shape(name,verts,faces,material):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.materials.append(material)
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    return obj

def plate(obj,dist):
    obj.parent = cam
    obj.visible_shadow = obj.visible_diffuse = obj.visible_glossy = False
    obj.visible_transmission = False
    s = dist*cam.data.sensor_width/cam.data.lens
    obj.scale = (s,s,s)
    obj.location = (0,0,-dist)
    obj['frame_scale'] = s
    return obj

# A miniature alpine panorama with three independently moving ridges.
sky = flat('Horizon','#ffffff')
nodes = sky.node_tree.nodes
tex = nodes.new('ShaderNodeTexCoord')
sep = nodes.new('ShaderNodeSeparateXYZ')
ramp = nodes.new('ShaderNodeValToRGB')
links = sky.node_tree.links
links.new(tex.outputs['Generated'],sep.inputs[0])
links.new(sep.outputs['Y'],ramp.inputs[0])
links.new(ramp.outputs['Color'],nodes.get('Emission').inputs[0])
def sky_palette(top,bottom):
    ramp.color_ramp.elements[0].color = (*color(bottom),1)
    ramp.color_ramp.elements[1].color = (*color(top),1)

plate(shape('Backdrop',[(-.3,-.51,0),(.3,-.51,0),(.3,.51,0),(-.3,.51,0)],[(0,1,2,3)],sky),5)
sun_mat = flat('Afterglow','#FFA74D')
solar = plate(shape('Daybreak',[(.187*cos(i*pi/96),.187*sin(i*pi/96),0) for i in range(192)],
                     [tuple(range(192))],sun_mat),4.8)
peaks = []
for j,tint in enumerate(('#78ACCC','#3D719B','#183D61')):
    verts,faces = [],[]
    for k in range(241):
        x = (k-120)/240
        y = -.28-.078*j+.039*sin(x*17+j*2.6)+.016*cos(x*33+j*4)+.006*sin(x*133)+.005*cos(x*103)+.0034*cos(x*202+j*2)+.0015*sin(x*301)
        verts.extend([(x,-.6,0),(x,y,0)])
        if k:
            i = k*2
            faces.append((i-2,i,i+1,i-1))
    peaks.append(plate(shape('Range '+str(j+1),verts,faces,flat('Atmosphere '+str(j+1),tint)),4.6-j*.15))

def caption(text,height,width,baseline):
    data = bpy.data.curves.new(text,'FONT')
    data.body = text
    data.align_x = data.align_y = 'CENTER'
    data.space_character = 1.38
    data.offset = .009 if height>.04 else .004
    data.materials.append(flat(text,'#102D46'))
    o = bpy.data.objects.new(text,data)
    scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    size = min(width/o.dimensions.x,height/o.dimensions.y)
    plate(o,.064)
    o.scale *= size
    o['baseline'] = baseline
    return o
titles = [caption('VELA',.058,.287,.344),caption('VE-01     /     600 mL',.015,.25,.284)]

# Physical 3D tether loop threads through the handle and follows its upper edge.
tether = bpy.data.objects.new('Bungee assembly',None)
scene.collection.objects.link(tether)
def rope(name,pts,r,m,closed=False):
    data = bpy.data.curves.new(name,'CURVE')
    data.dimensions='3D'
    data.resolution_u=8
    data.bevel_depth=r
    data.bevel_resolution=4
    sp=data.splines.new('POLY')
    sp.points.add(len(pts)-1)
    for pt,co in zip(sp.points,pts):
        pt.co=(*co,1)
    sp.use_cyclic_u=closed
    data.materials.append(m)
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.parent=tether
    return obj
cable_mat=bpy.data.materials['Latch   /   Vermilion']
edge_mat=bpy.data.materials['Seal   /   Carbon']
rope('Braid',[(0,0,.030),(0,0,1.4)],.0031,cable_mat)
rope('Eyelet',[(0,.0104*cos(i*pi/40),.008+.021*sin(i*pi/40)) for i in range(80)],.00245,cable_mat,True)
rope('Collar',[(0,0,.024),(0,0,.045)],.0041,edge_mat)
for i in (0,1):
    rope('Stitch',[(0,0,.039+.002*i),(0,0,.0397+.002*i)],.00415,cable_mat)
parts = list(tether.children)
def smooth(t):
    t = max(0.,min(1.,t))
    return t*t*(3-2*t)
def pose(frame):
    t=frame/24
    first = frame<54
    macro = 54<=frame<85
    for obj in parts:
        obj.hide_render = not first
    for j,obj in enumerate(peaks):
        obj.hide_render = macro
        obj.location.x = (-.08+(.011+j*.006)*t)*obj['frame_scale']
        obj.location.y = ((.033-.03*t) if first else -.082)*obj['frame_scale']
    for obj in titles:
        obj.hide_render = frame < 110
        obj.location.y = (obj['baseline']+.31*(1-smooth((frame-110)/11)))*obj['frame_scale']
    solar.hide_render = macro
    solar.location.x = (.16 if first else -.149)*solar['frame_scale']
    solar.location.y = ((.205-.018*t) if first else -.048)*solar['frame_scale']
    if first:
        sky_palette('#5A99D6','#E5F7FF')
        u=t-.48
        # Free fall followed by an underdamped elastic recoil.
        z=.191-.215*(t/.48)**2 if u<0 else -.024-.079*exp(-1.24*u)*sin(11.34*u)
        tilt=(12.2*cos(5.35*t)+5.5*sin(2.45*t))*exp(-.47*t)
        yaw = -24+67*smooth(t/1.58)-28*smooth((t-1.34)/1.1)
        x=.017*sin(t*3.55+.32)*exp(-.5*t)
        root.rotation_euler=(radians(2*sin(t*4)),radians(tilt),radians(yaw))
        joint=Vector((x,0,z+.1185))
        root.location=joint-root.rotation_euler.to_matrix()@Vector((0,0,.1185))
        tether.location=joint
        tether.rotation_euler=(0,0,radians(yaw))
        field=.505-.107*smooth((t-.86)/1.48)
        focus=Vector((0,0,0))
        pitch=4+5*t
        roll=3*cos(t*2.3)
    elif macro:
        u=(frame-54)/31
        sky_palette('#FCAC67','#FFE1B2')
        root.location=(0,0,0)
        root.rotation_euler=(0,0,radians(-48+59*u))
        field=.158+.028*u
        focus=Vector((0,0,.079-.026*u))
        pitch=33-22*u
        roll=18-26*u
    else:
        u=(frame-85)/59
        sky_palette('#81BCEE','#E2F7FF')
        pull=smooth(u/.5)
        root.location=(0,0,0)
        root.rotation_euler=(0,radians(2.6*cos(u*pi)),radians(24-47*smooth(u*1.32)))
        field=.132+.289*pull-.021*smooth((u-.54)/.52)
        focus=Vector((0,0,.009+.024*pull))
        pitch=5+9*pull
        roll=-14+25*pull-4*u
    dist=field*cam.data.lens/cam.data.sensor_width
    pitch=radians(pitch)
    cam.location=focus+Vector((0,-dist*cos(pitch),dist*sin(pitch)))
    cam.rotation_quaternion=(focus-cam.location).to_track_quat('-Z','Y') @ Quaternion((0,0,1),radians(roll))
    bpy.context.view_layer.update()

for i in ([1,14,24,49,54,82,85,116,143] if a.preview else range(144)):
    target=a.frames.resolve()/('%03d.png'%i)
    if target.exists() and not a.preview:
        continue
    scene.frame_set(i+1)
    pose(i)
    scene.render.filepath=str(target)
    bpy.ops.render.render(write_still=True)
if a.out and not a.preview:
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        import imageio_ffmpeg
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    a.out.parent.mkdir(parents=True,exist_ok=True)
    audio = ['-an']
    if a.score:
        audio = ['-i',str(a.score.resolve()),'-map','0:v:0','-map','1:a:0','-c:a','aac','-b:a','128k']
    start = [ffmpeg,'-y','-hide_banner','-loglevel','error']
    end = ['-preset','medium','-movflags','+faststart']
    subprocess.run(start+['-framerate','24','-i',str(a.frames/'%03d.png')]+audio+
        ['-t','6','-vf','scale=720:1280:flags=lanczos','-pix_fmt','yuv420p','-c:v','libx264','-crf','16']+
        end+[str(a.out.resolve())],check=True)
    if a.mini:
        a.mini.parent.mkdir(parents=True,exist_ok=True)
        subprocess.run(start+['-i',str(a.out.resolve()),'-vf','scale=540:960:flags=lanczos','-pix_fmt','yuv420p',
            '-c:v','libx264','-crf','20','-maxrate','1060k','-bufsize','1160k','-c:a','aac','-b:a','96k']+
            end+[str(a.mini.resolve())],check=True)
