import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import fetch from 'node-fetch';
import { assertNotProductionScript } from './_securityGuard';

dotenv.config();
assertNotProductionScript("scripts/enable_direct_admin_login.ts");

const prisma = new PrismaClient();
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
if (!SUPABASE_URL || !SUPABASE_KEY || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  throw new Error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY/ANON_KEY, ADMIN_EMAIL, and ADMIN_PASSWORD env vars are required.');
}
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

async function enableDirectLoginForAdmin() {
  console.log(`Enabling direct password login for Super Admin (${ADMIN_EMAIL})...`);

  // 1. Update SQLite
  await prisma.user.updateMany({
    where: { email: ADMIN_EMAIL },
    data: { twoFactorEnabled: false, emailVerified: true, accountStatus: 'ACTIVE' }
  });

  // 2. Update Supabase
  await supabase.from('User').update({ twoFactorEnabled: false, emailVerified: true, accountStatus: 'ACTIVE' }).eq('email', ADMIN_EMAIL);

  console.log(`✅ Updated settings for ${ADMIN_EMAIL}.`);

  // 3. Test direct login
  const res = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      identity: ADMIN_EMAIL,
      password: ADMIN_PASSWORD
    })
  });

  const data: any = await res.json();
  console.log('\n--- Direct Login Test Result ---');
  console.log('HTTP Status:', res.status);
  console.log('Login Response:', JSON.stringify(data, null, 2));

  if (res.status === 200 && data.token) {
    console.log('\n🎉 DIRECT SUPER ADMIN LOGIN SUCCEEDED!');
    console.log(`Token: ${data.token.substring(0, 30)}...`);
    console.log(`User: ${data.user?.name} (${data.user?.role})`);
  }
}

enableDirectLoginForAdmin().finally(() => prisma.$disconnect());
