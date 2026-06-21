import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp, type AuthServiceContract } from './app';

const user = {
  id: 'd67aee64-1bb6-4b78-a8fc-48454b785e0d',
  name: 'Admin',
  email: 'admin@example.com',
  role: 'admin' as const,
};

function authService(): AuthServiceContract {
  return {
    login: vi.fn().mockResolvedValue({
      token: 'opaque-token',
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      user,
    }),
    authenticate: vi.fn().mockResolvedValue(user),
    logout: vi.fn().mockResolvedValue(undefined),
  };
}

describe('createApp', () => {
  it('reports a real database health result', async () => {
    const app = createApp({
      authService: authService(),
      databaseHealth: vi.fn().mockResolvedValue(true),
      version: '1.2.3',
    });

    const response = await request(app).get('/health').expect(200);

    expect(response.body).toMatchObject({
      ok: true,
      version: '1.2.3',
      database: 'connected',
    });
    expect(response.body.uptime).toEqual(expect.any(Number));
  });

  it('sets an httpOnly session cookie after login', async () => {
    const app = createApp({
      authService: authService(),
      databaseHealth: vi.fn().mockResolvedValue(true),
      version: '1.2.3',
    });

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'secret123' })
      .expect(200);

    expect(response.headers['set-cookie'][0]).toContain('sid=opaque-token');
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(response.body).toEqual({ success: true, data: { user } });
  });

  it('returns the authenticated user from the opaque cookie', async () => {
    const service = authService();
    const app = createApp({
      authService: service,
      databaseHealth: vi.fn().mockResolvedValue(true),
      version: '1.2.3',
    });

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', 'sid=opaque-token')
      .expect(200);

    expect(service.authenticate).toHaveBeenCalledWith('opaque-token');
    expect(response.body.data.user).toEqual(user);
  });
});
