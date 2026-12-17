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
