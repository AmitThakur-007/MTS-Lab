import { useState, useRef, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  MapPin,
  PhoneCall,
  Mail,
  ShieldCheck,
  Cpu,
  Bookmark,
  Quote,
  Layers,
  Wrench,
  Building2,
  Camera,
  Loader2,
  ExternalLink,
  Navigation,
} from 'lucide-react';
import Footer from '@/components/Footer';
import OperatingHours from '@/components/OperatingHours';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/store/authStore';
import { toast } from 'sonner';
import { Tooltip } from '@/components/ui/tooltip';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import { getDeviceIdentifier } from '@/lib/device';
import { hasAnyRole } from '@/lib/roles';

const mtsLogo = '/images/mts-lab-logo.png';
const sabitaPhoto = '/images/team/sabita-thakur.jpg';
const manishPhoto = '/images/team/manish-sharma.jpg';
const amitPhoto = '/images/team/amit-sharma.jpg';

const OSM_EMBED_URL =
  'https://www.openstreetmap.org/export/embed.html?bbox=85.3056%2C27.6995%2C85.3136%2C27.7045&layer=mapnik&marker=27.7020321%2C85.3096027';
const OSM_EXTERNAL_URL =
  'https://www.openstreetmap.org/?mlat=27.7020321&mlon=85.3096027#map=19/27.7020321/85.3096027';
const GOOGLE_DIRECTIONS_URL = 'https://maps.app.goo.gl/baP5yg6qgcgBT7neA';

const leadershipMessages = [
  {
    name: 'Sabita Thakur',
    position: 'Chief Executive Officer (CEO)',
    shortRole: 'CEO',
    image: sabitaPhoto,
    alt: 'Sabita Thakur - Chief Executive Officer (CEO) of MTS Lab',
    objectPosition: 'object-[center_18%]',
    paragraphs: [
      'Welcome to MTS Lab.',
      'Our vision is to build a trusted and professional destination for mobile repair and technical services. At MTS Lab, we believe that every customer deserves honest communication, quality workmanship, and dependable service.',
      'We continuously focus on improving our services, strengthening our team, and adopting better repair practices so that our customers can confidently rely on MTS Lab for their devices.',
      'Thank you for trusting MTS Lab. We look forward to serving you with professionalism, responsibility, and dedication.'
    ]
  },
  {
    name: 'Manish Thakur',
    position: 'Founder',
    shortRole: 'Founder',
    image: manishPhoto,
    alt: 'Manish Thakur - Founder of MTS Lab',
    objectPosition: 'object-[center_15%]',
    paragraphs: [
      'MTS Lab was established with a simple goal: to provide reliable, professional, and customer-focused mobile repair services.',
      'Over time, our commitment has grown from repairing devices to building a trusted technical service center where quality, transparency, and customer satisfaction remain our priorities.',
      'We are proud of the journey MTS Lab has taken and grateful to every customer and team member who has contributed to our growth.',
      'Our commitment is to continue improving, learning, and providing better technical solutions to our customers.'
    ]
  },
  {
    name: 'Amit Thakur',
    position: 'Technical Head | Computer Engineer',
    shortRole: 'Technical Head',
    image: amitPhoto,
    alt: 'Amit Thakur - Technical Head | Computer Engineer at MTS Lab',
    objectPosition: 'object-[center_15%]',
    paragraphs: [
      'At MTS Lab, technology and technical expertise are at the heart of everything we do.',
      'As the Technical Head and a Computer Engineer, my focus is on maintaining professional repair standards, improving technical processes, and encouraging the use of modern diagnostic and repair techniques.',
      'Our technical team works to carefully diagnose problems before performing repairs, while continuously improving our knowledge of hardware, software, electronics, and advanced device technologies.',
      'Our goal is not simply to repair a device, but to provide a reliable technical solution that our customers can trust.'
    ]
  }
];

export default function About() {
  const { user, token } = useAuthStore();
  const canEditPhotos = Boolean(user && hasAnyRole(user.role, ['SUPER_ADMIN', 'ADMIN']));
  const prefersReducedMotion = useReducedMotion();

  const [photoOverrides, setPhotoOverrides] = useState<Record<string, string>>({});
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [isUploading, setIsUploading] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTarget, setActiveTarget] = useState<string>('ceo');

  useEffect(() => {
    let active = true;
    fetch('/api/public/leadership-photos')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.overrides || typeof data.overrides !== 'object') return;
        const clean: Record<string, string> = {};
        for (const key of ['ceo', 'founder', 'technical-head']) {
          const val = data.overrides[key];
          if (typeof val === 'string' && val.trim()) {
            clean[key] = val.trim();
          }
        }
        if (Object.keys(clean).length > 0) {
          setPhotoOverrides((prev) => ({ ...clean, ...prev }));
          setImgErrors({});
        }
      })
      .catch(() => {
        // Non-fatal: static bundled portraits remain active
      });
    return () => {
      active = false;
    };
  }, []);

  const getTargetKey = (shortRole: string) => {
    if (shortRole === 'CEO') return 'ceo';
    if (shortRole === 'Founder') return 'founder';
    return 'technical-head';
  };

  const getChangeLabel = (shortRole: string) => {
    if (shortRole === 'CEO') return 'Change CEO Photo';
    if (shortRole === 'Founder') return 'Change Founder Photo';
    return 'Change Technical Head Photo';
  };

  const getUploadLabel = (shortRole: string) => {
    if (shortRole === 'CEO') return 'Upload CEO Photo';
    if (shortRole === 'Founder') return 'Upload Founder Photo';
    return 'Upload Technical Head Photo';
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!canEditPhotos) {
      toast.error('Unauthorized. Only administrators can update leadership photos.');
      return;
    }

    const file = e.target.files?.[0];
    if (!file) return;

    // Validate client-side image MIME type
    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      toast.error('Invalid image format. Only JPEG, PNG, and WebP images are allowed.');
      return;
    }

    // Strict 5MB limit
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image file size must be under 5MB.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('target', activeTarget);

    setIsUploading(activeTarget);
    try {
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const deviceId = getDeviceIdentifier();
      if (deviceId) headers['x-device-identifier'] = deviceId;

      const res = await fetch('/api/admin/team/update-photo', {
        method: 'POST',
        headers,
        body: formData,
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Failed to update leadership photo.');
      }

      setPhotoOverrides((prev) => ({
        ...prev,
        [activeTarget]: data.url,
      }));
      setImgErrors((prev) => ({
        ...prev,
        [activeTarget]: false,
      }));

      const roleLabel = activeTarget === 'ceo'
        ? 'CEO'
        : activeTarget === 'founder'
        ? 'Founder'
        : 'Technical Head';
      toast.success(`${roleLabel} photo updated successfully! Old photo has been replaced.`);
    } catch (err: any) {
      toast.error(err.message || 'Photo upload failed.');
    } finally {
      setIsUploading(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[var(--bg)] font-sans text-[var(--ink)] leading-relaxed selection:bg-[var(--brand-fill)] selection:text-[var(--on-brand)] flex flex-col antialiased">
      {/* 1. Hero Section with Official MTS Logo & Core Positioning */}
      <section className="relative pt-[calc(6.75rem+env(safe-area-inset-top,0px))] pb-16 sm:pb-20 md:pt-[calc(8.75rem+env(safe-area-inset-top,0px))] md:pb-24 bg-gradient-to-br from-[var(--surface)] via-[var(--bg)] to-[var(--brand-soft)] border-b border-[var(--line)] overflow-hidden">
        {/* Background ambient mesh */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -top-1/2 -right-1/4 w-[75%] h-[150%] rounded-full bg-[var(--brand-soft)] opacity-70 blur-3xl" />
          <div className="absolute -bottom-1/2 -left-1/4 w-[75%] h-[150%] rounded-full bg-[var(--info-soft)] opacity-55 blur-3xl" />
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/60 to-transparent" />
        </div>

        <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] relative z-10 text-center">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.6, ease: 'easeOut' }}
            className="space-y-5 sm:space-y-6"
          >
            {/* Prominent Official MTS Logo Container */}
            <div className="inline-block relative">
              <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-3xl p-2 bg-white shadow-[var(--shadow)] border-2 border-[var(--brand)]/30 mx-auto flex items-center justify-center overflow-hidden transition-transform duration-300 hover:scale-105 motion-reduce:transition-none motion-reduce:hover:scale-100">
                <picture className="w-full h-full block">
                  <source srcSet="/images/mts-lab-logo.webp" type="image/webp" />
                  <img
                    src={mtsLogo}
                    alt="MTS Lab Official Logo"
                    width={128}
                    height={128}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    className="w-full h-full object-contain rounded-2xl"
                  />
                </picture>
              </div>
            </div>

            <div className="space-y-3.5 max-w-4xl mx-auto">
              <div className="inline-flex max-w-full items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] border border-[var(--brand)]/25 text-xs sm:text-sm font-bold tracking-wide shadow-2xs">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" aria-hidden="true" />
                <span>Nepal’s First Wholesale Mobile Screen Refurb Lab</span>
              </div>

              <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black text-[var(--ink)] tracking-tight leading-tight text-balance">
                Nepal’s First <span className="text-[var(--brand)]">Mobile Screen Refurb Lab</span>
              </h1>
              <div className="h-1 w-16 rounded-full bg-[var(--brand-fill)] mx-auto" aria-hidden="true" />

              <p className="text-[var(--ink-2)] text-sm sm:text-base md:text-lg 2xl:text-xl max-w-3xl mx-auto font-medium leading-relaxed">
                Dedicated Screen Refurb &bull; Advanced Board-Level Repair &bull; Professional Smartphone Technical Services
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 2. Structured Company Description & Capabilities */}
      <section className="relative w-full py-12 sm:py-16 md:py-20 bg-gradient-to-b from-[var(--bg)] via-[var(--bg)] to-[var(--raised)]">
        <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">

            {/* Main Structured Company Presentation */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.5 }}
              className="lg:col-span-8 min-w-0 bg-[var(--surface)] rounded-[24px] sm:rounded-[32px] border border-[var(--line)] shadow-[var(--shadow)] overflow-hidden"
            >
              <div className="h-1.5 w-full bg-[var(--brand-fill)]" aria-hidden="true" />
              <div className="p-5 sm:p-8 md:p-10 space-y-8">
                {/* Header Identity Card */}
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5 pb-6 border-b border-[var(--line)]">
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white p-1.5 shadow-sm border border-[var(--line)] shrink-0 flex items-center justify-center overflow-hidden">
                    <picture className="w-full h-full block">
                      <source srcSet="/images/mts-lab-logo.webp" type="image/webp" />
                      <img
                        src={mtsLogo}
                        alt="MTS Lab Logo"
                        width={80}
                        height={80}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-contain rounded-xl"
                      />
                    </picture>
                  </div>
                  <div className="text-center sm:text-left space-y-1.5 min-w-0">
                    <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] text-[11px] font-black uppercase tracking-wider border border-[var(--brand)]/25">
                      <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Kathmandu, Nepal</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black text-[var(--ink)] tracking-tight">
                      MTS Lab
                    </h2>
                    <p className="text-xs sm:text-sm font-bold text-[var(--brand)]">
                      Nepal’s First Wholesale Mobile Screen Refurb Lab
                    </p>
                  </div>
                </div>

                {/* Section 1: Who We Are */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5 text-[var(--ink)]">
                    <div className="w-8 h-8 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0 border border-[var(--brand)]/25">
                      <Bookmark className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight">Who We Are</h3>
                  </div>
                  <div className="space-y-3 text-[var(--ink-2)] text-sm sm:text-base 2xl:text-[17px] font-normal leading-relaxed pl-0 sm:pl-10">
                    <p>
                      MTS Lab is a reliable Kathmandu-based mobile phone repair service dedicated to providing professional and dependable solutions for smartphones and other mobile devices.
                    </p>
                    <p>
                      MTS Lab is proud to be positioned as Nepal’s First Wholesale Mobile Screen Refurb Lab and a dedicated screen refurb laboratory, providing professional screen refurb solutions for the mobile repair industry.
                    </p>
                  </div>
                </div>

                {/* Section 2: Screen Refurb */}
                <div className="space-y-3 pt-4 border-t border-[var(--line)]">
                  <div className="flex items-center gap-2.5 text-[var(--ink)]">
                    <div className="w-8 h-8 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0 border border-[var(--brand)]/25">
                      <Layers className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight">Screen Refurb</h3>
                  </div>
                  <div className="space-y-3 text-[var(--ink-2)] text-sm sm:text-base 2xl:text-[17px] font-normal leading-relaxed pl-0 sm:pl-10">
                    <p>
                      We operate a specialized screen refurb laboratory offering wholesale mobile display and screen refurb services for repair businesses, retail shops, and individual device owners.
                    </p>
                    <p>
                      Supported by specialized refurb equipment, controlled working environments, and modern lamination techniques, our lab restores cracked or damaged outer glass while preserving the original factory display panel and touch sensitivity.
                    </p>
                  </div>
                </div>

                {/* Section 3: Professional Repair Services */}
                <div className="space-y-3 pt-4 border-t border-[var(--line)]">
                  <div className="flex items-center gap-2.5 text-[var(--ink)]">
                    <div className="w-8 h-8 rounded-xl bg-[var(--info-soft)] text-[var(--info)] flex items-center justify-center shrink-0 border border-[var(--info)]/25">
                      <Wrench className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight">Professional Repair Services</h3>
                  </div>
                  <div className="space-y-3 text-[var(--ink-2)] text-sm sm:text-base 2xl:text-[17px] font-normal leading-relaxed pl-0 sm:pl-10">
                    <p>
                      We provide a wide range of mobile repair, screen refurb, and technical services, supported by experienced technicians, specialized equipment, and modern repair techniques. Our team handles various types of hardware and software problems across different mobile brands and models.
                    </p>
                    <p>
                      From battery replacements, camera modules, and charging port repairs to complex diagnostic investigations, our solutions are designed to be practical, reliable, and durable.
                    </p>
                  </div>
                </div>

                {/* Section 4: Our Expertise */}
                <div className="space-y-3 pt-4 border-t border-[var(--line)]">
                  <div className="flex items-center gap-2.5 text-[var(--ink)]">
                    <div className="w-8 h-8 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center shrink-0 border border-[var(--ok)]/25">
                      <Cpu className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight">Our Expertise</h3>
                  </div>
                  <div className="space-y-3 text-[var(--ink-2)] text-sm sm:text-base 2xl:text-[17px] font-normal leading-relaxed pl-0 sm:pl-10">
                    <p>
                      Our technical expertise covers advanced board-level and hardware repair, precision micro-soldering, power IC troubleshooting, and component-level circuit diagnostics.
                    </p>
                    <p>
                      As a specialized mobile technology and screen refurb lab, MTS Lab focuses on maintaining high standards of workmanship and continuously improving our repair and refurb techniques.
                    </p>
                  </div>
                </div>

                {/* Section 5: Our Commitment & Customer Motto */}
                <div className="space-y-4 pt-4 border-t border-[var(--line)]">
                  <div className="flex items-center gap-2.5 text-[var(--ink)]">
                    <div className="w-8 h-8 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0 border border-[var(--warn)]/25">
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold tracking-tight">Our Commitment</h3>
                  </div>
                  <div className="space-y-3 text-[var(--ink-2)] text-sm sm:text-base 2xl:text-[17px] font-normal leading-relaxed pl-0 sm:pl-10">
                    <p>
                      MTS Lab is committed to providing customers and industry partners with quality service, transparent communication, and professional technical support. From common mobile issues to advanced hardware, screen refurb, and board-level repairs, our goal is to provide practical, reliable, and professional repair solutions.
                    </p>
                    <p>
                      Bring your mobile device to MTS Lab with confidence. Our experienced technicians are dedicated to diagnosing problems carefully and providing the best possible repair and refurb service.
                    </p>
                  </div>

                  {/* Motto Callout Card */}
                  <div className="mt-4 p-4 sm:p-5 rounded-2xl bg-[var(--brand-soft)] border border-[var(--brand)]/25 flex items-start gap-3.5">
                    <Quote className="h-6 w-6 text-[var(--brand)] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1 min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand)] block">Our Motto</span>
                      <p className="text-xs sm:text-sm md:text-base font-bold text-[var(--ink)] leading-snug">
                        “To provide you with reliable, professional, and customer-focused service.”
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Side Capabilities & Trust Pillars */}
            <div className="lg:col-span-4 space-y-6 min-w-0">

              {/* Wholesale Screen Refurb Pillar */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, x: 16 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: 0.08 }}
                className="bg-[var(--surface)] p-5 sm:p-7 rounded-3xl border border-[var(--line)] shadow-[var(--shadow)] space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center border border-[var(--brand)]/25">
                  <Layers className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-[var(--ink)]">
                    Wholesale Screen Refurb
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed font-normal">
                    Dedicated screen refurb laboratory supporting mobile technicians, retail shops, and partners across Nepal with precision glass and display renewal.
                  </p>
                </div>
              </motion.div>

              {/* Advanced Board-Level Diagnostics Pillar */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, x: 16 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: 0.16 }}
                className="bg-[var(--surface)] p-5 sm:p-7 rounded-3xl border border-[var(--line)] shadow-[var(--shadow)] space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center border border-[var(--ok)]/25">
                  <Cpu className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-[var(--ink)]">
                    Advanced Board-Level Repair
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed font-normal">
                    Expert micro-soldering, motherboard diagnostics, and component-level circuit troubleshooting for complex smartphone hardware issues.
                  </p>
                </div>
              </motion.div>

              {/* Quality & Transparent Support Pillar */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, x: 16 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: 0.24 }}
                className="bg-[var(--surface)] p-5 sm:p-7 rounded-3xl border border-[var(--line)] shadow-[var(--shadow)] space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center border border-[var(--warn)]/25">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-[var(--ink)]">
                    Transparent & Reliable Service
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed font-normal">
                    Honest problem diagnosis, clear customer communication, and disciplined repair standards for smartphone owners and industry partners.
                  </p>
                </div>
              </motion.div>

            </div>

          </div>
        </div>
      </section>

      {/* 3. Leadership Messages Section */}
      <section
        className="w-full py-14 sm:py-16 md:py-20 bg-gradient-to-b from-[var(--raised)] via-[var(--bg)] to-[var(--info-soft)]/30 border-t border-[var(--line)]"
        id="leadership-messages"
      >
        <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] w-full">
          <div className="text-center space-y-3 mb-10 sm:mb-14">
            <Badge className="bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[var(--brand-soft)] border border-[var(--brand)]/25 px-3.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest shadow-2xs">
              Executive Vision & Direction
            </Badge>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-[var(--ink)] tracking-tight text-balance">
              Leadership Messages
            </h2>
            <div className="h-1 w-12 rounded-full bg-[var(--brand-fill)] mx-auto" aria-hidden="true" />
            <p className="text-xs sm:text-sm md:text-base 2xl:text-lg text-[var(--ink-2)] font-medium max-w-2xl mx-auto leading-relaxed">
              Our commitment to quality, technical excellence, and customer-focused service.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 lg:grid-rows-[auto_auto_auto_1fr_auto] gap-x-6 gap-y-6 lg:gap-x-7 lg:gap-y-0 max-w-7xl mx-auto items-stretch">
            {leadershipMessages.map((leader, i) => {
              const targetKey = getTargetKey(leader.shortRole);
              return (
                <motion.article
                  key={leader.name}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: i * 0.1 }}
                  className="group bg-[var(--surface)] rounded-[24px] sm:rounded-[28px] border border-[var(--line)] shadow-[var(--shadow)] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1 hover:border-[var(--info)]/50 motion-reduce:transition-none motion-reduce:transform-none motion-reduce:hover:translate-y-0 overflow-hidden flex flex-col lg:row-span-5 lg:grid lg:grid-rows-subgrid h-full min-w-0"
                >
                  {/* Thin Colored Accent at the Top */}
                  <div className="h-1.5 w-full bg-[var(--info)] shrink-0" aria-hidden="true" />

                  {/* Consistent 4:5 Portrait Crop */}
                  <div className="px-5 pt-5 sm:px-6 sm:pt-6 min-w-0">
                    <div className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden bg-[var(--raised)] border border-[var(--line)]">
                      {imgErrors[targetKey] ? (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-[var(--raised)] text-[var(--ink)] p-5 text-center">
                          <div className="w-14 h-14 rounded-2xl bg-[var(--info-soft)] flex items-center justify-center text-lg font-black text-[var(--info)] border border-[var(--info)]/25 mb-2">
                            {leader.name.split(' ').map(n => n[0]).join('')}
                          </div>
                          <p className="font-extrabold text-xs sm:text-sm text-[var(--ink)]">{leader.name}</p>
                          <p className="text-[11px] text-[var(--info)] font-semibold mb-3">{leader.position}</p>
                          {canEditPhotos && (
                            <button
                              type="button"
                              id={`upload-photo-${targetKey}`}
                              onClick={() => {
                                setActiveTarget(targetKey);
                                fileInputRef.current?.click();
                              }}
                              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--raised)]"
                            >
                              <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>{getUploadLabel(leader.shortRole)}</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <picture className="w-full h-full block">
                          {!photoOverrides[targetKey] && getLocalWebpSource(leader.image) && (
                            <source srcSet={getLocalWebpSource(leader.image)} type="image/webp" />
                          )}
                          <img
                            src={optimizeImageUrl(photoOverrides[targetKey] || leader.image, { width: 800 })}
                            alt={leader.alt}
                            width={800}
                            height={1000}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() => {
                              if (photoOverrides[targetKey]) {
                                setPhotoOverrides((prev) => {
                                  const next = { ...prev };
                                  delete next[targetKey];
                                  return next;
                                });
                                return;
                              }
                              setImgErrors((prev) => ({ ...prev, [targetKey]: true }));
                            }}
                            className={`w-full h-full object-cover ${leader.objectPosition} group-hover:scale-[1.03] transition-transform duration-500 ease-out motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
                          />
                        </picture>
                      )}

                      {/* Quick Change Photo Button - Strictly reserved for logged-in SUPER_ADMIN or ADMIN */}
                      {canEditPhotos && (
                        <Tooltip content={getChangeLabel(leader.shortRole)}>
                          <button
                            type="button"
                            id={`change-photo-${targetKey}`}
                            onClick={() => {
                              setActiveTarget(targetKey);
                              fileInputRef.current?.click();
                            }}
                            disabled={!!isUploading}
                            className="absolute bottom-3 right-3 min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--surface)]/95 hover:bg-[var(--raised)] text-[var(--ink)] hover:text-[var(--info)] shadow-md border border-[var(--line-strong)] transition-colors z-20 flex items-center gap-1.5 text-xs font-bold tracking-tight backdrop-blur-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2"
                          >
                            {isUploading === targetKey ? (
                              <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none text-[var(--info)]" aria-hidden="true" />
                            ) : (
                              <>
                                <Camera className="w-4 h-4 text-[var(--info)] shrink-0" aria-hidden="true" />
                                <span>{getChangeLabel(leader.shortRole)}</span>
                              </>
                            )}
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </div>

                  {/* Aligned Leader Identity Header */}
                  <div className="mx-5 sm:mx-6 pt-5 pb-3 border-b border-[var(--line)] space-y-2 flex flex-col justify-start min-w-0">
                    <div className="flex">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--info-soft)] text-[var(--info)] border border-[var(--info)]/30 text-[11px] font-extrabold tracking-wide uppercase">
                        {leader.shortRole}
                      </span>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-black text-[var(--ink)] tracking-tight leading-snug group-hover:text-[var(--info)] transition-colors motion-reduce:transition-none">
                      {leader.name}
                    </h3>
                    <p className="text-xs font-bold text-[var(--info)] tracking-wide uppercase leading-snug">
                      {leader.position}
                    </p>
                  </div>

                  {/* Full Leadership Message */}
                  <div className="px-5 pt-4 pb-5 sm:px-6 sm:pb-6 flex-1 min-w-0 text-left">
                    <Quote className="w-5 h-5 text-[var(--info)] mb-2.5 block" aria-hidden="true" />
                    <div className="space-y-2.5 text-xs sm:text-sm 2xl:text-[15px] text-[var(--ink-2)] font-medium leading-relaxed text-left">
                      {leader.paragraphs.map((p, idx) => (
                        <p key={idx} className={idx === 0 ? 'font-semibold text-[var(--ink)]' : ''}>
                          {p}
                        </p>
                      ))}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="mt-auto px-5 sm:px-6 py-3.5 bg-[var(--raised)] border-t border-[var(--line)] flex items-center justify-between text-[11px] text-[var(--ink-2)] font-bold">
                    <span>MTS Lab</span>
                    <span className="text-[var(--info)] font-black">Kathmandu</span>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Contact, Support & Location Map Section */}
      <section className="w-full pt-14 sm:pt-16 md:pt-20 pb-24 sm:pb-28 bg-gradient-to-b from-[var(--bg)] via-[var(--surface)]/40 to-[var(--warn-soft)]/25 border-t border-[var(--line)]">
        <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">

            {/* Informational Column (Contact Cards Accent: --ok) */}
            <div className="lg:col-span-5 space-y-6 sm:space-y-7 min-w-0">
              <div className="space-y-2.5">
                <Badge className="bg-[var(--brand-soft)] hover:bg-[var(--brand-soft)] text-[var(--brand)] border border-[var(--brand)]/25 px-3.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">
                  Support Desk
                </Badge>
                <h2 className="text-2xl sm:text-3xl font-black text-[var(--ink)] tracking-tight">Contact & Support</h2>
                <div className="h-1 w-12 rounded-full bg-[var(--brand-fill)]" aria-hidden="true" />
                <p className="text-[var(--ink-2)] font-medium leading-relaxed text-xs sm:text-sm md:text-base">
                  Have hardware repair queries, wholesale screen refurb inquiries, or need technical assistance? Connect with our service desk directly.
                </p>
              </div>

              {/* Structured Contact Cards */}
              <div className="space-y-4 sm:space-y-5">

                {/* Business Email */}
                <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl shadow-[var(--shadow)] overflow-hidden min-w-0">
                  <div className="h-1 w-full bg-[var(--ok)]" aria-hidden="true" />
                  <div className="p-4 sm:p-5 flex gap-3.5 sm:gap-4 items-start">
                    <div className="p-2.5 sm:p-3 bg-[var(--ok-soft)] text-[var(--ok)] rounded-xl shrink-0 border border-[var(--ok)]/25">
                      <Mail className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 min-w-0 flex-1">
                      <h3 className="text-[10px] sm:text-xs text-[var(--ink-2)] font-black uppercase tracking-wider">
                        Business Inquiry Email
                      </h3>
                      <a
                        href="mailto:support@mobiletechnologystation.com.np"
                        className="min-h-[44px] inline-flex items-center text-xs sm:text-sm md:text-base font-bold text-[var(--ink)] hover:text-[var(--ok)] transition-colors break-all underline decoration-[var(--line-strong)] underline-offset-4 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)]"
                      >
                        support@mobiletechnologystation.com.np
                      </a>
                    </div>
                  </div>
                </div>

                {/* Phone Contacts */}
                <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl shadow-[var(--shadow)] overflow-hidden min-w-0">
                  <div className="h-1 w-full bg-[var(--ok)]" aria-hidden="true" />
                  <div className="p-4 sm:p-5 flex gap-3.5 sm:gap-4 items-start">
                    <div className="p-2.5 sm:p-3 bg-[var(--ok-soft)] text-[var(--ok)] rounded-xl shrink-0 border border-[var(--ok)]/25">
                      <PhoneCall className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-2 min-w-0 w-full">
                      <h3 className="text-[10px] sm:text-xs text-[var(--ink-2)] font-black uppercase tracking-wider">
                        Support Numbers
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <a
                          href="tel:9869276668"
                          className="min-h-[44px] border border-[var(--line-strong)] bg-[var(--raised)] hover:border-[var(--ok)] hover:bg-[var(--ok-soft)] px-3 py-2.5 rounded-xl flex items-center justify-center text-center text-xs sm:text-sm font-bold text-[var(--ink)] hover:text-[var(--ok)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)]"
                        >
                          9869276668 (Mob)
                        </a>
                        <a
                          href="tel:015364307"
                          className="min-h-[44px] border border-[var(--line-strong)] bg-[var(--raised)] hover:border-[var(--ok)] hover:bg-[var(--ok-soft)] px-3 py-2.5 rounded-xl flex items-center justify-center text-center text-xs sm:text-sm font-bold text-[var(--ink)] hover:text-[var(--ok)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)]"
                        >
                          015364307 (Land)
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>

            {/* Map and Office Address Box (Map Box Accent: --warn) */}
            <div className="lg:col-span-7 min-w-0">
              <div className="bg-[var(--surface)] rounded-[24px] sm:rounded-[32px] shadow-[var(--shadow)] border border-[var(--line)] overflow-hidden min-w-0">
                <div className="h-1.5 w-full bg-[var(--warn)]" aria-hidden="true" />

                {/* Kathmandu Central Laboratory Location box */}
                <div className="p-4 sm:p-6 md:p-7 space-y-5 min-w-0">
                  <div className="flex flex-col items-center text-center space-y-3.5 min-w-0">
                    <div className="h-12 w-12 sm:h-14 sm:w-14 bg-[var(--warn-soft)] text-[var(--warn)] rounded-full flex items-center justify-center border border-[var(--warn)]/30 shrink-0">
                      <MapPin className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
                    </div>

                    <div className="space-y-1.5 max-w-lg mx-auto min-w-0">
                      <h3 className="text-lg sm:text-xl font-bold text-[var(--ink)]">
                        Kathmandu Central Laboratory
                      </h3>
                      <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                        New Road, Pako (Opposite side of People's Plaza back gate), Kathmandu, Nepal
                      </p>
                    </div>

                    <div className="w-full max-w-full flex justify-center min-w-0 [&_.inline-flex]:flex-wrap [&_.inline-flex]:justify-center [&_a]:inline-flex [&_a]:items-center [&_a]:min-h-[44px] [&_a]:px-1.5">
                      <OperatingHours variant="badge" />
                    </div>
                  </div>

                  {/* Responsive OpenStreetMap Embed */}
                  <div className="w-full rounded-2xl overflow-hidden border border-[var(--line)] bg-[var(--raised)] min-w-0">
                    <div className="w-full h-60 sm:h-72 md:h-80 relative">
                      <iframe
                        title="Kathmandu Central Laboratory Location Map - New Road, Pako, Kathmandu, Nepal"
                        src={OSM_EMBED_URL}
                        className="w-full h-full border-0"
                        loading="lazy"
                        referrerPolicy="no-referrer-when-downgrade"
                      />
                    </div>
                  </div>

                  {/* Map Action Buttons */}
                  <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-3 pt-1">
                    <a
                      href={OSM_EXTERNAL_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--warn)]/40 bg-[var(--warn-soft)] hover:opacity-90 text-[var(--warn)] text-xs sm:text-sm font-bold transition-opacity inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--warn)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                    >
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Open in OpenStreetMap</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>

                    <a
                      href={GOOGLE_DIRECTIONS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] text-xs sm:text-sm font-bold transition-colors shadow-xs inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                    >
                      <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Get Directions</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* Hidden file input for leadership photo upload (Authorized SUPER_ADMIN or ADMIN only) */}
      {canEditPhotos && (
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handlePhotoUpload}
        />
      )}

      <Footer className="pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]" />
    </div>
  );
}
