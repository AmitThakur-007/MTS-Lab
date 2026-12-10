import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  Smartphone,
  BatteryMedium,
  Zap,
  Camera,
  Volume2,
  Cpu,
  Droplets,
  SquareTerminal,
  Mic,
  Fingerprint,
  Wifi,
  Power,
  Vibrate,
  Flashlight,
} from 'lucide-react';
import { getCategoryInfo } from '../src/pages/Services';
import {
  FrontGlassIcon,
  VerticalLaserScanIcon,
  FlexCableIcon,
  ScreenGlitchIcon,
  BackGlassIcon,
} from '../src/components/icons/RepairServiceIcons';

const servicesPath = path.resolve(process.cwd(), 'src/pages/Services.tsx');
const servicesContent = fs.readFileSync(servicesPath, 'utf8');

test('getCategoryInfo maps all 13 core services to standardized minimal outline icons and pastel tints', () => {
  const cases = [
    {
      category: 'Display',
      service: 'OLED Display Replacement',
      expectedIcon: Smartphone,
      bgToken: 'bg-blue-50',
      darkBgToken: 'dark:bg-blue-950/60',
      iconToken: 'text-blue-600',
      darkIconToken: 'dark:text-blue-400',
    },
    {
      category: 'Front Glass',
      service: 'Front Glass (OCA) Replacement',
      expectedIcon: FrontGlassIcon,
      bgToken: 'bg-teal-50',
      darkBgToken: 'dark:bg-teal-950/60',
      iconToken: 'text-teal-600',
      darkIconToken: 'dark:text-teal-400',
    },
    {
      category: 'Lining',
      service: 'Vertical Green Line Laser Removal',
      expectedIcon: VerticalLaserScanIcon,
      bgToken: 'bg-orange-50',
      darkBgToken: 'dark:bg-orange-950/60',
      iconToken: 'text-orange-600',
      darkIconToken: 'dark:text-orange-400',
    },
    {
      category: 'Flex Change',
      service: 'Display Flex Cable Bonding',
      expectedIcon: FlexCableIcon,
      bgToken: 'bg-amber-50',
      darkBgToken: 'dark:bg-amber-950/60',
      iconToken: 'text-amber-600',
      darkIconToken: 'dark:text-amber-400',
    },
    {
      category: 'Green / White Screen',
      service: 'Green / White Screen Recovery',
      expectedIcon: ScreenGlitchIcon,
      bgToken: 'bg-emerald-50',
      darkBgToken: 'dark:bg-emerald-950/60',
      iconToken: 'text-emerald-600',
      darkIconToken: 'dark:text-emerald-400',
    },
    {
      category: 'Battery',
      service: 'Battery Replacement',
      expectedIcon: BatteryMedium,
      bgToken: 'bg-lime-50',
      darkBgToken: 'dark:bg-lime-950/60',
      iconToken: 'text-lime-700',
      darkIconToken: 'dark:text-lime-400',
    },
    {
      category: 'Charging',
      service: 'Charging Port Repair',
      expectedIcon: Zap,
      bgToken: 'bg-indigo-50',
      darkBgToken: 'dark:bg-indigo-950/60',
      iconToken: 'text-indigo-600',
      darkIconToken: 'dark:text-indigo-400',
    },
    {
      category: 'Camera',
      service: 'Camera Lens Replacement',
      expectedIcon: Camera,
      bgToken: 'bg-purple-50',
      darkBgToken: 'dark:bg-purple-950/60',
      iconToken: 'text-purple-600',
      darkIconToken: 'dark:text-purple-400',
    },
    {
      category: 'Back Glass',
      service: 'Back Glass Panel Replacement',
      expectedIcon: BackGlassIcon,
      bgToken: 'bg-slate-100',
      darkBgToken: 'dark:bg-slate-800/80',
      iconToken: 'text-slate-600',
      darkIconToken: 'dark:text-slate-300',
    },
    {
      category: 'Speaker',
      service: 'Loudspeaker & Earpiece Repair',
      expectedIcon: Volume2,
      bgToken: 'bg-rose-50',
      darkBgToken: 'dark:bg-rose-950/60',
      iconToken: 'text-rose-600',
      darkIconToken: 'dark:text-rose-400',
    },
    {
      category: 'Motherboard / IC',
      service: 'Power IC Micro-Soldering',
      expectedIcon: Cpu,
      bgToken: 'bg-violet-50',
      darkBgToken: 'dark:bg-violet-950/60',
      iconToken: 'text-violet-600',
      darkIconToken: 'dark:text-violet-400',
    },
    {
      category: 'Water Damage',
      service: 'Liquid Corrosion Cleaning',
      expectedIcon: Droplets,
      bgToken: 'bg-sky-50',
      darkBgToken: 'dark:bg-sky-950/60',
      iconToken: 'text-sky-600',
      darkIconToken: 'dark:text-sky-400',
    },
    {
      category: 'Software',
      service: 'Firmware Flash & Bootloop Recovery',
      expectedIcon: SquareTerminal,
      bgToken: 'bg-cyan-50',
      darkBgToken: 'dark:bg-cyan-950/60',
      iconToken: 'text-cyan-600',
      darkIconToken: 'dark:text-cyan-400',
    },
  ];

  const seenIcons = new Set<unknown>();
  for (const c of cases) {
    const info = getCategoryInfo(c.category, c.service);
    assert.equal(info.icon, c.expectedIcon, `Expected accurate icon for ${c.category}`);
    assert.ok(info.bgClass.includes(c.bgToken), `${c.category} missing light pastel bg ${c.bgToken}`);
    assert.ok(info.bgClass.includes(c.darkBgToken), `${c.category} missing dark pastel bg ${c.darkBgToken}`);
    assert.ok(info.iconClass.includes(c.iconToken), `${c.category} missing light icon class ${c.iconToken}`);
    assert.ok(info.iconClass.includes(c.darkIconToken), `${c.category} missing dark icon class ${c.darkIconToken}`);
    seenIcons.add(info.icon);
  }

  assert.equal(seenIcons.size, cases.length, 'All 13 core service categories must have distinct icons');
});

test('getCategoryInfo handles secondary hardware issue listings cleanly with dark mode contrast', () => {
  const secondary = [
    { category: 'Microphone', service: 'Mic & Voice IC', expectedIcon: Mic },
    { category: 'Biometrics', service: 'Face ID TrueDepth Repair', expectedIcon: Fingerprint },
    { category: 'Network', service: 'WiFi & Cellular Signal', expectedIcon: Wifi },
    { category: 'Button', service: 'Power Button Switch', expectedIcon: Power },
    { category: 'Vibration', service: 'Taptic Engine Replacement', expectedIcon: Vibrate },
    { category: 'Flashlight', service: 'Flashlight LED Torch', expectedIcon: Flashlight },
  ];

  for (const item of secondary) {
    const info = getCategoryInfo(item.category, item.service);
    assert.equal(info.icon, item.expectedIcon, `Expected ${item.category} icon match`);
    assert.ok(info.bgClass.includes('dark:bg-'), `${item.category} must include dark background tint`);
    assert.ok(info.iconClass.includes('dark:text-'), `${item.category} must include dark icon contrast`);
  }
});

test('Services page category chips and trending search chips avoid mismatched or duplicate icons', () => {
  const popularCatsBlock = servicesContent.match(/const POPULAR_CATEGORIES = \[([\s\S]*?)\];/)?.[1] || '';
  assert.ok(popularCatsBlock.length > 0, 'POPULAR_CATEGORIES must exist');
  assert.ok(!popularCatsBlock.includes('icon: Tv'), 'Green / White Screen filter must not use Tv icon');
  assert.ok(!popularCatsBlock.includes('icon: ScanLine'), 'Lining filter must not use ScanLine');
  assert.ok(!popularCatsBlock.includes('icon: Cable'), 'Flex Change filter must not use Cable');
  assert.ok(popularCatsBlock.includes("id: 'Front Glass', label: 'Front Glass (OCA)', icon: FrontGlassIcon"));
  assert.ok(popularCatsBlock.includes("id: 'Lining', label: 'Laser Line Removal', icon: VerticalLaserScanIcon"));
  assert.ok(popularCatsBlock.includes("id: 'Flex Change', label: 'Flex Cable Bonding', icon: FlexCableIcon"));
  assert.ok(popularCatsBlock.includes("id: 'Green / White Screen', label: 'WSOD Screen Recovery', icon: ScreenGlitchIcon"));
  assert.ok(popularCatsBlock.includes("id: 'Back Glass', label: 'Back Glass & Panel', icon: BackGlassIcon"));
  assert.ok(popularCatsBlock.includes("id: 'Software', label: 'Software & Flash', icon: SquareTerminal"));
  assert.ok(popularCatsBlock.includes("id: 'Battery', label: 'Battery Replacement', icon: BatteryMedium"));

  const trendingBlock = servicesContent.match(/const POPULAR_SEARCH_KEYWORDS = \[([\s\S]*?)\];/)?.[1] || '';
  assert.ok(trendingBlock.length > 0, 'POPULAR_SEARCH_KEYWORDS must exist');
  assert.ok(!trendingBlock.includes('icon: ScanLine') && !trendingBlock.includes('icon: Cable'), 'Trending chips must use updated hardware icons');
  assert.ok(trendingBlock.includes('FrontGlassIcon'));
  assert.ok(trendingBlock.includes('VerticalLaserScanIcon'));
  assert.ok(trendingBlock.includes('FlexCableIcon'));
  assert.ok(trendingBlock.includes('BatteryMedium'));
});

test('Custom outline repair SVG icons match minimal Lucide stroke specification with no sparkles or emojis', () => {
  const iconsPath = path.resolve(process.cwd(), 'src/components/icons/RepairServiceIcons.tsx');
  const iconsContent = fs.readFileSync(iconsPath, 'utf8');

  const svgCount = (iconsContent.match(/<svg/g) || []).length;
  assert.equal(svgCount, 5, 'RepairServiceIcons should define 5 minimal custom SVG icons');
  assert.equal((iconsContent.match(/strokeWidth="2"/g) || []).length, 5, 'Every custom SVG must use consistent strokeWidth="2"');
  assert.equal((iconsContent.match(/fill="none"/g) || []).length, 5, 'Every custom SVG must be outline-only (fill="none")');
  assert.ok(!iconsContent.includes('linearGradient') && !iconsContent.includes('Sparkle'));
});
