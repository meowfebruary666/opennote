from pathlib import Path
dark='#241f26'
def oval(x,y,w,h,c,edge=0):
 return f'<ellipse cx="{x}" cy="{y}" rx="{w}" ry="{h}" fill="{c}" stroke="{dark if edge else "none"}" stroke-width="{edge}"/>'
def path(d,c='none',s=3,stroke=dark):
 return f'<path d="{d}" fill="{c}" stroke="{stroke}" stroke-width="{s}" stroke-linecap="round" stroke-linejoin="round"/>'
def pair(x,y,w,h,c,s=0):
 return oval(x,y,w,h,c,s)+oval(120-x,y,w,h,c,s)
def face(y):
 return pair(40,y,3.8,5,dark)+pair(31,y+10,7,3.6,'#fa9989')+path(f'M54 {y+7}q6 8 12 0')
def draw(i,bg,art):
 Path(f'public/avatars/{i}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="{bg}"/>{art}</svg>')
cream='#fff4db'
draw(0,'#ffb587',path('M18 65 Q16 10 60 10 T102 65','none',7)+path('M25 121L34 97Q9 91 19 60L24 25Q25 16 32 21L49 34Q60 31 73 34L91 21Q97 19 98 27L102 61Q112 92 85 97L95 121','#302d36')+pair(40,66,8,11,cream)+pair(43,66,3.7,6,dark)+path('M53 78q4 5 7 -1q3 6 8 1','none',2.4,cream)+pair(12,65,9,17,'#ffe7bb',3)+path('M9 57v15M111 57v15','none',3,'#ea8765')+path('M29 81l-6 2m9 2-6 4m65-8 6 2m-9 2 6 4','none',2,'#fb9579'))
draw(1,'#c2bbf4',path('M26 48C-2 -3 42 -8 50 42L66 42C73 -11 116 5 91 52C113 74 105 93 86 99L96 124H23L32 99Q-2 86 26 48',cream)+path('M30 22l7 17M87 23l-7 17','none',7,'#ffbda8')+face(70)+path('M77 98q9 -8 20 -4l7 28H28l5 -22q25 12 44 -2','#b89ae4'))
draw(2,'#a4d5c9',pair(32,44,21,21,'#92c570',3)+path('M20 121L31 93Q0 77 17 58Q52 42 100 56Q125 75 90 94L101 121','#92c570')+pair(32,44,10,12,cream)+pair(34,45,5,7,dark)+pair(24,68,8,4,'#ffad94')+path('M42 70Q63 80 78 70')+path('M34 118Q42 95 60 99Q80 97 86 118','#f3e5b4',0))
draw(3,'#efacb6',path('M26 122L29 90C-2 70 27 26 56 33C104 23 119 89 89 98L104 124',cream)+path('M28 34Q12 27 6 61C-4 111 47 96 37 37Z','#9a614a')+path('M87 33Q109 29 115 69C118 103 83 92 84 54Z','#9a614a')+path('M28 44Q31 15 64 16Q96 17 96 45Q54 40 28 44','#d54e44')+path('M28 43Q71 28 109 45Q106 56 61 46L28 46Z','#f46753')+pair(45,63,4,5,dark)+oval(60,73,8,5,dark)+path('M51 81Q58 87 60 77Q63 87 70 81'))
draw(4,'#8ebbe0',path('M10 121Q11 87 25 86C-8 47 41 25 48 32L44 16Q46 10 61 29Q87 13 74 33Q109 41 96 78L115 121','#fff3dc')+pair(41,58,4,5,dark)+pair(32,69,7,4,'#ffa999')+path('M45 75Q40 67 60 64Q78 64 78 74Q65 86 45 75','#ffac38')+path('M25 90Q54 105 95 87L101 99Q74 118 18 105Z','#fab456'))
draw(5,'#e6c482',pair(29,37,18,18,'#ae7757',3)+pair(29,37,9,9,'#694137')+path('M29 122L34 95Q-4 81 22 48Q59 9 97 48Q124 81 86 97L98 122','#b57d5a')+oval(60,78,19,15,'#f8cf9b')+pair(39,61,4,5,dark)+oval(60,73,7,5,dark)+path('M50 80q5 7 10 -2q4 9 11 2')+pair(27,74,7,3,'#ef8c72'))
