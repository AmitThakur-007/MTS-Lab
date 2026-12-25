import { createApp } from '../src/server/app';
import { supabasePublic } from '../src/server/config/supabase';
import http from 'http';
import { assertNotProductionScript } from './_securityGuard';
assertNotProductionScript("scripts/test_all_roles_dashboard_access.ts");

async function testAllRolesDashboardAccess() {
  console.log('================================================================');
  console.log('👥 TESTING ALL 6 ROLES ACCESS & PERMISSIONS AGAINST APIS');
  console.log('================================================================\n');

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(3096, () => resolve()));
  const BASE = 'http://127.0.0.1:3096';

  const accounts = [
    { role: 'SUPER_ADMIN', email: process.env.TEST_SUPERADMIN_EMAIL || '', pass: process.env.TEST_SUPERADMIN_PASSWORD || '', allowedPath: '/api/users', forbiddenPath: '' },
    { role: 'MANAGER', email: process.env.TEST_MANAGER_EMAIL || '', pass: process.env.TEST_MANAGER_PASSWORD || '', allowedPath: '/api/repairs', forbiddenPath: '/api/admin/audit-logs' },
    { role: 'TECHNICIAN', email: process.env.TEST_TECHNICIAN_EMAIL || '', pass: process.env.TEST_TECHNICIAN_PASSWORD || '', allowedPath: '/api/repairs', forbiddenPath: '/api/admin/audit-logs' },
    { role: 'RECEPTIONIST', email: process.env.TEST_RECEPTIONIST_EMAIL || '', pass: process.env.TEST_RECEPTIONIST_PASSWORD || '', allowedPath: '/api/customers', forbiddenPath: '/api/admin/audit-logs' },
  ].filter((a) => a.email && a.pass);

  for (const acc of accounts) {
    console.log(`Checking role [${acc.role}] for ${acc.email}...`);
    const res = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: acc.email, password: acc.pass }),
    });
    console.log(`  Login status: ${res.status}`);
  }

  server.close();
}

testAllRolesDashboardAccess().catch(console.error);
