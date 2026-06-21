import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { PublicUser } from '../app';
import { AppError } from '../utils/app-error';

export interface AuthUserRecord extends PublicUser {
  passwordHash: string;
  isActive: boolean;
}

export interface SessionRecord {
  expiresAt: Date;
  revokedAt: Date | null;
  user: AuthUserRecord;
}

export interface AuthRepository {
  findUserByEmail(email: string): Promise<AuthUserRecord | null>;
  createSession(input: {
    tokenHash: string;
    userId: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<void>;
  findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  revokeSession(tokenHash: string): Promise<void>;
}

function publicUser(user: AuthUserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly options: { sessionDays: number },
  ) {}

  async login(
    email: string,
    password: string,
    metadata: { ipAddress?: string; userAgent?: string },
  ): Promise<{ token: string; expiresAt: Date; user: PublicUser }> {
    const user = await this.repository.findUserByEmail(email);
    const valid = user && user.isActive && await bcrypt.compare(password, user.passwordHash);
    if (!valid || !user) {
      throw new AppError('Email ou senha inválidos.', 401, 'INVALID_CREDENTIALS');
    }

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + this.options.sessionDays * 24 * 60 * 60 * 1000);
    await this.repository.createSession({
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt,
      ...metadata,
    });

    return { token, expiresAt, user: publicUser(user) };
  }

  async authenticate(token: string): Promise<PublicUser | null> {
    const session = await this.repository.findSessionByTokenHash(hashToken(token));
    if (
      !session
      || session.revokedAt
      || session.expiresAt.getTime() <= Date.now()
      || !session.user.isActive
    ) {
      return null;
    }
    return publicUser(session.user);
  }

  async logout(token: string): Promise<void> {
    await this.repository.revokeSession(hashToken(token));
  }
}
