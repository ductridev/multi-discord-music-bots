import { Server as SocketIOServer } from 'socket.io';
import type { Server as HTTPServer } from 'node:http';
import Logger from '../../structures/Logger';

/**
 * Tells open dashboards that something changed. Events carry ids only; the browser then loads
 * the data through the API.
 */
export class DashboardSocketManager {
	private io: SocketIOServer | null = null;
	private logger = new Logger('DashboardSocket');

	/**
	 * @param isAuthorized Decides from the Cookie header whether a client may connect.
	 */
	public initialize(
		server: HTTPServer,
		corsOrigin: string[],
		isAuthorized: (cookieHeader: string | undefined) => Promise<boolean>,
	): void {
		this.io = new SocketIOServer(server, {
			cors: {
				origin: corsOrigin,
				methods: ['GET', 'POST'],
				credentials: true,
			},
			path: '/socket.io',
			transports: ['polling', 'websocket'], // Support both transports
			allowUpgrades: true, // Allow upgrading from polling to websocket
			pingTimeout: 60000, // Increase ping timeout for stability
			pingInterval: 25000, // Ping every 25 seconds
			maxHttpBufferSize: 10_000, // Clients send nothing but protocol packets
			allowRequest: (request, callback) => {
				isAuthorized(request.headers.cookie).then(
					authorized => callback(authorized ? null : 'Not signed in', authorized),
					() => callback('Could not check the session', false),
				);
			},
		});

		this.logger.success('WebSocket server initialized');
	}

	/** A player in this guild started, stopped or changed. */
	public playersChanged(guildId: string, clientId: string): void {
		this.io?.emit('players:changed', { guildId, clientId });
	}

	/** A bot went online or offline, or its settings or servers changed. */
	public botsChanged(clientId: string): void {
		this.io?.emit('bots:changed', { clientId });
	}

	/** Disconnects every client. The HTTP server is closed by its owner. */
	public close(): void {
		this.io?.disconnectSockets(true);
		this.io?.engine.close();
		this.io = null;
	}
}

// Singleton instance
export const dashboardSocket = new DashboardSocketManager();
