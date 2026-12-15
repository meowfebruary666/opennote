import json
import os
import unittest
from unittest.mock import patch
from catalog import Album, Search, catalog, portrait_frame, portrait, frame, song

class CatalogTests(unittest.TestCase):
    def test_artwork(self):
        template = 'https://is1-ssl.mzstatic.com/image/thumb/Video124/example.png/{w}x{h}bb.{f}'
        def page(url):
            return json.dumps({'tallVideoArtwork': {'dictionary': {'motionDetailTall':
                {'previewFrame': {'url':url}}}}},separators=(',',':'))
        self.assertTrue(portrait_frame(page(template)).endswith('/1200x1600bb.jpg'))
        for malformed in ('', '{"tallVideoArtwork":null}', '{"tallVideoArtwork":{',
                          page('https://example.org/album.png'),page(template+'?unsafe')):
            self.assertIsNone(portrait_frame(malformed))
        frame.cache_clear()
        with patch('catalog.read',return_value=page(template)) as fetch:
            first = portrait(Album(albumId=123))
            self.assertEqual(portrait(Album(albumId=123)),first)
            fetch.assert_called_once_with('https://music.apple.com/us/album/123')

    @patch.dict(os.environ, APPLE_MUSIC_DEVELOPER_TOKEN='')
    def test_search(self):
        data = dict(kind='song',trackId=1,collectionId=2,artistName='Artist',
                    collectionName='Album',trackName='Title',
                    previewUrl='https://audio-ssl.itunes.apple.com/itunes-assets/example.m4a',
                    artworkUrl100='https://is1-ssl.mzstatic.com/image/thumb/Music/100x100bb.jpg')
        with patch('catalog.read',return_value=json.dumps({'results':[data]})) as fetch:
            track = catalog(Search(term='a&b'))[0]
            self.assertIn('term=a%26b',fetch.call_args.args[0])
            self.assertEqual(track['albumId'],2)
            self.assertEqual(track['album'],'album')
            self.assertTrue(track['cover'].endswith('/1200x1200bb.jpg'))
        self.assertIsNone(song(dict(data,previewUrl='https://example.org')))
        self.assertIsNone(song(dict(data,artworkUrl100='data:image/png;base64,abc')))

if __name__ == '__main__':
    unittest.main()
