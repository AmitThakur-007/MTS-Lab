import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

// Test Suite: MTS Lab Premium WhatsApp Live Chat Widget Architecture, Responsive Sizing & Security
// Validates all requirements specified in Master Prompt

test('1. Official WhatsApp Business phone number and Click-to-Chat URL format', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  assert.ok(fs.existsSync(widgetPath), 'WhatsAppChatWidget.tsx must exist');

  const content = fs.readFileSync(widgetPath, 'utf-8');

  // Official WhatsApp Number: +977 9869276668 / wa.me/9779869276668
  assert.ok(content.includes("MTS_WHATSAPP_PHONE = '9779869276668'"), 'Defines correct WhatsApp phone constant');
  assert.ok(content.includes("https://wa.me/${MTS_WHATSAPP_PHONE}"), 'Constructs wa.me URL targeting 9779869276668');
  assert.ok(content.includes('+977 9869276668'), 'Defines display phone number');
});

test('2. Welcome message exact text and header copy', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  const expectedWelcome =
    'Namaste! Welcome to MTS LAB. Need help with your smartphone repair? Send us a message and our team will assist you.';
  assert.ok(content.includes(expectedWelcome), 'Contains exact requested welcome message');

  assert.ok(content.includes('Welcome to MTS LAB!'), 'Header displays "Welcome to MTS LAB!"');
  assert.ok(content.includes('How can we help you today?'), 'Header displays "How can we help you today?"');
  assert.ok(content.includes('aria-label="Close WhatsApp chat"'), 'Close button has accessible aria-label');
});

test('3. Genuine business hours support availability (no fake online status)', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  // Must import genuine business hours logic from businessHours.ts
  assert.ok(content.includes('getMtsLabOpenStatus'), 'Consumes getMtsLabOpenStatus for genuine live status');
  assert.ok(content.includes('OPERATING_HOURS'), 'References OPERATING_HOURS');
  assert.ok(!content.includes('fake') && !content.includes('Always Online'), 'Does not use fake status');
});

test('4. All 7 Predefined Quick Inquiry Templates match exact specifications', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  const templates = [
    { label: 'iPhone Repair', text: 'Namaste MTS LAB, I need help with iPhone repair. Please provide details.' },
    { label: 'Samsung Repair', text: 'Namaste MTS LAB, I need help with Samsung smartphone repair. Please provide details.' },
    { label: 'Display Replacement', text: 'Namaste MTS LAB, I need a display replacement. Please share the available options and price.' },
    { label: 'Battery Replacement', text: 'Namaste MTS LAB, I need a smartphone battery replacement. Please provide details.' },
    { label: 'Back Panel Replacement', text: 'Namaste MTS LAB, I need a back panel replacement. Please provide details.' },
    { label: 'Repair Status', text: 'Namaste MTS LAB, I would like to check my repair status. My repair number is: ' },
    { label: 'Other Inquiry', text: 'Namaste MTS LAB, I have an inquiry: ' },
  ];

  for (const item of templates) {
    assert.ok(content.includes(item.label), `Includes quick inquiry label: ${item.label}`);
    assert.ok(content.includes(item.text), `Includes exact template: ${item.text}`);
  }
});

test('5. Customer Message input, character limiter, and empty validation handling', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  assert.ok(content.includes('MAX_MESSAGE_LENGTH = 500'), 'Enforces 500 character upper limit');
  assert.ok(content.includes('cleanMessage = message.trim()'), 'Trims whitespace before validation');
  assert.ok(content.includes('setValidationError'), 'Displays inline validation error on empty message');
  assert.ok(content.includes('role="alert"'), 'Accessible alert role on validation container');
  assert.ok(content.includes('textarea'), 'Renders multiline textarea');
});

test('6. Unicode and URL encoding for English and Nepali text', () => {
  const nepaliSample = 'नमस्ते MTS LAB, मेरो Samsung फोनको स्क्रिन फेर्नु पर्नेछ। मूल्य कति पर्छ?';
  const encoded = encodeURIComponent(nepaliSample);
  assert.ok(encoded.includes('%E0%A4%A8'), 'Successfully encodes Devanagari characters');

  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');
  assert.ok(content.includes('encodeURIComponent(cleanMessage)'), 'Uses encodeURIComponent on cleaned customer text');
  assert.ok(content.includes("window.open(whatsappUrl, '_blank'"), 'Opens WhatsApp in a new tab');
  assert.ok(content.includes("'noopener,noreferrer'"), 'Includes security rel flags');
});

test('7. Responsive Layout targets and 3-tier internal flex architecture', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  // Flex column and min-h-0 container
  assert.ok(content.includes('flex flex-col min-h-0 overflow-hidden'), 'Outer container is flex-col with min-h-0 overflow-hidden');

  // Section A: Header flex-none
  assert.ok(content.includes('flex-none bg-slate-950'), 'Header is flex-none');

  // Section B: Body flex-1 min-h-0 overflow-y-auto
  assert.ok(content.includes('flex-1 min-h-0 overflow-y-auto'), 'Body is flex-1 min-h-0 with internal scroll only');

  // Section C: Footer flex-none
  assert.ok(content.includes('flex-none p-3.5'), 'Footer is flex-none');

  // Mobile and Laptop clamped dimensions (avoids full-screen blowout)
  assert.ok(content.includes('sm:w-[380px]'), 'Desktop width target 380px');
  assert.ok(content.includes('calc(100dvh-40px)'), 'Desktop max-height bounded by 100dvh');
  assert.ok(content.includes('calc(100vw-24px)'), 'Mobile width clamped with 24px viewport margin');
  assert.ok(content.includes('calc(100dvh-80px)'), 'Mobile height clamped with space from screen top');
  assert.ok(content.includes('safe-area-inset-bottom'), 'Respects safe-area-inset-bottom');
});

test('8. Floating trigger button hides when chat is open to avoid overlapping', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  assert.ok(content.includes('!isOpen &&'), 'Floating button only renders when chat is not open');
  assert.ok(content.includes('Chat with MTS LAB'), 'Floating button tooltip label');
  assert.ok(content.includes('aria-expanded={isOpen}'), 'Accessible aria-expanded attribute on trigger');
});

test('9. Public layout integration and strict dashboard exclusion', () => {
  const appPath = path.join(projectRoot, 'src/App.tsx');
  const appContent = fs.readFileSync(appPath, 'utf-8');

  assert.ok(appContent.includes('WhatsAppChatWidget'), 'App.tsx imports and renders WhatsAppChatWidget');

  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const widgetContent = fs.readFileSync(widgetPath, 'utf-8');
  assert.ok(
    widgetContent.includes("location.pathname.startsWith('/dashboard')"),
    'Widget strictly hides on dashboard routes'
  );
  assert.ok(
    widgetContent.includes("location.pathname.startsWith('/technician')"),
    'Widget strictly hides on technician workspace routes'
  );
  assert.ok(
    widgetContent.includes("isInternalDashboardRoute"),
    'Defines isInternalDashboardRoute boundary check'
  );
});

test('10. Dark Mode & Light Mode support without hardcoded color clashes', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  assert.ok(content.includes('useAppTheme'), 'Consumes MTS Lab global ThemeContext');
  assert.ok(content.includes('bg-[var(--surface)]/98'), 'Uses semantic surface token for panel background');
  assert.ok(content.includes('text-[var(--ink)]'), 'Uses semantic ink token for panel text');
  assert.ok(content.includes('bg-[#25D366]'), 'Preserves official WhatsApp green brand color on CTA');
});

test('11. Keyboard navigation (Escape closes widget)', () => {
  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const content = fs.readFileSync(widgetPath, 'utf-8');

  assert.ok(content.includes("e.key === 'Escape'"), 'Closes widget on Escape key press');
});

test('12. Comprehensive route boundary test: strict exclusion on all technician workspaces, internal dashboards, and inclusion on public pages', async () => {
  // Test route logic directly via dynamic import
  const { isInternalDashboardRoute } = await import('../src/components/common/WhatsAppChatWidget');

  // Dedicated Technician Workspace Routes — MUST be excluded
  assert.equal(isInternalDashboardRoute('/technician'), true, '/technician must be excluded');
  assert.equal(isInternalDashboardRoute('/technician/'), true, '/technician/ must be excluded');
  assert.equal(isInternalDashboardRoute('/technician/overview'), true, '/technician/overview must be excluded');
  assert.equal(isInternalDashboardRoute('/technician/repairs'), true, '/technician/repairs must be excluded');
  assert.equal(isInternalDashboardRoute('/technician/transfers'), true, '/technician/transfers must be excluded');
  assert.equal(isInternalDashboardRoute('/technician/repairs/workorder-123'), true, 'nested technician workorder route must be excluded');

  // Internal Dashboard & Admin Routes — MUST be excluded
  assert.equal(isInternalDashboardRoute('/dashboard'), true, '/dashboard must be excluded');
  assert.equal(isInternalDashboardRoute('/dashboard/overview'), true, '/dashboard/overview must be excluded');
  assert.equal(isInternalDashboardRoute('/dashboard/repairs'), true, '/dashboard/repairs must be excluded');
  assert.equal(isInternalDashboardRoute('/dashboard/attendance'), true, '/dashboard/attendance must be excluded');
  assert.equal(isInternalDashboardRoute('/dashboard/repair-damage'), true, '/dashboard/repair-damage must be excluded');
  assert.equal(isInternalDashboardRoute('/dashboard/settings'), true, '/dashboard/settings must be excluded');
  assert.equal(isInternalDashboardRoute('/dashboard/technician'), true, '/dashboard/technician must be excluded');
  assert.equal(isInternalDashboardRoute('/pending-approval'), true, '/pending-approval must be excluded');
  assert.equal(isInternalDashboardRoute('/rejected-access'), true, '/rejected-access must be excluded');

  // Public Website Pages — MUST NOT be excluded (returns false, so WhatsApp widget renders)
  assert.equal(isInternalDashboardRoute('/'), false, 'Home page must be public');
  assert.equal(isInternalDashboardRoute('/services'), false, 'Services page must be public');
  assert.equal(isInternalDashboardRoute('/services/iphone-display-replacement'), false, 'Service detail must be public');
  assert.equal(isInternalDashboardRoute('/price-finder'), false, 'Price finder must be public');
  assert.equal(isInternalDashboardRoute('/track'), false, 'Track repair page must be public');
  assert.equal(isInternalDashboardRoute('/shop'), false, 'Shop page must be public');
  assert.equal(isInternalDashboardRoute('/about'), false, 'About page must be public');
  assert.equal(isInternalDashboardRoute('/contact'), false, 'Contact page must be public');
  assert.equal(isInternalDashboardRoute('/terms'), false, 'Terms page must be public');
  assert.equal(isInternalDashboardRoute('/privacy'), false, 'Privacy page must be public');
  assert.equal(isInternalDashboardRoute('/login'), false, 'Login page must be public');
  assert.equal(isInternalDashboardRoute('/forgot-password'), false, 'Forgot password page must be public');
  assert.equal(isInternalDashboardRoute('/reset-password'), false, 'Reset password page must be public');
  assert.equal(isInternalDashboardRoute('/repairs/12345'), true, '/repairs/:id must be excluded');
});

test('13. Smartphone-only (@media max-width: 767px) compact sizing, visualViewport & reduced motion', () => {
  const cssPath = path.join(projectRoot, 'src/index.css');
  const cssContent = fs.readFileSync(cssPath, 'utf-8');

  assert.ok(cssContent.includes('@media (max-width: 767px)'), 'Scopes mobile compact rules strictly to @media (max-width: 767px)');
  assert.ok(cssContent.includes('55dvh') && cssContent.includes('55vh'), 'Uses 55dvh with 55vh fallback inside 52vh-58vh mobile target');
  assert.ok(cssContent.includes('font-size: 16px'), 'Sets 16px font-size on mobile textarea to prevent iOS Safari auto-zoom');
  assert.ok(cssContent.includes('data-keyboard-open="true"'), 'Adapts layout when virtual keyboard is open');
  assert.ok(cssContent.includes('prefers-reduced-motion: reduce'), 'Respects prefers-reduced-motion');

  const widgetPath = path.join(projectRoot, 'src/components/common/WhatsAppChatWidget.tsx');
  const widgetContent = fs.readFileSync(widgetPath, 'utf-8');
  assert.ok(widgetContent.includes('window.visualViewport'), 'Uses window.visualViewport for mobile keyboard adaptation');
  assert.ok(widgetContent.includes('removeEventListener'), 'Cleans up visualViewport and window event listeners');
  assert.ok(widgetContent.includes('flushSync'), 'Uses flushSync to preserve user gesture context for synchronous focus');
  assert.ok(widgetContent.includes('pointerdown'), 'Supports outside backdrop click/tap dismissal');
});

test('14. PublicSiteLayout mounts WhatsAppChatWidget strictly on public routes in App.tsx', () => {
  const appPath = path.join(projectRoot, 'src/App.tsx');
  const appContent = fs.readFileSync(appPath, 'utf-8');

  assert.ok(appContent.includes('function PublicSiteLayout()'), 'Defines PublicSiteLayout wrapper for public routes');
  assert.ok(appContent.includes('<Route element={<PublicSiteLayout />}>'), 'Wraps public routes inside PublicSiteLayout');
  const occurrences = appContent.match(/<WhatsAppChatWidget\s*\/>/g) || [];
  assert.equal(occurrences.length, 1, 'Renders exactly one WhatsAppChatWidget instance inside PublicSiteLayout');
});

test('15. Non-destructive Quick Inquiry composition and Unicode-safe 500-char counter', async () => {
  const {
    QUICK_INQUIRIES,
    MAX_MESSAGE_LENGTH,
    countMessageChars,
    clampMessageChars,
    composeInquiryMessage,
  } = await import('../src/components/common/WhatsAppChatWidget');

  const iphone = QUICK_INQUIRIES.find((q) => q.id === 'iphone')!;
  const display = QUICK_INQUIRIES.find((q) => q.id === 'display')!;

  // Empty -> populates exact template
  assert.equal(composeInquiryMessage('', null, iphone), iphone.template);

  // Switching from one unmodified template to another -> replaces cleanly
  assert.equal(composeInquiryMessage(iphone.template, 'iphone', display), display.template);

  // Repeated click after user added custom text -> preserves custom text without duplication
  const edited = `${iphone.template} iPhone 14 Pro Max`;
  assert.equal(composeInquiryMessage(edited, 'iphone', iphone), edited);

  // Switching chip after adding custom details -> swaps template prefix, keeps custom suffix
  assert.equal(composeInquiryMessage(edited, 'iphone', display), `${display.template} iPhone 14 Pro Max`);

  // Custom message typed from scratch -> preserves custom text instead of overwriting
  const customOnly = 'My Galaxy S23 Ultra screen flickers';
  const combined = composeInquiryMessage(customOnly, null, display);
  assert.ok(combined.includes(customOnly), 'Preserves existing custom customer text');
  assert.ok(combined.includes(display.template), 'Includes selected inquiry prompt');

  // Unicode & emoji clamping at 500 characters (no surrogate pair corruption)
  const emojiString = '🙏📱'.repeat(300); // 600 code points
  const clamped = clampMessageChars(emojiString, MAX_MESSAGE_LENGTH);
  assert.equal(countMessageChars(clamped), 500, 'Clamps emoji text to exact 500 Unicode characters');
  assert.ok(!clamped.includes('\uFFFD'), 'Does not corrupt surrogate pairs');

  const nepali = 'नमस्ते MTS LAB, मेरो फोनको डिस्प्ले फेर्नुछ।';
  assert.equal(countMessageChars(nepali), Array.from(nepali).length, 'Counts Nepali Devanagari characters accurately');
});

test('16. Customizable 6-position floating layout, drag-snap, Reset to Default, and safe-area anchors', async () => {
  const {
    DEFAULT_FLOATING_POSITION,
    FLOATING_POSITION_OPTIONS,
    WHATSAPP_POSITION_STORAGE_KEY,
    isValidFloatingPosition,
    snapPositionFromPoint,
    getTriggerAnchorStyle,
    getPanelWrapperAnchorStyle,
  } = await import('../src/components/common/WhatsAppChatWidget');

  assert.equal(DEFAULT_FLOATING_POSITION, 'bottom-right', 'Default position is bottom-right');
  assert.equal(WHATSAPP_POSITION_STORAGE_KEY, 'mtslab-whatsapp-position', 'Defines localStorage preference key');
  assert.equal(FLOATING_POSITION_OPTIONS.length, 6, 'Provides all 6 floating position options');

  const expectedIds = ['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right'];
  for (const id of expectedIds) {
    assert.equal(isValidFloatingPosition(id), true, `Validates ${id}`);
    const triggerStyle = getTriggerAnchorStyle(id as any);
    const panelStyle = getPanelWrapperAnchorStyle(id as any, {
      isMobile: false,
      isKeyboardOpen: false,
      maxHeightPx: null,
      bottomOffsetPx: null,
    });
    if (id.endsWith('-left')) {
      assert.ok(triggerStyle.left && panelStyle.left, `${id} anchors to left edge`);
    } else {
      assert.ok(triggerStyle.right && panelStyle.right, `${id} anchors to right edge`);
    }
    if (id.startsWith('top-')) {
      assert.ok(triggerStyle.top && panelStyle.top, `${id} anchors safely below header`);
    } else if (id.startsWith('middle-')) {
      assert.equal(triggerStyle.top, '50%');
      assert.equal(panelStyle.top, '50%');
    } else {
      assert.ok(triggerStyle.bottom && panelStyle.bottom, `${id} anchors to bottom safe area`);
    }
  }

  // Drag-and-snap coordinate mapping
  assert.equal(snapPositionFromPoint(40, 80, 1280, 800), 'top-left');
  assert.equal(snapPositionFromPoint(1200, 80, 1280, 800), 'top-right');
  assert.equal(snapPositionFromPoint(40, 400, 1280, 800), 'middle-left');
  assert.equal(snapPositionFromPoint(1200, 400, 1280, 800), 'middle-right');
  assert.equal(snapPositionFromPoint(40, 740, 1280, 800), 'bottom-left');
  assert.equal(snapPositionFromPoint(1200, 740, 1280, 800), 'bottom-right');

  // Mobile keyboard-open override lifts even top/middle-anchored panels above keyboard
  const keyboardStyle = getPanelWrapperAnchorStyle('top-left', {
    isMobile: true,
    isKeyboardOpen: true,
    maxHeightPx: 320,
    bottomOffsetPx: 290,
  });
  assert.equal(keyboardStyle.bottom, '290px', 'Lifts panel above mobile keyboard when open');
});

test('17. Android (resizes-content, resizes-visual, visualViewport panning, landscape, fallback) and iOS keyboard preservation', async () => {
  const {
    computeMobileViewportState,
    isCompactMobileViewport,
    getPanelWrapperAnchorStyle,
  } = await import('../src/components/common/WhatsAppChatWidget');

  // A. Android resizes-content (Samsung Internet / MIUI / Vivo / OPPO / WebViews):
  //    window.innerHeight AND visualViewport.height BOTH shrink from 800 to 430
  const androidResizesContent = computeMobileViewportState({
    innerWidth: 390,
    innerHeight: 430,
    vvHeight: 430,
    vvOffsetTop: 0,
    baselineHeight: 800,
    isInputFocused: true,
  });
  assert.equal(androidResizesContent.isMobile, true);
  assert.equal(androidResizesContent.isKeyboardOpen, true, 'Detects Android keyboard even when innerHeight shrinks with visualViewport');
  assert.equal(androidResizesContent.bottomOffsetPx, 10, 'Anchors 10px above shortened visible bottom');
  assert.ok(androidResizesContent.maxHeightPx !== null && androidResizesContent.maxHeightPx <= 414, 'Clamps maxHeight inside 430px visible viewport');

  // Even if user previously anchored panel at top-right or middle-right, keyboard-open anchors above keyboard
  const topRightWhileKeyboard = getPanelWrapperAnchorStyle('top-right', androidResizesContent);
  assert.equal(topRightWhileKeyboard.bottom, '10px');
  assert.equal(topRightWhileKeyboard.top, undefined);

  // B. Android Chrome 108+ resizes-visual (innerHeight stays 844, visualViewport shrinks to 450)
  const androidResizesVisual = computeMobileViewportState({
    innerWidth: 412,
    innerHeight: 844,
    vvHeight: 450,
    vvOffsetTop: 0,
    baselineHeight: 844,
    isInputFocused: true,
  });
  assert.equal(androidResizesVisual.isKeyboardOpen, true);
  assert.equal(androidResizesVisual.bottomOffsetPx, 404, 'Lifts panel above 394px keyboard + 10px margin');
  assert.equal(androidResizesVisual.maxHeightPx, 430, 'Fits panel strictly inside 450px visible area');

  // C. Android Chrome resizes-visual with browser panning (vv.offsetTop = 180)
  const androidPanned = computeMobileViewportState({
    innerWidth: 412,
    innerHeight: 844,
    vvHeight: 450,
    vvOffsetTop: 180,
    baselineHeight: 844,
    isInputFocused: true,
  });
  assert.equal(androidPanned.isKeyboardOpen, true);
  assert.equal(androidPanned.bottomOffsetPx, 224, 'Accounts for vvOffsetTop so panel bottom stays 10px above visible bottom');
  assert.equal(androidPanned.maxHeightPx, 430, 'Panel top stays inside visualViewport even after browser pan');

  // D. Android landscape short screen (e.g. 844x390 rotated, keyboard reduces vvHeight to 200)
  assert.equal(isCompactMobileViewport(844, 390), true, 'Treats mobile landscape as compact viewport');
  const androidLandscape = computeMobileViewportState({
    innerWidth: 844,
    innerHeight: 390,
    vvHeight: 200,
    vvOffsetTop: 0,
    baselineHeight: 390,
    isInputFocused: true,
  });
  assert.equal(androidLandscape.isKeyboardOpen, true);
  assert.ok(androidLandscape.maxHeightPx !== null && androidLandscape.maxHeightPx <= 192, 'Never exceeds 200px visible height in landscape');
  assert.equal(androidLandscape.bottomOffsetPx, 196);

  // E. Missing visualViewport fallback (uses layoutHeight vs baselineHeight)
  const noVvFallback = computeMobileViewportState({
    innerWidth: 360,
    innerHeight: 420,
    vvHeight: null,
    vvOffsetTop: null,
    baselineHeight: 780,
    isInputFocused: true,
  });
  assert.equal(noVvFallback.isKeyboardOpen, true);
  assert.equal(noVvFallback.bottomOffsetPx, 10);
  assert.equal(noVvFallback.maxHeightPx, 400);

  // F. iOS Safari preservation (keyboard closed -> null overrides; keyboard open -> lifts above keyboard)
  const iosClosed = computeMobileViewportState({
    innerWidth: 390,
    innerHeight: 844,
    vvHeight: 844,
    vvOffsetTop: 0,
    baselineHeight: 844,
    isInputFocused: false,
  });
  assert.equal(iosClosed.isMobile, true);
  assert.equal(iosClosed.isKeyboardOpen, false);
  assert.equal(iosClosed.maxHeightPx, null, 'Preserves CSS compact 55svh/55dvh sizing when keyboard closed');

  const iosOpen = computeMobileViewportState({
    innerWidth: 390,
    innerHeight: 844,
    vvHeight: 500,
    vvOffsetTop: 0,
    baselineHeight: 844,
    isInputFocused: true,
  });
  assert.equal(iosOpen.isKeyboardOpen, true);
  assert.equal(iosOpen.bottomOffsetPx, 354);
  assert.equal(iosOpen.maxHeightPx, 480);

  // G. Desktop & iPad stay untouched
  const ipadPortrait = computeMobileViewportState({
    innerWidth: 768,
    innerHeight: 1024,
    vvHeight: 700,
    vvOffsetTop: 0,
    baselineHeight: 1024,
    isInputFocused: true,
  });
  assert.equal(ipadPortrait.isMobile, false);

  // H. Greeting bubble & chips are NOT hidden via display:none when keyboard is open
  const cssContent = fs.readFileSync(path.join(projectRoot, 'src/index.css'), 'utf-8');
  assert.ok(
    !cssContent.includes('.mts-wa-panel[data-keyboard-open="true"] .mts-wa-welcome-row'),
    'Must not hide greeting/welcome row when keyboard opens; keep scrollable in body'
  );
  assert.ok(cssContent.includes('min-height: 0') && cssContent.includes('overflow-y: auto'), 'Enforces internal flex vertical scroll');
});




