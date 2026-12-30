import type { FastifyRequest } from 'fastify';
import { env } from '../env';
import { ApiError } from './middleware/errors';

export interface DiscordProfile {
	id: string;
	username: string;
	global_name?: string | null;
	avatar: string | null;
}

/** The first address in DASHBOARD_URL, without a slash at the end. */
export const dashboardUrl = () => env.DASHBOARD_URL.split(',')[0].trim().replace(/\/+$/, '');

/** Exchanges the code of a Discord sign-in for the profile of that person. */
export async function readDiscordProfile(code: string, log: FastifyRequest['log']): Promise<DiscordProfile> {
	// Exchange code for access token
	const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({
			client_id: env.DISCORD_CLIENT_ID || env.TOPGG_CLIENT_ID || '',
			client_secret: env.DISCORD_CLIENT_SECRET || '',
			grant_type: 'authorization_code',
			code,
			redirect_uri: `${dashboardUrl()}/auth/callback`,
		}),
		signal: AbortSignal.timeout(10_000),
	});
	const tokenData = (await tokenResponse.json()) as { access_token?: string; error?: string };

	if (!tokenResponse.ok || !tokenData.access_token) {
		log.warn(`Discord token exchange failed: ${tokenData.error ?? tokenResponse.status}`);
		throw new ApiError(400, 'Discord did not accept this sign-in. Please try again.');
	}

	// Fetch user info
	const userResponse = await fetch('https://discord.com/api/users/@me', {
		headers: { Authorization: `Bearer ${tokenData.access_token}` },
		signal: AbortSignal.timeout(10_000),
	});
	if (!userResponse.ok) throw new ApiError(400, 'Could not read your Discord profile. Please try again.');
	return (await userResponse.json()) as DiscordProfile;
}
