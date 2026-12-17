"""Catalog normalization and private note lifecycle with isolated accounts."""
import importlib.util
from pathlib import Path
import json
import os
import secrets
import tempfile
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

class SpotifyTests(unittest.TestCase):
    def test_accounts(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ,OPENNOTE_DB=folder+'/test.db'):
            spec = importlib.util.spec_from_file_location('test_server', Path(__file__).parents[1] / 'server.py')
            server = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(server)
            def join(name, spotify=None):
                user = TestClient(server.app,base_url='https://testserver',headers={'X-Opennote':'1'})
                reply = user.post('/music/api/auth',json=dict(name=name,password=secrets.token_urlsafe(),
                    genres='jazz',signup=True,avatar=0,accepted=True,song=0,spotifyId=spotify))
                self.assertEqual(reply.status_code,200)
                return user
            with patch('catalog.read',return_value=''):
                alice = join('alice','4Na0siMtWOW9pJoWJ1Ponv')
                bob = join('bob')
                self.assertEqual(alice.get('/music/api/me').json()['me']['spotify']['spotifyId'],'4Na0siMtWOW9pJoWJ1Ponv')
                alice.post('/music/api/friends',json=dict(action='invite',name='bob'))
                self.assertIsNone(bob.get('/music/api/notes').json()[0]['spotify'])
                bob.post('/music/api/friends',json=dict(action='accept',name='alice'))
                self.assertIsNone(bob.get('/music/api/notes').json()[0]['spotify'])
                settings=dict(song=0,spotifyId='4Na0siMtWOW9pJoWJ1Ponv',avatar=1,sharing=True,noteText='Hello')
                private=alice.post('/music/api/settings',json={**settings,'sharing':False})
                self.assertEqual(private.json()['noteText'],'hello')
                self.assertEqual(bob.get('/music/api/notes').json()[0]['noteText'],'')
                def save(**fields):
                    return alice.post('/music/api/settings',json={**settings,**fields})
                self.assertEqual(save().status_code,200)
                self.assertEqual(bob.get('/music/api/notes').json()[0]['spotify']['spotifyId'],'4Na0siMtWOW9pJoWJ1Ponv')
                self.assertEqual(bob.get('/music/api/notes').json()[0]['noteText'],'hello')
                self.assertEqual(save(noteText='a'*121).status_code,400)
                self.assertEqual(save(src='https://invalid.example').status_code,400)
                self.assertEqual(save(spotifyId=-2).status_code,400)
                self.assertEqual(save(spotifyId=777).status_code,400)
                self.assertIsNone(save(spotifyId=None,song=3).json()['spotify'])
                note = bob.get('/music/api/notes').json()[0]
                self.assertIsNone(note['spotify'])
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
