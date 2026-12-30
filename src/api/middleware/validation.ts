import { z } from 'zod';

const snowflake = z.string().regex(/^\d{17,20}$/, 'must be a Discord ID');
const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'must be a bot ID');

export const BOT_STATUSES = ['online', 'idle', 'dnd', 'invisible'] as const;

// The saved queue and player files are named after the bot, so a name must be a valid file name.
const UNSAFE_NAME_CHARACTERS = /[\\/:*?"<>|\x00-\x1f]/g;

const botFields = {
	name: z
		.string()
		.trim()
		.min(1)
		.max(100)
		.refine(name => name.search(UNSAFE_NAME_CHARACTERS) === -1, 'must not contain \\ / : * ? " < > |'),
	// Not trimmed: a prefix may end with a space
	prefix: z.string().max(10).regex(/\S/, 'must not be empty'),
	status: z.enum(BOT_STATUSES),
	activity: z
		.string()
		.trim()
		.max(128)
		.nullable()
		.transform(activity => activity || null),
	activityType: z.number().int().min(0).max(5),
};

export const createBotSchema = z
	.object({
		// The shape matters: fetch repeats a header value it cannot send in its error message.
		token: z
			.string()
			.trim()
			.regex(/^[\w-]{20,60}\.[\w-]{5,10}\.[\w-]{25,60}$/, 'is not a Discord bot token'),
		prefix: botFields.prefix,
		name: botFields.name.optional(),
		status: botFields.status.optional(),
		activity: botFields.activity.optional(),
		activityType: botFields.activityType.optional(),
	})
	.strict();

export const updateBotSchema = z
	.object({ ...botFields, messageContentIntent: z.boolean() })
	.partial()
	.strict()
	.refine(body => Object.keys(body).length > 0, 'Nothing to change');

export const playerControlSchema = z
	.object({
		clientId: snowflake,
		action: z.enum(['pause', 'resume', 'skip', 'stop', 'volume']),
		volume: z.number().int().min(0).max(100).optional(),
	})
	.strict()
	.refine(body => body.action !== 'volume' || body.volume !== undefined, {
		message: 'is required for this action',
		path: ['volume'],
	});

export const loginSchema = z.object({ code: z.string().min(1).max(512) });
export const botParamsSchema = z.object({ id: z.union([snowflake, objectId]) });
export const guildParamsSchema = z.object({ guildId: snowflake });

export type CreateBotBody = z.infer<typeof createBotSchema>;
export type UpdateBotBody = z.infer<typeof updateBotSchema>;
export type PlayerControlBody = z.infer<typeof playerControlSchema>;

/** Turns a Discord username into a name the schema above accepts. */
export function toBotName(username: string): string {
	return username.replace(UNSAFE_NAME_CHARACTERS, ' ').trim().slice(0, 100);
}

/** One readable line for a failed validation, for example "volume: Expected integer, received float". */
export function validationMessage(error: z.ZodError): string {
	const [issue] = error.issues;
	const field = issue.path.join('.');
	return field ? `${field}: ${issue.message}` : issue.message;
}

/** The creation time MongoDB stores in the first four bytes of an ObjectId. */
export function objectIdDate(id: string): Date {
	return new Date(Number.parseInt(id.slice(0, 8), 16) * 1000);
}
