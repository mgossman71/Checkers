import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export interface TokenPayload {
  uid: number;
  role: 'admin' | 'player';
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.jwtExpiresIn } as jwt.SignOptions);
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload & TokenPayload;
    if (typeof decoded.uid !== 'number') return null;
    return { uid: decoded.uid, role: decoded.role };
  } catch {
    return null;
  }
}
