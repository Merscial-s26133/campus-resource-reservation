import type { Profile } from '../domain/types.js';

declare global {
  namespace Express {
    interface Request {
      /** Profile of the signed-in user, set by the authenticate middleware. */
      user?: Profile;
    }
  }
}

export {};
