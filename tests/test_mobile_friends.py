"""Cross-device friendship and note visibility checks."""
import importlib.util
import os
from pathlib import Path
import secrets
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient


class MobileFriends(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        spec = importlib.util.spec_from_file_location('friends_server', Path(__file__).parents[1] / 'server.py')
        self.server = importlib.util.module_from_spec(spec)
        with patch.dict(os.environ, OPENNOTE_DB=directory.name+'/friends.db'):
            spec.loader.exec_module(self.server)
        self.client = TestClient(self.server.app, base_url='https://notes.test')

    def device(self, name, origin='null'):
        headers = {'Origin':origin, 'Authorization':'Bearer '+secrets.token_hex(32)}
        def call(route, data=None, expected=200):
            result = self.client.request('GET' if data is None else 'POST',
                                         '/music/mobile/'+route, headers=headers, json=data)
            self.assertEqual(result.status_code,expected,result.text)
            self.assertEqual(result.headers.get('access-control-allow-origin'),origin)
            return result.json()
        self.assertEqual(call('register',{'name':name}),{'name':name})
        return call

    def test_friend_lifecycle(self):
        alice = self.device('alice')
        bob = self.device('bob','https://appassets.androidplatform.net')
        eve = self.device('eve')
        alice('friends', {'action':'invite','name':'alice'},400)
        alice('friends', {'action':'invite','name':'bob'})
        alice('friends', {'action':'accept','name':'bob'},409)
        alice('share', {'sharing':True,'noteText':'first'})
        pending = bob('notes')[0]
        self.assertEqual(pending['status'],'received')
        self.assertEqual(pending['noteText'],'')
        self.assertNotIn('token',pending)
        bob('friends', {'action':'accept','name':'alice'})
        self.assertEqual(bob('notes')[0]['noteText'],'first')
        with patch.object(self.server,'lookup',return_value={'appleId':123,'title':'song'}):
            alice('share', {'sharing':True,'noteText':'update','appleId':123,'noteStart':7.5})
        note = bob('notes')[0]
        self.assertEqual(note['noteText'],'update')
        self.assertEqual(note['apple']['noteStart'],7.5)
        self.assertEqual(eve('notes'),[])
        alice('share', {'sharing':False})
        self.assertIsNone(bob('notes')[0]['apple'])
        self.assertEqual(bob('notes')[0]['noteText'],'')
        bob('friends', {'action':'remove','name':'alice'})
        self.assertEqual(alice('notes'),[])
        bob('friends', {'action':'invite','name':'alice'})
        alice('delete',{})
        self.assertEqual(bob('notes'),[])
        alice('notes',expected=401)

    def test_origin_and_identity(self):
        self.device('alice')
        url='/music/mobile/register'
        headers={'Origin':'null','Authorization':'Bearer '+secrets.token_hex(32)}
        self.assertEqual(self.client.post(url,headers=headers,json={'name':'alice'}).status_code,409)
        self.assertEqual(self.client.get('/music/mobile/notes').status_code,401)
        preflight={'Access-Control-Request-Method':'POST',
                   'Access-Control-Request-Headers':'authorization,content-type'}
        self.assertEqual(self.client.options(url,headers={**preflight,'Origin':'null'}).status_code,200)
        self.assertEqual(self.client.options(url,headers={**preflight,'Origin':'https://example.org'}).status_code,400)
        self.assertEqual(self.client.post('/music/api/friends',headers=headers,json={}).status_code,403)
