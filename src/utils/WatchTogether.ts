/** Discord's own Watch Together activity. Other activities may not load YouTube's player. */
export const WATCH_TOGETHER_APP_ID = '880218394199220334';

/** Returns a clean watch link for a YouTube video link, or null for anything else. */
export function toYouTubeUrl(input: string): string | null {
	const link = input.trim().replace(/^<|>$/g, '');
	let url: URL;
	try {
		url = new URL(/^[a-z][a-z\d+.-]*:/i.test(link) ? link : `https://${link}`);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

	const host = url.hostname.replace(/^(www|m|music)\./, '');
	const [first, second] = url.pathname.split('/').filter(Boolean);
	let id: string | null | undefined;
	if (host === 'youtu.be') id = first;
	else if (host === 'youtube.com') id = first === 'watch' ? url.searchParams.get('v') : ['shorts', 'live'].includes(first) ? second : null;

	return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
}
