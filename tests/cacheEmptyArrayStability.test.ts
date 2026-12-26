import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { useServiceCache } from '../src/store/serviceCache';
import { useRepairCache } from '../src/store/repairCache';

test('useServiceCache preserves empty array reference on repeated empty writes', () => {
  useServiceCache.setState({ services: [], lastFetched: 0 });
  const initialRef = useServiceCache.getState().services;

  useServiceCache.getState().setServices([]);
  const afterEmptyRef = useServiceCache.getState().services;

  assert.equal(afterEmptyRef, initialRef, 'Empty array write must preserve reference');
  assert.ok(useServiceCache.getState().lastFetched > 0, 'lastFetched should still update');

  const sample = [
    {
      id: 'srv-1',
      brand: 'Apple',
      model: 'iPhone 15',
      category: 'Display',
      problem: 'Broken Screen',
      serviceName: 'Screen Replacement',
      price: 15000,
      priceType: 'FIXED' as const,
      status: 'ACTIVE' as const,
    },
  ];
  useServiceCache.getState().setServices(sample);
  assert.equal(useServiceCache.getState().services, sample);

  useServiceCache.getState().setServices([]);
  const clearedRef = useServiceCache.getState().services;
  assert.equal(clearedRef.length, 0);

  useServiceCache.getState().setServices([]);
  assert.equal(useServiceCache.getState().services, clearedRef);
});

test('useRepairCache preserves empty array references for repairs and staffList', () => {
  useRepairCache.getState().clear();
  const initialRepairsRef = useRepairCache.getState().repairs;
  const initialStaffRef = useRepairCache.getState().staffList;

  useRepairCache.getState().setRepairs([], 'user-1');
  useRepairCache.getState().setStaffList([]);

  assert.equal(useRepairCache.getState().repairs, initialRepairsRef);
  assert.equal(useRepairCache.getState().staffList, initialStaffRef);
  assert.equal(useRepairCache.getState().userId, 'user-1');
});

test('Services, RecommendedServicesSection, and Repairs guard empty-cache initial fetches', () => {
  const root = process.cwd();
  const servicesSrc = fs.readFileSync(path.join(root, 'src/pages/Services.tsx'), 'utf8');
  const recSrc = fs.readFileSync(
    path.join(root, 'src/components/services/RecommendedServicesSection.tsx'),
    'utf8'
  );
  const repairsSrc = fs.readFileSync(path.join(root, 'src/pages/dashboard/Repairs.tsx'), 'utf8');

  assert.ok(servicesSrc.includes('hasInitialPricesFetchRef'));
  assert.ok(!servicesSrc.includes('[fetchPrices, cachedServices, isCacheStale]'));
  assert.ok(!servicesSrc.includes('[cachedServices, setCachedServices]'));

  assert.ok(recSrc.includes('hasFetchedRef'));
  assert.ok(!recSrc.includes('[services.length, setCachedServices]'));
  assert.ok(
    !recSrc.includes('[cachedServices, fetchActiveServices, initialServices, services.length]')
  );

  assert.ok(repairsSrc.includes('lastInitialFetchUserRef'));
  assert.ok(
    !repairsSrc.includes(
      '[isCacheValidForUser, cachedRepairs, repairs.length, setCachedRepairs, setCachedStaffList, user?.id]'
    )
  );
  assert.ok(!repairsSrc.includes('[fetchData, isCacheValidForUser, isCacheStale, user?.id]'));
});
