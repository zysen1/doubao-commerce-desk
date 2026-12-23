"""Quick integrity checks for the Blender bundle using only Python's standard library."""
import argparse
import json
from pathlib import Path
import struct
import zlib

def glb(path):
    data = path.read_bytes()
    magic,version,total,meta_len,tag = struct.unpack_from('<4sIII4s',data)
    assert (magic,version,total,tag)==(b'glTF',2,len(data),b'JSON')
    doc = json.loads(data[20:20+meta_len])
    assert len(doc['meshes']) > 10 and len(doc['materials']) >= 4
    assert not doc.get('images') and not doc.get('cameras')
    assert len(doc['buffers']) == 1 and 'uri' not in doc['buffers'][0]
    assert doc['buffers'][0]['byteLength'] <= total-28-meta_len
    print('Model',len(doc['meshes']),'meshes /',len(doc['materials']),'materials')

def png(path):
    data = path.read_bytes()
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    i = 8
    compressed = []
    while i < len(data):
        size,tag = struct.unpack_from('>I4s',data,i)
        chunk = data[i+8:i+8+size]
        crc, = struct.unpack_from('>I',data,i+8+size)
        assert crc == zlib.crc32(tag+chunk)
        if tag == b'IHDR':
            w,h,depth,mode,_,_,interlaced = struct.unpack('>IIBBBBB',chunk)
            assert w == h and (depth,mode,interlaced) == (8,6,0)
        if tag == b'IDAT':
            compressed.append(chunk)
        i += size+12
    assert tag==b'IEND' and i==len(data)
    raw = zlib.decompress(b''.join(compressed))
    assert len(raw)==(4*w+1)*h
    print(path.name,w,'x',h,'RGBA')

if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    directory = parser.parse_args().directory
    glb(directory/'vela.glb')
    assert (directory/'vela.blend').stat().st_size>20000
    for file in sorted(directory.glob('*.png')):
        png(file)
