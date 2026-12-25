import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  RepairDetailsSkeleton,
  CommunicationNotesSkeleton,
  SmsNotificationModalSkeleton,
} from '../src/components/common/SkeletonLoaders.js';
import { ErrorState } from '../src/components/common/ErrorState.js';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

test('Repair Details Dashboard — Skeletons, Dark Mode, Error Recovery & Responsive Optimization Suite', async (t) => {
  await t.test('1. Theme-aware RepairDetailsSkeleton, CommunicationNotesSkeleton, and SmsNotificationModalSkeleton render clean accessible markup', () => {
    const fullHtml = renderToStaticMarkup(React.createElement(RepairDetailsSkeleton));
    assert.match(fullHtml, /role="status"/, 'RepairDetailsSkeleton includes status ARIA role');
    assert.match(fullHtml, /aria-label="Loading repair details"/, 'RepairDetailsSkeleton provides accessible label');
    assert.match(fullHtml, /motion-reduce:animate-none/, 'Skeleton blocks honor prefers-reduced-motion');
    assert.match(fullHtml, /bg-\[var\(--surface\)\]/, 'Skeleton cards adapt to theme surfaces');
    assert.match(fullHtml, /border-\[var\(--line\)\]/, 'Skeleton cards use theme borders');
    assert.match(fullHtml, /min-\[1920px\]:max-w-\[1600px\]/, 'Skeleton scales cleanly on 4K/ultrawide displays');
    assert.doesNotMatch(fullHtml, /MTS-20\d{2}|NPR\s?\d|98\d{8}/, 'Skeleton contains zero mock customer or repair numbers');

    const compactNotesHtml = renderToStaticMarkup(
      React.createElement(CommunicationNotesSkeleton, { compact: true, entries: 3 })
    );
    assert.match(
      compactNotesHtml,
      /aria-label="Loading communication and technical notes"/,
      'Compact notes skeleton exposes accessible status'
    );
    assert.match(compactNotesHtml, /bg-\[var\(--raised\)\]/, 'Compact notes skeleton adapts to theme surface tokens');

    const smsModalHtml = renderToStaticMarkup(React.createElement(SmsNotificationModalSkeleton));
    assert.match(
      smsModalHtml,
      /aria-label="Loading repair notification details"/,
      'SMS modal skeleton exposes accessible status'
    );
    assert.match(smsModalHtml, /border-\[var\(--line\)\]/, 'SMS modal skeleton adapts to theme border tokens');

    const errHtml = renderToStaticMarkup(
      React.createElement(ErrorState, {
        title: 'Unable to Load Repair Details',
        message: 'Network timeout while retrieving record.',
        onRetry: () => {},
        onBack: () => {},
      })
    );
    assert.match(errHtml, /Unable to Load Repair Details/, 'ErrorState renders title');
    assert.match(errHtml, /Retry Request/, 'ErrorState renders retry CTA');
    assert.match(errHtml, /Go Back/, 'ErrorState renders back navigation CTA');
  });

  await t.test('2. RepairDetails page replaces spinner with skeleton, hydrates cache, guards async races, and handles errors with retry', () => {
    const page = read('src/pages/dashboard/RepairDetails.tsx');

    assert.match(page, /RepairDetailsSkeleton/, 'Mounts RepairDetailsSkeleton while loading');
    assert.doesNotMatch(page, /Opening Repair Vault/, 'Removes legacy centered spinner screen');
    assert.match(page, /ErrorState/, 'Renders inline ErrorState on load failure');
    assert.match(page, /fetchSeqRef/, 'Guards stale async fetches when switching repair IDs');
    assert.match(page, /findCachedRepair/, 'Hydrates initial shell immediately from useRepairCache when available');
    assert.match(page, /setStaffList/, 'Caches staff list to avoid redundant /staff refetches');
    assert.match(page, /notesLoading/, 'Tracks notes loading independently for section skeleton');
    assert.match(page, /notesError/, 'Tracks notes errors independently for section retry');
    assert.match(page, /smsHistory/, 'Loads customer alert communication logs for authorized roles');
    assert.match(page, /navigate\(-1\)/, 'Preserves history-aware back navigation');
  });

  await t.test('3. RepairRecordDetail & modals enforce valid dark mode classes, accessible Communication & Technical Notes, and zero-overflow constraints', () => {
    const detail = read('src/components/repair/RepairRecordDetail.tsx');

    assert.doesNotMatch(detail, /slate-850/, 'Removes invalid Tailwind dark:bg-slate-850/60 utility class');
    assert.doesNotMatch(detail, /overflow-x-hidden/, 'Preserves overflow-x-clip without overflow-x-hidden');
    assert.doesNotMatch(detail, /Sparkles|Wand2|Bot/, 'Zero decorative AI icons present');
    assert.doesNotMatch(detail, /Draft auto-saved[\s\S]{0,120}animate-pulse/, 'Removes decorative pulsing dot on static draft label');

    assert.match(detail, /CommunicationNotesSkeleton/, 'Renders compact CommunicationNotesSkeleton inside notes panel');
    assert.match(detail, /ErrorState/, 'Renders inline ErrorState inside notes panel on error');
    assert.match(detail, /\[overflow-wrap:anywhere\]/, 'Protects against long URLs, IMEIs, and tokens overflowing containers');
    assert.match(detail, /min-\[1920px\]:max-w-\[1600px\]/, 'Centers large 4K/TV displays cleanly');
    assert.match(detail, /min-h-\[44px\]/, 'Enforces >= 44px mobile touch targets on primary action buttons');
    assert.match(detail, /w-\[calc\(100vw-1rem\)\]/, 'Caps modal widths inside narrow 360px viewports');
    assert.match(detail, /bg-\[var\(--raised\)\]/, 'Uses theme token header surfaces');
    assert.match(detail, /bg-\[var\(--raised\)\] focus:bg-\[var\(--surface\)\]/, 'Uses high-contrast theme token textarea surface');
    assert.match(detail, /role="tablist"/, 'Provides accessible filter tabs between Notes and Client Alerts');

    const smsModal = read('src/components/repair/SendSmsModal.tsx');
    assert.match(smsModal, /SmsNotificationModalSkeleton/, 'SendSmsModal uses structured skeleton during load');
    assert.match(smsModal, /w-\[calc\(100vw-1rem\)\]/, 'SendSmsModal fits narrow mobile screens without overflow');

    const courierModal = read('src/components/repair/UpdateCourierModal.tsx');
    assert.match(courierModal, /w-\[calc\(100vw-1rem\)\]/, 'UpdateCourierModal fits narrow mobile screens without overflow');

    const editModal = read('src/components/repair/EditRepairModal.tsx');
    assert.doesNotMatch(editModal, /[⚪🟡🟠🔴]/u, 'EditRepairModal uses crisp Lucide icons instead of circle emojis');
  });
});
