import type { PrismaClient } from '@prisma/client';
import type {
  AuthRepository,
  AuthUserRecord,
  SessionRecord,
} from '../services/auth.service';

export class PrismaAuthRepository implements AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findUserByEmail(email: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({ where: { email } }) as Promise<AuthUserRecord | null>;
  }

  async createSession(input: {
    tokenHash: string;
    userId: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void> {
    await this.prisma.session.create({ data: input });
  }

  findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    return this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    }) as Promise<SessionRecord | null>;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
