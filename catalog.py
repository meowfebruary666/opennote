"""Spotify public link metadata and lyrics lookup."""
import json
import re
import time
from collections import deque
from typing import Literal
from functools import lru_cache
from threading import Lock, BoundedSemaphore
from urllib.parse import urlencode, urlsplit, urljoin
from urllib.request import build_opener, HTTPRedirectHandler, Request

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

router = APIRouter(prefix='/music/api')
slots = BoundedSemaphore(4)
lock = Lock()
recent = deque()


class MusicOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urlsplit(urljoin(req.full_url, newurl))
        if target.scheme != 'https' or target.netloc not in ('open.spotify.com', 'genius.com', 'lrclib.net'):
            raise ValueError('unexpected redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def read(url):
    with lock:
        now = time.monotonic()
        while recent and recent[0] < now - 60:
            recent.popleft()
        if len(recent) >= 36:
            raise HTTPException(429, 'please try again in a minute.')
        recent.append(now)
    if not slots.acquire(False):
        raise HTTPException(503, 'please retry in a moment.')
    try:
        req = Request(url, headers={'Accept-Language': 'en-US','User-Agent':'opennote music player/1.0'})
        with build_opener(MusicOnly()).open(req, timeout=6) as res:
            return res.read(3_000_000).decode('utf-8', 'replace')
    except (OSError, ValueError):
        raise HTTPException(502, 'the music service is unavailable. try again later.')
    finally:
        slots.release()


class SpotifyTrack(BaseModel):
    kind: Literal['track','playlist','album','artist'] = 'track'
    model_config = ConfigDict(extra='forbid',strict=True)
    id: str = Field(pattern=r'^[a-zA-Z0-9]{22}$')


@router.post('/spotify')
def spotify(track: SpotifyTrack):
    if track.kind != 'track':
        page = read('https://open.spotify.com/embed/' + track.kind + '/' + track.id)
        try:
            match = re.search(r'<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>(.*?)</script>',page,re.S)
            entity = json.loads(match[1])['props']['pageProps']['state']['data']['entity']
            if entity['uri'] != f'spotify:{track.kind}:{track.id}':
                raise ValueError()
            rows = [{k: row[k] for k in ('uri','title','subtitle') if isinstance(row.get(k),str)}
                    for row in entity['trackList'][:1000] if isinstance(row,dict)]
            return dict(uri=entity['uri'],title=entity.get('title'),subtitle=entity.get('subtitle'),trackList=rows)
        except (KeyError,ValueError,TypeError,AttributeError):
            raise HTTPException(502,'this spotify collection is unavailable.')
    page = read('https://open.spotify.com/track/' + track.id)
    return {'html':page[:200000].split('</head>',1)[0]}


class LyricQuery(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    recording: int | None = Field(default=None, ge=1, le=999999999)
    artist: str = Field(default='', max_length=160)
    title: str = Field(default='', max_length=190)
    album: str = Field(default='', max_length=170)
    duration: int = Field(default=0, ge=0, le=86400)


def lyric_key(value):
    return ' '.join(re.findall(r'\w+',value.casefold()))


@lru_cache(maxsize=64)
def lyric_lookup(recording, artist, title, album, duration, hour):
    base = 'https://lrclib.net/api/'
    try:
        if recording:
            row = json.loads(read(base + 'get/' + str(recording)))
        else:
            if not artist.strip() or not title.strip():
                return None
            query = urlencode({'artist_name':artist,'track_name':title})
            rows = json.loads(read(base + 'search?' + query))
            matches = [r for r in rows if lyric_key(r['trackName']) == lyric_key(title)
                       and lyric_key(artist) in (lyric_key(r['artistName']), lyric_key(re.split(r', |; | & | feat\. ', r['artistName'])[0]))
                       and (r.get('syncedLyrics') or r.get('plainLyrics'))
                       and (not duration or abs(r['duration']-duration) <= 5)]
            if not matches:
                return None
            row = min(matches, key=lambda x: (not x.get('syncedLyrics'), lyric_key(x['albumName'])!=lyric_key(album),
                                             abs(x['duration']-duration), not x.get('hasWordSync')))
        text = row.get('syncedLyrics') or row.get('plainLyrics')
        if text and len(text)<=64000:
            result = dict(text=text, timed=bool(row.get('syncedLyrics')), id=row['id'])
            words = row.get('lyricsfile')
            if row.get('syncedLyrics') and isinstance(words, str) and len(words)<=250000:
                result['words'] = words
            if not recording and row.get('syncedLyrics'):
                alternatives = [r for r in matches if r.get('hasWordSync')
                                and isinstance(r.get('lyricsfile'), str) and len(r['lyricsfile'])<=250000
                                and r['lyricsfile']!=words and abs(r['duration']-row['duration'])<=3]
                if alternatives:
                    result['alternate'] = min(alternatives, key=lambda r: abs(r['duration']-row['duration']))['lyricsfile']
            return result
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


@router.post('/lyrics')
def lyric_result(data: LyricQuery):
    return {'lyrics': lyric_lookup(data.recording, data.artist, data.title, data.album,
                                    data.duration, int(time.time() // 3600))}


class SongPage(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    path: str = Field(pattern=r'^[a-zA-Z0-9-]{1,212}-lyrics$')


@router.post('/genius')
def song_page(data: SongPage):
    return {'html': read('https://genius.com/' + data.path)}
