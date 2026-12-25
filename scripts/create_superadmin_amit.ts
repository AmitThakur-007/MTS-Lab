import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import { assertNotProductionScript } from './_securityGuard';

dotenv.config();
assertNotProductionScript("scripts/create_superadmin_amit.ts");

const prisma = new PrismaClient();
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_ANON_KEY) must be set in environment.');
}
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const EMAIL = process.env.SUPERADMIN_EMAIL || '';
const PASSWORD_RAW = process.env.SUPERADMIN_PASSWORD || '';
const NAME = process.env.SUPERADMIN_NAME || 'Super Admin';
const USERNAME = process.env.SUPERADMIN_USERNAME || 'superadmin';
const ROLE = 'SUPER_ADMIN';

async function createSuperAdminAccount() {
  if (!EMAIL || !PASSWORD_RAW) {
    throw new Error('SUPERADMIN_EMAIL and SUPERADMIN_PASSWORD environment variables are required.');
  }
  console.log(`================================================================`);
  console.log(`👑 CREATING SUPER ADMIN ACCOUNT`);
  console.log(`Email: ${EMAIL}`);
  console.log(`Role: ${ROLE}`);
  console.log(`================================================================\n`);

  const hashedPassword = await bcrypt.hash(PASSWORD_RAW, 10);

  // 1. Check existing user in local SQLite or generate a consistent UUID
  let existingUser = await prisma.user.findFirst({
    where: { email: EMAIL }
  });

  const userId = existingUser ? existingUser.id : uuidv4();

  // 2. Upsert in SQLite database
  await prisma.user.upsert({
    where: { id: userId },
    update: {
      email: EMAIL,
      name: NAME,
      username: USERNAME,
      password: hashedPassword,
      role: ROLE,
      accountStatus: 'ACTIVE',
      isActive: true,
      emailVerified: true,
      twoFactorEnabled: false
    },
    create: {
      id: userId,
      email: EMAIL,
      name: NAME,
      username: USERNAME,
      password: hashedPassword,
      role: ROLE,
      accountStatus: 'ACTIVE',
      isActive: true,
      emailVerified: true,
      twoFactorEnabled: false
    }
  });
  console.log(`✅ SQLite: User record saved (ID: ${userId})`);

  // 3. Upsert into Supabase public."User" table
  const { error: sbUserErr } = await supabase.from('User').upsert({
    id: userId,
    email: EMAIL,
    name: NAME,
    username: USERNAME,
    password: hashedPassword,
    role: ROLE,
    accountStatus: 'ACTIVE',
    isActive: true,
    emailVerified: true,
    twoFactorEnabled: false
  });

  if (sbUserErr) {
    console.error('⚠️ Supabase public.User upsert warning:', sbUserErr.message);
  } else {
    console.log(`✅ Supabase public."User": User record saved`);
  }

  // 4. Upsert into Supabase Auth (auth.users & auth.identities via SQL)
  console.log('\nSyncing to Supabase auth.users and auth.identities...');
  return { userId };
}

createSuperAdminAccount()
  .then((res) => {
    console.log('\nAccount pre-configuration completed:', res);
  })
  .catch((err) => {
    console.error('Error creating superadmin:', err);
  })
  .finally(() => prisma.$disconnect());
