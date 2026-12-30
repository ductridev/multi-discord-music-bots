export interface Site {
	/** Lavalink's source name where it has one. */
	id: string;
	name: string;
}

const SITES: [id: string, name: string, ...hosts: string[]][] = [
	['youtube', 'YouTube', 'youtube.com', 'youtu.be'],
	['spotify', 'Spotify', 'spotify.com', 'spotify.link'],
	['soundcloud', 'SoundCloud', 'soundcloud.com'],
	['applemusic', 'Apple Music', 'music.apple.com', 'itunes.apple.com'],
	['deezer', 'Deezer', 'deezer.com', 'deezer.page.link'],
	['tidal', 'Tidal', 'tidal.com'],
	['qobuz', 'Qobuz', 'qobuz.com'],
	['jiosaavn', 'JioSaavn', 'jiosaavn.com'],
	['yandexmusic', 'Yandex Music', 'music.yandex.ru', 'music.yandex.com'],
	['vkmusic', 'VK Music', 'vk.com', 'vk.ru'],
	['bandcamp', 'Bandcamp', 'bandcamp.com'],
	['twitch', 'Twitch', 'twitch.tv'],
	['vimeo', 'Vimeo', 'vimeo.com'],
	// Lavalink calls all of these "vuiz".
	['zingmp3', 'Zing MP3', 'zingmp3.vn'],
	['nhaccuatui', 'NhacCuaTui', 'nhaccuatui.com'],
	['nhacvn', 'Nhac.vn', 'nhac.vn'],
	['keeng', 'Keeng', 'keeng.vn'],
	['tkaraoke', 'TKaraoke', 'tkaraoke.com'],
	['suno', 'Suno', 'suno.com'],
	['mixcloud', 'Mixcloud', 'mixcloud.com'],
	['tiktok', 'TikTok', 'tiktok.com'],
	['douyin', 'Douyin', 'douyin.com'],
	['facebook', 'Facebook', 'facebook.com', 'fb.watch'],
	['instagram', 'Instagram', 'instagram.com'],
	['threads', 'Threads', 'threads.net', 'threads.com'],
	['x', 'X', 'x.com', 'twitter.com'],
	['bilibili', 'Bilibili', 'bilibili.com', 'b23.tv'],
	['pinterest', 'Pinterest', 'pinterest.com', 'pin.it'],
	['snapchat', 'Snapchat', 'snapchat.com'],
	['tumblr', 'Tumblr', 'tumblr.com'],
	['linkedin', 'LinkedIn', 'linkedin.com'],
];

const byHost = new Map(SITES.flatMap(([id, name, ...hosts]) => hosts.map((host): [string, Site] => [host, { id, name }])));

/** The site a link belongs to, read from its host only. */
export function siteOf(url: string): Site | undefined {
	let host: string;
	try {
		host = new URL(url).hostname;
	} catch {
		return undefined;
	}
	// a.b.c is looked up as a.b.c, then b.c, then c
	for (; host; host = host.slice(host.indexOf('.') + 1)) {
		const site = byHost.get(host);
		if (site || !host.includes('.')) return site;
	}
	return undefined;
}
