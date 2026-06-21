import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService, type AuthRepository } from './auth.service';

const user = {
  id: 'd67aee64-1bb6-4b78-a8fc-48454b785e0d',
  name: 'Admin',
  email: 'admin@example.com',
  role: 'admin' as const,
  isActive: true,
  passwordHash: bcrypt.hashSync('secret123', 4),
};

function repository(overrides: Partial<AuthRepository> = {}): AuthRepository {
  return {
    findUserByEmail: vi.fn().mockResolvedValue(user),
    createSession: vi.fn().mockResolvedValue(undefined),
    findSessionByTokenHash: vi.fn().mockResolvedValue(null),
    revokeSession: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('AuthService', () => {
  it('creates an opaque session while storing only its hash', async () => {
    const repo = repository();
    const service = new AuthService(repo, { sessionDays: 30 });

    const result = await service.login('admin@example.com', 'secret123', {});

    expect(result.token).toHaveLength(64);
    expect(repo.createSession).toHaveBeenCalledWith(expect.objectContaining({
      tokenHash: createHash('sha256').update(result.token).digest('hex'),
      userId: user.id,
    }));
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rejects incorrect credentials without revealing which field failed', async () => {
    const service = new AuthService(repository(), { sessionDays: 30 });

    await expect(service.login('admin@example.com', 'wrong-pass', {}))
      .rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
  });

  it('authenticates only active, unexpired and unrevoked sessions', async () => {
    const repo = repository({
      findSessionByTokenHash: vi.fn().mockResolvedValue({
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user,
      }),
    });
    const service = new AuthService(repo, { sessionDays: 30 });

    await expect(service.authenticate('opaque-token')).resolves.toEqual({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    });
  });
});
