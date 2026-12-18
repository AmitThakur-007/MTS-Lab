# MTS Dashboard Functionality Audit

**Project:** MTS Lab (Mobile Technology Station Private Limited)  
**Website:** https://www.mobiletechnologystation.com.np/  
**Role:** Senior Frontend Architect & Full-Stack Developer (Read-Only Audit)

---

## 1. Stack Summary

- **Frontend Framework:** React 19 SPA with React Router 7 (`react-router-dom`), Vite 6, and TypeScript.
- **Styling & UI:** Tailwind CSS v4 (`@tailwindcss/vite`), shadcn/ui components (`@base-ui/react`, Radix primitives, custom CSS design tokens in `src/index.css`), Lucide React icons (`lucide-react`), and Recharts for analytics dashboards.
- **Backend Framework:** Express.js REST API bundled via esbuild and served alongside Vite middleware (`server.ts`, `api/_server/app.ts`).
- **Database & Persistence:** Supabase PostgreSQL (`@supabase/supabase-js`, `supabaseAdmin`, `supabasePublic`), with server-authoritative `service_role` database queries.
- **Authentication & Session Handling:** JWT access tokens containing session IDs (`sid`) and token versioning (`tv`), paired with HttpOnly refresh cookies, database-backed session tables, device fingerprinting, and 2FA OTP support.

---

## 2. Roles

The canonical roles defined in `src/lib/roles.ts` and enforced across backend RBAC middleware (`api/_server/middleware/rbac.ts`) are:

1. **SUPER_ADMIN**: Full administrative control, system settings, staff management, access security, slideshow CMS, and super-admin controls.
2. **ADMIN**: Administrative management of operations, revenue, inventory, and shop management.
3. **MANAGER**: Operational management, manager hub, and oversight.
4. **HEAD_TECHNICIAN**: Advanced technical leadership, repair supervision, technician workflows, and transfer approvals.
5. **LEAD_TECHNICIAN**: Repair leadership, workload distribution, and technical oversight.
6. **TECHNICIAN**: Repair diagnostics, repairs execution, parts usage, photos, and status updates.
7. **TECHNICAL_ASSISTANT**: Junior technical assistance under repair workflows.
8. **RECEPTIONIST**: Front-desk operations, new repair intake, customer hub, SMS center, battery warranties, courier hub, and repair prices.
9. **ACCOUNTANT**: Financial ledger, revenue reporting, and financial oversight.
10. **INVENTORY_MANAGER**: Inventory stock, product management, and stock alerts.
11. **CUSTOMER**: External portal access restricted strictly to public tracking (`/track`), customer profile, and personal repair history via phone/OTP or customer login.

---

## 3. Per-Role Inventory

### 3.1 SUPER_ADMIN
- **Overview & Statistics:** Full overview dashboard with repair volume, revenue metrics, attendance summary, inventory alerts, and technician workload. Data sources: `/api/dashboard/*`.
- **Sidebar Navigation:** Overview, Repairs, New Repair, Technician Manager, Customer Hub, SMS Center, SMS Reports, Courier Hub, Battery Warranty Hub, Services & Repair Prices, Slideshow CMS, Inventory Hub, Attendance, Repair-Related Damage, Revenue Hub, Shop Management, Staff Management, Security & Surveillance, Super Admin, Theme Controller, Settings.
- **Header & Profile Menu:** Notification bell, theme toggle, user profile dropdown with role badge, account settings, logout.
- **Pages & Actions:** Full access to all dashboard pages, user creation/promotion/deactivation, staff role editing, security access requests, permanent deletion hub, financial reporting, system theme configuration.
- **Forms & Validation:** Zod schema validation across all administrative, repair intake, and inventory forms.
- **Access Enforcement:** Backend RBAC (`authorize(['SUPER_ADMIN'])` or bypass for `SUPER_ADMIN`) + frontend route protection.

### 3.2 ADMIN
- **Overview & Statistics:** Administrative overview metrics, financial summaries, and inventory status.
- **Sidebar Navigation:** Overview, Repairs, New Repair, Technician Manager, Customer Hub, SMS Center, SMS Reports, Courier Hub, Battery Warranty Hub, Services & Repair Prices, Slideshow CMS, Inventory Hub, Attendance, Repair-Related Damage, Revenue Hub, Shop Management, Security & Surveillance, Settings.
- **Header & Profile Menu:** Notification bell, theme toggle, profile menu.
- **Pages & Actions:** Repairs management, new repair intake, customer hub, SMS center, courier hub, battery warranties, repair prices, slideshow CMS, inventory, attendance, repair damage, revenue hub, shop management, security surveillance, settings.
- **Access Enforcement:** Backend `authorize(['SUPER_ADMIN', 'ADMIN'])` / management role checks.

### 3.3 MANAGER
- **Overview & Statistics:** Manager Hub overview, operational KPIs, and technician workloads.
- **Sidebar Navigation:** Overview (Manager Hub), Repairs, New Repair, Technician Manager, Customer Hub, SMS Center, SMS Reports, Courier Hub, Battery Warranty Hub, Inventory Hub, Attendance, Repair-Related Damage, Settings.
- **Header & Profile Menu:** Standard header and profile menu.
- **Pages & Actions:** Manager overview, technician manager tabbed controls, repairs list, customer hub, inventory, attendance, repair damage, settings.
- **Access Enforcement:** Backend `authorize` checks for management roles.

### 3.4 HEAD_TECHNICIAN & LEAD_TECHNICIAN
- **Overview & Statistics:** Technician Overview and workload distribution widgets.
- **Sidebar Navigation:** Overview (Technician Workspace), Repairs, Transfers, Attendance, Settings.
- **Header & Profile Menu:** Standard header.
- **Pages & Actions:** View assigned repairs, update repair status, add diagnostic notes, upload repair photos, manage parts/components, transfer requests review and approval (Lead/Head).
- **Access Enforcement:** Technician workspace guards (`isTechnicianRole`).

### 3.5 TECHNICIAN & TECHNICAL_ASSISTANT
- **Overview & Statistics:** Technician personal workload and assigned repairs.
- **Sidebar Navigation:** Overview, Repairs, Transfers, Attendance, Settings.
- **Header & Profile Menu:** Standard header.
- **Pages & Actions:** View assigned repairs, update repair checklist / status, record diagnosis, log repair notes. Technical assistants operate under strict scope limits.
- **Access Enforcement:** Technician workspace guards.

### 3.6 RECEPTIONIST
- **Overview & Statistics:** Front-desk reception overview, ready-for-pickup widget, and recent repairs.
- **Sidebar Navigation:** Overview, Repairs, New Repair, Customer Hub, SMS Center, SMS Reports, Courier Hub, Battery Warranty Hub, Services & Repair Prices, Inventory Hub, Attendance, Repair-Related Damage, Shop Management, Settings.
- **Header & Profile Menu:** Standard header.
- **Pages & Actions:** Customer intake (`NewRepair`), customer lookup, repair status updates, service slip printing, SMS notifications dispatch, courier tracking, battery warranty issuance, inventory checking.
- **Access Enforcement:** Front desk ops roles (`FRONT_DESK_OPS_ROLES`).

### 3.7 ACCOUNTANT
- **Overview & Statistics:** Accountant financial overview cards and revenue summary.
- **Sidebar Navigation:** Overview, Repairs, Attendance, Revenue Hub, Settings.
- **Header & Profile Menu:** Standard header.
- **Pages & Actions:** Revenue Hub (Profitability ledger, transaction journal, profit/loss analysis, break-even forecasting), repair viewing, attendance logs.
- **Access Enforcement:** Accountant & Revenue role guards.

### 3.8 INVENTORY_MANAGER
- **Overview & Statistics:** Inventory alerts and stock overview.
- **Sidebar Navigation:** Overview, Inventory Hub, Settings.
- **Header & Profile Menu:** Standard header.
- **Pages & Actions:** Inventory stock management, product catalog updates, stock level adjustments, file manager.
- **Access Enforcement:** Inventory roles (`INVENTORY_ROLES`).

### 3.9 CUSTOMER
- **Overview & Statistics:** None (Public-facing portal).
- **Sidebar Navigation:** None (uses public Navbar).
- **Header & Profile Menu:** Public navigation bar (Home, Services, Shop, Tracking, About, Contact, Login).
- **Pages & Actions:** Public tracking page (`/track`) by ticket/phone, customer profile view, repair history lookup, service catalog browsing, shop storefront.
- **Access Enforcement:** Customer accounts are automatically redirected away from internal dashboards to `/track` upon login.

---

## 4. Functionality Matrix

| Role | Page | Function | Permission | API or data source | Status |
|---|---|---|---|---|---|
| SUPER_ADMIN | `/dashboard/super-admin` | System config & administration | `SUPER_ADMIN` | `/api/admin/*` | Working |
| SUPER_ADMIN | `/dashboard/staff` | Staff management & role editing | `SUPER_ADMIN` | `/api/staff/*` | Working |
| ADMIN / SUPER | `/dashboard/revenue/repairs` | Financial & profitability ledger | Revenue Roles | `/api/revenue/*` | Working |
| RECEPTIONIST | `/dashboard/repairs/new` | Create new repair ticket | Front Desk Ops | `/api/repairs` | Working |
| RECEPTIONIST | `/dashboard/customers` | Customer Hub & CRM lookup | Front Desk Ops | `/api/customers` | Working |
| TECHNICIAN | `/technician/repairs` | Update repair status & notes | Technician Roles | `/api/repairs/*` | Working |
| RECEPTIONIST | `/dashboard/sms-center` | Dispatch SMS to customers | Front Desk Ops | `/api/sms/*` | Working |
| RECEPTIONIST | `/dashboard/courier` | Courier repair dispatch tracking | Front Desk Ops | `/api/couriers/*` | Working |
| INVENTORY_MGR | `/dashboard/inventory` | Inventory & parts management | Inventory Roles | `/api/inventory/*` | Working |
| CUSTOMER | `/track` | Public repair status tracking | Public / Customer | `/api/public/track` | Working |

---

## 5. Broken or Incomplete Items

1. **Live Supabase RLS Enforcement:** Migration files exist (`supabase/migrations/20261215_security_rls_hardening.sql`), but live database RLS policy activation depends on manual operator execution in Supabase.
2. **Some Advanced Shop Phase 3 Subpages:** Certain shop storefront sub-settings pages utilize graceful stub fallback states when advanced cloud integrations are not configured.

---

## 6. Styling Inventory

- **Theme Definition:** Defined in `src/index.css` via custom CSS variables (`:root` and `.dark` blocks) and Tailwind CSS v4 `@theme inline`.
- **Theme Mechanisms:** Multi-theme support (`light`, `dark`, `night`, `neutral-default`, `dashain`, `tihar`, `holi`, `nepali-new-year`), managed via `ThemeContext.tsx` and synchronized instantly in `index.html` via localStorage keys (`mtslab-global-theme`, `mtslab-active-theme`, `mtslab-theme-preference`).
- **Shared Components:** Located in `src/components/common/` (DataTable, EmptyState, ErrorState, SafeImage, SkeletonLoaders, StatusBadge, ThemeToggle, WhatsAppChatWidget) and `src/components/ui/` (shadcn button, card, dialog, input, select, table, tabs, etc.).
- **Icon Library:** `lucide-react` (standard icon size `w-4 h-4` or `w-5 h-5`).
- **Chart Library:** `recharts`.
- **Responsive Breakpoints:** Standard Tailwind v4 breakpoints (`sm:`, `md:`, `lg:`, `xl:`, `2xl:`).

---

## 7. Risks to Protect During a Redesign

1. **Role Normalization & RBAC Strictness:** Ensure all backend middleware (`api/_server/middleware/rbac.ts`) and frontend guards (`hasAnyRole`, `normalizeRole`) preserve exact canonical role strings.
2. **Repair Status Transitions:** Repair workflow state machines (Received, Diagnosing, Waiting Approval, Repairing, Ready, Delivered) must maintain strict authorization and audit logging.
3. **Session & JWT Verification:** Secure HttpOnly cookie handling and session validation against PostgreSQL (`Session` table) must remain unbroken during any UI shell refactoring.
