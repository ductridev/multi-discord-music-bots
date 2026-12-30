import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type PlayRow, computeWrapped, coverOf, isFresh, toRecap, yearWindow } from './Wrapped';
import { WRAPPED_PAGES, canWrite, drawCard } from './WrappedCards';

const start = Date.parse('2026-03-02T10:00:00+07:00');
const recapOf = (rows: PlayRow[]) =>
	toRecap({
		userId: 'me',
		year: 2026,
		builtAt: start,
		stats: computeWrapped(rows),
		fans: rows.length ? [{ u: rows[0].u, p: 'me', n: 2 }, { u: rows[0].u, p: 'you', n: 5 }] : [],
		historyStart: start,
		botNames: new Map([['b1', 'BuNgo']]),
		known: new Map([['https://open.spotify.com/track/1', { names: ['A', 'B'], image: 'https://i.scdn.co/image/1' }]]),
		artistsPending: false,
		commands: [{ name: 'play', count: 3 }, { name: 'skip', count: 1 }],
		playlists: { count: 0, songs: 0 },
	});
const rows: PlayRow[] = [0, 1].map((i) => ({ g: 'g1', b: 'b1', u: 'https://open.spotify.com/track/1', t: 'Đêm', s: start + i * 200_000, e: null, d: 180, l: 1 }));

test('a recap holds everything the cards show and survives being saved', () => {
	const recap = recapOf(rows);
	assert.deepEqual(JSON.parse(JSON.stringify(recap)), recap);
	assert.deepEqual([recap.plays, recap.seconds, recap.songCount, recap.artistCount], [2, 360, 1, 2]);
	assert.deepEqual(recap.place, { rank: 2, total: 2 });
	assert.equal(recap.songs[0].image, 'https://i.scdn.co/image/1');
	assert.equal(recap.repeat?.title, 'Đêm');
	assert.deepEqual(recap.months[2].top, { url: rows[0].u, title: 'Đêm' });
	assert.deepEqual(recap.bots, [{ name: 'BuNgo', plays: 2 }]);
	assert.equal(recap.commands.total, 4);
	assert.equal(recap.historyStart, start);
});

test('a recap is rebuilt daily, sooner while artists are missing, and never after the year', () => {
	const recap = recapOf(rows);
	const hour = 3_600_000;
	assert.equal(isFresh(recap, start + 25 * hour), true);
	assert.equal(isFresh(recap, start + 27 * hour), false);
	assert.equal(isFresh({ ...recap, artistsPending: true }, start + hour), false);
	const after = yearWindow(2026).to.getTime();
	assert.equal(isFresh({ ...recap, builtAt: after }, after + 9000 * hour), true);
});

test('YouTube links bring their own cover', () => {
	const known = new Map();
	for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=1', 'https://music.youtube.com/watch?list=1&v=dQw4w9WgXcQ']) {
		assert.equal(coverOf(url, known), 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
	}
	assert.equal(coverOf('https://soundcloud.com/a/b', known), null);
});

test('every card can be drawn, also for somebody without a single song', async () => {
	const text = { t: (key: string) => key, lang: 'vi' };
	for (const recap of [recapOf(rows), recapOf([])]) {
		recap.songs.forEach((song) => (song.image = null));
		recap.artists.forEach((artist) => (artist.image = null));
		for (const page of WRAPPED_PAGES) {
			const card = await drawCard(page, recap, { name: 'Ngọc 🎵', avatar: null }, text);
			assert.equal(card.subarray(8, 12).toString(), 'WEBP', page);
		}
	}
});

test('letters without any font are noticed', async () => {
	assert.equal(await canWrite('🎵 Bài hát bạn nghe nhiều nhất'), true);
	assert.equal(await canWrite('a\u{F0001}'), false);
});
