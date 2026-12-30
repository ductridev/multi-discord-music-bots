/**
 * Moves the plays from TrackPlay (one row per play) to PlayDay and Song. Needs a computer with the repository.
 *
 * 1. Look only, changes nothing:
 *      node --env-file=.env --require ts-node/register scripts/move-plays.ts
 * 2. Back up and copy. The database name must match the one in DATABASE_URL:
 *      ... scripts/move-plays.ts --copy <database>
 * 3. Delete the old tables TrackPlay and PlayerHistory. Compares every play first and stops when one is missing:
 *      ... scripts/move-plays.ts --delete-old <database>
 *
 * Deploy the version that writes to PlayDay first, and restart the bots after the copy, so every Wrapped is built again. The copy can be stopped and started again at any time.
 * To put an old table back:
 *   gunzip -c <file> | mongoimport --uri <DATABASE_URL> --collection <TrackPlay|PlayerHistory>
 */
import { once } from 'node:events';
import { createReadStream, createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { finished } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { PrismaClient } from '@prisma/client';
import { addPlays, dayOf, playedMs, runUpdates, songIdOf, type PlayEntry } from '../src/utils/database/playDay';
import { siteOf } from '../src/utils/sites';

const BATCH = 500;
/** An older version that is still running would add plays after the copy. */
const QUIET_MS = 15 * 60_000;

type OldPlay = Record<'guildId' | 'botId' | 'playedBy' | 'trackUrl' | 'trackName' | 'source', string> & {
	duration: number;
	startedAt: { $date: string };
	endedAt?: { $date: string } | null;
	listenerCount: number;
};
type StoredDay = { day: { $date: string }; playedBy: string; songId: { $oid: string }; plays: PlayEntry[] };
type Update = ReturnType<typeof addPlays>;

const time = (value: { $date: string }) => Date.parse(value.$date);
/** Old rows have one name for many sites, the link tells which one it was. */
const sourceFor = (row: Pick<OldPlay, 'trackUrl' | 'source'>) => siteOf(row.trackUrl)?.id ?? row.source;

function toEntry(row: OldPlay): PlayEntry {
	const start = time(row.startedAt);
	const entry: PlayEntry = { t: start - dayOf(start) };
	if (row.endedAt) {
		const end = time(row.endedAt) - start;
		entry.s = playedMs(end, row.duration);
		if (entry.s !== end) entry.e = end;
	}
	if (row.listenerCount > 0) entry.l = row.listenerCount;
	return entry;
}

/** Groups the old plays of one bot in one server into rows of PlayDay. */
export function toUpdates(rows: OldPlay[]): Update[] {
	const updates = new Map<string, Update>();
	for (const row of rows) {
		const context = { guildId: row.guildId, botId: row.botId, playedBy: row.playedBy, autoplay: false };
		const update = addPlays(context, { url: row.trackUrl, source: sourceFor(row) }, dayOf(time(row.startedAt)), []);
		const id = update.q._id.$oid;
		if (!updates.has(id)) updates.set(id, update);
		updates.get(id)!.u.$addToSet.plays.$each.push(toEntry(row));
	}
	return [...updates.values()];
}

const describe = (start: number, end: number | null, playedBy: string, songId: string, listeners: number) =>
	[start, end, playedBy, songId, listeners].join('|');

/** Every old play as text. A play that was saved twice appears once. */
const oldPlays = (rows: OldPlay[]) =>
	new Set(
		rows.map(row =>
			describe(time(row.startedAt), row.endedAt ? time(row.endedAt) : null, row.playedBy, songIdOf(row.trackUrl), Math.max(0, row.listenerCount)),
		),
	);

/** How many old plays can not be read back exactly from the new rows. */
export function countMissing(rows: OldPlay[], days: StoredDay[]): number {
	const missing = oldPlays(rows);
	for (const { day, playedBy, songId, plays } of days) {
		for (const { t, s, e, l } of plays) {
			const start = time(day) + t;
			const length = e ?? s;
			missing.delete(describe(start, length === undefined ? null : start + length, playedBy, songId.$oid, l ?? 0));
		}
	}
	return missing.size;
}

/** Writes one JSON document per line, then reads the file back and counts the documents. */
async function openBackup(file: string) {
	const gzip = createGzip();
	const out = gzip.pipe(createWriteStream(file, { flags: 'wx' }));
	const done = finished(out);
	done.catch(() => {});
	let written = 0;
	return {
		async write(rows: object[]) {
			for (const row of rows) {
				if (!gzip.write(`${JSON.stringify(row)}\n`)) await Promise.race([once(gzip, 'drain'), done]);
				written++;
			}
		},
		async close() {
			gzip.end();
			await done;
			let lines = 0;
			for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip()) })) {
				JSON.parse(line);
				lines++;
			}
			if (lines !== written) throw new Error(`The backup ${file} has ${lines} of ${written} rows. Nothing was changed.`);
			console.log(`Backup complete and readable: ${file} (${lines} rows)`);
		},
		destroy() {
			gzip.destroy();
			out.destroy();
		},
	};
}

async function backUpHistory(prisma: PrismaClient, file: string) {
	const backup = await openBackup(file);
	try {
		let last: unknown;
		for (;;) {
			const pipeline = [...(last ? [{ $match: { _id: { $gt: last } } }] : []), { $sort: { _id: 1 } }, { $limit: 20_000 }];
			const rows = (await prisma.playerHistory.aggregateRaw({ pipeline: pipeline as any })) as unknown as { _id: unknown }[];
			if (!rows.length) break;
			await backup.write(rows);
			last = rows.at(-1)!._id;
		}
		await backup.close();
	} finally {
		backup.destroy();
	}
}

async function databaseSize(prisma: PrismaClient, label: string) {
	const stats = (await prisma.$runCommandRaw({ dbStats: 1 })) as { db: string; dataSize: number; indexSize: number };
	console.log(`${label}: ${((stats.dataSize + stats.indexSize) / 1048576).toFixed(1)} MB (data and indexes)`);
	return stats.db;
}

export interface MoveOptions {
	mode?: 'copy' | 'delete-old';
	/** Must be the name of the connected database. */
	database?: string;
	backupDir: string;
}

export async function movePlays(prisma: PrismaClient, { mode, database, backupDir }: MoveOptions) {
	const connected = await databaseSize(prisma, 'Database size now');
	if (mode && database !== connected) throw new Error(`--${mode} needs the name of the connected database: "${connected}"`);

	const newest = await prisma.trackPlay.findFirst({ orderBy: { startedAt: 'desc' }, select: { startedAt: true } });
	if (!newest) {
		console.log('TrackPlay is empty, there is nothing to move.');
		return;
	}
	if (mode && Date.now() - newest.startedAt.getTime() < QUIET_MS) {
		throw new Error('TrackPlay got a new play in the last 15 minutes. Deploy the new version first, then wait 15 minutes.');
	}

	const old = (pipeline: object[]) => prisma.trackPlay.aggregateRaw({ pipeline: pipeline as any }) as unknown as Promise<any[]>;
	const players: { guildId: string; botId: string }[] = (
		await old([{ $group: { _id: { guildId: '$guildId', botId: '$botId' } } }])
	).map(group => group._id);
	const readBack = (player: object) =>
		prisma.playDay.aggregateRaw({ pipeline: [{ $match: player }] as any }) as unknown as Promise<StoredDay[]>;

	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	let backup: Awaited<ReturnType<typeof openBackup>> | undefined;
	if (mode === 'copy') {
		mkdirSync(backupDir, { recursive: true });
		await backUpHistory(prisma, join(backupDir, `PlayerHistory-${stamp}.jsonl.gz`));
		backup = await openBackup(join(backupDir, `TrackPlay-${stamp}.jsonl.gz`));
	}

	try {
		if (backup) {
			// The whole backup comes first, so an interrupted copy always has one.
			for (const player of players) await backup.write(await old([{ $match: player }]));
			await backup.close();
		}

		const songs = new Set<string>();
		let plays = 0;
		let doubles = 0;
		let days = 0;
		let missing = 0;
		for (const [index, player] of players.entries()) {
			const rows: OldPlay[] = await old([{ $match: player }, { $sort: { startedAt: -1 } }]);
			const updates = toUpdates(rows);

			// Newest first, so a song gets its latest title.
			const newSongs = rows.filter(row => !songs.has(row.trackUrl) && songs.add(row.trackUrl));
			if (mode === 'copy') {
				const songUpdates = newSongs.map(row => ({
					q: { _id: { $oid: songIdOf(row.trackUrl) } },
					u: { $setOnInsert: { url: row.trackUrl, title: row.trackName, source: sourceFor(row), duration: row.duration } },
					upsert: true,
				}));
				for (let i = 0; i < songUpdates.length; i += BATCH) await runUpdates(prisma, 'Song', songUpdates.slice(i, i + BATCH));
				for (let i = 0; i < updates.length; i += BATCH) await runUpdates(prisma, 'PlayDay', updates.slice(i, i + BATCH));
			}

			const converted = updates.map(({ u }) => ({ ...u.$setOnInsert, plays: u.$addToSet.plays.$each }));
			missing += countMissing(rows, mode ? await readBack(player) : converted);
			plays += rows.length;
			doubles += rows.length - oldPlays(rows).size;
			days += updates.length;
			if (mode && (index + 1) % 20 === 0) console.log(`  ${index + 1} of ${players.length} players, ${plays} plays`);
		}

		console.log(`${plays} plays in TrackPlay become ${days} rows in PlayDay and ${songs.size} songs`);
		console.log(`${doubles} of them were saved twice and are kept once`);
		if (missing) throw new Error(`${missing} plays are not in PlayDay. Nothing was deleted. Run --copy again.`);
		console.log('Every play was compared: start, end, person, song and listeners are identical.');

		if (!mode) {
			console.log(`\nNothing was changed. To back up and copy add: --copy ${connected}`);
		} else if (mode === 'copy') {
			// They were built without the plays that were just copied.
			await prisma.wrappedRecap.deleteMany();
			await databaseSize(prisma, '\nDatabase size with both versions');
			console.log('Restart the bots now: they build every Wrapped again from the copied plays.');
			console.log(`The old tables are still there. To delete them add: --delete-old ${connected}`);
		} else {
			// TrackPlay last: as long as it has rows, a stopped run can be started again.
			await prisma.$runCommandRaw({ drop: 'PlayerHistory' });
			await prisma.$runCommandRaw({ drop: 'TrackPlay' });
			await databaseSize(prisma, '\nOld tables deleted. Database size now');
		}
	} finally {
		backup?.destroy();
	}
}

if (require.main === module) {
	const mode = (['copy', 'delete-old'] as const).find(name => process.argv.includes(`--${name}`));
	const prisma = new PrismaClient();
	movePlays(prisma, {
		mode,
		database: mode && process.argv[process.argv.indexOf(`--${mode}`) + 1],
		backupDir: join(process.cwd(), 'backups'),
	})
		.catch(error => {
			console.error(error instanceof Error ? error.message : error);
			process.exitCode = 1;
		})
		.finally(() => prisma.$disconnect());
}
