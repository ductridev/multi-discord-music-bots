import fs from "node:fs";
import path from "node:path";
import { Api } from "@top-gg/sdk";
import {
  ApplicationCommandType,
  Client,
  ClientOptions,
  Collection,
  DiscordAPIError,
  EmbedBuilder,
  Events,
  Interaction,
  PermissionsBitField,
  RESTJSONErrorCodes,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
  Routes,
} from "discord.js";
import type { AutoPoster } from "topgg-autoposter";
import { dashboardSocket } from "../api/websocket/DashboardSocket";
import config from "../config";
import ServerData from "../database/server";
import { env } from "../env";
import loadPlugins from "../plugin/index";
import { Utils } from "../utils/Utils";
import { T, i18n, initI18n, localization } from "./I18n";
import LavalinkClient from "./LavalinkClient";
import Logger from "./Logger";
import type { Command } from "./index";
import { activeBots, registerBot, sessionMap, voiceChannelMap } from "..";
import { BotConfig } from "@prisma/client";
import { PlayerSaver } from "./PlayerSaver";
import { NodeSessionStore } from "./NodeSessionStore";
import { ShardStateManager } from "./ShardStateManager";
import { LavaSrcConfigService } from "../services/LavaSrcConfigService.js";
import { YouTubeConfigService } from "../services/YouTubeConfigService.js";
import { LiveLyricsService } from "../services/LiveLyricsService.js";
import { PeriodicMessageSystem } from "../utils/PeriodicMessageSystem";
import { TemporaryAnnouncementService } from "../services/TemporaryAnnouncementService";
import { TranslationService } from "../services/TranslationService";
import { stopCleanupScheduler } from "../services/DatabaseCleanup";
import { saveSessions } from "../utils/functions/saveSessionsOnExit";

export default class Lavamusic extends Client {
  public commands: Collection<string, any> = new Collection();
  public aliases: Collection<string, any> = new Collection();
  public db = new ServerData({} as BotConfig);
  public cooldown: Collection<string, any> = new Collection();
  public config = config;
  public readonly emoji = config.emoji;
  public readonly color = config.color;
  public body: RESTPostAPIChatInputApplicationCommandsJSONBody[] = [];
  public devBody: RESTPostAPIChatInputApplicationCommandsJSONBody[] = [];
  public topGG!: Api;
  public utils = Utils;
  public env: typeof env = env;
  public childEnv: BotConfig = {} as BotConfig;
  public manager!: LavalinkClient;
  public playerSaver: PlayerSaver | null = null;
  public nodeSessions: NodeSessionStore | null = null;
  public timeoutListenersMap: Map<string, NodeJS.Timeout> = new Map();
  public timeoutSongsMap: Map<string, NodeJS.Timeout> = new Map();
  public logger: Logger;
  public shardStateManager: ShardStateManager | null = null;
  public isShuttingDown: boolean = false;
  public lavaSrcConfigService: LavaSrcConfigService | null = null;
  public youTubeConfigService: YouTubeConfigService | null = null;
  public liveLyricsService: LiveLyricsService | null = null;
  public autoPoster: ReturnType<typeof AutoPoster> | null = null;
  /** Set by the anti-crash plugin. Kept here because a hot reload replaces the plugin module. */
  public processListeners: [event: string, listener: () => void][] = [];
  private registeredEventHandlers: Array<{
    name: string;
    handler: (...args: any[]) => void;
    type: 'client' | 'player' | 'node';
  }> = [];
  constructor(clientOptions: ClientOptions, bot: BotConfig) {
    super(clientOptions);
    this.logger = new Logger(bot.name);
    this.childEnv = bot;
  }
  public embed(): EmbedBuilder {
    return new EmbedBuilder();
  }

  public async start(): Promise<void> {
    initI18n(this.logger);
    this.playerSaver = new PlayerSaver(this.childEnv.name);
    // CRITICAL: Ensure player data is loaded from disk before bot uses it
    await this.playerSaver.ensureLoaded();
    this.nodeSessions = new NodeSessionStore(this.childEnv.name);
    await this.nodeSessions.ensureLoaded();
    this.logger.info(`Player session data loaded for ${this.childEnv.name}`);
    
    this.db = new ServerData(this.childEnv);
    await this.db.connect();
    config.maintenance = await this.db.getMaintainMode();
    
    // Initialize ShardStateManager for cross-shard communication
    this.shardStateManager = new ShardStateManager(this);
    this.logger.info("ShardStateManager initialized");
    
    if (this.env.TOPGG) {
      this.topGG = new Api(this.env.TOPGG);
    } else {
      this.logger.warn("Top.gg token not found!");
    }
    this.rest.setToken(this.childEnv.token ?? "");
    this.manager = new LavalinkClient(this);
    this.lavaSrcConfigService = new LavaSrcConfigService(this.manager);
    this.youTubeConfigService = new YouTubeConfigService(this.manager);
    const nm = this.manager.nodeManager;
    if (process.env.LAVALINK_DEBUG === "true") {
        nm.on("connect",      n => console.log("[NM] connect", n.id));
        nm.on("disconnect",   (n,p) => console.log("[NM] disconnect", n.id, p));
        nm.on("reconnectinprogress", n => console.log("[NM] pending", n.id, n.reconnectionState));
        nm.on("reconnecting", n => console.log("[NM] reconnecting", n.id, "att=", n.reconnectionAttemptCount));
        nm.on("error",        (n,e) => console.log("[NM] error", n.id, e?.message));
        nm.on("destroy",      (n,r) => console.log("[NM] destroy", n.id, r));
    }
    // Node-layer diagnostics, minus the once-a-minute heartbeat. HeartBeatTriggered
    // fires every 60s per node per bot and only confirms the node is alive — its
    // absence is the interesting signal, not its presence. Keeping it would bury
    // everything else in a multi-bot fleet.
    if (process.env.LAVALINK_DEBUG === "true")
        this.manager.on("debug", (ev, p) =>
            p?.functionLayer?.includes("LavalinkNode") &&
            ev !== "HeartBeatTriggered" &&
            console.log("[DBG]", ev, p.state, p.message));
    this.liveLyricsService = new LiveLyricsService(this);
    await this.loadCommands();
    this.logger.info("Successfully loaded commands!");
    await this.validate247Stays();
    await this.loadEvents();
    this.logger.info("Successfully loaded events!");
    loadPlugins(this);

    // The discord.js debug firehose at info level drowns everything else — it
    // includes per-shard heartbeats and every REST call. Opt in with
    // DJS_DEBUG=1 when you actually need it.
    if (process.env.DJS_DEBUG === '1') {
      this.on('debug', m => this.logger.info(`[DJS] ${m}`));
    }
    this.on('error', e => this.logger.error(`[DJS-ERR]`, e));
    this.on('shardError', e => this.logger.error(`[SHARD-ERR]`, e));
    this.on('shardDisconnect', (e, id) =>
      this.logger.warn(`[SHARD-DISC] shard=${id} code=${e.code} reason=${e.reason}`)
    );
    this.on('shardReady', id => this.logger.success(`[SHARD-READY] shard=${id}`));
    this.on('shardReconnecting', id => this.logger.warn(`[SHARD-RECONNECT] shard=${id}`));
    this.on('shardResume', (id, replayed) =>
      this.logger.info(`[SHARD-RESUME] shard=${id} replayed=${replayed}`)
    );

    try {
      this.logger.info(`Logging in as ${this.childEnv.name}...`);
      await this.login(this.childEnv.token);
      this.logger.success(`Login OK for ${this.childEnv.name}`);
    } catch (e) {
      this.logger.error(`Login FAILED for ${this.childEnv.name}:`, e);
      throw e;
    }
    registerBot(this);

    this.on(Events.InteractionCreate, async (interaction: Interaction) => {
      if (interaction.isButton() && interaction.guildId) {
        const setup = await this.db.getSetup(interaction.guildId);
        if (
          setup &&
          interaction.channelId === setup.textId &&
          interaction.message.id === setup.messageId
        ) {
          this.emit("setupButtons", interaction);
        }
      }
    });
  }

  /**
   * Take this bot offline and release everything it holds, without touching the other bots.
   * Like a normal shutdown it keeps the saved players, queues, Lavalink sessions and 24/7
   * settings, so the next start continues where the music stopped. Never throws.
   */
  public async stop(): Promise<void> {
    // Stops the player events from deleting saved data, see PlayerDestroy
    this.isShuttingDown = true;
    // A handler that is still running would read its failing calls as a broken 24/7 channel
    this.db.delete_247 = async () => {};

    const { clientId } = this.childEnv;
    const release = async (what: string, task: () => unknown) => {
      try {
        await task();
      } catch (error) {
        this.logger.error(`Failed to stop ${what}:`, error);
      }
    };

    const players = new Set(this.manager?.players.values());
    if (players.size) await release("sessions", saveSessions);

    const index = activeBots.indexOf(this);
    if (index !== -1) activeBots.splice(index, 1);

    this.removeAllListeners();
    this.on("error", () => {});
    await release("the plugins", () => {
      for (const error of this.shutdownPlugins()) this.logger.error(error);
    });
    this.autoPoster?.stop();

    for (const timers of [this.timeoutListenersMap, this.timeoutSongsMap]) {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    }
    await release("live lyrics", () => this.liveLyricsService?.stopAllSessions());

    for (const [guildId, channels] of voiceChannelMap) {
      for (const [channelId, owner] of channels) {
        if (owner === clientId) channels.delete(channelId);
      }
      if (channels.size === 0) voiceChannelMap.delete(guildId);
    }
    for (const sessions of sessionMap.values()) {
      for (const [channelId, session] of sessions) {
        // The form restoreSessions() loads, so /resumesession still works
        if (typeof session !== "string" && players.has(session)) {
          sessions.set(channelId, JSON.stringify(session.toJSON()));
        }
      }
    }

    await release("Lavalink", () => this.disconnectLavalink());
    await release("the Discord connection", () => this.destroy());
    await release("the player store", () => this.playerSaver?.close());
    this.playerSaver = null;
    await release("the node session store", () => this.nodeSessions?.close());
    await release("the queue store", () => this.manager?.queueStore.close());

    this.logger.info(`Stopped ${this.childEnv.name}`);
    dashboardSocket.botsChanged(clientId);
  }

  private disconnectLavalink(): void {
    if (!this.manager) return;

    // Forget the players instead of destroying them: destroy() deletes the saved queue, and
    // Lavalink keeps the session so that the next start can resume it.
    this.manager.players.clear();
    for (const node of [...this.manager.nodeManager.nodes.values()]) {
      const socket = node["socket"];
      node.destroy("BotStopped");
      // Closing a socket that is still connecting emits an error, and destroy() removed the listeners
      socket?.on("error", () => {});
    }
  }

  public applyPresence(): void {
    this.user?.setPresence({
      activities: [
        {
          name: this.childEnv.activity ?? 'Tui tên Bô',
          type: this.childEnv.activityType as any,
        },
      ],
      status: this.childEnv.status as any,
    });
  }

  public async loadCommands(): Promise<void> {
    const commandsPath = fs.readdirSync(
      path.join(process.cwd(), "dist", "commands")
    );

    for (const dir of commandsPath) {
      const commandFiles = fs
        .readdirSync(path.join(process.cwd(), "dist", "commands", dir))
        .filter((file) => file.endsWith(".js"));

      for (const file of commandFiles) {
        const cmdModule = require(
          path.join(process.cwd(), "dist", "commands", dir, file)
        );
        const command: Command = new cmdModule.default(this, file);
        command.category = dir;

        this.commands.set(command.name, command);
        command.aliases.forEach((alias: string) => {
          this.aliases.set(alias, command.name as any);
        });

        if (command.slashCommand) {
          const data: RESTPostAPIChatInputApplicationCommandsJSONBody = {
            name: command.name,
            description: T('Vietnamese', command.description.content),
            type: ApplicationCommandType.ChatInput,
            options: command.options || [],
            default_member_permissions:
              Array.isArray(command.permissions.user) &&
                command.permissions.user.length > 0
                ? PermissionsBitField.resolve(
                  command.permissions.user as any
                ).toString()
                : null,
            name_localizations: null,
            description_localizations: null,
          };

          const localizations: { name: any[]; description: string[] }[] = [];
          i18n.getLocales().map((locale: any) => {
            localizations.push(
              localization(locale, command.name, command.description.content)
            );
          });

          for (const localization of localizations) {
            const [language, name] = localization.name;
            const [language2, description] = localization.description;
            data.name_localizations = {
              ...data.name_localizations,
              [language]: name,
            };
            data.description_localizations = {
              ...data.description_localizations,
              [language2]: description,
            };
          }

          if (command.options.length > 0) {
            command.options.map((option) => {
              const optionsLocalizations: {
                name: any[];
                description: string[];
              }[] = [];
              i18n.getLocales().map((locale: any) => {
                optionsLocalizations.push(
                  localization(locale, option.name, option.description)
                );
              });

              for (const localization of optionsLocalizations) {
                const [language, name] = localization.name;
                const [language2, description] = localization.description;
                option.name_localizations = {
                  ...option.name_localizations,
                  [language]: name,
                };
                option.description_localizations = {
                  ...option.description_localizations,
                  [language2]: description,
                };
              }
              option.description = T('Vietnamese', option.description);
            });

            data.options?.map((option) => {
              if ("options" in option && option.options!.length > 0) {
                option.options?.map((subOption) => {
                  const subOptionsLocalizations: {
                    name: any[];
                    description: string[];
                  }[] = [];
                  i18n.getLocales().map((locale: any) => {
                    subOptionsLocalizations.push(
                      localization(
                        locale,
                        subOption.name,
                        subOption.description
                      )
                    );
                  });

                  for (const localization of subOptionsLocalizations) {
                    const [language, name] = localization.name;
                    const [language2, description] = localization.description;
                    subOption.name_localizations = {
                      ...subOption.name_localizations,
                      [language]: name,
                    };
                    subOption.description_localizations = {
                      ...subOption.description_localizations,
                      [language2]: description,
                    };
                  }
                  subOption.description = T(
                    'Vietnamese',
                    subOption.description
                  );
                });
              }
            });
          }
          // Dev commands deploy to dev guild(s) only (see deployDevCommands),
          // never global. Everything else is a global slash command.
          if (command.permissions?.dev) {
            this.devBody.push(data);
          } else {
            this.body.push(data);
          }
        }
      }
    }
  }

  private async validate247Stays(): Promise<void> {
    const stay = await this.db.get_247(this.childEnv.clientId);
    if (!Array.isArray(stay)) return;

    await Promise.all(
      stay.map(async (s) => {
        try {
          const guild = await this.guilds.fetch(s.guildId);
          await guild.channels.fetch(s.voiceId);
        } catch (error) {
          // A Discord fault or a rejected token says nothing about the channel, so keep the setting
          const isGone =
            error instanceof DiscordAPIError &&
            [
              RESTJSONErrorCodes.UnknownGuild,
              RESTJSONErrorCodes.UnknownChannel,
              RESTJSONErrorCodes.MissingAccess,
            ].includes(Number(error.code));
          if (isGone) await this.db.delete_247(s.guildId, this.childEnv.clientId);
          else this.logger.warn(`Could not check the 24/7 channel of guild ${s.guildId}:`, error);
        }
      })
    );
  }

  public async deployCommands(guildId?: string): Promise<void> {
    if (!this.application?.id) {
      this.logger.error("Bot is not ready yet—application ID is missing.");
      return;
    }

    const applicationId = this.application.id;
    const route = guildId
      ? Routes.applicationGuildCommands(applicationId, guildId)
      : Routes.applicationCommands(applicationId);

    // Manual guild deploys (the !deploy "Guild" button) get every command,
    // dev included. The global route gets non-dev commands only; dev commands
    // reach their dev guild(s) through deployDevCommands.
    const commands = guildId ? [...this.body, ...this.devBody] : this.body;

    try {
      // Fetch existing commands to preserve Entry Point commands
      const existingCommands = await this.rest.get(route) as any[];
      const entryPointCommands = existingCommands.filter((cmd: any) =>
        cmd.type === ApplicationCommandType.PrimaryEntryPoint || cmd.integration_types?.includes(1) || cmd.contexts?.includes(1)
      );

      // Merge our commands with existing Entry Point commands
      const commandsToUpdate = [
        ...commands,
        ...entryPointCommands.filter((epc: any) =>
          !commands.some((cmd: any) => cmd.name === epc.name)
        )
      ];

      await this.rest.put(route, { body: commandsToUpdate });
      this.logger.info("Successfully deployed slash commands!");
    } catch (error) {
      this.logger.error(error);
    }
  }

  /**
   * Deploy dev-only slash commands to the configured dev guild(s). Guild
   * commands propagate instantly and stay invisible in every other guild, so
   * commands like /eval or /shutdown never show up in the public picker.
   */
  public async deployDevCommands(): Promise<void> {
    if (!this.application?.id) {
      this.logger.error("Bot is not ready yet—application ID is missing.");
      return;
    }

    const guildIds = this.env.DEV_GUILD_IDS;
    if (!guildIds || guildIds.length === 0) {
      this.logger.warn(
        "DEV_GUILD_IDS is not set — dev slash commands were not deployed anywhere."
      );
      return;
    }

    const applicationId = this.application.id;
    for (const guildId of guildIds) {
      try {
        await this.rest.put(
          Routes.applicationGuildCommands(applicationId, guildId),
          { body: this.devBody }
        );
        this.logger.info(`Deployed ${this.devBody.length} dev command(s) to guild ${guildId}.`);
      } catch (error) {
        this.logger.error(`Failed to deploy dev commands to guild ${guildId}:`, error);
      }
    }
  }

  public async loadEvents(): Promise<void> {
    const eventsPath = fs.readdirSync(
      path.join(process.cwd(), "dist", "events")
    );

    for (const dir of eventsPath) {
      const eventFiles = fs
        .readdirSync(path.join(process.cwd(), "dist", "events", dir))
        .filter((file) => file.endsWith(".js"));

      for (const file of eventFiles) {
        const eventModule = require(
          path.join(process.cwd(), "dist", "events", dir, file)
        );
        const event = new eventModule.default(this, file);
        const handler = (...args: any) => event.run(...args);
        const type = dir === "player" ? "player" as const : dir === "node" ? "node" as const : "client" as const;

        if (dir === "player") {
          this.manager.on(event.name, handler);
        } else if (dir === "node") {
          this.manager.nodeManager.on(event.name, handler);
        } else {
          this.on(event.name, handler);
        }

        this.registeredEventHandlers.push({ name: event.name, handler, type });
      }
    }
  }

  private clearRequireCache(dir: string): void {
    const resolved = path.resolve(dir).replace(/\\/g, '/');
    for (const key of Object.keys(require.cache)) {
      if (key.replace(/\\/g, '/').startsWith(resolved)) {
        delete require.cache[key];
      }
    }
  }

  public async reloadCommands(): Promise<{ success: boolean; loaded: number; errors: string[] }> {
    const errors: string[] = [];
    const oldCommands = new Collection(this.commands);
    const oldAliases = new Collection(this.aliases);
    const oldBody = [...this.body];

    try {
      this.clearRequireCache(path.join(process.cwd(), 'dist', 'commands'));
      this.commands.clear();
      this.aliases.clear();
      this.body = [];
      await this.loadCommands();
      this.logger.info(`Hot reloaded ${this.commands.size} commands`);
      return { success: true, loaded: this.commands.size, errors };
    } catch (error: any) {
      this.commands = oldCommands;
      this.aliases = oldAliases;
      this.body = oldBody;
      errors.push(error.message);
      this.logger.error('Failed to reload commands:', error);
      return { success: false, loaded: 0, errors };
    }
  }

  public async reloadEvents(): Promise<{ success: boolean; loaded: number; errors: string[] }> {
    const errors: string[] = [];
    const eventsDir = path.join(process.cwd(), 'dist', 'events');

    // Pre-validate: try loading all event files before removing anything
    try {
      this.clearRequireCache(eventsDir);
      const dirs = fs.readdirSync(eventsDir);
      for (const dir of dirs) {
        const files = fs.readdirSync(path.join(eventsDir, dir)).filter(f => f.endsWith('.js'));
        for (const file of files) {
          require(path.join(eventsDir, dir, file));
        }
      }
    } catch (error: any) {
      errors.push(`Pre-validation failed: ${error.message}`);
      this.logger.error('Event reload pre-validation failed:', error);
      return { success: false, loaded: 0, errors };
    }

    try {
      // Remove all tracked event handlers
      for (const entry of this.registeredEventHandlers) {
        if (entry.type === 'player') {
          (this.manager as any).removeListener(entry.name, entry.handler);
        } else if (entry.type === 'node') {
          (this.manager.nodeManager as any).removeListener(entry.name, entry.handler);
        } else {
          this.removeListener(entry.name, entry.handler);
        }
      }
      this.registeredEventHandlers = [];

      // Clear cache again and re-load
      this.clearRequireCache(eventsDir);
      await this.loadEvents();
      this.logger.info(`Hot reloaded ${this.registeredEventHandlers.length} events`);
      return { success: true, loaded: this.registeredEventHandlers.length, errors };
    } catch (error: any) {
      errors.push(error.message);
      this.logger.error('CRITICAL: Event reload failed. Bot may be in degraded state.', error);
      return { success: false, loaded: 0, errors };
    }
  }

  private shutdownPlugins(): string[] {
    const errors: string[] = [];
    const pluginsDir = path.join(process.cwd(), 'dist', 'plugin', 'plugins');

    if (fs.existsSync(pluginsDir)) {
      const files = fs.readdirSync(pluginsDir).filter(f => f.endsWith('.js'));
      for (const file of files) {
        const pluginPath = path.join(pluginsDir, file);
        try {
          const cached = require.cache[require.resolve(pluginPath)];
          if (cached) {
            const plugin = cached.exports.default;
            if (plugin?.shutdown) {
              plugin.shutdown(this);
              this.logger.info(`Shutdown plugin: ${plugin.name}`);
            }
          }
        } catch (e: any) {
          errors.push(`Shutdown error for ${file}: ${e.message}`);
        }
      }
    }
    return errors;
  }

  public async reloadPlugins(): Promise<{ success: boolean; loaded: number; errors: string[] }> {
    const errors: string[] = [];

    try {
      // Shutdown existing plugins
      errors.push(...this.shutdownPlugins());

      // Clear cache and re-load
      this.clearRequireCache(path.join(process.cwd(), 'dist', 'plugin'));
      await loadPlugins(this);
      this.logger.info('Hot reloaded plugins');
      return { success: true, loaded: 1, errors };
    } catch (error: any) {
      errors.push(error.message);
      this.logger.error('Failed to reload plugins:', error);
      return { success: false, loaded: 0, errors };
    }
  }

  public async reloadServices(): Promise<{ success: boolean; reloaded: string[]; errors: string[] }> {
    const errors: string[] = [];
    const reloaded: string[] = [];

    // 1. Stop PeriodicMessageSystem
    try {
      PeriodicMessageSystem.stopPeriodicCheck();
      reloaded.push('PeriodicMessageSystem (stopped)');
    } catch (e: any) {
      errors.push(`PeriodicMessageSystem stop: ${e.message}`);
    }

    // 2. Stop TemporaryAnnouncementService
    try {
      TemporaryAnnouncementService.stopIntervalCheck();
      reloaded.push('TemporaryAnnouncementService (stopped)');
    } catch (e: any) {
      errors.push(`TemporaryAnnouncementService stop: ${e.message}`);
    }

    // 3. Stop DatabaseCleanup cron jobs
    try {
      stopCleanupScheduler();
      reloaded.push('DatabaseCleanup (stopped)');
    } catch (e: any) {
      errors.push(`DatabaseCleanup stop: ${e.message}`);
    }

    // 4. Reset TranslationService singleton
    try {
      TranslationService.resetInstance();
      reloaded.push('TranslationService (reset)');
    } catch (e: any) {
      errors.push(`TranslationService reset: ${e.message}`);
    }

    // 5. Stop LiveLyricsService sessions
    try {
      if (this.liveLyricsService) {
        await this.liveLyricsService.stopAllSessions();
        reloaded.push('LiveLyricsService (sessions stopped)');
      }
    } catch (e: any) {
      errors.push(`LiveLyricsService stop: ${e.message}`);
    }

    // 6. Clear require cache for services and utils that hold state
    this.clearRequireCache(path.join(process.cwd(), 'dist', 'services'));
    this.clearRequireCache(path.join(process.cwd(), 'dist', 'utils', 'PeriodicMessageSystem.js'));

    // 7. Re-instantiate per-bot services
    try {
      const { LavaSrcConfigService: FreshLavaSrc } = require('../services/LavaSrcConfigService.js');
      this.lavaSrcConfigService = new FreshLavaSrc(this.manager);

      const { YouTubeConfigService: FreshYouTube } = require('../services/YouTubeConfigService.js');
      this.youTubeConfigService = new FreshYouTube(this.manager);

      const { LiveLyricsService: FreshLyrics } = require('../services/LiveLyricsService.js');
      this.liveLyricsService = new FreshLyrics(this);

      reloaded.push('LavaSrcConfigService', 'YouTubeConfigService', 'LiveLyricsService');
    } catch (e: any) {
      errors.push(`Service re-instantiation: ${e.message}`);
    }

    // 8. Restart global services
    try {
      const { PeriodicMessageSystem: FreshPeriodic } = require('../utils/PeriodicMessageSystem');
      FreshPeriodic.startPeriodicCheck();
      reloaded.push('PeriodicMessageSystem (restarted)');
    } catch (e: any) {
      errors.push(`PeriodicMessageSystem restart: ${e.message}`);
    }

    try {
      const { TemporaryAnnouncementService: FreshTempAnnounce } = require('../services/TemporaryAnnouncementService');
      FreshTempAnnounce.startIntervalCheck();
      reloaded.push('TemporaryAnnouncementService (restarted)');
    } catch (e: any) {
      errors.push(`TemporaryAnnouncementService restart: ${e.message}`);
    }

    try {
      const { startCleanupScheduler: freshStartCleanup } = require('../services/DatabaseCleanup');
      freshStartCleanup();
      reloaded.push('DatabaseCleanup (restarted)');
    } catch (e: any) {
      errors.push(`DatabaseCleanup restart: ${e.message}`);
    }

    this.logger.info(`Hot reloaded services: ${reloaded.join(', ')}`);
    return { success: errors.length === 0, reloaded, errors };
  }
}