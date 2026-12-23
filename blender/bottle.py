"""Parametric campaign sample. Launch via build.py in a fresh process."""
from math import sin, cos, pi, radians
from pathlib import Path
import sys
import os
import bpy
import bmesh
from mathutils import Vector, Quaternion

sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
if '--' in sys.argv:
    sys.argv = [sys.argv[0]] + sys.argv[sys.argv.index('--')+1:]
from build import args

p = args()
out = p.out.resolve()
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'MILLIMETERS'
scene.render.engine = 'CYCLES'
scene.cycles.samples = p.samples
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 2
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = p.size
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('White cyclorama')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.79,0.88,1,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .14

def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c

type_name = {'bottle':'Bottle','can':'Drink can','box':'Carton'}[p.template]
model = collection('01   /   '+type_name)
stage = collection('02   /   Studio')
root = bpy.data.objects.new(type_name+'   /   '+p.brand,None)
root.empty_display_size = 18.
w,d,h = {'bottle':(77,77,243),'can':(66,66,122),'box':(90,45,150)}[p.template]
mid = h*.5
radius = w*.5
root.scale = (p.width/(w*1000),(p.depth if p.template == 'box' else p.width)/(d*1000),p.height/(h*1000))
model.objects.link(root)

def linear_rgb(code):
    def f(v):
        v /= 255
        return (v/12.92) if v <= 0.04045 else ((v+0.055)/1.055)**2.4
    return tuple(f(int(code[i:i+2],16)) for i in (1,3,5))

def mat(name,code,metal=0.,rough=.4,grain=0.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = m.node_tree.nodes['Principled BSDF']
    rgb = (*linear_rgb(code),1)
    m.diffuse_color = rgb
    shader.inputs['Base Color'].default_value = rgb
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    if grain:
        # Blender renders the fine powder coat. GLB uses the PBR base material.
        nodes = m.node_tree.nodes
        links = m.node_tree.links
        tex = nodes.new('ShaderNodeTexCoord')
        tex.location=(-860,-250)
        noise = nodes.new('ShaderNodeTexNoise')
        noise.location=(-660,-250)
        noise.inputs['Scale'].default_value = 6.5
        noise.inputs['Detail'].default_value = 2
        links.new(tex.outputs['Object'],noise.inputs['Vector'])
        bump = nodes.new('ShaderNodeBump')
        bump.location=(-380,-260)
        bump.inputs['Strength'].default_value = grain
        bump.inputs['Distance'].default_value = .000045
        links.new(noise.outputs['Fac'],bump.inputs['Height'])
        links.new(bump.outputs['Normal'],shader.inputs['Normal'])
    return m

coat = mat('Powder coat   /   '+p.color,p.color,.18,.34,.23)
lid = mat('Polymer   /   Midnight','#22354B',.10,.33,.12)
inset = mat('Handle   /   Blue slate','#354E64',.09,.39,.13)
bushing = mat('Seal   /   Carbon','#101C2A',.06,.44)
accent = mat('Latch   /   Vermilion','#FF602B',.08,.27)
steel = mat('Stainless steel','#DBE2E8',.91,.21)
ink = mat('Screenprint','#173147' if sum(linear_rgb(p.color))>.58 else '#E9EFF3',.06,.4)

def mesh(name,verts,faces,material,smooth=True):
    m = bpy.data.meshes.new(name)
    m.from_pydata([(x,y,z-mid) for x,y,z in verts],[],faces)
    m.materials.append(material)
    m.update()
    if smooth:
        for f in m.polygons:
            f.use_smooth = True
    o = bpy.data.objects.new(name,m)
    model.objects.link(o)
    o.parent = root
    return o

def bez(control,n=9):
    def point(t):
        a,b,c,d = control
        return tuple((1-t)**3*i+3*t*(1-t)**2*j+3*t*t*(1-t)*k+t**3*l for i,j,k,l in zip(a,b,c,d))
    return [point(i/n) for i in range(n+1)]

def surface(n,k,wrap=False,reverse=False):
    faces = []
    for j in range(k if wrap else k-1):
        for i in range(n):
            next_i = (i+1)%n
            next_j = (j+1)%k
            poly = (j*n+i,j*n+next_i,next_j*n+next_i,next_j*n+i)
            faces.append(poly[::-1] if reverse else poly)
    if not wrap:
        faces += [tuple(reversed(range(n))),tuple(range((k-1)*n,k*n))]
    return faces

def lathe(name,profile,m,n=128,rib=0,axis=None):
    verts = []
    for row in profile:
        for i in range(n):
            angle = 2*pi*i/n
            r = row[0]+(row[2] if len(row)>2 else 0)*(.5-.5*cos(rib*angle))
            x,y,z = r*cos(angle),r*sin(angle),row[1]
            if axis is not None:
                x,y,z = axis*z,y,197.5-axis*x
            verts.append((x,y,z))
    return mesh(name,verts,surface(n,len(profile)),m)

def disc(name,r,low,high,edge,m,axis=None):
    profile = [(r-2*edge,low)]
    for t in range(-90,1,18):
        a = radians(t)
        profile.append((r-edge+edge*cos(a),low+edge+edge*sin(a)))
    for t in range(0,91,18):
        a = radians(t)
        profile.append((r-edge+edge*cos(a),high-edge+edge*sin(a)))
    profile.append((r-2*edge,high))
    return lathe(name,profile,m,n=64 if axis else 128,axis=axis)

def wrap_print(o,depth=.074):
    if p.template == 'box':
        for v in o.data.vertices:
            v.co = (v.co.x,-d*.5-depth,v.co.y-mid)
        o.data.update()
        return
    # Subdivide before projection. A long unsegmented chord would cut through the shell.
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    for i in range(5):
        long_edges = [e for e in bm.edges if abs(e.verts[0].co.x-e.verts[1].co.x)>2.65]
        if not long_edges:
            break
        bmesh.ops.subdivide_edges(bm,edges=long_edges,cuts=1,use_grid_fill=True)
        bmesh.ops.triangulate(bm,faces=list(bm.faces))
    for v in bm.verts:
        t = v.co.x/radius
        v.co = ((radius+depth)*sin(t),-(radius+depth)*cos(t),v.co.y-mid)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()

def mark(name,points,material,depth=.074):
    verts = [(x,z,mid) for x,z in points]
    area = sum(x*z2-x2*z for (x,z),(x2,z2) in zip(points,points[1:]+points[:1]))
    o = mesh(name,verts,[tuple(range(len(verts))) if area>0 else tuple(reversed(range(len(verts))))],material,False)
    wrap_print(o,depth)
    if p.template == 'bottle' and p.brand == 'VELA':
        # The lid carries a subtle moulded version of the expedition mark.
        shape = [(1.37*x,1.37*(z-139.5),208.42) for x,z in points]
        face = tuple(range(len(shape)))
        if area < 0:
            face = tuple(reversed(face))
        ridge = mesh(name+'   /   Cap',shape,[face],lid,False)
        raise_by = ridge.modifiers.new('Raised 0.24 mm','SOLIDIFY')
        raise_by.offset = 1
        raise_by.thickness = .24
        bevel = ridge.modifiers.new('Soft edge','BEVEL')
        bevel.width = .08
        bevel.segments = 3

def line(name,string,baseline,width,max_h,tracking):
    curve = bpy.data.curves.new('Brand','FONT')
    curve.body = string
    if any(ord(c)>255 for c in string):
        fonts = [os.environ.get('VELA_FONT'),'/System/Library/Fonts/Supplemental/Arial Unicode.ttf','C:/Windows/Fonts/msyh.ttc','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc']
        font = next((f for f in fonts if f and Path(f).is_file()),None)
        if not font:
            raise SystemExit('Set VELA_FONT to the path of a font containing these characters')
        curve.font = bpy.data.fonts.load(font)
    curve.offset = .009 if tracking > 1.3 and string.isascii() else 0
    curve.space_character = tracking
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.resolution_u = 5
    o = bpy.data.objects.new(name,curve)
    model.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o.select_set(False)
    o.parent = root
    verts = o.data.vertices
    dx = max(v.co.x for v in verts)-min(v.co.x for v in verts)
    dy = max(v.co.y for v in verts)-min(v.co.y for v in verts)
    scale = min(width/max(dx,.001),max_h/max(dy,.001))
    for v in verts:
        v.co = (v.co.x*scale,baseline+v.co.y*scale,0.)
    o.data.materials.append(ink)
    wrap_print(o)
    
def build_bottle():
    # Smooth turned wall, tapered neck and a recessed non-slip foot.
    disc('01.1   /   Non-slip foot',34.6,0,2.8,.72,bushing)
    lathe('01.2   /   Insulated shell',[(27,1.1),(32,1.1)] +
          bez([(33,1.1),(36.1,1.1),(38.5,3.85),(38.5,7.7)])+
          [(38.5,9),(38.5,107),(38.5,155)]+
          bez([(38.5,164),(38.5,179.5),(30.4,177.8),(30.4,184.2)],16)+
          [(30.4,184.8),(30.2,185.2),(30,185.4),(28,185.4)],coat,192)
    disc('01.3   /   Steel lip',30.53,184.85,186.9,.23,steel)
    disc('01.4   /   Gasket',30.58,186.78,187.65,.22,bushing)
    disc('02.1   /   Seal ring',31.36,187.4,189.52,.43,accent)
    disc('02.2   /   Base',31.95,189.25,191.47,.38,lid)
    lathe('02.3   /   Grip',[(30.4,191.2),(31.25,191.2),(31.58,191.53,.17),
        (31.58,192.04,.44),(31.58,203.4,.44),(31.58,204.1,.19),(31.3,204.35),
        (30.4,204.35)],lid,n=480,rib=80)
    lathe('02.4   /   Bevel',[(29.8,204.1),(31.55,204.1),(31.73,204.2)]+
        bez([(31.94,204.48),(31.94,206.7),(31.1,208.65),(28.1,208.65)])+
        [(27.2,208.65),(26.9,208.54),(26.69,208.32),(26.42,208.26),(24,208.26)],lid)
    disc('02.5   /   Inlay',26.32,207,208.41,.28,inset)
    # Continuous, rounded cross section around the rigid bail.
    def arch():
        knots = [(-35,197.5,-1,0),(-35,204,-1,0)]
        for i in range(25):
            a = pi - i*pi/48
            knots.append((-14+21*cos(a),219+21*sin(a),cos(a),sin(a)))
        for i in range(25):
            a = pi/2 - i*pi/48
            knots.append((14+21*cos(a),219+21*sin(a),cos(a),sin(a)))
        knots += [(35,204,1,0),(35,197.5,1,0)]
        shape = []
        for start,sx,sy in [(0,1,1),(90,-1,1),(180,-1,-1),(270,1,-1)]:
            for i in range(6):
                a = radians(start+i*18)
                shape.append((1.46*sx+1.54*cos(a),5.25*sy+1.54*sin(a)))
        verts = [(x+dx*u,y,z+dz*u) for x,z,dx,dz in knots for u,y in shape]
        return mesh('03.1   /   Carry loop',verts,surface(len(shape),len(knots),reverse=True),inset)
    arch()
    for side in (1,-1):
        suffix = 'R' if side>0 else 'L'
        disc('03.2   /   Spacer '+suffix,7.2,29.75,32.52,.51,bushing,side)
        disc('03.3   /   Hub '+suffix,7.65,32.24,38.1,.97,inset,side)
        disc('03.4   /   Socket '+suffix,5.38,38.01,38.33,.11,lid,side)
        disc('03.5   /   Pivot '+suffix,4.0,38.18,38.54,.15,steel,side)
        disc('03.6   /   Cap '+suffix,3.3,38.45,38.7,.12,accent,side)

    if p.brand.strip():
        if p.brand == 'VELA':
            mark('04.1   /   Summit', [(-7,135),(-1.35,144),(.02,141.8),(-4.25,135)],ink)
            mark('04.2   /   Ridge', [(-2.65,135),(1.78,142.16),(6.28,135),(3.56,135),(1.78,137.92),(.04,135)],ink)
            mark('04.3   /   Flare', [(3.85,141.63),(6.29,141.63),(5.07,143.61)],accent)
        line('04.4   /   Wordmark',p.brand,127.8,30,7,1.43)
    if p.volume:
        line('04.5   /   Capacity',str(p.volume)+' mL',16.5,18,2.8,1.25)


def soften(part,amount):
    beveled = part.modifiers.new('Corner radius','BEVEL')
    beveled.width = amount
    beveled.segments = 4
    beveled.harden_normals = True
    part.modifiers.new('Fold normals','WEIGHTED_NORMAL')
    return part

def brick(name,center,dimensions,material,bevel=.15):
    verts = [tuple(c+side*extent*.5 for c,side,extent in zip(center,corner,dimensions))
        for corner in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
                       (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
    return soften(mesh(name,verts,surface(4,2),material,False),bevel)

def circle(cx,cy,r,n=64):
    return [(cx+r*cos(2*pi*i/n),cy+r*sin(2*pi*i/n)) for i in range(n)]

def build_box():
    paper = mat('Paperboard   /   '+p.color,p.color,0,.58,.32)
    stock = mat('Raw board edge','#EBE7DB',0,.7)
    foil = mat('Copper foil','#F49858',.55,.28)
    ivory = mat('Warm white','#FFF8E4',.03,.57)
    # End flaps and the glued seam are separate so the production team can recolor them.
    brick('01   /   Board',(0,0,75),(90,45,148.68),paper,.56)
    for i,z in enumerate((.51,149.49)):
        brick('02   /   Paper edge '+str(i),(0,0,z),(89.41,44.51,.46),stock,.08)
        brick('03   /   Flap '+str(i),(0,-.13,149.76 if i else .24),(89.75,44.73,.48),paper,.2)
    brick('04   /   Seam',(44.99,20,75),(.08,3.84,147.8),paper,.035)
    # Flat spot-color print. No invented regulatory marks or product claims.
    if p.brand.strip():
        line('05   /   Brand',p.brand,126,67,15,1.34)
    if p.volume:
        line('06   /   Volume',str(p.volume)+' mL',12.5,28,4,1.22)
    mark('07   /   Foil disc',circle(9,82,17),foil)
    # Concentric line art is one printable mesh per color.
    for part,m in enumerate((ink,ivory)):
        verts,faces = [],[]
        for k in range(13):
            start = len(verts)
            for j in range(73):
                x = j-36
                y = 55+part*9+k*1.66 + (7.5+part*2)*sin(x/13.7+part*2.8) + .18*x
                verts.extend([(x,-22.59-.014*part,y),(x,-22.59-.014*part,y+.85)])
                if j:
                    i = start+2*j
                    faces.append((i-2,i,i+1,i-1))
        mesh('08   /   Contour '+str(part+1),verts,faces,m,False)
    for row in range(3):
        brick('09   /   Foil dash '+str(row),(0,-22.556,23.5-row*2.6),(15-row*4,.044,.6),ink,.02)
    # Circular die stamp on the lid.
    for j in range(3):
        verts,faces = [],[]
        for i,(x,y) in enumerate(circle(0,0,6.25+j*1.75)):
            verts.extend([(x,y,150.044),(x*1.075,y*1.075,150.044)])
            a = 2*i
            b = (a+2)%128
            faces.append((a,a+1,b+1,b))
        mesh('10   /   Lid stamp '+str(j),verts,faces,foil,False)

def build_can():
    aluminum = mat('Rolled aluminium','#D2D6DD',.91,.24,.07)
    shell = mat('Can lacquer   /   '+p.color,p.color,.24,.275,.09)
    ring = mat('Stay-on tab','#AEC2CD',.82,.24)
    shadow = mat('Score','#65788A',.65,.24)
    citrus = mat('Fruit ink','#FE812C',.05,.35)
    white = mat('Rind ink','#FFF9DB',.04,.34)
    # Rolled ends, concave base, and a necked-in shoulder.
    lathe('01.1   /   Aluminium base',[(8,4.4),(16,3.9),(23,1.3),(24,.44),(24.9,0),
        (25.75,0),(26.44,.58),(27.15,2.08),(28.8,3.2),(28.92,3.6),(26,4.1)],aluminum)
    lathe('01.2   /   Lacquered wall',[(21,3.09),(27.95,3.09)]+
        bez([(28.7,3.18),(30.4,4.55),(33,5.22),(33,8.7)])+[(33,11),(33,104)]+
        bez([(33,107),(33,110.4),(27.54,114.26),(27.54,117.9)])+
        [(27.54,119.33),(27.1,119.62),(26.7,119.71),(24.9,119.72)],shell,n=192)
    lathe('01.3   /   Double seam',[(22,119.21),(26.7,119.13),(27.74,118.8),(28.1,118.98),(28.3,119.38),
        (28.3,121.16),(28.19,121.52),(27.87,121.9),(27.55,122),(27.11,122),
        (26.74,121.8),(26.51,121.34),(26.44,120.1),(26.09,119.86),(25.6,119.8),(24,119.73)],aluminum,192)
    disc('01.4   /   Top',25.39,119.65,120.06,.14,aluminum)
    def oval(name,rx,ry,ox,oy,z,sx,sy,m):
        pts = []
        for a,b,h1 in [(rx,ry,z),(rx,ry,z+.15),(sx,sy,z+.15),(sx,sy,z)]:
            pts.extend([(ox+a*x,oy+b*y,h1) for x,y in circle(0,0,1,72)])
        return soften(mesh(name,pts,surface(72,4,wrap=True),m,False),.05)
    oval('02.1   /   Pressed channel',22.4,22.4,0,0,120.03,21.96,21.96,ring)
    oval('02.2   /   Opening score',9.0,7.85,0,-10.9,120.045,8.66,7.52,shadow)
    oval('02.3   /   Scored lip',8.45,7.49,0,-10.9,120.045,8.07,7.21,aluminum)
    oval('02.4   /   Tab',7.15,8.8,0,9,120.71,4.91,6.29,ring)
    oval('02.5   /   Edge roll',7.13,8.81,0,9,120.83,6.7,8.27,aluminum)
    brick('02.6   /   Tongue',(0,-1.11,120.56),(12.88,7.97,.62),ring,.27)
    disc('02.7   /   Rivet',2.12,120,121.3,.32,aluminum)
    if p.brand.strip():
        line('03.1   /   Brand',p.brand,86,65,17,1.32)
    if p.volume:
        line('03.2   /   Volume',str(p.volume)+' mL',16.4,24,3.4,1.15)
    # Three offset spot colors and a sliced citrus motif on the curved wall.
    mark('04.1   /   Peel',circle(0,47.15,21.5),citrus,.083)
    mark('04.2   /   Pith',circle(0,47.15,19.6),white,.17)
    for i in range(9):
        start = i*2*pi/9-.3
        pts = [(.84*cos(start+.35),47.15+.84*sin(start+.35))]
        for k in range(9):
            theta = start+.034 + k*(2*pi/9-.068)/8
            pts.append((18.1*cos(theta),47.15+18.1*sin(theta)))
        mark('04.3   /   Segment '+str(i),pts,citrus,.25)
    mark('04.4   /   Pith center',circle(0,47.15,1.4,24),white,.34)
    mark('04.5   /   Leaf',bez([(-1,68.36),(-10,77.8),(-21,72.9),(-23.8,69.55)])+
         bez([(-23.6,69.42),(-16.86,64.1),(-10,65.1),(-1.4,68.29)]),ink,.09)

{'bottle':build_bottle,'box':build_box,'can':build_can}[p.template]()

bpy.context.view_layer.update()
if not p.render_only:
    bpy.ops.export_scene.gltf(filepath=str(out/'vela.glb'),export_format='GLB',export_yup=True,
        export_cameras=False,export_lights=False,export_animations=False,export_texcoords=False,export_apply=True)

# Studio proportions track dimensions to maintain exposure for alternate SKUs.
span = max(p.height,p.width*1.08)/243
def panel(name,at,target,wh,watts,rgb):
    light = bpy.data.lights.new(name,'AREA')
    light.shape = 'RECTANGLE'
    light.energy = watts*span*span
    light.size = wh[0]*span
    light.size_y = wh[1]*span
    light.color = rgb
    o = bpy.data.objects.new(name,light)
    stage.objects.link(o)
    o.location = Vector(at)*span
    o.rotation_euler = (Vector(target)*span-o.location).to_track_quat('-Z','Y').to_euler()

panel('Key | softbox',(-.26,-.34,.23),(0,0,.02),(.21,.58),4.25,(1,.965,.91))
panel('Fill | bounce',(.26,-.26,-.03),(0,0,-.035),(.33,.46),.68,(.85,.91,1))
panel('Edge | strip',(.21,.13,.04),(0,0,0),(.075,.52),3.25,(.82,.925,1))
panel('Crown | overhead',(-.03,.13,.36),(0,0,0),(.24,.2),1.55,(1,.955,.92))
panel('Rim | strip',(-.12,.18,-.03),(0,0,0),(.11,.37),1.34,(.74,.87,1))
camera = bpy.data.cameras.new('Product photography')
cam = bpy.data.objects.new('Camera',camera)
stage.objects.link(cam)
camera.type = 'PERSP'
camera.lens = 155
camera.clip_start = .005
camera.clip_end = 20.
scene.camera = cam

def shot(name):
    az,tilt,roll,frame,offset = {
        'front':(0,4,0,1.13,0),
        'angle':(31,13,0,1.135,0),
        'side':(83,6,0,1.13,0),
        'hero':(21,15,16,1.16,0),
        'detail':(41,29,10,.61,.237)
    }[name]
    if p.template == 'box':
        frame *= 1.1
        if name == 'detail':
            frame,offset = .79,.19
    if p.template == 'can':
        frame *= 1.045
        if name == 'angle':
            az = 16
        if name == 'detail':
            az,frame,offset = 22,.75,.225
    az,tilt = radians(az),radians(tilt)
    look = Vector((0,0,offset*p.height*.001))
    extent = max(p.height*.001,p.width*.00108)
    if p.template == 'box':
        extent = max(extent,(p.width*abs(cos(az))+p.depth*abs(sin(az)))*.001)
    if name == 'detail' and p.template=='bottle':
        extent = max(extent,p.width*.00265)
    distance = extent*frame*camera.lens/camera.sensor_width
    cam.location = look + distance*Vector((sin(az)*cos(tilt),-cos(az)*cos(tilt),sin(tilt)))
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (look-cam.location).to_track_quat('-Z','Y') @ Quaternion((0,0,1),radians(roll))
    scene.render.filepath = str(out/(name+'.png'))
    bpy.context.view_layer.update()

if not p.render_only:
    shot('angle')
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type == 'VIEW_3D':
            v = area.spaces.active
            v.region_3d.view_perspective = 'CAMERA'
            v.overlay.show_overlays = False
            v.shading.color_type = 'MATERIAL'
            v.shading.show_cavity = True
            v.clip_start = .001
    scene.render.filepath = '//angle.png'
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'vela.blend'),compress=True)
for name in ([] if p.views == 'none' else p.views.split(',')):
    shot(name)
    bpy.ops.render.render(write_still=True)
print('Saved campaign assets to',out,flush=True)
