import pg from 'pg';
import ssl from 'aws-ssl-profiles';
import { Signer } from '@aws-sdk/rds-signer';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
let pool;
export function database() {
  if (pool) return pool;
  const host = process.env.DB_HOST, user = process.env.DB_USER;
  const signer = new Signer({hostname:host,username:user,port:5432,region:process.env.AWS_REGION});
  const password = process.env.ADMIN_SECRET ? async () => {
    const result = await new SecretsManagerClient({}).send(new GetSecretValueCommand({SecretId:process.env.ADMIN_SECRET}));
    return JSON.parse(result.SecretString).password;
  } : () => signer.getAuthToken();
  pool = new pg.Pool({host,user,password,port:5432,database:'oos',ssl:{ca:ssl.ca,rejectUnauthorized:true},max:2,connectionTimeoutMillis:8000,idleTimeoutMillis:20000});
  pool.on('error', error => console.warn('Database connection closed',error.code));
  return pool;
}
