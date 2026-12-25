import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Public UI pages and layout components that must have dark mode classes
const PUBLIC_UI_FILES = [
  'src/components/Navbar.tsx',
  'src/components/common/ThemeToggle.tsx',
  'src/pages/Home.tsx',
  'src/pages/Services.tsx',
  'src/pages/Shop.tsx',
  'src/pages/ShopProductDetailPage.tsx',
  'src/pages/Tracking.tsx',
  'src/pages/Contact.tsx',
  'src/pages/About.tsx',
  'src/pages/ServiceDetail.tsx',
  'src/pages/Terms.tsx',
  'src/pages/Privacy.tsx',
  'src/pages/NotFound.tsx',
  'src/pages/Login.tsx',
  'src/pages/ForgotPassword.tsx',
  'src/pages/ResetPassword.tsx',
  'src/pages/PendingApproval.tsx',
  'src/pages/RejectedAccess.tsx',
];

test('Theme System Architecture & CSS Configuration', () => {
  const cssPath = path.resolve(process.cwd(), 'src/index.css');
  assert.ok(fs.existsSync(cssPath), 'src/index.css must exist');
  const cssContent = fs.readFileSync(cssPath, 'utf8');

  // Must declare custom dark variant for Tailwind v4
  assert.ok(
    cssContent.includes('@custom-variant dark (&:where(.dark, .dark *));'),
    'src/index.css must declare custom dark variant'
  );

  // Must declare semantic dark CSS variables
  assert.ok(
    cssContent.includes('.dark {') || cssContent.includes('.dark'),
    'src/index.css must contain .dark block with CSS variables'
  );
  assert.ok(cssContent.includes('--background:'), 'src/index.css must define --background');
  assert.ok(cssContent.includes('--foreground:'), 'src/index.css must define --foreground');
});

test('ThemeContext & Real-Time Listener', () => {
  const contextPath = path.resolve(process.cwd(), 'src/context/ThemeContext.tsx');
  assert.ok(fs.existsSync(contextPath), 'src/context/ThemeContext.tsx must exist');
  const contextContent = fs.readFileSync(contextPath, 'utf8');

  // Must support 'light' | 'dark' | 'system'
  assert.ok(contextContent.includes("'light'"), 'Must support light theme');
  assert.ok(contextContent.includes("'dark'"), 'Must support dark theme');
  assert.ok(contextContent.includes("'system'"), 'Must support system theme');

  // Must store in localStorage under MTSLAB_THEME_PREFERENCE_STORAGE_KEY
  assert.ok(
    contextContent.includes('mtslab-theme-preference'),
    'Must persist theme selection in localStorage under mtslab-theme-preference key'
  );

  // Must apply .dark class to root element
  assert.ok(
    contextContent.includes("root.classList.add('dark')") || contextContent.includes("root.classList.add('dark'"),
    'Must add .dark class when dark mode is enabled'
  );

  // Must listen to prefers-color-scheme media query
  assert.ok(
    contextContent.includes('prefers-color-scheme: dark'),
    'Must attach mediaQuery listener for system theme preference changes'
  );

  // Must export useAppTheme and useTheme hook aliases
  assert.ok(contextContent.includes('export function useAppTheme'), 'Must export useAppTheme');
  assert.ok(contextContent.includes('export const useTheme'), 'Must export useTheme alias');
});

test('ThemeToggle Component Integration', () => {
  const togglePath = path.resolve(process.cwd(), 'src/components/common/ThemeToggle.tsx');
  assert.ok(fs.existsSync(togglePath), 'src/components/common/ThemeToggle.tsx must exist');
  const toggleContent = fs.readFileSync(togglePath, 'utf8');

  // Accessible attributes
  assert.ok(toggleContent.includes('aria-label'), 'ThemeToggle must include aria-label');
  assert.ok(
    toggleContent.includes('useAppTheme') || toggleContent.includes('useTheme'),
    'ThemeToggle must consume theme hook'
  );

  // Verify Navbar integrates ThemeToggle
  const navbarContent = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Navbar.tsx'), 'utf8');
  assert.ok(
    navbarContent.includes('ThemeToggle'),
    'Navbar must import and render ThemeToggle'
  );

  // Requirement 10: Verify public Footer strictly removes ThemeToggle/theme controls
  const footerContent = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Footer.tsx'), 'utf8');
  assert.ok(
    !footerContent.includes('ThemeToggle'),
    'Public Footer must strictly remove ThemeToggle and theme controls'
  );
});

test('Public Pages Dark Mode Coverage Audit', () => {
  for (const relPath of PUBLIC_UI_FILES) {
    const fullPath = path.resolve(process.cwd(), relPath);
    assert.ok(fs.existsSync(fullPath), `${relPath} must exist`);
    const content = fs.readFileSync(fullPath, 'utf8');

    const SEMANTIC_MIGRATED = new Set([
      'src/components/Navbar.tsx',
      'src/pages/Home.tsx',
      'src/pages/Services.tsx',
      'src/pages/ServiceDetail.tsx',
      'src/pages/Shop.tsx',
      'src/pages/ShopProductDetailPage.tsx',
      'src/pages/Tracking.tsx',
      'src/pages/Contact.tsx',
      'src/pages/About.tsx',
      'src/pages/Terms.tsx',
      'src/pages/Privacy.tsx',
      'src/pages/NotFound.tsx',
      'src/pages/Login.tsx',
      'src/pages/ForgotPassword.tsx',
      'src/pages/ResetPassword.tsx',
      'src/pages/PendingApproval.tsx',
      'src/pages/RejectedAccess.tsx',
    ]);

    if (SEMANTIC_MIGRATED.has(relPath)) {
      assert.ok(
        content.includes('var(--surface)') && content.includes('var(--ink)'),
        `${relPath} must use semantic theme tokens`
      );
      if (relPath.includes('src/pages/')) {
        assert.ok(
          content.includes('var(--bg)') && content.includes('var(--surface)'),
          `${relPath} must use semantic page and surface background tokens`
        );
        assert.ok(
          content.includes('var(--ink)') && content.includes('var(--ink-2)'),
          `${relPath} must use semantic high-contrast ink tokens`
        );
      }
    } else {
      // Count occurrences of dark: classes on not-yet-migrated files
      const darkOccurrences = (content.match(/dark:/g) || []).length;
      assert.ok(
        darkOccurrences >= 3,
        `Expected ${relPath} to have comprehensive dark: classes (found ${darkOccurrences})`
      );

      // Verify key slate/zinc/black surface variants are used in pages
      if (relPath.includes('src/pages/')) {
        const hasDarkSurface =
          content.includes('dark:bg-slate-900') ||
          content.includes('dark:bg-slate-950') ||
          content.includes('dark:bg-slate-800') ||
          content.includes('dark:bg-black') ||
          content.includes('dark:bg-zinc-900') ||
          content.includes('dark:bg-zinc-950');
        assert.ok(
          hasDarkSurface,
          `${relPath} should contain dark background surfaces (dark:bg-slate-900 / dark:bg-zinc-900 / dark:bg-black)`
        );

        const hasDarkText =
          content.includes('dark:text-white') ||
          content.includes('dark:text-slate-100') ||
          content.includes('dark:text-slate-200') ||
          content.includes('dark:text-slate-300') ||
          content.includes('dark:text-zinc-100') ||
          content.includes('dark:text-zinc-200') ||
          content.includes('dark:text-zinc-300');
        assert.ok(
          hasDarkText,
          `${relPath} should contain high-contrast dark text classes`
        );
      }
    }
  }

  // Public Footer must remain permanently dark regardless of website theme
  const footerContent = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Footer.tsx'), 'utf8');
  assert.ok(footerContent.includes('bg-[#090D16]'), 'Footer must use permanent #090D16 background');
  assert.ok(footerContent.includes('bg-[#111827]'), 'Footer must use permanent #111827 secondary surface');
  assert.ok(footerContent.includes('border-[var(--footer-border)]'), 'Footer must use themed footer border token');
  assert.ok(!footerContent.includes('bg-white'), 'Footer must never switch to white light mode');
  assert.ok(!footerContent.includes('themeMode'), 'Footer must not support adaptive/light themeMode');
});

test('MTS Lab Official Brand & Contact Information Integrity', () => {
  const contactContent = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Contact.tsx'), 'utf8');
  const servicesContent = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Services.tsx'), 'utf8');

  // Primary mobile phone
  assert.ok(contactContent.includes('9869276668'), 'Contact page must preserve 9869276668 hotline');
  assert.ok(servicesContent.includes('9869276668'), 'Services page must preserve 9869276668 phone');

  // Landline
  assert.ok(contactContent.includes('015364307'), 'Contact page must preserve 015364307 landline');
  assert.ok(servicesContent.includes('015364307'), 'Services page must preserve 015364307 landline');

  // Location
  assert.ok(contactContent.includes('New Road'), 'Contact page must preserve New Road location');
});

test('Home Page Track Repair Status Button Dark Mode Contrast & Parity', () => {
  const homePath = path.resolve(process.cwd(), 'src/pages/Home.tsx');
  const homeContent = fs.readFileSync(homePath, 'utf8');

  // Verify Find Price primary brand tokens exist
  assert.ok(
    homeContent.includes('id="home-quick-search-button"') &&
      homeContent.includes('bg-[var(--brand-fill)]') &&
      homeContent.includes('hover:bg-[var(--brand-fill-hover)]') &&
      homeContent.includes('text-[var(--on-brand)]'),
    'Find Price button must use semantic primary brand fill tokens'
  );

  const trackMatch = homeContent.match(/id="home-track-repair-btn"[\s\S]*?<\/Link>/);
  assert.ok(trackMatch, 'Track button (#home-track-repair-btn) must exist in Home.tsx');
  const trackMarkup = trackMatch[0];

  // Uses themed high-contrast accent surface on the permanently dark card
  assert.ok(trackMarkup.includes('bg-[var(--footer-accent)]'), 'Track button must use themed --footer-accent background');
  assert.ok(trackMarkup.includes('hover:bg-[var(--footer-accent-hover)]'), 'Track button must use themed --footer-accent-hover background');
  assert.ok(trackMarkup.includes('text-[#090D16]'), 'Track button text must use high-contrast #090D16 ink');
  assert.ok(trackMarkup.includes('active:scale-[0.98]'), 'Track button must define active press state');
  assert.ok(
    trackMarkup.includes('focus-visible:ring-2') && trackMarkup.includes('focus-visible:ring-[var(--footer-ring)]'),
    'Track button must define visible themed focus ring'
  );
  assert.ok(
    trackMarkup.includes('disabled:opacity-60') && trackMarkup.includes('aria-disabled:opacity-60'),
    'Track button must define readable disabled state'
  );

  // Button label and both Search/ChevronRight icons must use high-contrast #090D16 ink
  const darkInkTokens = trackMarkup.match(/text-\[#090D16\]/g) || [];
  assert.ok(
    darkInkTokens.length >= 3,
    `Track button and both icons must use text-[#090D16] (found ${darkInkTokens.length})`
  );
});

