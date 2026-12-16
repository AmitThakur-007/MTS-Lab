import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

function extractPrismaModels(schemaSource: string): string[] {
  const models: string[] = [];
  const regex = /^model\s+([A-Za-z0-9_]+)\s*\{/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(schemaSource)) !== null) {
    models.push(match[1]);
  }
  return models;
}

test('VULN-007: Supabase RLS hardening migration covers all Prisma models, grants, functions, and read-only verification', () => {
  const schemaPath = path.join(projectRoot, 'prisma/schema.prisma');
  const migrationPath = path.join(projectRoot, 'supabase/migrations/20261215_security_rls_hardening.sql');
  const verificationPath = path.join(projectRoot, 'supabase/verification/rls_check.sql');
  const checklistPath = path.join(projectRoot, 'SUPABASE_RLS_MANUAL_CHECKLIST.md');
  const gitignorePath = path.join(projectRoot, '.gitignore');
  const securityMdPath = path.join(projectRoot, 'SECURITY.md');

  assert.ok(fs.existsSync(migrationPath), 'RLS hardening migration must exist');
  assert.ok(fs.existsSync(verificationPath), 'Read-only verification script must exist');
  assert.ok(fs.existsSync(checklistPath), 'Manual RLS verification checklist must exist');

  const schemaSrc = fs.readFileSync(schemaPath, 'utf-8');
  const migrationSql = fs.readFileSync(migrationPath, 'utf-8');
  const allForwardMigrationsSql = fs
    .readdirSync(path.join(projectRoot, 'supabase/migrations'))
    .filter((f) => f.endsWith('.sql') && !f.startsWith('ROLLBACK_'))
    .map((f) => fs.readFileSync(path.join(projectRoot, 'supabase/migrations', f), 'utf-8'))
    .join('\n');
  const verificationSql = fs.readFileSync(verificationPath, 'utf-8');
  const gitignore = fs.readFileSync(gitignorePath, 'utf-8');
  const securityMd = fs.readFileSync(securityMdPath, 'utf-8');

  // 1. .gitignore must allow both migration and verification SQL files
  assert.ok(gitignore.includes('!supabase/migrations/*.sql'));
  assert.ok(gitignore.includes('!supabase/verification/*.sql'));

  // 2. Every Prisma model must be covered by forward RLS migrations
  const models = extractPrismaModels(schemaSrc);
  assert.ok(models.length >= 44, `Expected at least 44 Prisma models, found ${models.length}`);
  for (const model of models) {
    assert.ok(
      allForwardMigrationsSql.includes(`'${model}'`) || allForwardMigrationsSql.includes(`"${model}"`),
      `RLS migrations must reference Prisma model "${model}"`
    );
  }

  // 3. RLS + least-privilege grants + service_role preservation + SECURITY DEFINER search_path
  assert.ok(migrationSql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(migrationSql.includes('REVOKE ALL ON TABLE'));
  assert.ok(migrationSql.includes('FROM PUBLIC, anon, authenticated'));
  assert.ok(migrationSql.includes('GRANT ALL ON TABLE'));
  assert.ok(migrationSql.includes('TO service_role'));
  assert.ok(migrationSql.includes('SET search_path = public, pg_temp'));

  // 4. Verification script must be strictly read-only
  const strippedComments = verificationSql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(
    !/\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE)\b/i.test(strippedComments),
    'rls_check.sql must be strictly read-only'
  );
  assert.ok(verificationSql.includes('relrowsecurity'));
  assert.ok(verificationSql.includes('pg_policies'));
  assert.ok(verificationSql.includes('role_table_grants'));
  assert.ok(verificationSql.includes('information_schema.sequences'));
  assert.ok(verificationSql.includes('prosecdef'));
  assert.ok(verificationSql.includes('storage.buckets'));

  // 5. Security docs must not claim live DB is protected yet
  assert.ok(
    securityMd.includes('Pending supervised operator execution'),
    'SECURITY.md must distinguish migration created vs live DB applied'
  );
});
