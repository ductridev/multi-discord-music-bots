/**
 * Database Utilities
 * Cleanup helpers, temporary announcements and periodic message trackers
 */

import type { PeriodicMessageTracker, TemporaryAnnouncement } from '@prisma/client';
import { prisma } from '../../database/prisma';

// ==================== Cleanup ====================

/**
 * Clean up expired sessions
 */
export async function cleanupExpiredSessions(): Promise<number> {
  const result = await prisma.dashboardSession.deleteMany({
    where: { expiresAt: { lt: new Date() } }
  });
  return result.count;
}

/**
 * Clean up old bot statistics (keep last N days)
 */
export async function cleanupOldStats(daysToKeep: number = 30): Promise<number> {
  const cutoffDate = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000);
  const result = await prisma.botStats.deleteMany({
    where: { timestamp: { lt: cutoffDate } }
  });
  return result.count;
}

/**
 * Clean up old player history (keep last N days)
 */
export async function cleanupOldHistory(daysToKeep: number = 90): Promise<number> {
  const cutoffDate = new Date(Date.now() - daysToKeep * 24 * 60 * 60 * 1000);
  const result = await prisma.playerHistory.deleteMany({
    where: { playedAt: { lt: cutoffDate } }
  });
  return result.count;
}

// ==================== TemporaryAnnouncement Utilities ====================

/**
 * Input type for creating a temporary announcement
 */
export interface CreateTemporaryAnnouncementData {
  title: string;
  description: string;
  color?: string;
  intervalMs?: number;
  expiresAt: Date;
  createdBy: string;
  createdByName?: string;
}

/**
 * Input type for updating a temporary announcement
 */
export interface UpdateTemporaryAnnouncementData {
  title?: string;
  description?: string;
  color?: string;
  intervalMs?: number;
  expiresAt?: Date;
  isActive?: boolean;
}

/**
 * Create a new temporary announcement
 */
export async function createTemporaryAnnouncement(
  data: CreateTemporaryAnnouncementData
): Promise<TemporaryAnnouncement> {
  return await prisma.temporaryAnnouncement.create({
    data: {
      title: data.title,
      description: data.description,
      color: data.color ?? '5865F2',
      intervalMs: data.intervalMs ?? 1800000, // Default: 30 minutes
      expiresAt: data.expiresAt,
      createdBy: data.createdBy,
      createdByName: data.createdByName,
    },
  });
}

/**
 * Get all active temporary announcements (not expired, not disabled)
 */
export async function getActiveTemporaryAnnouncements(): Promise<TemporaryAnnouncement[]> {
  const now = new Date();
  return await prisma.temporaryAnnouncement.findMany({
    where: {
      isActive: true,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Get all temporary announcements (for listing)
 */
export async function getAllTemporaryAnnouncements(): Promise<TemporaryAnnouncement[]> {
  return await prisma.temporaryAnnouncement.findMany({
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Get temporary announcements by filter
 */
export async function getTemporaryAnnouncementsByFilter(
  filter: 'all' | 'active' | 'expired'
): Promise<TemporaryAnnouncement[]> {
  const now = new Date();

  switch (filter) {
    case 'active':
      return await prisma.temporaryAnnouncement.findMany({
        where: {
          isActive: true,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      });
    case 'expired':
      return await prisma.temporaryAnnouncement.findMany({
        where: {
          OR: [
            { isActive: false },
            { expiresAt: { lte: now } },
          ],
        },
        orderBy: { createdAt: 'desc' },
      });
    default:
      return await getAllTemporaryAnnouncements();
  }
}

/**
 * Get a single temporary announcement by ID
 */
export async function getTemporaryAnnouncement(id: string): Promise<TemporaryAnnouncement | null> {
  return await prisma.temporaryAnnouncement.findUnique({
    where: { id },
  });
}

/**
 * Update a temporary announcement
 */
export async function updateTemporaryAnnouncement(
  id: string,
  data: UpdateTemporaryAnnouncementData
): Promise<TemporaryAnnouncement> {
  return await prisma.temporaryAnnouncement.update({
    where: { id },
    data,
  });
}

/**
 * Delete a temporary announcement
 */
export async function deleteTemporaryAnnouncement(id: string): Promise<void> {
  await prisma.temporaryAnnouncement.delete({
    where: { id },
  });
}

/**
 * Update lastSentAt and increment sendCount
 * @param id Announcement ID
 * @param messageIds Optional map of channelId -> messageId for tracking sent messages
 */
export async function markAnnouncementSent(
  id: string,
  messageIds?: Record<string, string>
): Promise<void> {
  await prisma.temporaryAnnouncement.update({
    where: { id },
    data: {
      lastSentAt: new Date(),
      sendCount: { increment: 1 },
      ...(messageIds && { lastMessageIds: messageIds }),
    },
  });
}

/**
 * Mark expired announcements as inactive
 */
export async function markExpiredAnnouncementsInactive(): Promise<number> {
  const now = new Date();
  const result = await prisma.temporaryAnnouncement.updateMany({
    where: {
      isActive: true,
      expiresAt: { lte: now },
    },
    data: { isActive: false },
  });
  return result.count;
}

/**
 * Cleanup expired announcements (delete from database)
 */
export async function cleanupExpiredAnnouncements(): Promise<number> {
  const now = new Date();
  const result = await prisma.temporaryAnnouncement.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: now } },
        { isActive: false },
      ],
    },
  });
  return result.count;
}

/**
 * Get temporary announcement statistics
 */
export async function getTemporaryAnnouncementStats() {
  const now = new Date();
  const [total, active, expired, totalSends] = await Promise.all([
    prisma.temporaryAnnouncement.count(),
    prisma.temporaryAnnouncement.count({
      where: { isActive: true, expiresAt: { gt: now } },
    }),
    prisma.temporaryAnnouncement.count({
      where: {
        OR: [
          { isActive: false },
          { expiresAt: { lte: now } },
        ],
      },
    }),
    prisma.temporaryAnnouncement.aggregate({
      _sum: { sendCount: true },
    }),
  ]);

  return {
    total,
    active,
    expired,
    totalSends: totalSends._sum.sendCount ?? 0,
  };
}

// ==================== PeriodicMessageTracker Utilities ====================

/**
 * Get periodic message tracker for a guild/bot combination
 */
export async function getPeriodicMessageTracker(
  guildId: string,
  botClientId: string
): Promise<PeriodicMessageTracker | null> {
  return await prisma.periodicMessageTracker.findUnique({
    where: {
      guildId_botClientId: { guildId, botClientId }
    }
  });
}

/**
 * Upsert periodic message tracker with new message ID
 */
export async function upsertPeriodicMessageTracker(
  guildId: string,
  botClientId: string,
  channelId: string,
  messageId: string
): Promise<void> {
  await prisma.periodicMessageTracker.upsert({
    where: {
      guildId_botClientId: { guildId, botClientId }
    },
    update: {
      channelId,
      messageId,
      sentAt: new Date()
    },
    create: {
      guildId,
      botClientId,
      channelId,
      messageId
    }
  });
}

/**
 * Delete periodic message tracker when session ends
 */
export async function deletePeriodicMessageTracker(
  guildId: string,
  botClientId: string
): Promise<void> {
  try {
    await prisma.periodicMessageTracker.delete({
      where: {
        guildId_botClientId: { guildId, botClientId }
      }
    });
  } catch {
    // Ignore if not found
  }
}

/**
 * Cleanup old periodic message trackers
 * Removes trackers older than specified days
 * @param daysOld - Delete trackers older than this many days
 * @returns Number of deleted records
 */
export async function cleanupOldPeriodicMessageTrackers(daysOld: number = 7): Promise<number> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysOld);

  const result = await prisma.periodicMessageTracker.deleteMany({
    where: {
      updatedAt: {
        lt: cutoffDate
      }
    }
  });

  return result.count;
}
