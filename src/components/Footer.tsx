import { Link } from 'react-router-dom';
import BrandLogo from '@/components/BrandLogo';
import OperatingHours from '@/components/OperatingHours';
import {
  Mail,
  Phone,
  PhoneCall,
  ShieldCheck,
  Building2,
  UserCheck,
  ChevronRight,
} from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export default function Footer({
  className,
}: {
  className?: string;
} = {}) {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className={cn(
        'mts-site-footer bg-[#090D16] text-[#CBD5E1] border-t border-[var(--footer-border)] selection:bg-[var(--footer-accent)]/25 selection:text-[#F8FAFC] pt-14 sm:pt-16 pb-[calc(2.5rem+var(--bottom-nav-reserved,0px))] lg:pb-10 px-6 sm:px-10 lg:px-12 mt-auto relative',
        className
      )}
    >
      <div className="max-w-7xl mx-auto relative space-y-10 sm:space-y-12">
        {/* Top Tier: Brand, Overview, Socials, Quick Links & Support */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 pb-10 sm:pb-12 border-b border-[var(--footer-border)]">
          {/* Brand & Overview */}
          <div className="lg:col-span-5 space-y-4">
            <BrandLogo
              variant="full"
              size="md"
              theme="dark"
              subtitle="Mobile Technology Station (MTS)"
            />

            <p className="text-xs sm:text-sm font-normal leading-relaxed max-w-md text-[#94A3B8]">
              Mobile Technology Station (MTS) is Nepal's premier smartphone hardware restoration and Level-4 micro-soldering laboratory. We specialize in precision OCA front glass lamination, AMOLED display restoration, laser line removal, and circuit-level logic board recovery.
            </p>

            {/* Social Media Links */}
            <div className="pt-2 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <span className="text-xs font-semibold mr-1 text-[#94A3B8]">
                Follow Us:
              </span>

              {/* Facebook */}
              <Tooltip content="Facebook">
                <a
                  href="https://www.facebook.com/MTSmobilescreenrefurblab/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Visit MTS Lab on Facebook"
                  className="w-9 h-9 rounded-xl border border-[var(--footer-border)] bg-[#111827] text-[#CBD5E1] hover:border-[var(--footer-accent)] hover:bg-[#1E293B] hover:text-[#FFFFFF] flex items-center justify-center transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                >
                  <svg className="w-4 h-4 fill-current group-hover:scale-105 transition-transform" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                </a>
              </Tooltip>

              {/* Instagram */}
              <Tooltip content="Instagram">
                <a
                  href="https://www.instagram.com/mtsmobilescreenrefurblab/?hl=en"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Visit MTS Lab on Instagram"
                  className="w-9 h-9 rounded-xl border border-[var(--footer-border)] bg-[#111827] text-[#CBD5E1] hover:border-[var(--footer-accent)] hover:bg-[#1E293B] hover:text-[#FFFFFF] flex items-center justify-center transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                >
                  <svg className="w-4 h-4 fill-current group-hover:scale-105 transition-transform" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                  </svg>
                </a>
              </Tooltip>

              {/* TikTok */}
              <Tooltip content="TikTok">
                <a
                  href="https://www.tiktok.com/@mtslab"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Visit MTS Lab on TikTok"
                  className="w-9 h-9 rounded-xl border border-[var(--footer-border)] bg-[#111827] text-[#CBD5E1] hover:border-[var(--footer-accent)] hover:bg-[#1E293B] hover:text-[#FFFFFF] flex items-center justify-center transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                >
                  <svg className="w-4 h-4 fill-current group-hover:scale-105 transition-transform" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.77 1.52V6.76c-.4 0-.8-.03-1.2-.07z" />
                  </svg>
                </a>
              </Tooltip>

              {/* YouTube */}
              <Tooltip content="YouTube">
                <a
                  href="https://www.youtube.com/channel/UCmE9DPhJeyhy3UVNL_Iz_1Q"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Visit MTS Lab on YouTube"
                  className="w-9 h-9 rounded-xl border border-[var(--footer-border)] bg-[#111827] text-[#CBD5E1] hover:border-[var(--footer-accent)] hover:bg-[#1E293B] hover:text-[#FFFFFF] flex items-center justify-center transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                >
                  <svg className="w-4 h-4 fill-current group-hover:scale-105 transition-transform" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                  </svg>
                </a>
              </Tooltip>
            </div>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-2 space-y-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--footer-accent)]" aria-hidden="true" />
              Quick Links
            </h4>
            <ul className="space-y-2 text-xs sm:text-sm font-medium">
              {[
                { to: '/', label: 'Home' },
                { to: '/about', label: 'About Us' },
                { to: '/services', label: 'Services & Prices' },
                { to: '/track', label: 'Track Repair' },
                { to: '/contact', label: 'Contact Lab' },
              ].map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="group text-[#CBD5E1] hover:text-[#FFFFFF] transition-colors flex items-center gap-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                  >
                    <ChevronRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[var(--footer-accent)] transition-colors shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/login"
                  className="group text-[#CBD5E1] hover:text-[#FFFFFF] transition-colors flex items-center gap-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[var(--footer-accent)] transition-colors shrink-0" aria-hidden="true" /> Login
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Support */}
          <div className="lg:col-span-5 space-y-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--footer-accent)]" aria-hidden="true" />
              Customer Support & Hours
            </h4>
            <div className="space-y-2.5 text-xs sm:text-sm text-[#CBD5E1]">
              <div className="flex items-start gap-2.5">
                <Mail className="w-4 h-4 shrink-0 mt-0.5 text-[var(--footer-accent)]" aria-hidden="true" />
                <div>
                  <span className="text-[11px] uppercase tracking-wider block font-semibold text-[#94A3B8]">
                    Support Email
                  </span>
                  <a
                    href="mailto:support@mobiletechnologystation.com.np"
                    className="text-[#CBD5E1] hover:text-[#FFFFFF] transition-colors font-medium break-all underline underline-offset-4 decoration-[var(--footer-border)] hover:decoration-[var(--footer-accent)] rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                  >
                    support@mobiletechnologystation.com.np
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <PhoneCall className="w-4 h-4 shrink-0 mt-0.5 text-[var(--footer-accent)]" aria-hidden="true" />
                <div>
                  <span className="text-[11px] uppercase tracking-wider block font-semibold text-[#94A3B8]">
                    MTS Reception
                  </span>
                  <a
                    href="tel:015364307"
                    className="text-[#CBD5E1] hover:text-[#FFFFFF] transition-colors font-bold font-mono tracking-tight text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                  >
                    015364307
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-2.5 min-w-0">
                <Phone className="w-4 h-4 shrink-0 mt-0.5 text-[var(--footer-accent)]" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-[11px] uppercase tracking-wider block font-semibold text-[#94A3B8]">
                    Telephone / Mobile
                  </span>
                  <a
                    href="tel:+9779869276668"
                    className="text-[#CBD5E1] hover:text-[#FFFFFF] transition-colors font-medium break-all rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                  >
                    +977-9869276668
                  </a>
                </div>
              </div>

              <OperatingHours variant="footer" />
            </div>
          </div>
        </div>

        {/* Middle Tier: Business, Legal, Tax & Grievance Redressal */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8 p-6 sm:p-8 rounded-2xl sm:rounded-3xl bg-[#111827] border border-[var(--footer-border)]">
          {/* Business Information */}
          <div className="space-y-2.5">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[var(--footer-accent)] shrink-0" aria-hidden="true" />
              Business Information
            </h5>
            <div className="space-y-1.5 text-xs leading-relaxed text-[#94A3B8]">
              <p><strong className="text-[#CBD5E1] font-semibold">Platform Name:</strong> Mobile Technology Station (MTS)</p>
              <p><strong className="text-[#CBD5E1] font-semibold">Business Nature:</strong> Smartphone Repair</p>
              <p><strong className="text-[#CBD5E1] font-semibold">Registered Address:</strong> Pako Sadak, New Road, Kathmandu, Nepal</p>
              <p><strong className="text-[#CBD5E1] font-semibold">Head Office / Outlets:</strong> New Road</p>
            </div>
          </div>

          {/* Legal & Tax Details */}
          <div className="space-y-2.5">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--footer-accent)] shrink-0" aria-hidden="true" />
              Legal & Tax Details
            </h5>
            <div className="space-y-1.5 text-xs leading-relaxed text-[#94A3B8]">
              <p>
                <strong className="text-[#CBD5E1] font-semibold">PAN Number:</strong>{' '}
                <span className="font-mono font-semibold text-[#F8FAFC]">125084235</span>
              </p>
              <p><strong className="text-[#CBD5E1] font-semibold">Registering Authority:</strong> Local Ward Office 22</p>
              <p>
                <strong className="text-[#CBD5E1] font-semibold">Registration Certificate No:</strong>{' '}
                <span className="font-mono font-semibold text-[#F8FAFC]">5650</span>
              </p>
              <p><strong className="text-[#CBD5E1] font-semibold">E-Commerce Portal Listing No:</strong> <span className="text-[#64748B] font-medium"></span></p>
            </div>
          </div>

          {/* Grievance Redressal Unit */}
          <div className="space-y-2.5 md:col-span-2 lg:col-span-1">
            <h5 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[var(--footer-accent)] shrink-0" aria-hidden="true" />
              Grievance Redressal Unit
            </h5>
            <div className="space-y-1.5 text-xs leading-relaxed text-[#94A3B8]">
              <p><strong className="text-[#CBD5E1] font-semibold">Responsible Person / Unit:</strong> Amit Thakur</p>
              <p>
                <strong className="text-[#CBD5E1] font-semibold">Phone / Mobile:</strong>{' '}
                <a
                  href="tel:+9779709797526"
                  className="text-[#CBD5E1] hover:text-[#FFFFFF] underline underline-offset-4 decoration-[var(--footer-border)] hover:decoration-[var(--footer-accent)] font-mono font-semibold transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                >
                  9709797526
                </a>
              </p>
              <p><strong className="text-[#CBD5E1] font-semibold">Address:</strong> Pako Sadak, New Road, Kathmandu, Nepal</p>
            </div>
          </div>
        </div>

        {/* Bottom Tier: Copyright & Policies */}
        <div className="pt-6 border-t border-[var(--footer-border)] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <p className="text-center sm:text-left text-[#94A3B8]">
            &copy; {currentYear} Mobile Technology Station (MTS). All rights reserved.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 font-medium">
            <Link
              id="footer-terms-link"
              to="/terms"
              className="text-[#CBD5E1] hover:text-[#FFFFFF] transition-colors cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
            >
              Terms & Conditions
            </Link>
            <span className="text-[#64748B]" aria-hidden="true">|</span>
            <Link
              id="footer-privacy-link"
              to="/privacy"
              className="text-[#CBD5E1] hover:text-[#FFFFFF] transition-colors cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
            >
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
