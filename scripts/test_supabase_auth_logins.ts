import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { assertNotProductionScript } from './_securityGuard';

dotenv.config();
assertNotProductionScript("scripts/test_supabase_auth_logins.ts");

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY env vars are required.');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function testSupabaseLogin(email: string, password: string,roleDescription: string) {
  console.log(`\nTesting Supabase Auth login for ${roleDescription} (${email})...`);
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    console.error(`❌ Failed login for ${email}:`, error.message);
    return false;
  }

  console.log(`✅ SUCCESS! Logged in as: ${data.user?.email}`);
  console.log(`   - Supabase User ID: ${data.user?.id}`);
  console.log(`   - Access Token received: ${data.session?.access_token.substring(0, 30)}...`);
  console.log(`   - User Metadata Role: ${data.user?.user_metadata?.role || 'N/A'}`);
  return true;
}

async function runAllAuthTests() {
  console.log('================================================================');
  console.log('🔐 TESTING SUPABASE AUTH & CREDENTIAL TRANSFERS');
  console.log('Project URL:', SUPABASE_URL);
  console.log('================================================================');

  let passed = 0;
  let failed = 0;

  const testPassword = process.env.TEST_STAFF_PASSWORD || '';
  if (!testPassword) {
    throw new Error('TEST_STAFF_PASSWORD env var is required.');
  }
  const accountsToTest = [
    { email: process.env.TEST_ADMIN_EMAIL || 'admin@mtslab.com', role: 'SUPER_ADMIN' },
  ];

  for (const acc of accountsToTest) {
    const success = await testSupabaseLogin(acc.email, testPassword, acc.role);
    if (success) passed++;
    else failed++;
  }

  console.log('\n================================================================');
  console.log(`AUTHENTICATION TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runAllAuthTests();
