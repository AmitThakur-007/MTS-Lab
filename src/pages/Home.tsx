import { useState } from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import OperatingHours from '@/components/OperatingHours';
import HeroSlider from '@/components/HeroSlider';
import { FestivalDecorations } from '@/components/theme/FestivalDecorations';
import {
  Search,
  Smartphone,
  BatteryMedium,
  Zap,
  ArrowRight,
  ShieldCheck,
  Clock,
  Wrench,
  Camera,
  Volume2,
  Cpu,
  Layers,
  Droplets,
  SquareTerminal,
  PhoneCall,
  MessageCircle,
  MapPin,
  Mail,
  ChevronRight,
  History
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useNavigate, Link } from 'react-router-dom';

function FrontGlassIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="5" width="12" height="17" rx="2" />
      <path d="M8 5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-2" />
      <path d="M12.5 6.5l3-2" />
    </svg>
  );
}

function VerticalLaserScanIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="2" width="14" height="20" rx="2.5" />
      <line x1="12" y1="4.5" x2="12" y2="19.5" />
      <path d="M8.5 12h7" />
      <path d="M10 7.5h4" />
      <path d="M10 16.5h4" />
    </svg>
  );
}

function FlexCableIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="3" width="8" height="4" rx="1" />
      <path d="M9.5 7v2.5a1 1 0 0 0 1 1h6a1 1 0 0 1 1 1V17" />
      <path d="M6.5 7v5.5a1 1 0 0 0 1 1h6a1 1 0 0 1 1 1V17" />
      <rect x="12" y="17" width="8" height="4" rx="1" />
    </svg>
  );
}

function ScreenGlitchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="2" width="14" height="20" rx="2.5" />
      <path d="M12 7.5v4.5" />
      <path d="M12 15.5h.01" />
      <path d="M8 10h1.5" />
      <path d="M14.5 13.5H16" />
    </svg>
  );
}

function BackGlassIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="2" width="14" height="20" rx="2.5" />
      <rect x="7.5" y="4.5" width="5" height="5" rx="1.2" />
      <path d="M9.5 17.5l5.5-5.5" />
      <path d="M12.5 18.5l3-3" />
    </svg>
  );
}

// Popular Repair Categories with domain-specific icons, concise mobile labels, and desktop summaries
const POPULAR_REPAIR_CATEGORIES = [
  {
    name: 'Display',
    mobileLabel: 'Display',
    searchParam: 'Display',
    desc: 'Professional smartphone display repair and replacement.',
    icon: Smartphone,
    accentColor: 'text-sky-600 bg-sky-50 border-sky-200/80 dark:text-sky-400 dark:bg-sky-950/60 dark:border-sky-800/70'
  },
  {
    name: 'Front Glass',
    mobileLabel: 'Front Glass',
    searchParam: 'Front Glass',
    desc: 'Front glass repair while preserving the original display.',
    icon: FrontGlassIcon,
    accentColor: 'text-teal-600 bg-teal-50 border-teal-200/80 dark:text-teal-400 dark:bg-teal-950/60 dark:border-teal-800/70'
  },
  {
    name: 'Lining',
    mobileLabel: 'Lining',
    searchParam: 'Lining',
    desc: 'Laser micro-repair for vertical green and pink screen lines.',
    icon: VerticalLaserScanIcon,
    accentColor: 'text-orange-600 bg-orange-50 border-orange-200/80 dark:text-orange-400 dark:bg-orange-950/60 dark:border-orange-800/70'
  },
  {
    name: 'Flex Change',
    mobileLabel: 'Flex Change',
    searchParam: 'Flex Change',
    desc: 'FPC ribbon cable replacement for display, touch, and power.',
    icon: FlexCableIcon,
    accentColor: 'text-amber-600 bg-amber-50 border-amber-200/80 dark:text-amber-400 dark:bg-amber-950/60 dark:border-amber-800/70'
  },
  {
    name: 'Green / White Screen',
    mobileLabel: 'Green/White',
    searchParam: 'Green / White Screen',
    desc: 'Display signal recovery for green, white, or blank screens.',
    icon: ScreenGlitchIcon,
    accentColor: 'text-emerald-600 bg-emerald-50 border-emerald-200/80 dark:text-emerald-400 dark:bg-emerald-950/60 dark:border-emerald-800/70'
  },
  {
    name: 'Battery',
    mobileLabel: 'Battery',
    searchParam: 'Battery',
    desc: 'High-capacity battery replacement with health calibration.',
    icon: BatteryMedium,
    accentColor: 'text-lime-700 bg-lime-50 border-lime-200/80 dark:text-lime-400 dark:bg-lime-950/60 dark:border-lime-800/70'
  },
  {
    name: 'Charging',
    mobileLabel: 'Charging',
    searchParam: 'Charging',
    desc: 'USB-C and Lightning port repair for fast, safe charging.',
    icon: Zap,
    accentColor: 'text-indigo-600 bg-indigo-50 border-indigo-200/80 dark:text-indigo-400 dark:bg-indigo-950/60 dark:border-indigo-800/70'
  },
  {
    name: 'Camera',
    mobileLabel: 'Camera',
    searchParam: 'Camera',
    desc: 'Camera lens glass, OIS stabilizer, and sensor restoration.',
    icon: Camera,
    accentColor: 'text-purple-600 bg-purple-50 border-purple-200/80 dark:text-purple-400 dark:bg-purple-950/60 dark:border-purple-800/70'
  },
  {
    name: 'Back Glass',
    mobileLabel: 'Back Glass',
    searchParam: 'Back Glass',
    desc: 'Precision rear housing and back glass panel replacement.',
    icon: BackGlassIcon,
    accentColor: 'text-slate-700 bg-slate-100 border-slate-200/90 dark:text-slate-300 dark:bg-slate-800/80 dark:border-slate-700/80'
  },
  {
    name: 'Speaker',
    mobileLabel: 'Speaker',
    searchParam: 'Speaker',
    desc: 'Earpiece and loudspeaker repair for clear acoustic sound.',
    icon: Volume2,
    accentColor: 'text-rose-600 bg-rose-50 border-rose-200/80 dark:text-rose-400 dark:bg-rose-950/60 dark:border-rose-800/70'
  },
  {
    name: 'Motherboard / IC',
    mobileLabel: 'Motherboard',
    searchParam: 'Motherboard / IC',
    desc: 'Chip-level BGA micro-soldering and power IC repair.',
    icon: Cpu,
    accentColor: 'text-violet-600 bg-violet-50 border-violet-200/80 dark:text-violet-400 dark:bg-violet-950/60 dark:border-violet-800/70'
  },
  {
    name: 'Water Damage',
    mobileLabel: 'Water Damage',
    searchParam: 'Water Damage',
    desc: 'Ultrasonic liquid cleaning and circuit board revival.',
    icon: Droplets,
    accentColor: 'text-blue-600 bg-blue-50 border-blue-200/80 dark:text-blue-400 dark:bg-blue-950/60 dark:border-blue-800/70'
  },
  {
    name: 'Software',
    mobileLabel: 'Software',
    searchParam: 'Software',
    desc: 'Firmware flashing, bootloop fix, and system recovery.',
    icon: SquareTerminal,
    accentColor: 'text-cyan-600 bg-cyan-50 border-cyan-200/80 dark:text-cyan-400 dark:bg-cyan-950/60 dark:border-cyan-800/70'
  }
];

const VALUE_PILLARS = [
  {
    title: 'Master IC Micro-Soldering',
    desc: 'Our specialized technicians fix motherboards and power chips that other repair shops claim are dead.',
    icon: Cpu,
    color: 'text-indigo-600 bg-indigo-50'
  },
  {
    title: 'Original OEM Components',
    desc: 'We strictly utilize 100% genuine and certified Grade-A parts for longevity and uncompromised performance.',
    icon: ShieldCheck,
    color: 'text-emerald-600 bg-emerald-50'
  },
  {
    title: 'Factory OCA Glass Lamination',
    desc: 'Replace only the broken outer glass while preserving your original vibrant AMOLED screen and factory touch.',
    icon: Layers,
    color: 'text-blue-600 bg-blue-50'
  },
  {
    title: '60-Minute Express Turnaround',
    desc: 'Most common repairs like screens, batteries, and charging ports are completed swiftly while you wait.',
    icon: Clock,
    color: 'text-amber-600 bg-amber-50'
  },
  {
    title: '24-Point Quality Inspection',
    desc: 'Every repair undergoes rigorous multi-point functional diagnostics with dedicated after-service support.',
    icon: Wrench,
    color: 'text-teal-600 bg-teal-50'
  },
  {
    title: 'Live Real-Time Repair Tracking',
    desc: 'Check live technician notes, repair progress stages, and estimated completion online anytime.',
    icon: Smartphone,
    color: 'text-purple-600 bg-purple-50'
  }
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Find Your Repair Price',
    desc: 'Search our transparent price catalogue by device model (Apple, Samsung, Xiaomi, OnePlus, Pixel).'
  },
  {
    step: '02',
    title: 'Drop Off or Courier',
    desc: 'Visit our central New Road lab in Kathmandu or send your smartphone via courier from anywhere in Nepal.'
  },
  {
    step: '03',
    title: 'Precision Diagnosis & Repair',
    desc: 'Certified engineers inspect under microscopic magnification and perform factory-standard repairs.'
  },
  {
    step: '04',
    title: 'Test & Verified Handover',
    desc: 'Complete 24-point quality inspection and live functional verification before handover.'
  }
];

export default function Home() {
  const [quickSearch, setQuickSearch] = useState('');
  const navigate = useNavigate();

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickSearch.trim()) {
      navigate(`/services?q=${encodeURIComponent(quickSearch.trim())}&focus=search`);
    } else {
      navigate('/services?focus=search');
    }
  };

  const handleCategoryClick = (categoryName: string) => {
    navigate(`/services?q=${encodeURIComponent(categoryName)}&focus=search`);
  };

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-slate-950 text-slate-900 dark:text-slate-100 selection:bg-slate-900 selection:text-white overflow-x-hidden">
      <Navbar />

      {/* ========================================================= */}
      {/* 1. HERO SECTION & DYNAMIC SMARTPHONE REPAIR SLIDESHOW     */}
      {/* ========================================================= */}
      <section className="relative w-full p-0 m-0 border-none overflow-hidden">
        <HeroSlider />
      </section>

      <main className="px-4 sm:px-8 lg:px-12 pb-24">
        <div className="max-w-7xl mx-auto space-y-20 sm:space-y-28 pt-8 sm:pt-12">
          <FestivalDecorations />

          {/* Quick Actions Bar below Hero: Price Finder & Track Repair */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">

              {/* Quick Price Finder Bar */}
              <div className="lg:col-span-8 p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-lg shadow-slate-900/5 dark:shadow-black/20 flex flex-col justify-center">
                <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    <div className="w-10 h-10 rounded-xl bg-slate-950 dark:bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <Search className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-tight">
                        Repair Price Finder
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                        Search rates for iPhone, Samsung, OnePlus & Xiaomi.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto flex-1 max-w-md">
                    <div className="relative flex-1">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                      <Input
                        id="home-quick-repair-search-input"
                        placeholder="Device or repair (e.g. S23 Display)..."
                        value={quickSearch}
                        onChange={(e) => setQuickSearch(e.target.value)}
                        className="h-11 sm:h-12 pl-10 pr-4 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-base md:text-sm font-medium transition-all"
                      />
                    </div>
                    <Button
                      type="submit"
                      id="home-quick-search-button"
                      className="h-11 sm:h-12 px-5 sm:px-6 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-bold text-sm shrink-0 cursor-pointer shadow-sm"
                    >
                      Find Price
                    </Button>
                  </div>
                </form>
              </div>

              {/* Dedicated Track Repair Card */}
              <div className="lg:col-span-4 p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-slate-950 text-white border border-slate-800 shadow-lg flex items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white/10 text-amber-400 flex items-center justify-center shrink-0">
                    <History className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm sm:text-base text-white leading-tight truncate">
                      Track Repair Status
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      Live lab diagnostics & pickup
                    </p>
                  </div>
                </div>

                <Link
                  to="/track"
                  id="home-track-repair-btn"
                  className="inline-flex items-center justify-center gap-1.5 h-11 sm:h-12 px-4 sm:px-5 rounded-xl border border-transparent bg-white hover:bg-slate-100 active:bg-slate-200 active:scale-[0.98] text-slate-950 dark:bg-blue-600 dark:hover:bg-blue-700 dark:active:bg-blue-800 dark:text-white font-bold text-xs sm:text-sm whitespace-nowrap shrink-0 shadow-sm transition-all outline-none select-none cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-400 dark:focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:pointer-events-none disabled:opacity-60 aria-disabled:pointer-events-none aria-disabled:opacity-60"
                  aria-label="Track your repair status"
                >
                  <Search className="w-3.5 h-3.5 text-blue-600 dark:text-white shrink-0" aria-hidden="true" />
                  <span>Track</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 dark:text-white shrink-0" aria-hidden="true" />
                </Link>
              </div>

            </div>

          {/* ========================================================= */}
          {/* 2. POPULAR REPAIR SERVICES (RESPONSIVE 4/5-COLUMN GRID)   */}
          {/* ========================================================= */}
          <section id="services" className="w-full space-y-6 sm:space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold uppercase tracking-widest border border-slate-800 dark:border-slate-700">
                  <Wrench className="h-3.5 w-3.5 text-amber-400" />
                  MTS Lab Specialities
                </div>
                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-slate-950 dark:text-white tracking-tight">
                  Popular Repair Services
                </h2>
                <p className="text-slate-600 dark:text-slate-400 max-w-2xl text-base sm:text-lg font-medium">
                  Select a category to view active repair price records and schedule service for your smartphone.
                </p>
              </div>

              <Button
                onClick={() => navigate('/services?focus=search')}
                variant="outline"
                className="h-11 px-5 rounded-xl border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-sm text-slate-900 dark:text-slate-200 gap-2 shrink-0 self-start md:self-auto"
              >
                View Full Price Catalogue <ArrowRight className="h-4 w-4" />
              </Button>
            </div>

            {/* Mobile: 4-col compact square cards (icon + short label) | Desktop: 4/5-col cards (icon + title + description) */}
            <div className="grid grid-cols-4 gap-2 sm:gap-3 md:gap-4 xl:grid-cols-5 w-full">
              {POPULAR_REPAIR_CATEGORIES.map((category) => {
                const IconComponent = category.icon;
                return (
                  <button
                    key={category.name}
                    type="button"
                    onClick={() => handleCategoryClick(category.searchParam)}
                    aria-label={`Check ${category.name} repair prices`}
                    className="group relative w-full min-w-0 aspect-square md:aspect-auto md:h-full rounded-2xl p-1 min-[375px]:p-1.5 sm:p-2.5 md:p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-md dark:shadow-black/25 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-800/80 md:hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 flex flex-col items-center md:items-start justify-center md:justify-start text-center md:text-left gap-1 min-[375px]:gap-1.5 sm:gap-2 md:gap-3.5 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#fafafa] dark:focus-visible:ring-offset-slate-950"
                  >
                    <div
                      className={`w-7 h-7 min-[375px]:w-8 min-[375px]:h-8 sm:w-11 sm:h-11 md:w-12 md:h-12 rounded-xl md:rounded-2xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${category.accentColor}`}
                    >
                      <IconComponent className="w-4 h-4 min-[375px]:w-4.5 min-[375px]:h-4.5 sm:w-5 sm:h-5 md:w-6 md:h-6 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="w-full min-w-0 md:space-y-1">
                      <span className="md:hidden block w-full font-semibold text-[9px] min-[360px]:text-[10.5px] min-[375px]:text-[11px] min-[430px]:text-xs leading-[1.15] tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 text-center line-clamp-2 break-words transition-colors">
                        {category.mobileLabel}
                      </span>
                      <span className="hidden md:block font-bold text-sm lg:text-[15px] leading-snug tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                        {category.name}
                      </span>
                      <p className="hidden md:block text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2 font-normal">
                        {category.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* ========================================================= */}
          {/* 3. WHY CHOOSE MTS LAB (TRUST & QUALITY PILLARS)           */}
          {/* ========================================================= */}
          <section className="p-8 sm:p-12 lg:p-16 rounded-[32px] sm:rounded-[48px] bg-slate-950 text-white relative overflow-hidden shadow-2xl">
            <div className="max-w-6xl mx-auto space-y-12 sm:space-y-16 relative z-10">
              <div className="text-center space-y-4 max-w-3xl mx-auto">
                <Badge variant="secondary" className="px-3.5 py-1 rounded-full bg-white/10 text-white border border-white/20 text-xs font-bold uppercase tracking-widest">
                  Engineering Precision
                </Badge>
                <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
                  Why Customers Choose MTS Lab
                </h2>
                <p className="text-slate-300 text-base sm:text-lg font-medium leading-relaxed">
                  Nepal's state-of-the-art laboratory equipped with cleanroom laminators, laser separators, and micro-soldering stations.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                {VALUE_PILLARS.map((pillar, idx) => {
                  const Icon = pillar.icon;
                  return (
                    <div
                      key={idx}
                      className="p-6 rounded-2xl sm:rounded-3xl bg-white/5 border border-white/10 backdrop-blur-xs space-y-4 hover:bg-white/10 transition-colors"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center text-white">
                        <Icon className="h-6 w-6 text-amber-400" />
                      </div>
                      <h3 className="text-xl font-bold text-white tracking-tight">
                        {pillar.title}
                      </h3>
                      <p className="text-sm text-slate-300 leading-relaxed">
                        {pillar.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Trust Stat Bar */}
              <div className="pt-8 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-6 text-center">
                <div>
                  <span className="block text-3xl sm:text-4xl font-extrabold text-white">99%</span>
                  <span className="text-xs sm:text-sm text-slate-400 font-medium">Repair Success Rate</span>
                </div>
                <div>
                  <span className="block text-3xl sm:text-4xl font-extrabold text-white">25,000+</span>
                  <span className="text-xs sm:text-sm text-slate-400 font-medium">Devices Restored</span>
                </div>
                <div>
                  <span className="block text-3xl sm:text-4xl font-extrabold text-white">60 Min</span>
                  <span className="text-xs sm:text-sm text-slate-400 font-medium">Express Service Time</span>
                </div>
                <div>
                  <span className="block text-3xl sm:text-4xl font-extrabold text-white">24-Point</span>
                  <span className="text-xs sm:text-sm text-slate-400 font-medium">Lab Quality Check</span>
                </div>
              </div>
            </div>

            {/* Subtle glow backdrops */}
            <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-500/20 blur-[130px] rounded-full -translate-y-1/2 translate-x-1/2 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-96 h-96 bg-emerald-500/15 blur-[130px] rounded-full translate-y-1/2 -translate-x-1/2 pointer-events-none" />
          </section>

          {/* ========================================================= */}
          {/* 4. HOW IT WORKS (4 SIMPLE STEPS)                          */}
          {/* ========================================================= */}
          <section className="space-y-10">
            <div className="text-center space-y-3 max-w-2xl mx-auto">
              <Badge variant="outline" className="px-3 py-1 rounded-full text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 text-[11px] font-bold uppercase tracking-widest bg-slate-50 dark:bg-slate-900">
                Simple & Transparent
              </Badge>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                How MTS Lab Repair Works
              </h2>
              <p className="text-slate-500 dark:text-slate-400 text-sm sm:text-base font-medium">
                Get your smartphone repaired with 100% transparency and zero hidden surprises.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {WORKFLOW_STEPS.map((step, idx) => (
                <div
                  key={idx}
                  className="p-6 rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4 relative flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <span className="inline-block text-3xl sm:text-4xl font-black text-slate-300 dark:text-slate-600">
                      {step.step}
                    </span>
                    <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                      {step.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      {step.desc}
                    </p>
                  </div>

                  <div className="w-8 h-1 bg-slate-900 dark:bg-blue-500 rounded-full mt-4" />
                </div>
              ))}
            </div>
          </section>

          {/* ========================================================= */}
          {/* 5. CONTACT & DIRECT REPAIR INQUIRIES                      */}
          {/* ========================================================= */}
          <section id="contact" className="p-8 sm:p-12 rounded-[32px] sm:rounded-[40px] bg-gradient-to-br from-slate-900 to-slate-950 text-white border border-slate-800 shadow-xl">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
              <div className="space-y-6">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-white text-xs font-bold uppercase tracking-widest">
                  <PhoneCall className="h-3.5 w-3.5 text-emerald-400" />
                  We are here to help
                </div>

                <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
                  Need Help with Your Device? Contact MTS Lab Today.
                </h2>

                <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
                  Call our customer hotline or send us a direct message on Facebook for rapid troubleshooting advice and quote estimates.
                </p>

                <div className="flex flex-wrap gap-4 pt-2">
                  <a
                    href="tel:+9779869276668"
                    className="inline-flex items-center gap-2.5 h-13 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
                  >
                    <PhoneCall className="h-4 w-4" />
                    <span>Call Now: +977 9869276668</span>
                  </a>

                  <a
                    href="https://www.facebook.com/MTSmobilescreenrefurblab"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2.5 h-13 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm sm:text-base shadow-lg shadow-blue-600/20 transition-all cursor-pointer"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Message on Facebook</span>
                  </a>
                </div>
              </div>

              {/* Lab Location & Timings Card */}
              <div className="p-5 sm:p-7 md:p-8 rounded-2xl sm:rounded-3xl bg-white/10 border border-white/15 backdrop-blur-md space-y-5 sm:space-y-6">
                <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-rose-400 shrink-0" />
                  <span>Visit MTS Lab Service Center</span>
                </h3>

                <div className="space-y-3.5 sm:space-y-4 text-xs sm:text-sm text-slate-300">
                  <div className="flex flex-col xs:flex-row xs:items-start gap-1 xs:gap-3">
                    <span className="font-bold text-white xs:w-28 shrink-0 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-rose-400 shrink-0 hidden xs:inline" />
                      <span>Lab Address:</span>
                    </span>
                    <span className="text-slate-200">New Road, Kathmandu, Nepal (Near Central Square)</span>
                  </div>

                  <OperatingHours variant="home" />

                  <div className="flex flex-col xs:flex-row xs:items-start gap-1 xs:gap-3 min-w-0">
                    <span className="font-bold text-white xs:w-28 shrink-0 flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-indigo-400 shrink-0 hidden xs:inline" />
                      <span>Support Email Address:</span>
                    </span>
                    <a
                      href="mailto:support@mobiletechnologystation.com.np"
                      className="text-indigo-300 hover:text-white hover:underline underline-offset-4 transition-colors font-medium break-all sm:break-normal inline-block min-w-0 max-w-full"
                    >
                      support@mobiletechnologystation.com.np
                    </a>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">Track your pending ticket?</span>
                  <Button
                    onClick={() => navigate('/track')}
                    variant="outline"
                    size="sm"
                    className="rounded-xl border-white/20 bg-white/5 hover:bg-white/15 text-white font-bold text-xs shrink-0 cursor-pointer"
                  >
                    Track Repair Status
                  </Button>
                </div>
              </div>
            </div>
          </section>

        </div>
      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
