import type { FastifyRequest } from 'fastify';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import type {} from './auth'; // Declares request.dashboardUser
import { loggableError } from './errors';

/** Records a change made in the dashboard. Never pass a bot token in `details`. */
export async function recordAudit(
	request: FastifyRequest,
	action: string,
	target: string,
	details: Prisma.InputJsonObject = {},
): Promise<void> {
	try {
		await prisma.auditLog.create({
			data: {
				userId: request.dashboardUser!.id,
				action,
				target,
				metadata: { ...details, ip: request.ip, userAgent: request.headers['user-agent'] ?? 'unknown' },
			},
		});
	} catch (error) {
		// The change itself already happened, so a missing entry must not fail the request
		request.log.error({ err: loggableError(error) }, 'Failed to create audit log');
	}
}
