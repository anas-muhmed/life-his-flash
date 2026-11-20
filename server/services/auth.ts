import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { requestAudit } from '../db.js';
import { DomainError } from '../domain.js';
import type { Staff } from '../domain.js';
import type { IdentityRepository } from '../repositories/identity.js';

const derive = promisify(scrypt);
const lifetime = 8 * 60 * 60;
const dummyCredential = 'a'.repeat(32) + ':' + '0'.repeat(128);
const bearerPattern = /^[A-Za-z0-9_-]{43}$/;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = (await derive(password, salt, 64)) as Buffer;
  return salt + ':' + key.toString('hex');
}

export async function checkPassword(password: string, stored: string) {
  const [salt, expected] = stored.split(':');
  if (!salt || !expected || !/^[0-9a-f]{128}$/.test(expected)) return false;
  const actual = (await derive(password, salt, 64)) as Buffer;
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}

export class AuthService {
  constructor(private readonly repository: IdentityRepository,
    private readonly membership?: (tenantId:string,login:string)=>boolean | Promise<boolean>) {}

  async signIn(login: string, password: string) {
    const credential = await this.repository.credential(login.trim().toLowerCase());
    const valid = await checkPassword(password, credential?.passwordHash ?? dummyCredential);
    if (!credential || !valid) throw new DomainError(401, 'INVALID_CREDENTIALS', 'Sign-in failed.');
    const context = requestAudit.getStore();
    if (context) context.actor = {id: credential.employeeId, name: credential.name, facility: credential.facility};
    const token = randomBytes(32).toString('base64url');
    const hash = tokenHash(token);
    await this.repository.startSession(hash, credential.id, new Date(Date.now() + lifetime * 1000));
    return { token, maxAge: lifetime, staff: await this.requireStaff(token) };
  }

  async requireStaff(token: string | undefined, permission?: string, expectedContext?: string | string[]): Promise<Staff> {
    const actor = token && bearerPattern.test(token) ? await this.repository.principal(tokenHash(token)) : undefined;
    if (!actor) throw new DomainError(401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
    const tenantId=requestAudit.getStore()?.tenantId;
    const {login,...staff}=actor;
    if(tenantId && !await this.membership?.(tenantId,login)) throw new DomainError(401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
    const scope=[...(tenantId?[tenantId]:[]),actor.facilityId,actor.id].map(encodeURIComponent).join('/');
    if (expectedContext !== undefined && expectedContext !== scope) {
      throw new DomainError(409, 'SESSION_CHANGED', 'The staff session changed. Sign in again.');
    }
    if (permission && !actor.permissions.includes(permission)) {
      throw new DomainError(403, 'ACCESS_DENIED', 'Your staff role cannot perform this action.');
    }
    return tenantId?{...staff,tenantId}:staff;
  }

  async signOut(token: string | undefined) {
    if (token && bearerPattern.test(token)) {
      const hash = tokenHash(token);
      const staff = await this.repository.principal(hash);
      const context = requestAudit.getStore();
      if (context && staff) context.actor = {id: staff.id, name: staff.displayName, facility: staff.facilityId};
      await this.repository.endSession(hash);
    }
  }
}
