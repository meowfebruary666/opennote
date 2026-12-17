import unittest
from unittest.mock import patch
from catalog import SpotifyTrack, spotify

class CatalogTests(unittest.TestCase):
    def test_metadata(self):
        track = SpotifyTrack(id='4Na0siMtWOW9pJoWJ1Ponv')
        with patch('catalog.read',return_value='<head></head><body>') as fetch:
            self.assertEqual(spotify(track),{'html':'<head>'})
            fetch.assert_called_once_with('https://open.spotify.com/track/'+track.id)

    def test_invalid_track(self):
        for value in (123, 'bad', '../'+'a'*19, 'a'*23):
            with self.assertRaises(ValueError):
                SpotifyTrack(id=value)

    def test_collection(self):
        import json
        track = SpotifyTrack(kind='album',id='6dVIqQ8qmQ5GBnJ9shOYGE')
        entity = dict(uri='spotify:album:'+track.id,trackList=[dict(uri='spotify:track:7c378mlmubSu7NGkLFa4sN',title='airbag',extra='omit')])
        data = dict(props=dict(pageProps=dict(state=dict(data=dict(entity=entity)))))
        with patch('catalog.read',return_value='<script id="__NEXT_DATA__">'+json.dumps(data)+'</script>') as fetch:
            song = spotify(track)['trackList'][0]
            self.assertEqual(song['title'],'airbag')
            self.assertNotIn('extra',song)
            fetch.assert_called_once_with('https://open.spotify.com/embed/album/'+track.id)
        with self.assertRaises(ValueError):
            SpotifyTrack(id=track.id,kind='../other')
