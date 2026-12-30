import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toYouTubeUrl } from './WatchTogether';

const expected = 'https://www.youtube.com/watch?v=4NRXx6U8ABQ';

test('YouTube video links become one clean watch link', () => {
	for (const link of [
		'https://www.youtube.com/watch?v=4NRXx6U8ABQ&list=RD4NRXx6U8ABQ&t=30s',
		'https://m.youtube.com/watch?app=desktop&v=4NRXx6U8ABQ',
		'https://music.youtube.com/watch?v=4NRXx6U8ABQ',
		'https://youtu.be/4NRXx6U8ABQ?si=abc',
		'https://youtube.com/shorts/4NRXx6U8ABQ',
		'https://www.youtube.com/live/4NRXx6U8ABQ',
		'youtu.be/4NRXx6U8ABQ',
		' <https://youtu.be/4NRXx6U8ABQ> ',
	]) {
		assert.equal(toYouTubeUrl(link), expected, link);
	}
});

test('anything else is refused', () => {
	for (const link of [
		'',
		'never gonna give you up',
		'https://www.youtube.com/playlist?list=PL123',
		'https://www.youtube.com/@LofiGirl',
		'https://youtu.be/short',
		'https://evil.example/watch?v=4NRXx6U8ABQ',
		'https://youtube.com.evil.example/watch?v=4NRXx6U8ABQ',
		'https://www.youtube.com/watch?v=4NRXx6U8AB`',
		'javascript://youtu.be/4NRXx6U8ABQ',
	]) {
		assert.equal(toYouTubeUrl(link), null, link);
	}
});
