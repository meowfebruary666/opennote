"""Build the bundled search index from the CSV linked in GUIDE.md."""
import csv
import json
from pathlib import Path
import re
import sys

songs = {}
with open(sys.argv[1], encoding='utf-8', newline='') as source:
    for row in csv.DictReader(source):
        key = row['track_id']
        if not re.fullmatch('[a-zA-Z0-9]{22}', key) or not row['artists'] or not row['track_name']:
            continue
        if key not in songs:
            songs[key] = (int(row['popularity']), [key, row['track_name'], row['artists'].replace(';', ', '), row['album_name'], []])
        songs[key][1][-1].append(row['track_genre'])

with Path('public/song-index.js').open('w', encoding='utf-8') as out:
    out.write('// Spotify Tracks Dataset by Maharshi Pandya. See GUIDE.md for source and license.\n')
    out.write('globalThis.opennoteTracks=[\n')
    for _, song in sorted(songs.values(), key=lambda s: -s[0]):
        song[-1] = ' '.join(song[-1])
        out.write(json.dumps(song, ensure_ascii=False, separators=(',', ':')) + ',\n')
    out.write('];\n')
