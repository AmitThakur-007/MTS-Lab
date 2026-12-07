import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

test('Dashboard Sidebar — Pure Black Dark Mode (#000000), Active-Only Rounded Highlight, Role-Grouped Navigation & Accessibility', async (t) => {
  const layoutPath = path.join(process.cwd(), 'src/components/DashboardLayout.tsx');
  const contextPath = path.join(process.cwd(), 'src/context/SidebarContext.tsx');
  const cssPath = path.join(process.cwd(), 'src/index.css');
  const layoutContent = fs.readFileSync(layoutPath, 'utf-8');
  const contextContent = fs.readFileSync(contextPath, 'utf-8');
  const cssContent = fs.readFileSync(cssPath, 'utf-8');

  const asideMatch = layoutContent.match(/<aside[\s\S]*?<\/aside>/);
  assert.ok(asideMatch, 'Sidebar <aside> block exists');
  const asideContent = asideMatch[0];

  const navMatch = asideContent.match(/<nav[\s\S]*?<\/nav>/);
  assert.ok(navMatch, 'Sidebar <nav> block exists');
  const navContent = navMatch[0];

  await t.test('1. Sidebar Context: Stores user-scoped preference and computes 72px collapsed / 264px expanded width', () => {
    assert.match(contextContent, /mtslab-sidebar-collapsed/, 'Stores collapse preference in localStorage');
    assert.match(contextContent, /toggleSidebarCollapse/, 'Exposes toggleSidebarCollapse method');
    assert.match(contextContent, /sidebarWidth = isCollapsed \? 72 : 264/, 'Calculates 72px collapsed and 264px expanded width');
  });

  await t.test('2. CRITICAL: Responsive & Compact Desktop Widths (72px collapsed rail, 248px/264px expanded, mobile drawer)', () => {
    assert.match(
      asideContent,
      /isCollapsed \? "w-\[min\(288px,85vw\)\] md:w-\[72px\]" : "w-\[min\(288px,85vw\)\] md:w-\[248px\] lg:w-\[264px\]"/,
      'Sidebar sets compact 72px rail on desktop when collapsed, 248px/264px when expanded, and max 85vw drawer on mobile'
    );
    assert.match(
      navContent,
      /relative flex items-center justify-center w-11 h-10 mx-auto/,
      'Renders clean centered icon link in collapsed desktop mode'
    );
    assert.match(
      navContent,
      /<item\.icon[\s\S]*?className=\{cn\(\s*"h-\[18px\] w-\[18px\] shrink-0/,
      'Renders consistent 18px navigation icons'
    );
  });

  await t.test('3. CRITICAL: Active-Only Rounded Rectangle Highlight (10px) & Zero Inactive Containers or Grey Boxes', () => {
    assert.match(
      navContent,
      /active\s*\?\s*"rounded-\[10px\] border bg-violet-50\/95/,
      'Applies rounded-[10px] border container exclusively on the active navigation item'
    );
    assert.match(
      navContent,
      /:\s*"bg-transparent text-slate-600 font-medium hover:text-slate-950 dark:text-\[#A1A1AA\] dark:hover:text-white"/,
      'Inactive expanded/mobile items sit directly on pure black without rounded boxes, borders, or hover backgrounds'
    );
    assert.match(
      navContent,
      /:\s*"bg-transparent text-slate-500 hover:text-slate-900 dark:text-\[#A1A1AA\] dark:hover:text-white"/,
      'Inactive collapsed items sit directly on pure black without rounded boxes, borders, or hover backgrounds'
    );
    assert.doesNotMatch(asideContent, /#141418|#050507|#17151F|dark:hover:bg-(?!transparent)/, 'Sidebar contains zero grey or slate hover/panel backgrounds');
    assert.doesNotMatch(navContent, /hover:bg-/, 'Navigation links never render background boxes on hover');
    assert.doesNotMatch(navContent, /rounded-full/, 'Nav items do not use capsule rounded-full pills');
    assert.doesNotMatch(navContent, /shadow-xs|shadow-2xs|shadow-md|shadow-lg/, 'Nav items omit heavy shadows');
  });

  await t.test('4. CRITICAL: Every collapsed feature icon has a floating, non-clipped Tooltip beside the icon', () => {
    assert.match(layoutContent, /import \{ Tooltip, TooltipTrigger, TooltipContent \} from '@\/components\/ui\/tooltip'/, 'Imports Tooltip components');
    assert.match(asideContent, /<TooltipContent\s+side="right"\s+sideOffset=\{14\}/, 'Positions tooltips to the right of the icon with 14px offset');
    assert.match(asideContent, /aria-label=\{tooltipLabel\}/, 'Provides accessible aria-labels on collapsed icon triggers');
  });

  await t.test('5. Non-Generic, Role-Aware Feature Tooltip Titles for all features', () => {
    assert.match(layoutContent, /const getFeatureTooltip =/, 'Defines getFeatureTooltip mapping function');
    assert.match(layoutContent, /'Overview Dashboard'/, 'Maps Overview to Overview Dashboard');
    assert.match(layoutContent, /'Manager Hub'/, 'Maps Manager Hub');
    assert.match(layoutContent, /'Repair Workorders'/, 'Maps Repairs to Repair Workorders');
    assert.match(layoutContent, /'New Repair Intake'/, 'Maps New Repair to New Repair Intake');
    assert.match(layoutContent, /'Technician Manager'/, 'Maps Technician Manager');
    assert.match(layoutContent, /'Customer Hub'/, 'Maps Customer Hub');
    assert.match(layoutContent, /'SMS Center'/, 'Maps SMS Center');
    assert.match(layoutContent, /'SMS Reports'/, 'Maps SMS Reports');
    assert.match(layoutContent, /'Courier Hub'/, 'Maps Courier Hub');
    assert.match(layoutContent, /'Battery Warranty Hub'/, 'Maps Battery Warranty Hub');
    assert.match(layoutContent, /'Services & Repair Prices'/, 'Maps Services & Repair Prices');
    assert.match(layoutContent, /'Slideshow CMS'/, 'Maps Slideshow CMS');
    assert.match(layoutContent, /'Inventory Hub'/, 'Maps Inventory Hub');
    assert.match(layoutContent, /'Attendance Hub'/, 'Maps Attendance Hub');
    assert.match(layoutContent, /'Repair-Related Damage QA'/, 'Maps Repair-Related Damage QA');
    assert.match(layoutContent, /'Staff Management'/, 'Maps Staff Management');
    assert.match(layoutContent, /'Security & Surveillance'/, 'Maps Security & Surveillance');
    assert.match(layoutContent, /'Revenue Hub'/, 'Maps Revenue Hub');
    assert.match(layoutContent, /'Super Admin Audit Console'/, 'Maps Super Admin Audit Console');
    assert.match(layoutContent, /'Theme Controller'/, 'Maps Theme Controller');
    assert.match(layoutContent, /'Transfer Queue'/, 'Maps Transfer Queue');
    assert.match(layoutContent, /'Settings'/, 'Maps Settings');
  });

  await t.test('6. Expand / Collapse Toggle Button, Directional Icons & Keyboard Shortcuts', () => {
    assert.match(asideContent, /onClick=\{toggleSidebarCollapse\}/, 'Binds toggle button to toggleSidebarCollapse');
    assert.match(asideContent, /PanelLeftOpen/, 'Uses PanelLeftOpen directional icon when collapsed');
    assert.match(asideContent, /PanelLeftClose/, 'Uses PanelLeftClose directional icon when expanded');
    assert.match(asideContent, /aria-label="Expand sidebar navigation"/, 'Provides accessible expand aria-label');
    assert.match(asideContent, /aria-label="Collapse sidebar navigation"/, 'Provides accessible collapse aria-label');
    assert.match(layoutContent, /e\.key === '\[' \|\| e\.key === 'b'/, 'Includes keyboard listener for Ctrl+[ and Ctrl+B');
  });

  await t.test('7. Multi-Role RBAC & Role-Grouped Sections for All Authenticated Roles', () => {
    const rolesToCheck = [
      'SUPER_ADMIN',
      'ADMIN',
      'MANAGER',
      'RECEPTIONIST',
      'HEAD_TECHNICIAN',
      'LEAD_TECHNICIAN',
      'TECHNICIAN',
      'TECHNICAL_ASSISTANT',
      'ACCOUNTANT',
      'INVENTORY_MANAGER',
      'USER',
    ];
    rolesToCheck.forEach((role) => {
      assert.ok(layoutContent.includes(`'${role}'`), `Includes configuration for role ${role}`);
    });

    const groupHeaders = [
      'MANAGEMENT CORE',
      'COMMUNICATION',
      'OPERATIONS',
      'WARRANTY & SUPPORT',
      'ADMINISTRATION',
      'ACCOUNT',
    ];
    groupHeaders.forEach((group) => {
      assert.ok(layoutContent.includes(`'${group}'`), `Defines section group ${group}`);
    });
    assert.match(layoutContent, /\.filter\(\(section\) => section\.items\.length > 0\)/, 'Omits empty section groups dynamically per role');
  });

  await t.test('8. Pure-Black Dark Mode (#000000), Active #16161D + #8B5CF6 Accent & Light Mode Compatibility', () => {
    assert.match(asideContent, /bg-white dark:bg-\[#000000\]/, 'Applies crisp light surface and pure-black dark surface (#000000)');
    assert.match(asideContent, /dark:border-white\/\[0\.08\]/, 'Applies subtle 8% hairline divider in dark mode');
    assert.match(asideContent, /dark:text-\[#71717A\]/, 'Applies #71717A muted zinc section heading color in dark mode');
    assert.match(layoutContent, /isLinkActive\(item\)/, 'Evaluates active state with isLinkActive');
    assert.match(navContent, /aria-current=\{active \? 'page' : undefined\}/, 'Sets aria-current="page" on active link');
    assert.match(
      navContent,
      /dark:bg-\[#16161D\] dark:text-white dark:border-\[rgba\(139,92,246,0\.35\)\]/,
      'Applies #16161D dark active rounded surface with white text and subtle violet border'
    );
    assert.match(
      navContent,
      /w-\[3px\] rounded-r-full bg-violet-600 dark:bg-\[#8B5CF6\]/,
      'Renders crisp 3px vertical violet accent bar on active nav items'
    );
    assert.match(
      navContent,
      /text-violet-600 dark:text-\[#A78BFA\]/,
      'Highlights active icon with soft lavender violet accent'
    );
    assert.match(layoutContent, /scrollIntoView\(\{ block: 'nearest', behavior: 'smooth' \}\)/, 'Scrolls active navigation item cleanly into view');
    assert.match(cssContent, /\.mts-sidebar-scroll/, 'Defines refined thin sidebar scrollbar utility in CSS');
  });

  await t.test('9. Compact Anchored Bottom Profile & Logout Footer on Pure Black Without Grey Cards or Fake Status Dots', () => {
    const footerStart = asideContent.indexOf('Anchored Bottom Profile & Logout Area');
    assert.ok(footerStart !== -1, 'Sidebar footer section exists');
    const footerContent = asideContent.slice(footerStart);

    assert.match(footerContent, /bg-white dark:bg-\[#000000\]/, 'Sidebar footer sits directly on pure black in dark mode');
    assert.match(footerContent, /<Avatar className="h-9 w-9/, 'Renders compact avatar in collapsed mode');
    assert.match(footerContent, /Account Settings: \$\{user\?\.name \|\| 'Staff'\}/, 'Provides accessible account settings label');
    assert.match(footerContent, /aria-label="Log Out"/, 'Provides logout button in collapsed mode');
    assert.match(footerContent, /dark:hover:text-rose-400/, 'Logout button uses restrained red hover treatment without grey box background');
    assert.doesNotMatch(asideContent, /roleInfo\.dotClass/, 'Sidebar footer omits decorative status dots');
    assert.doesNotMatch(footerContent, /rounded-xl p-2 border/, 'Sidebar footer omits bulky floating card wrapper');
  });

  await t.test('10. Mobile Drawer Accessibility, Safe-Area Insets & 44px Touch Targets', () => {
    assert.match(layoutContent, /className="md:hidden"/, 'Separates mobile rendering');
    assert.match(layoutContent, /setIsSidebarOpen\(false\)/, 'Closes drawer after navigation click on mobile');
    assert.match(layoutContent, /aria-expanded=\{isSidebarOpen\}/, 'Hamburger button communicates drawer expanded state');
    assert.match(layoutContent, /aria-controls="dashboard-sidebar-nav"/, 'Hamburger button references sidebar drawer ID');
    assert.match(layoutContent, /min-h-\[44px\] min-w-\[44px\]/, 'Enforces 44px minimum touch targets on mobile toggle controls');
    assert.match(asideContent, /env\(safe-area-inset-top\)/, 'Supports top safe-area inset');
    assert.match(asideContent, /env\(safe-area-inset-bottom\)/, 'Supports bottom safe-area inset');
    assert.match(asideContent, /env\(safe-area-inset-left\)/, 'Supports left safe-area inset');
    assert.match(asideContent, /env\(safe-area-inset-right\)/, 'Supports right safe-area inset');
  });
});
