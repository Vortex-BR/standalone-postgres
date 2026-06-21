import type { PublicUser } from '../app';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        actor: PublicUser;
        effectiveUserId: string;
      };
    }
  }
}

export {};
