"""Draw the app's existing C leaf glyph as original store vector-style icons."""
from pathlib import Path
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
for side in (80,144):
 im=Image.new('RGB',(side,side),'#234f4d');d=ImageDraw.Draw(im)
 def point(x,y):return (round(x*side/32),round(y*side/32))
 width=max(2,round(side/32))
 d.line([point(x,y) for x,y in [(8,24),(7,16),(11,10),(25,5),(26,17),(20,24),(8,24)]],fill='#f6f3e9',width=width,joint='curve')
 d.line([point(6,28),point(22,9)],fill='#f6f3e9',width=width)
 d.line([point(12,22),point(12,15)],fill='#f6f3e9',width=width)
 d.line([point(17,16),point(24,16)],fill='#f6f3e9',width=width)
 im.save(ROOT/f'resources/store/icon_{side}x{side}.png')
print('Created store icons from the native leaf glyph (80 and 144 pixels)')
