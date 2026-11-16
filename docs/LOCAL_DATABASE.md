# Local database and credentials

The default launcher uses a bundled native PostgreSQL process, scram-sha-256, loopback networking and a workspace-owned directory. Docker daemon access was unavailable on the verification host. Compose is included and unverified there.

The bootstrap login applies versioned migrations, synthetic seeds and a separately generated lifehis_app login inheriting his_runtime. The schema denies public usage. Runtime grants cover Slice 1 operations, including insert/read on audit, while audit UPDATE and DELETE are denied. Staff sessions never connect directly to PostgreSQL.

## Optional Compose database

Create a mode-0600 JSON object mapping the five README staff emails to independently generated local passwords at least 18 characters long. Keep it inside the scratch workspace. Generate separate base64url bootstrap and runtime passwords.

~~~sh
npm ci
npm run build
# Export generated HIS_PG_BOOTSTRAP_PASSWORD.
docker compose up -d --wait
# Export HIS_SYNTHETIC_ONLY=1 and HIS_STAFF_SECRETS_FILE pointing to the JSON.
# Export HIS_BOOTSTRAP_DATABASE_URL for postgres, database lifehis, port 55432.
# Export DATABASE_URL for lifehis_app at the same endpoint, with its own password.
npm run db:prepare
npm start
~~~

Provide values through the process environment or a local secret manager. Avoid shell-history credential exposure. The migration runner checks checksums and locks its bookkeeping, then applies each migration in a transaction. Runtime requires the explicit synthetic flag, local networking and the provisioned application role.

## Supabase target

[UNVERIFIED] No Supabase project, actual staff issuer, network path or DB credentials were supplied or used. After appropriate authorization, verify the access token issuer/subject/audience and revocation approach, map the subject to an active employee, and retain the route/domain contract. Confirm the applicable Supabase connectivity mode, connection budget, and private schema/grants in a controlled synthetic environment first. Actual PHI integration and deployment remain separate decisions.
