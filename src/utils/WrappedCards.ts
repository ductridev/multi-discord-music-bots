import { dirname, join } from 'node:path';
import { type Canvas, GlobalFonts, type Image, type SKRSContext2D, createCanvas, loadImage } from '@napi-rs/canvas';
import { NIGHT_HOURS, type Recap, WRAPPED_TIME_ZONE } from './Wrapped';

export const WRAPPED_PAGES = ['overview', 'songs', 'artists', 'months', 'clock', 'habits'] as const;
export type WrappedPage = (typeof WRAPPED_PAGES)[number];

export interface CardPerson {
	name: string;
	avatar: string | null;
}
/** Text in one language: `t` reads the keys under cmd.wrapped, `lang` is for numbers and dates. */
export interface CardText {
	t: (key: string, vars?: Record<string, string>) => string;
	lang: string;
}

const WIDTH = 1248;
const HEIGHT = 832;
/** The empty part inside the frame picture. */
const LEFT = 118;
const RIGHT = 1130;
const TOP = 104;
const BOTTOM = 726;

/** Light, main and dark color of each card. Also the color of the message. */
export const PALETTES: Record<WrappedPage, [light: string, main: string, dark: string]> = {
	overview: ['#ffd34d', '#ff8a00', '#7a2600'],
	songs: ['#ffb27a', '#ff4b2b', '#6b0f12'],
	artists: ['#ffb3d1', '#ff2e88', '#5e0b3f'],
	months: ['#c9ff7a', '#12c08a', '#04433b'],
	clock: ['#d3c2ff', '#7c5cff', '#22125e'],
	habits: ['#fff0a3', '#ffb800', '#6a3b00'],
};
const MASCOTS: Record<WrappedPage, string> = {
	overview: 'hello',
	songs: 'vinyl',
	artists: 'singer',
	months: 'bars',
	clock: 'moon',
	habits: 'trophy',
};

/** Hosts of covers and avatars. The links come from other services, so nothing else is requested. */
const IMAGE_HOSTS = /(^|\.)(discordapp\.com|ytimg\.com|scdn\.co|spotifycdn\.com|sndcdn\.com|mzstatic\.com|dzcdn\.net)$/;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** Family name and file. One name per file, because a shared name always picks the same file. */
const FONTS = {
	Text: '600SemiBold/BeVietnamPro_600SemiBold.ttf',
	Strong: '800ExtraBold/BeVietnamPro_800ExtraBold.ttf',
	Title: '900Black_Italic/BeVietnamPro_900Black_Italic.ttf',
};
type FontName = keyof typeof FONTS;

let assets: Promise<{ frame: Image; mascots: Record<string, Image> }> | undefined;

function getAssets() {
	assets ??= loadAssets();
	assets.catch(() => (assets = undefined));
	return assets;
}

/** Whether this computer has all letters of a text. Chinese, for example, needs an installed font. */
export async function canWrite(text: string): Promise<boolean> {
	await getAssets();
	return [...text.replace(/[\p{Extended_Pictographic}\ufe0f]/gu, '')].every(canDraw);
}

async function loadAssets() {
	const fonts = dirname(require.resolve('@expo-google-fonts/be-vietnam-pro/package.json'));
	for (const [name, file] of Object.entries(FONTS)) GlobalFonts.registerFromPath(join(fonts, file), `Wrapped ${name}`);

	const picture = (name: string) => loadImage(join(process.cwd(), 'assets', 'img', 'wrapped', `${name}.webp`));
	const names = Object.values(MASCOTS);
	const [frame, ...mascots] = await Promise.all([picture('frame'), ...names.map(picture)]);
	return { frame, mascots: Object.fromEntries(names.map((name, i) => [name, mascots[i]])) };
}

/** A missing picture never stops a card, it gets a placeholder. */
async function loadRemote(url: string | null): Promise<Image | null> {
	try {
		if (!url || !IMAGE_HOSTS.test(new URL(url).hostname)) return null;
		const response = await fetch(url, { signal: AbortSignal.timeout(4_000) });
		if (!response.ok || Number(response.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) {
			await response.body?.cancel();
			return null;
		}
		return await loadImage(Buffer.from(await response.arrayBuffer()));
	} catch {
		return null;
	}
}

const font = (size: number, name: FontName = 'Text') => `${size}px "Wrapped ${name}", sans-serif`;

const letters = new Map<string, boolean>();

function look(text: string): Buffer {
	const ctx = createCanvas(24, 24).getContext('2d');
	ctx.font = font(18);
	ctx.fillText(text, 2, 19);
	return Buffer.from(ctx.getImageData(0, 0, 24, 24).data);
}

/** A letter that neither our font nor the computer has looks like a code point without any meaning: a box. */
function canDraw(letter: string): boolean {
	if (letter < '\u0250') return true;
	let known = letters.get(letter);
	if (known === undefined) {
		known = !look(letter).equals(look('\u{F0000}'));
		letters.set(letter, known);
	}
	return known;
}

/** Leaves out what would draw as a box, and emoji, which have no matching look on the cards. */
const plain = (text: string) =>
	[...text.replace(/[\p{Extended_Pictographic}\p{Cc}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ')].filter(canDraw).join('').trim();

/** Sets the largest font up to `size` that fits, then shortens the text if even the smallest does not. */
function fit(ctx: SKRSContext2D, value: string, width: number, size: number, name: FontName = 'Text', smallest = size * 0.7): string {
	const text = plain(value) || '?';
	for (let s = size; s >= smallest; s -= 2) {
		ctx.font = font(s, name);
		if (ctx.measureText(text).width <= width) return text;
	}
	const rest = [...text];
	while (rest.length > 1 && ctx.measureText(`${rest.join('').trimEnd()}…`).width > width) rest.pop();
	return `${rest.join('').trimEnd()}…`;
}

/** At most two lines. */
function wrap(ctx: SKRSContext2D, value: string, width: number, size: number): string[] {
	ctx.font = font(size);
	const text = plain(value);
	// Chinese and Japanese have no spaces between words.
	const words = text.includes(' ') ? text.split(/(?<= )/) : [...new Intl.Segmenter().segment(text)].map((part) => part.segment);
	let first = words.shift() ?? '';
	while (words.length && ctx.measureText((first + words[0]).trimEnd()).width <= width) first += words.shift();
	return [first, ...(words.length ? [words.join('')] : [])].map((line) => fit(ctx, line, width, size, 'Text', size));
}

const round = (ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) => {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
};

/** Draw with changed settings and put the old ones back. */
function scoped(ctx: SKRSContext2D, draw: () => void) {
	ctx.save();
	draw();
	ctx.restore();
}

function gradient(ctx: SKRSContext2D, x0: number, y0: number, x1: number, y1: number, ...colors: string[]) {
	const result = ctx.createLinearGradient(x0, y0, x1, y1);
	colors.forEach((color, i) => result.addColorStop(i / (colors.length - 1), color));
	return result;
}

/** Text with a thick side, like a sign. The font must be set. */
function text3d(ctx: SKRSContext2D, text: string, x: number, y: number, size: number, [light, main, dark]: string[]) {
	const depth = Math.max(3, Math.round(size / 11));
	scoped(ctx, () => {
		ctx.shadowColor = 'rgba(0,0,0,.55)';
		ctx.shadowBlur = size / 4;
		ctx.shadowOffsetY = depth;
		ctx.fillStyle = dark;
		ctx.fillText(text, x + depth, y + depth);
	});
	for (let i = depth; i > 0; i--) {
		ctx.fillStyle = i > depth / 2 ? dark : main;
		ctx.fillText(text, x + i, y + i);
	}
	ctx.fillStyle = gradient(ctx, 0, y - size * 0.75, 0, y + size * 0.1, '#ffffff', '#ffffff', light);
	ctx.fillText(text, x, y);
}

function glass(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r = 22) {
	scoped(ctx, () => {
		ctx.shadowColor = 'rgba(0,0,0,.45)';
		ctx.shadowBlur = 18;
		ctx.shadowOffsetY = 8;
		ctx.fillStyle = 'rgba(12,8,10,.55)';
		round(ctx, x, y, w, h, r);
		ctx.fill();
	});
	ctx.fillStyle = gradient(ctx, x, y, x, y + h, 'rgba(255,255,255,.2)', 'rgba(255,255,255,.05)');
	round(ctx, x, y, w, h, r);
	ctx.fill();
	ctx.strokeStyle = gradient(ctx, x, y, x + w, y + h, 'rgba(255,255,255,.55)', 'rgba(255,255,255,.06)');
	ctx.lineWidth = 2;
	round(ctx, x + 1, y + 1, w - 2, h - 2, r - 1);
	ctx.stroke();
}

/** Number over its label. */
function tile(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, value: string, label: string, light: string) {
	glass(ctx, x, y, w, h);
	ctx.fillStyle = light;
	const lines = wrap(ctx, label, w - 32, 20);
	const two = lines.length > 1;
	ctx.fillText(fit(ctx, value, w - 32, two ? 34 : 42, 'Strong', 24), x + 16, y + (two ? 41 : h / 2 + 4));
	ctx.fillStyle = 'rgba(255,255,255,.88)';
	ctx.font = font(20);
	lines.forEach((line, i) => ctx.fillText(line, x + 16, y + h - (two ? 14 : 18) - (lines.length - 1 - i) * 23));
}

/** Cuts the middle square out of a picture. YouTube covers have black bars above and below. */
function cover(ctx: SKRSContext2D, image: Image | null, url: string | null, x: number, y: number, size: number, [light, main]: string[]) {
	if (!image) {
		ctx.fillStyle = gradient(ctx, x, y, x + size, y + size, light, main);
		ctx.fillRect(x, y, size, size);
		ctx.fillStyle = 'rgba(0,0,0,.45)';
		ctx.font = font(size * 0.5, 'Strong');
		scoped(ctx, () => {
			ctx.textAlign = 'center';
			ctx.fillText('♪', x + size / 2, y + size * 0.68);
		});
		return;
	}
	const visible = url?.includes('ytimg.com') ? Math.min(image.height, (image.width * 9) / 16) : Math.min(image.width, image.height);
	ctx.drawImage(image, (image.width - visible) / 2, (image.height - visible) / 2, visible, visible, x, y, size, size);
}

function thumbnail(ctx: SKRSContext2D, image: Image | null, url: string | null, x: number, y: number, size: number, radius: number, palette: string[]) {
	scoped(ctx, () => {
		ctx.shadowColor = 'rgba(0,0,0,.6)';
		ctx.shadowBlur = 14;
		ctx.shadowOffsetY = 6;
		ctx.fillStyle = '#000';
		round(ctx, x, y, size, size, radius);
		ctx.fill();
	});
	scoped(ctx, () => {
		round(ctx, x, y, size, size, radius);
		ctx.clip();
		cover(ctx, image, url, x, y, size, palette);
	});
	ctx.strokeStyle = 'rgba(255,255,255,.7)';
	ctx.lineWidth = 3;
	round(ctx, x + 1.5, y + 1.5, size - 3, size - 3, Math.max(0, radius - 1.5));
	ctx.stroke();
}

/** A box seen from the front with its top and right side. `y` is the floor. */
function box3d(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, [light, main, dark]: string[]) {
	const d = Math.min(16, w * 0.32);
	ctx.fillStyle = gradient(ctx, 0, y - h, 0, y, light, main);
	ctx.fillRect(x, y - h, w, h);
	ctx.fillStyle = dark;
	ctx.beginPath();
	ctx.moveTo(x + w, y - h);
	ctx.lineTo(x + w + d, y - h - d);
	ctx.lineTo(x + w + d, y - d);
	ctx.lineTo(x + w, y);
	ctx.fill();
	ctx.fillStyle = '#ffffffd9';
	ctx.beginPath();
	ctx.moveTo(x, y - h);
	ctx.lineTo(x + d, y - h - d);
	ctx.lineTo(x + w + d, y - h - d);
	ctx.lineTo(x + w, y - h);
	ctx.fill();
}

const NO_BAR = ['#ffffff2e', '#ffffff14', '#ffffff0f'];

/** Rectangle around the picture, so it touches the given right and bottom line. */
function mascot(ctx: SKRSContext2D, image: Image, right: number, bottom: number, height: number, glow: string) {
	const width = (image.width / image.height) * height;
	const x = right - width;
	const y = bottom - height;
	scoped(ctx, () => {
		const light = ctx.createRadialGradient(x + width / 2, y + height / 2, 0, x + width / 2, y + height / 2, height * 0.7);
		light.addColorStop(0, `${glow}99`);
		light.addColorStop(1, `${glow}00`);
		ctx.globalCompositeOperation = 'screen';
		ctx.fillStyle = light;
		ctx.fillRect(x - height, y - height, width + height * 2, height * 3);
	});
	scoped(ctx, () => {
		ctx.shadowColor = 'rgba(0,0,0,.6)';
		ctx.shadowBlur = 34;
		ctx.shadowOffsetY = 18;
		ctx.drawImage(image, x, y, width, height);
	});
}

function background(ctx: SKRSContext2D, frame: Image, year: number, [light, main, dark]: string[]) {
	ctx.fillStyle = '#0b0607';
	ctx.fillRect(0, 0, WIDTH, HEIGHT);
	scoped(ctx, () => {
		ctx.beginPath();
		ctx.rect(66, 52, WIDTH - 132, HEIGHT - 104);
		ctx.clip();
		ctx.globalCompositeOperation = 'screen';
		for (const [x, y, r, color, strength] of [[1010, 200, 760, main, 'd0'], [170, 780, 620, dark, 'ff'], [560, 60, 420, light, '40']] as const) {
			const spot = ctx.createRadialGradient(x, y, 0, x, y, r);
			spot.addColorStop(0, color + strength);
			spot.addColorStop(1, `${color}00`);
			ctx.fillStyle = spot;
			ctx.fillRect(0, 0, WIDTH, HEIGHT);
		}
		// The slanted strokes of the BuNgo logo.
		ctx.globalCompositeOperation = 'overlay';
		ctx.fillStyle = '#ffffff30';
		for (const [x, y, w, h] of [[690, 60, 44, 330], [772, 30, 20, 260], [860, 420, 60, 330], [430, 560, 26, 240], [1040, 80, 34, 520], [250, 40, 30, 190]]) {
			ctx.beginPath();
			ctx.moveTo(x + h * 0.5, y);
			ctx.lineTo(x + h * 0.5 + w, y);
			ctx.lineTo(x + w, y + h);
			ctx.lineTo(x, y + h);
			ctx.fill();
		}
		ctx.font = font(400, 'Title');
		ctx.strokeStyle = '#ffffff24';
		ctx.lineWidth = 3;
		ctx.strokeText(String(year), 96, 560);
	});
	ctx.drawImage(frame, 0, 0, WIDTH, HEIGHT);
}

const covers = (rows: { image: string | null }[]) => Promise.all(rows.map((row) => loadRemote(row.image)));

/** Draw one card as WebP. */
export async function drawCard(page: WrappedPage, recap: Recap, person: CardPerson, { t, lang }: CardText): Promise<Buffer> {
	const { frame, mascots } = await getAssets();
	const palette = PALETTES[page];
	const [light, main] = palette;

	const list = page === 'songs' ? recap.songs.slice(0, 5) : page === 'artists' ? recap.artists.slice(0, 5) : [];
	const [images, avatar] = await Promise.all([covers(list), loadRemote(person.avatar)]);

	const canvas: Canvas = createCanvas(WIDTH, HEIGHT);
	const ctx = canvas.getContext('2d');
	background(ctx, frame, recap.year, palette);

	const n = (value: number, digits = 0) => value.toLocaleString(lang, { maximumFractionDigits: digits });
	const minutes = (seconds: number) => t('minutes', { n: n(Math.round(seconds / 60)) });
	const percent = (share: number) => share.toLocaleString(lang, { style: 'percent', maximumFractionDigits: 0 });
	const day = (value: string) =>
		new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: WRAPPED_TIME_ZONE }).format(Date.parse(`${value}T00:00:00+07:00`));

	/** Small line with the person, and the name of the card under it. */
	const heading = (width: number) => {
		thumbnail(ctx, avatar, null, LEFT, TOP - 4, 54, 27, palette);
		ctx.fillStyle = '#ffffffeb';
		ctx.fillText(fit(ctx, t('header', { user: person.name, year: String(recap.year) }), width - 72, 27), LEFT + 70, TOP + 33);
		const title = fit(ctx, t(`titles.${page}`).toLocaleUpperCase(lang), width, 60, 'Title', 34);
		text3d(ctx, title, LEFT, TOP + 118, 60, palette);
	};

	if (page === 'overview') {
		mascot(ctx, mascots.hello, 1222, 804, 610, main);
		thumbnail(ctx, avatar, null, LEFT, TOP, 108, 54, palette);
		ctx.fillStyle = '#fff';
		ctx.fillText(fit(ctx, person.name, 500, 40, 'Strong', 26), LEFT + 130, TOP + 46);
		ctx.fillStyle = light;
		ctx.fillText(fit(ctx, t(`personas.${recap.persona}.name`), 500, 30, 'Text', 22), LEFT + 130, TOP + 90);

		const total = n(Math.round(recap.seconds / 60));
		ctx.fillStyle = '#ffffffeb';
		ctx.fillText(fit(ctx, `${t('labels.time')} (${t('minutes', { n: '' }).trim()})`, 620, 32), LEFT, TOP + 178);
		text3d(ctx, fit(ctx, total, 600, 156, 'Title', 70), LEFT - 4, TOP + 316, 156, palette);

		const tiles: [string, string][] = [
			[n(recap.plays), t('labels.plays')],
			[n(recap.songCount), t('labels.songs')],
			[`${n(recap.artistCount)}${recap.artistsPending ? '+' : ''}`, t('labels.artists')],
			[n(recap.activeDays), t('labels.active_days')],
			[n(recap.streak), t('labels.streak')],
			[recap.place ? `#${n(recap.place.rank)} / ${n(recap.place.total)}` : '-', t('labels.place')],
		];
		tiles.forEach(([value, label], i) => tile(ctx, LEFT + (i % 3) * 214, TOP + 360 + Math.floor(i / 3) * 128, 202, 116, value, label, light));
	}

	if (page === 'songs' || page === 'artists') {
		const artists = page === 'artists';
		mascot(ctx, mascots[MASCOTS[page]], 1220, 806, artists ? 560 : 500, main);
		heading(660);
		if (!list.length) {
			ctx.fillStyle = '#fff';
			ctx.fillText(fit(ctx, t(artists ? 'notes.no_artists' : 'notes.none', { year: String(recap.year) }), 640, 34), LEFT, TOP + 230);
		}
		list.forEach((row, i) => {
			const y = TOP + 158 + i * 94;
			const width = i < 2 || artists ? 640 : 580;
			glass(ctx, LEFT, y, width, 84, 24);
			ctx.font = font(46, 'Title');
			text3d(ctx, String(i + 1), LEFT + 20, y + 58, 46, palette);
			thumbnail(ctx, images[i], row.image, LEFT + 74, y + 8, 68, artists ? 34 : 14, palette);
			ctx.fillStyle = '#fff';
			ctx.fillText(fit(ctx, 'title' in row ? row.title : row.name, width - 176, 29, 'Strong', 24), LEFT + 158, y + 38);
			ctx.fillStyle = light;
			ctx.fillText(fit(ctx, `${n(row.plays)}× · ${minutes(row.seconds)}`, width - 176, 24), LEFT + 158, y + 69);
		});
	}

	if (page === 'months') {
		mascot(ctx, mascots.bars, 1190, 378, 350, main);
		heading(720);
		const busiest = Math.max(...recap.months.map((month) => month.plays), 1);
		const names = new Intl.DateTimeFormat(lang, { month: lang.startsWith('vi') ? 'numeric' : 'short', timeZone: 'UTC' });
		const floor = BOTTOM - 44;
		glass(ctx, LEFT - 6, TOP + 262, RIGHT - LEFT + 12, BOTTOM - TOP - 262, 26);
		recap.months.forEach((month, i) => {
			const x = LEFT + 20 + i * 82.5;
			const height = month.plays ? 14 + (month.plays / busiest) * 250 : 8;
			box3d(ctx, x, floor, 50, height, month.plays ? (month.plays === busiest ? ['#ffe27a', '#ff8a00', '#8a3300'] : palette) : NO_BAR);
			scoped(ctx, () => {
				ctx.textAlign = 'center';
				ctx.fillStyle = '#ffffffe0';
				ctx.fillText(fit(ctx, names.format(Date.UTC(recap.year, i, 1)), 78, 23, 'Text', 17), x + 27, BOTTOM - 12);
				if (month.plays) {
					ctx.fillStyle = '#fff';
					ctx.fillText(fit(ctx, n(month.plays), 80, 24, 'Strong', 17), x + 32, floor - height - 24);
				}
			});
		});
		const best = recap.months.findIndex((month) => month.plays === busiest);
		if (best >= 0) {
			const name = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(recap.year, best, 1));
			ctx.fillStyle = '#fff';
			ctx.fillText(fit(ctx, `${name}: ${n(busiest)}× · ${minutes(recap.months[best].seconds)}`, 640, 38, 'Strong', 28), LEFT, TOP + 184);
			ctx.fillStyle = light;
			ctx.fillText(fit(ctx, recap.months[best].top?.title ?? '', 640, 28), LEFT, TOP + 226);
		}
	}

	if (page === 'clock') {
		mascot(ctx, mascots.moon, 1206, 470, 420, main);
		heading(660);
		const [cx, cy, inner, outer] = [LEFT + 214, TOP + 400, 96, 196];
		const loudest = Math.max(...recap.hours, 1);
		const favourite = recap.hours.indexOf(loudest);
		glass(ctx, cx - 222, cy - 222, 444, 444, 222);
		recap.hours.forEach((seconds, hour) => {
			const angle = ((hour + 0.5) / 24) * Math.PI * 2 - Math.PI / 2;
			const length = 8 + (seconds / loudest) * (outer - inner - 8);
			ctx.lineCap = 'round';
			ctx.lineWidth = 15;
			for (const [offset, color] of [[5, '#00000080'], [0, hour === favourite ? '#ffb800' : seconds ? main : '#ffffff26']] as const) {
				ctx.strokeStyle = color;
				ctx.beginPath();
				ctx.moveTo(cx + Math.cos(angle) * inner + offset, cy + Math.sin(angle) * inner + offset);
				ctx.lineTo(cx + Math.cos(angle) * (inner + length) + offset, cy + Math.sin(angle) * (inner + length) + offset);
				ctx.stroke();
			}
		});
		scoped(ctx, () => {
			ctx.textAlign = 'center';
			const hour = favourite >= 0 && recap.seconds ? `${String(favourite).padStart(2, '0')}:00` : '-';
			ctx.font = font(52, 'Title');
			text3d(ctx, hour, cx - 3, cy + 6, 52, palette);
			ctx.fillStyle = '#ffffffe6';
			ctx.fillText(fit(ctx, t('labels.busiest_hour'), 160, 20, 'Text', 15), cx, cy + 42);
		});

		const x = LEFT + 466;
		const width = RIGHT - x;
		const total = recap.seconds || 1;
		const night = NIGHT_HOURS.reduce((sum, hour) => sum + recap.hours[hour], 0) / total;
		tile(ctx, x, TOP + 358, width / 2 - 8, 104, percent(night), t('labels.night'), light);
		tile(ctx, x + width / 2 + 8, TOP + 358, width / 2 - 8, 104, percent((recap.weekdays[5] + recap.weekdays[6]) / total), t('labels.weekend'), light);
		glass(ctx, x, TOP + 476, width, 146);
		// 5 January 2026 is a Monday.
		const names = new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' });
		const most = Math.max(...recap.weekdays, 1);
		recap.weekdays.forEach((seconds, i) => {
			const step = (width - 40) / 7;
			const left = x + 24 + i * step;
			box3d(ctx, left, TOP + 582, 40, seconds ? 6 + (seconds / most) * 68 : 5, seconds ? palette : NO_BAR);
			scoped(ctx, () => {
				ctx.textAlign = 'center';
				ctx.fillStyle = '#ffffffe0';
				ctx.fillText(fit(ctx, names.format(Date.UTC(2026, 0, 5 + i)), step - 6, 22, 'Text', 15), left + 22, TOP + 610);
			});
		});
	}

	if (page === 'habits') {
		mascot(ctx, mascots.trophy, 1222, 806, 600, main);
		heading(680);
		const tiles: [string, string][] = [
			[recap.biggestDay ? `${n(recap.biggestDay.plays)}× · ${day(recap.biggestDay.day)}` : '-', t('labels.biggest_day')],
			[recap.longestSession ? minutes(recap.longestSession.seconds) : '-', t('labels.session')],
			[recap.topSongFan ? `#${n(recap.topSongFan.rank)} / ${n(recap.topSongFan.total)}` : '-', t('labels.fan')],
			[n(recap.onlyMine.count), t('labels.only_mine')],
			[n(recap.averageListeners, 1), t('labels.listeners')],
			[n(recap.guilds.length), t('labels.servers')],
			[n(recap.skipped), t('labels.skipped')],
			[n(recap.commands.total), t('labels.commands')],
		];
		tiles.forEach(([value, label], i) => tile(ctx, LEFT + (i % 2) * 326, TOP + 152 + Math.floor(i / 2) * 118, 314, 106, value, label, light));
	}

	return await canvas.encode('webp', 88);
}
