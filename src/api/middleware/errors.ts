/** An error whose message is meant for the person using the dashboard. */
export class ApiError extends Error {
	constructor(
		public readonly statusCode: number,
		message: string,
	) {
		super(message);
	}
}

/**
 * What may be logged of an error. Prisma puts every query argument in its messages, bot tokens
 * and session tokens included.
 */
export function loggableError(error: unknown): unknown {
	if (error instanceof Error && error.name.startsWith('PrismaClient')) {
		return { name: error.name, code: (error as Error & { code?: string }).code };
	}
	return error;
}
