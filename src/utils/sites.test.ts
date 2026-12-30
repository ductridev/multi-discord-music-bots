import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteOf } from './sites';

test('a site is known by its host and nothing else in the link', () => {
	const ids: Record<string, string | undefined> = {
		'https://music.youtube.com/watch?v=1': 'youtube',
		'https://YouTu.be/1': 'youtube',
		'https://music.apple.com/vn/album/1?i=2': 'applemusic',
		'https://artist.bandcamp.com/track/1': 'bandcamp',
		'https://zingmp3.vn/bai-hat/a/1.html': 'zingmp3',
		'https://vt.tiktok.com/abc/': 'tiktok',
		'https://twitter.com/a/status/1': 'x',
		'https://notyoutube.com/': undefined,
		'https://netflix.com/': undefined,
		'https://youtube.com.evil.example/': undefined,
		'https://evil.example/?u=youtube.com': undefined,
		'http://localhost/a.mp3': undefined,
		'https://a./': undefined,
		'https://a../': undefined,
		'not a link': undefined,
		'': undefined,
	};
	for (const [url, id] of Object.entries(ids)) assert.equal(siteOf(url)?.id, id, url);
	assert.equal(siteOf('https://zingmp3.vn/1')?.name, 'Zing MP3');
});
