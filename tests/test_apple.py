"""Catalog normalization and private note lifecycle with isolated accounts."""
import importlib.util
from pathlib import Path
import json
import os
import secrets
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi import HTTPException
from fastapi.testclient import TestClient
from catalog import Search, catalog, parse_link, tracks


class AppleTests(unittest.TestCase):
    def setUp(self):
        tracks.clear()
        self.item = dict(kind='song', trackId=888, collectionId=123, artistName='Artist',
                         collectionName='Album', trackName='Other Song',
                         previewUrl='https://audio-ssl.itunes.apple.com/itunes-assets/example.m4a',
                         artworkUrl100='https://is1-ssl.mzstatic.com/image/thumb/Music/100x100bb.jpg')

    def test_links(self):
        self.assertEqual(parse_link('https://music.apple.com/hu/album/title/123?i=888&l=en'), ('song',888))
        self.assertEqual(parse_link('https://music.apple.com/us/song/other-song/888'), ('song',888))
        self.assertEqual(parse_link('https://music.apple.com/us/album/123'), ('album',123))
        for term in ('https://music.apple.com.invalid/us/song/888','https://music.apple.com/us/album/123?i=abc'):
            with self.assertRaises(HTTPException):
                parse_link(term)

    @patch.dict(os.environ, APPLE_MUSIC_DEVELOPER_TOKEN='mock')
    def test_music_api(self):
        item = {'id':'888','attributes':{
            'name':'Other Song','artistName':'Artist','albumName':'Album',
            'url':'https://music.apple.com/us/album/title/123?i=888',
            'artwork':{'url':self.item['artworkUrl100'].replace('100x100','{w}x{h}')},
            'previews':[{'url':self.item['previewUrl']}]}}
        response = json.dumps({'results':{'songs':{'data':[{},item]}}})
        with patch('catalog.read',return_value=response) as read:
            result = catalog(Search(term='artist'))
            self.assertEqual(result[0]['appleId'],888)
            self.assertEqual(result[0]['albumId'],123)
            self.assertCountEqual([call.args[0].split('?')[0] for call in read.call_args_list],
                                  [f'https://api.music.apple.com/v1/catalog/{store}/search' for store in ('hu','us')])
            self.assertTrue(all(call.kwargs['token']=='mock' for call in read.call_args_list))
            self.assertNotIn('mock',str(result))

    @patch.dict(os.environ, APPLE_MUSIC_DEVELOPER_TOKEN='')
    def test_hungarian_artist(self):
        song = dict(self.item, artistName='Bëlga', artistId=91)
        def apple(url):
            params = parse_qs(urlsplit(url).query)
            if params['country'] == ['us']:
                return json.dumps({'results':[song, dict(self.item,trackId=10)]})
            if 'id' in params:
                self.assertEqual(params['id'], ['91'])
                return json.dumps({'results':[song, dict(song,trackId=99)]})
            self.assertEqual(params['term'], ['belga'])
            self.assertEqual(params['limit'], ['200'])
            return json.dumps({'results':[song]})
        with patch('catalog.read',side_effect=apple):
            songs = catalog(Search(term='belga'))
            self.assertEqual([s['appleId'] for s in songs], [888,99,10])
            self.assertIn('/hu/album/', songs[0]['store'])
            self.assertIn('/us/album/', songs[-1]['store'])
            self.assertEqual(catalog(Search(term='https://music.apple.com/hu/artist/belga/91')), songs[:2])

    @patch.dict(os.environ, APPLE_MUSIC_DEVELOPER_TOKEN='')
    def test_hungarian_note_and_partial_search(self):
        def apple(url):
            if 'country=us' in url:
                raise HTTPException(502,'offline')
            return json.dumps({'results':[self.item]})
        with patch('catalog.read',side_effect=apple):
            saved = catalog(Search(term='https://music.apple.com/us/song/888'))
            self.assertIn('/hu/album/', saved[0]['store'])
            self.assertEqual(catalog(Search(term='artist')), saved)

    @patch.dict(os.environ, APPLE_MUSIC_DEVELOPER_TOKEN='')
    def test_accounts(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ,OPENNOTE_DB=folder+'/test.db'):
            spec = importlib.util.spec_from_file_location('test_server', Path(__file__).parents[1] / 'server.py')
            server = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(server)
            def join(name, apple=None):
                user = TestClient(server.app,base_url='https://testserver',headers={'X-Opennote':'1'})
                reply = user.post('/music/api/auth',json=dict(name=name,password=secrets.token_urlsafe(),
                    genres='jazz',signup=True,avatar=0,accepted=True,song=0,appleId=apple))
                self.assertEqual(reply.status_code,200)
                return user
            with patch('catalog.read',return_value=json.dumps({'results':[self.item]})):
                alice = join('alice',888)
                bob = join('bob')
                self.assertEqual(alice.get('/music/api/me').json()['me']['apple']['title'],'other song')
                alice.post('/music/api/friends',json=dict(action='invite',name='bob'))
                self.assertIsNone(bob.get('/music/api/notes').json()[0]['apple'])
                bob.post('/music/api/friends',json=dict(action='accept',name='alice'))
                self.assertIsNone(bob.get('/music/api/notes').json()[0]['apple'])
                settings=dict(song=0,appleId=888,avatar=1,sharing=True,noteText='Hello')
                private=alice.post('/music/api/settings',json={**settings,'sharing':False})
                self.assertEqual(private.json()['noteText'],'hello')
                self.assertEqual(bob.get('/music/api/notes').json()[0]['noteText'],'')
                def save(**fields):
                    return alice.post('/music/api/settings',json={**settings,**fields})
                self.assertEqual(save().status_code,200)
                self.assertEqual(bob.get('/music/api/notes').json()[0]['apple']['appleId'],888)
                self.assertEqual(bob.get('/music/api/notes').json()[0]['noteText'],'hello')
                self.assertEqual(save(noteText='a'*121).status_code,400)
                self.assertEqual(save(src='https://invalid.example').status_code,400)
                self.assertEqual(save(appleId=-2).status_code,400)
                self.assertEqual(save(appleId=777).status_code,404)
                self.assertIsNone(save(appleId=None,song=3).json()['apple'])
                note = bob.get('/music/api/notes').json()[0]
                self.assertIsNone(note['apple'])
                self.assertEqual(note['song'],3)
                award=dict(action='award',name='bob',label='music club',symbol='disc')
                self.assertEqual(alice.post('/music/api/badges',json=award).status_code,403)
                owner=alice.get('/music/api/me').json()['me']
                self.assertEqual(owner['genres'],'jazz')
                with patch.dict(os.environ,OPENNOTE_OWNER_LIBRARY=owner['library']):
                    self.assertEqual(bob.post('/music/api/badges',json=award).status_code,403)
                    self.assertEqual(alice.post('/music/api/badges',json=award).status_code,200)
                    self.assertEqual(alice.get('/music/api/notes').json()[0]['badges'][0]['label'],'music club')
                    self.assertEqual(bob.get('/music/api/me').json()['me']['badges'][0]['symbol'],'disc')
                    self.assertEqual(alice.post('/music/api/badges',json={**award,'action':'remove'}).status_code,200)
