import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import Footer from '../src/components/Footer';
import BrandLogo from '../src/components/BrandLogo';
import OperatingHours from '../src/components/OperatingHours';
import { TooltipProvider } from '../src/components/ui/tooltip';

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

const PUBLIC_PAGES_WITH_FOOTER = [
  'src/pages/Home.tsx',
  'src/pages/Shop.tsx',
  'src/pages/ShopProductDetailPage.tsx',
  'src/pages/Services.tsx',
  'src/pages/ServiceDetail.tsx',
  'src/pages/About.tsx',
  'src/pages/Contact.tsx',
  'src/pages/Tracking.tsx',
  'src/pages/Terms.tsx',
  'src/pages/Privacy.tsx',
  'src/pages/NotFound.tsx',
];

test('Permanent Dark Footer Standardization Across Every Public Page', async (t) => {
  await t.test('1. Footer uses permanent dark corporate palette with zero light-mode or AI glow effects', () => {
    const footerCode = readRepoFile('src/components/Footer.tsx');

    // Required permanent dark base + themed footer accent/border/ring tokens
    for (const token of [
      'mts-site-footer',
      'bg-[#090D16]',
      'bg-[#111827]',
      'border-[var(--footer-border)]',
      'text-[#F8FAFC]',
      'text-[#CBD5E1]',
      'text-[#94A3B8]',
      'text-[#64748B]',
      'var(--footer-accent)',
      'var(--footer-ring)',
    ]) {
      assert.ok(footerCode.includes(token), `Footer must include dark base / themed footer token: ${token}`);
    }

    // Forbidden light-mode switching or flashy AI effects
    for (const forbidden of [
      'themeMode',
      'isAdaptive',
      'bg-white',
      'bg-slate-50',
      'bg-slate-100',
      'blur-3xl',
      'bg-gradient-',
      'bg-clip-text',
      'text-transparent',
      'ThemeToggle',
    ]) {
      assert.ok(!footerCode.includes(forbidden), `Footer must not contain: ${forbidden}`);
    }
  });

  await t.test('2. CSS isolates .mts-site-footer from global light or festival theme overrides', () => {
    const css = readRepoFile('src/index.css');
    const idx = css.indexOf('.mts-site-footer {');
    assert.ok(idx !== -1, 'src/index.css must define .mts-site-footer isolation block');
    const block = css.slice(idx, css.indexOf('}', idx) + 1);
    assert.match(block, /color-scheme:\s*dark;/);
    assert.match(block, /background-color:\s*#090D16;/);
    assert.match(block, /--border:\s*var\(--footer-border,\s*#1E293B\);/);
    assert.match(block, /--ring:\s*var\(--footer-ring,\s*#22D3EE\);/);
    assert.match(block, /--accent:\s*var\(--footer-accent,\s*#22D3EE\);/);
  });

  await t.test('3. Every public page imports and renders the unified Footer without themeMode overrides', () => {
    for (const relPath of PUBLIC_PAGES_WITH_FOOTER) {
      const code = readRepoFile(relPath);
      assert.ok(
        code.includes("import Footer from '@/components/Footer'"),
        `${relPath} must import shared Footer`
      );
      assert.match(code, /<Footer[\s/>]/, `${relPath} must render shared <Footer />`);
      assert.doesNotMatch(code, /themeMode=/, `${relPath} must not pass themeMode prop to Footer`);
    }
  });

  await t.test('4. Shared Footer, BrandLogo dark theme, and OperatingHours footer variant render strictly dark HTML', () => {
    const footerHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(TooltipProvider, null, React.createElement(Footer))
      )
    );

    assert.match(footerHtml, /mts-site-footer/);
    assert.match(footerHtml, /bg-\[#090D16\]/);
    assert.match(footerHtml, /bg-\[#111827\]/);
    assert.match(footerHtml, /border-\[var\(--footer-border\)\]/);
    assert.match(footerHtml, /text-\[#F8FAFC\]/);
    assert.match(footerHtml, /text-\[#CBD5E1\]/);
    assert.match(footerHtml, /Terms &amp; Conditions/);
    assert.match(footerHtml, /Privacy Policy/);
    assert.match(footerHtml, /015364307/);
    assert.match(footerHtml, /\+977-9869276668/);
    assert.match(footerHtml, /125084235/);
    assert.match(footerHtml, /Amit Thakur/);
    assert.doesNotMatch(footerHtml, /bg-white|bg-slate-50|text-indigo-600|text-amber-700/);

    const logoDarkHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(BrandLogo, { variant: 'full', size: 'md', theme: 'dark' })
      )
    );
    assert.match(logoDarkHtml, /text-white/);
    assert.match(logoDarkHtml, /var\(--footer-accent,#22D3EE\)/);
    assert.doesNotMatch(logoDarkHtml, /text-indigo-600|text-slate-950/);

    const hoursFooterHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(OperatingHours, { variant: 'footer', theme: 'auto' })
      )
    );
    assert.match(hoursFooterHtml, /text-\[#CBD5E1\]/);
    assert.match(hoursFooterHtml, /text-\[var\(--footer-accent\)\]/);
    assert.doesNotMatch(hoursFooterHtml, /text-slate-700|text-amber-700/);
  });
});
