import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain.js';

export interface TenantLocation {
  id: string;
  enabled: boolean;
  database: string;
  principal: string;
  connectionString: string;
}

export interface TenantConfig {
  customers: readonly TenantLocation[];
  memberships: Readonly<Record<string,string>>;
  signingKey: Buffer;
  maxPools?: number;
  connectionsPerPool?: number;
  idleMs?: number;
}

const customerPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const identifier=/^[a-z][a-z0-9_]{0,62}$/;
const invalidSession=()=>new DomainError(401,'SIGN_IN_REQUIRED','Sign in to continue.');
const invalidLogin=()=>new DomainError(401,'INVALID_CREDENTIALS','Sign-in failed.');

export class TenantAccess {
  readonly #customers=new Map<string,Readonly<TenantLocation>>();
  readonly #memberships=new Map<string,string>();
  readonly #signingKey: Buffer;

  constructor(config: TenantConfig) {
    if(config.signingKey.length<32) throw new Error('The session signing key must contain at least 32 bytes.');
    this.#signingKey=Buffer.from(config.signingKey);
    const databases=new Set<string>();
    const principals=new Set<string>();
    for(const item of config.customers) {
      if(!customerPattern.test(item.id) || !identifier.test(item.database) || !identifier.test(item.principal) ||
        this.#customers.has(item.id) || databases.has(item.database) || principals.has(item.principal)) {
        throw new Error('Customer routing entries must have unique, valid IDs, database names and runtime principals.');
      }
      this.#customers.set(item.id,Object.freeze({...item}));
      databases.add(item.database);
      principals.add(item.principal);
    }
    for(const [login,id] of Object.entries(config.memberships)) {
      if(!login || login!==login.trim().toLowerCase() || !this.#customers.has(id)) {
        throw new Error('A staff routing entry is invalid.');
      }
      this.#memberships.set(login,id);
    }
  }

  customer(id: string | undefined) {
    const customer=id && this.#customers.get(id);
    if(!customer || !customer.enabled) throw invalidSession();
    return customer;
  }

  forLogin(login: string) {
    const id=this.#memberships.get(login.trim().toLowerCase());
    if(!id || !this.#customers.get(id)?.enabled) throw invalidLogin();
    return id;
  }

  hasMembership(tenantId: string, login: string) {
    return this.#memberships.get(login)===tenantId && this.#customers.get(tenantId)?.enabled===true;
  }

  seal(tenantId: string, token: string) {
    const body='v1.'+tenantId+'.'+token;
    return body+'.'+this.signature(body).toString('base64url');
  }

  open(cookie: string | undefined) {
    if(!cookie || cookie.length!==127) throw invalidSession();
    const [version,tenantId,token,signature]=cookie.split('.');
    if(version!=='v1' || !customerPattern.test(tenantId) || !tokenPattern.test(token) ||
      !tokenPattern.test(signature) || !timingSafeEqual(Buffer.from(this.signature('v1.'+tenantId+'.'+token).toString('base64url')),Buffer.from(signature))) {
      throw invalidSession();
    }
    this.customer(tenantId);
    return {tenantId,token};
  }

  private signature(body: string) {
    return createHmac('sha256',this.#signingKey).update(body).digest();
  }
}
