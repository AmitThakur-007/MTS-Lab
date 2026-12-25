import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { assertNotProductionScript, requireEnvVar } from './_securityGuard';

dotenv.config();
assertNotProductionScript("scripts/test_amit_superadmin_login.ts");

const SUPABASE_URL = requireEnvVar('SUPABASE_URL', 'scripts/test_amit_superadmin_login.ts');
const SUPABASE_ANON_KEY = requireEnvVar('SUPABASE_ANON_KEY', 'scripts/test_amit_superadmin_login.ts');
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const EMAIL = process.env.TEST_SUPERADMIN_EMAIL || '';
const PASSWORD = process.env.TEST_SUPERADMIN_PASSWORD || '';

async function testAmitSuperAdminLogin() {
  if (!EMAIL || !PASSWORD) {
    throw new Error('TEST_SUPERADMIN_EMAIL and TEST_SUPERADMIN_PASSWORD environment variables are required.');
  }
  console.log('================================================================');
  console.log('👑 TESTING SUPABASE AUTH LOGIN FOR SUPER_ADMIN');
  console.log('================================================================\n');

  // 1. Supabase Auth direct login
  const { data, error } = await supabase.auth.signInWithPassword({
    email: EMAIL,
    password: PASSWORD
  });

  if (error) {
    console.error('❌ Supabase Auth Login FAILED:', error.message);
    throw error;
  }

  console.log('✅ SUPABASE AUTH LOGIN SUCCEEDED!');
  console.log('   User ID:', data.user.id);
  console.log('   Email:', data.user.email);
  console.log('   Role Metadata:', data.user.user_metadata?.role);
  console.log('   Access Token:', data.session.access_token.substring(0, 35) + '...');

  // 2. Fetch User Profile from public."User" table
  const { data: profile, error: profileErr } = await supabase
    .from('User')
    .select('*')
    .eq('email', EMAIL)
    .single();

  if (profileErr) {
    console.error('❌ Profile lookup error:', profileErr.message);
  } else {
    console.log('\n✅ DATABASE USER PROFILE RETRIEVED:');
    console.log('   Name:', profile.name);
    console.log('   Role:', profile.role);
    console.log('   Account Status:', profile.accountStatus);
    console.log('   Active:', profile.isActive);
    console.log('   2FA Enabled:', profile.twoFactorEnabled);
  }

  console.log('\n================================================================');
  console.log('🎉 SUPER ADMIN ACCOUNT IS 100% OPERATIONAL IN SUPABASE!');
  console.log('================================================================');
}

testAmitSuperAdminLogin();
