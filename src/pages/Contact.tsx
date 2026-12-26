import { useState, useCallback, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { 
  MapPin, 
  PhoneCall, 
  Phone,
  Mail, 
  Clock, 
  ExternalLink, 
  Compass, 
  HelpCircle, 
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Send,
  Loader2,
  ArrowRight,
  Navigation,
  MessageCircle,
  History
} from 'lucide-react';
import Footer from '@/components/Footer';
import { OPERATING_HOURS, getMtsLabOpenStatus } from '@/lib/businessHours';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';

export default function Contact() {
  // Form State
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    subject: 'Screen & Glass Refurbishing',
    message: ''
  });

  const [honeypot, setHoneypot] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submittedInquiry, setSubmittedInquiry] = useState<{
    name: string;
    phone: string;
    email?: string;
    subject?: string;
    message: string;
  } | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  // Copy feedback states ('idle' | 'copied' | 'error')
  const [copiedEmail, setCopiedEmail] = useState<'idle' | 'copied' | 'error'>('idle');
  const [copiedPhone, setCopiedPhone] = useState<'idle' | 'copied' | 'error'>('idle');
  const emailTimerRef = useRef<number | null>(null);
  const phoneTimerRef = useRef<number | null>(null);
  const submitInFlightRef = useRef(false);
  const successRef = useRef<HTMLDivElement | null>(null);

  // Generates official WhatsApp wa.me link with encoded inquiry
  const getWhatsAppUrl = useCallback((data: { name: string; phone: string; email?: string; subject?: string; message: string }) => {
    const lines = [
      'Hello MTS Lab,',
      '',
      'I have a new inquiry.',
      '',
      `Name: ${data.name.trim() || 'Customer'}`,
      `Phone: ${data.phone.trim() || 'Not specified'}`,
      `Email: ${data.email?.trim() || 'Not provided'}`,
      `Subject: ${data.subject?.trim() || 'General Inquiry'}`,
      '',
      'Message:',
      data.message.trim() || 'I would like to make an inquiry regarding device repairs.',
      '',
      'Thank you.'
    ];
    const text = lines.join('\n');
    return `https://wa.me/9779869276668?text=${encodeURIComponent(text)}`;
  }, []);

  // Live status in Nepal Time (UTC+5:45), refreshed every 60s instead of every keystroke
  const [labStatus, setLabStatus] = useState(() => getMtsLabOpenStatus());
  const isLabCurrentlyOpen = labStatus.isOpen;

  useEffect(() => {
    const id = window.setInterval(() => {
      setLabStatus(getMtsLabOpenStatus());
    }, 60_000);
    return () => {
      window.clearInterval(id);
      if (emailTimerRef.current !== null) window.clearTimeout(emailTimerRef.current);
      if (phoneTimerRef.current !== null) window.clearTimeout(phoneTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (submitSuccess && successRef.current) {
      successRef.current.focus();
    }
  }, [submitSuccess]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setFormErrors(prev => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setServerError(prev => (prev ? null : prev));
  }, []);

  const validateForm = () => {
    const errors: Record<string, string> = {};

    if (!formData.name.trim() || formData.name.trim().length < 2) {
      errors.name = 'Please provide your name (at least 2 characters).';
    }

    const cleanPhone = formData.phone.trim().replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 7 || cleanPhone.length > 15) {
      errors.phone = 'Please provide a valid contact number (e.g. 98XXXXXXXX or 01XXXXXXX).';
    }

    if (formData.email.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(formData.email.trim())) {
        errors.email = 'Please provide a valid email format or leave this blank.';
      }
    }

    if (!formData.message.trim() || formData.message.trim().length < 10) {
      errors.message = 'Please provide a message with at least 10 characters describing your inquiry.';
    }

    setFormErrors(errors);
    const firstErrorField = Object.keys(errors)[0];
    if (firstErrorField) {
      const target = document.getElementById(`contact-${firstErrorField}`);
      target?.focus();
    }
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitInFlightRef.current || isSubmitting) return;
    if (!validateForm()) return;

    submitInFlightRef.current = true;
    setIsSubmitting(true);
    setServerError(null);

    const submissionPayload = {
      name: formData.name.trim(),
      phone: formData.phone.trim(),
      email: formData.email.trim(),
      subject: formData.subject,
      message: formData.message.trim(),
      website: honeypot
    };

    try {
      const response = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submissionPayload)
      });

      const rawText = await response.text();
      let data: { error?: string } | null = null;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }

      if (!response.ok) {
        throw new Error(
          data?.error ||
            "We couldn't submit your inquiry right now. Please try again or contact us directly."
        );
      }

      setSubmittedInquiry({
        name: submissionPayload.name,
        phone: submissionPayload.phone,
        email: submissionPayload.email,
        subject: submissionPayload.subject,
        message: submissionPayload.message
      });
      setSubmitSuccess(true);
      setFormErrors({});
      setFormData({
        name: '',
        phone: '',
        email: '',
        subject: 'Screen & Glass Refurbishing',
        message: ''
      });
      setHoneypot('');
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "We couldn't submit your inquiry right now. Please try again or contact us directly.";
      setServerError(message);
    } finally {
      submitInFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = useCallback(async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to legacy execCommand fallback
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }, []);

  const handleCopyEmail = useCallback(async () => {
    const ok = await copyToClipboard('support@mobiletechnologystation.com.np');
    setCopiedEmail(ok ? 'copied' : 'error');
    if (emailTimerRef.current !== null) window.clearTimeout(emailTimerRef.current);
    emailTimerRef.current = window.setTimeout(() => setCopiedEmail('idle'), 2200);
  }, [copyToClipboard]);

  const handleCopyPhone = useCallback(async () => {
    const ok = await copyToClipboard('+9779869276668');
    setCopiedPhone(ok ? 'copied' : 'error');
    if (phoneTimerRef.current !== null) window.clearTimeout(phoneTimerRef.current);
    phoneTimerRef.current = window.setTimeout(() => setCopiedPhone('idle'), 2200);
  }, [copyToClipboard]);

  return (
    <div className="min-h-screen bg-[var(--bg)] flex flex-col font-sans text-[var(--ink)] antialiased overflow-x-hidden selection:bg-[var(--brand-fill)] selection:text-[var(--on-brand)]">
      {/* Header & Introduction */}
      <header className="pt-24 sm:pt-28 md:pt-32 pb-12 sm:pb-16 bg-gradient-to-br from-[var(--surface)] via-[var(--bg)] to-[var(--brand-soft)] text-[var(--ink)] border-b border-[var(--line)] relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute -top-24 -right-24 sm:-top-28 sm:-right-16 h-72 w-72 sm:h-96 sm:w-96 rounded-full bg-[var(--brand-soft)] opacity-70 blur-3xl"
        />
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl space-y-4">
            {/* Breadcrumb / Category Status Tag */}
            <div
              className={`inline-flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full px-3 py-1 rounded-full border text-xs font-medium ${
                isLabCurrentlyOpen
                  ? 'bg-[var(--ok-soft)] border-[var(--ok)]/30'
                  : 'bg-[var(--warn-soft)] border-[var(--warn)]/30'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  isLabCurrentlyOpen
                    ? 'bg-[var(--ok)] animate-pulse motion-reduce:animate-none'
                    : 'bg-[var(--warn)]'
                }`}
                aria-hidden="true"
              />
              <span className={isLabCurrentlyOpen ? 'text-[var(--ok)]' : 'text-[var(--warn)]'}>
                {isLabCurrentlyOpen
                  ? 'Reception Desk Open'
                  : labStatus.isSaturday
                  ? OPERATING_HOURS.saturdayInstruction
                  : `Reception Closed (Opens ${OPERATING_HOURS.openTime})`}
              </span>
              <span className="text-[var(--ink-2)] opacity-50 font-normal" aria-hidden="true">|</span>
              <span className="text-[var(--ink-2)]">Kathmandu Central Lab</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-[var(--ink)]">
                Contact <span className="text-[var(--brand)]">MTS Lab</span>
              </h1>
              <div
                aria-hidden="true"
                className="h-1.5 w-14 rounded-full bg-[var(--brand-fill)]"
              />
            </div>

            <p className="text-[var(--ink-2)] text-sm sm:text-base md:text-lg leading-relaxed max-w-2xl">
              Connect directly with certified hardware diagnostics, screen refurbishment engineers, and reception staff at our New Road, Kathmandu facility.
            </p>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10 sm:space-y-12 flex-1">
        
        {/* 1. Essential Contact Channels Grid */}
        <section aria-labelledby="contact-essentials-heading">
          <h2 id="contact-essentials-heading" className="sr-only">Contact Information Channels</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            
            {/* Card 1: Phone Hotlines */}
            <div className="w-full min-w-0 bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-6 shadow-[var(--shadow)] flex flex-col justify-between space-y-4">
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-10 w-10 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center shrink-0 border border-[var(--ok)]/25">
                    <PhoneCall className="h-5 w-5 shrink-0" />
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    aria-label={
                      copiedPhone === 'copied'
                        ? 'Mobile number copied'
                        : copiedPhone === 'error'
                        ? 'Could not copy mobile number'
                        : 'Copy mobile number'
                    }
                    className="text-xs text-[var(--ink-2)] hover:text-[var(--ink)] font-medium inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-md hover:bg-[var(--raised)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                  >
                    {copiedPhone === 'copied' ? (
                      <Check className="h-3.5 w-3.5 text-[var(--ok)] shrink-0" />
                    ) : copiedPhone === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 text-[var(--bad)] shrink-0" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span aria-live="polite">
                      {copiedPhone === 'copied' ? 'Copied' : copiedPhone === 'error' ? 'Failed' : 'Copy'}
                    </span>
                  </button>
                </div>

                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--ink)]">Phone Hotlines</h3>
                  <p className="text-xs text-[var(--ink-2)] mt-0.5">Direct reception & technician desk</p>
                </div>

                <div className="space-y-2 pt-1 min-w-0">
                  <a 
                    href="tel:+9779869276668" 
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)] bg-[var(--raised)] hover:bg-[var(--ok-soft)] hover:border-[var(--ok)]/40 text-[var(--ink)] transition-colors group min-w-0"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold text-[var(--ink-2)] uppercase tracking-wider block">Mobile Hotline</span>
                      <span className="text-xs sm:text-sm font-bold text-[var(--ink)] group-hover:text-[var(--ok)] transition-colors block truncate">
                        +977 9869276668
                      </span>
                    </div>
                    <Phone className="h-4 w-4 text-[var(--ink-2)] group-hover:text-[var(--ok)] shrink-0" />
                  </a>

                  <a 
                    href="tel:015364307" 
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)] bg-[var(--raised)] hover:bg-[var(--ok-soft)] hover:border-[var(--ok)]/40 text-[var(--ink)] transition-colors group min-w-0"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold text-[var(--ink-2)] uppercase tracking-wider block">Kathmandu Landline</span>
                      <span className="text-xs sm:text-sm font-bold text-[var(--ink)] group-hover:text-[var(--ok)] transition-colors block truncate">
                        01-5364307
                      </span>
                    </div>
                    <Phone className="h-4 w-4 text-[var(--ink-2)] group-hover:text-[var(--ok)] shrink-0" />
                  </a>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--line)] text-[11px] text-[var(--ink-2)]">
                Tap to call instantly during hours
              </div>
            </div>

            {/* Card 2: Support Email */}
            <div className="w-full min-w-0 bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-6 shadow-[var(--shadow)] flex flex-col justify-between space-y-4">
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-10 w-10 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0 border border-[var(--brand)]/25">
                    <Mail className="h-5 w-5 shrink-0" />
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    aria-label={
                      copiedEmail === 'copied'
                        ? 'Support email copied'
                        : copiedEmail === 'error'
                        ? 'Could not copy support email'
                        : 'Copy support email address'
                    }
                    className="text-xs text-[var(--ink-2)] hover:text-[var(--ink)] font-medium inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-md hover:bg-[var(--raised)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                  >
                    {copiedEmail === 'copied' ? (
                      <Check className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" />
                    ) : copiedEmail === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 text-[var(--bad)] shrink-0" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span aria-live="polite">
                      {copiedEmail === 'copied' ? 'Copied' : copiedEmail === 'error' ? 'Failed' : 'Copy'}
                    </span>
                  </button>
                </div>

                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--ink)]">Email Inquiries</h3>
                  <p className="text-xs text-[var(--ink-2)] mt-0.5">Written estimates & quotations</p>
                </div>

                <div className="pt-1 min-w-0">
                  <span className="text-[10px] font-semibold text-[var(--ink-2)] uppercase tracking-wider block mb-1">Support Desk</span>
                  <a 
                    href="mailto:support@mobiletechnologystation.com.np"
                    className="text-xs sm:text-sm font-semibold text-[var(--brand)] hover:opacity-80 hover:underline break-all block leading-snug"
                  >
                    support@mobiletechnologystation.com.np
                  </a>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--line)] text-[11px] text-[var(--ink-2)]">
                Response within 24 business hours
              </div>
            </div>

            {/* Card 3: Location Address */}
            <div className="w-full min-w-0 bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-6 shadow-[var(--shadow)] flex flex-col justify-between space-y-4">
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-10 w-10 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center shrink-0 border border-[var(--bad)]/25">
                    <MapPin className="h-5 w-5 shrink-0" />
                  </div>
                  <a
                    href="https://maps.app.goo.gl/baP5yg6qgcgBT7neA"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[var(--brand)] hover:opacity-80 font-semibold inline-flex items-center gap-1 hover:underline"
                  >
                    <span>Maps</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>

                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--ink)]">Physical Lab</h3>
                  <p className="text-xs text-[var(--ink-2)] mt-0.5">Central service & diagnostic facility</p>
                </div>

                <div className="pt-1 text-xs sm:text-sm text-[var(--ink-2)] font-medium leading-relaxed min-w-0">
                  <p className="font-semibold text-[var(--ink)]">Pakosadak, Newroad</p>
                  <p className="text-[var(--ink-2)]">Kathmandu, Nepal</p>
                  <p className="text-[var(--ink-2)] text-xs mt-1.5 flex items-center gap-1">
                    <Compass className="h-3.5 w-3.5 text-[var(--bad)] shrink-0" />
                    <span>Opposite People's Plaza back gate</span>
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--line)] text-[11px] text-[var(--ink-2)]">
                Walk-ins welcomed without prior booking
              </div>
            </div>

            {/* Card 4: Operating Hours */}
            <div className="w-full min-w-0 bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-6 shadow-[var(--shadow)] flex flex-col justify-between space-y-4">
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-10 w-10 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0 border border-[var(--warn)]/25">
                    <Clock className="h-5 w-5 shrink-0" />
                  </div>
                  <span className="text-[11px] font-bold text-[var(--ink-2)] bg-[var(--raised)] border border-[var(--line)] px-2 py-0.5 rounded-full">
                    Nepal Time
                  </span>
                </div>

                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--ink)]">{OPERATING_HOURS.title}</h3>
                  <p className="text-xs text-[var(--ink-2)] mt-0.5">Laboratory schedule</p>
                </div>

                <div className="space-y-2 pt-1 text-xs min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[var(--ink-2)]">{OPERATING_HOURS.regularDays}:</span>
                    <span className="text-[var(--ink)] font-bold text-right">{OPERATING_HOURS.openTime} – {OPERATING_HOURS.closeTime}</span>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[var(--ink-2)]">{OPERATING_HOURS.saturdayDayLabel}:</span>
                    <Tooltip content={`Call MTS Lab at ${OPERATING_HOURS.phone}`}>
                      <a
                        href={OPERATING_HOURS.phoneTel}
                        className="text-[var(--warn)] hover:opacity-80 underline underline-offset-2 font-bold text-right transition-opacity"
                      >
                        {OPERATING_HOURS.saturdayActionLabel}
                      </a>
                    </Tooltip>
                  </div>
                  <p className="text-[11px] text-[var(--ink-2)] pt-0.5">
                    {OPERATING_HOURS.saturdayInstruction} (Emergency repair intake &amp; scheduled deliveries)
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--line)] text-[11px] text-[var(--ink-2)]">
                Public holiday adjustments announced on Facebook
              </div>
            </div>

          </div>
        </section>

        {/* 2. Interactive Area: Get in Touch Form + Support Information */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left Column: Contact Form (7 cols) */}
          <div className="lg:col-span-7 bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-6 sm:p-8 shadow-[var(--shadow)] min-w-0">
            <div className="space-y-2 mb-6">
              <h2 className="text-xl sm:text-2xl font-bold text-[var(--ink)] tracking-tight">
                Send an Inquiry
              </h2>
              <p className="text-[var(--ink-2)] text-xs sm:text-sm leading-relaxed">
                Have a hardware issue, screen damage, or inquiry about repairs? Leave your message and our reception team will get in touch with you.
              </p>
            </div>

            {submitSuccess && submittedInquiry ? (
              <div
                ref={successRef}
                tabIndex={-1}
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-[var(--ok)]/35 bg-[var(--ok-soft)] p-5 sm:p-7 space-y-5 animate-in fade-in-50 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)]"
              >
                <div className="flex flex-col sm:flex-row sm:items-start gap-3.5 text-left">
                  <div className="h-11 w-11 rounded-full bg-[var(--surface)] border border-[var(--ok)]/25 text-[var(--ok)] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-6 w-6 shrink-0" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-base sm:text-lg font-bold text-[var(--ink)]">
                      Inquiry Submitted Successfully
                    </h3>
                    <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                      Your inquiry has been submitted successfully. Our support team will get back to you at <span className="font-semibold text-[var(--ink)]">{submittedInquiry.phone}</span> or via email.
                    </p>
                  </div>
                </div>

                {/* Submitted Inquiry Summary Box */}
                <div className="bg-[var(--surface)] border border-[var(--ok)]/25 rounded-xl p-4 text-xs sm:text-sm space-y-2.5 min-w-0 shadow-2xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)]">
                    Inquiry Summary
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[var(--ink-2)]">
                    <div>
                      <span className="text-[var(--ink-2)] font-medium">Customer: </span>
                      <span className="font-semibold text-[var(--ink)]">{submittedInquiry.name}</span>
                    </div>
                    <div>
                      <span className="text-[var(--ink-2)] font-medium">Phone: </span>
                      <span className="font-semibold text-[var(--ink)]">{submittedInquiry.phone}</span>
                    </div>
                    <div>
                      <span className="text-[var(--ink-2)] font-medium">Subject: </span>
                      <span className="font-semibold text-[var(--ink)]">{submittedInquiry.subject || 'General Inquiry'}</span>
                    </div>
                    <div>
                      <span className="text-[var(--ink-2)] font-medium">Email: </span>
                      <span className="font-semibold text-[var(--ink)]">{submittedInquiry.email || 'Not provided'}</span>
                    </div>
                  </div>
                  <div className="pt-1 text-[11px] text-[var(--ink-2)] border-t border-[var(--line)]">
                    Dispatched to: <span className="font-medium text-[var(--ink)]">support@mobiletechnologystation.com.np</span>
                  </div>
                </div>

                {/* Send via WhatsApp Action Box */}
                <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--ok)]/25 space-y-3 shadow-2xs">
                  <div className="space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-[var(--ink)] flex items-center gap-1.5">
                      <MessageCircle className="h-4 w-4 text-[var(--ok)] shrink-0" />
                      <span>Send this inquiry via WhatsApp</span>
                    </div>
                    <p className="text-[11px] sm:text-xs text-[var(--ink-2)] leading-relaxed">
                      Want an immediate response? Connect directly with our technician desk on WhatsApp (+977 9869276668) with your message pre-filled.
                    </p>
                  </div>
                  <a
                    href={getWhatsAppUrl(submittedInquiry)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Send this inquiry to MTS Lab via WhatsApp"
                    className="inline-flex items-center justify-center gap-2 w-full px-5 py-3 rounded-lg bg-[#15803d] hover:bg-[#166534] text-white font-semibold text-xs sm:text-sm transition-colors shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0" />
                    <span>Send via WhatsApp (+977 9869276668)</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  </a>
                </div>

                {/* Secondary Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSubmitSuccess(false);
                      setSubmittedInquiry(null);
                      setFormErrors({});
                      setServerError(null);
                    }}
                    className="border-[var(--ok)]/35 bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)] text-xs sm:text-sm h-10 px-4"
                  >
                    Send Another Message
                  </Button>
                  <a
                    href="tel:+9779869276668"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] hover:bg-[var(--raised)] text-[var(--ink)] text-xs sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                  >
                    <Phone className="h-3.5 w-3.5 text-[var(--ink-2)] shrink-0" />
                    <span>Call Hotline Directly</span>
                  </a>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-4 sm:space-y-5">
                {/* Honeypot field for bot protection (hardened against browser autofill & password managers) */}
                <div className="absolute -left-[9999px] h-px w-px overflow-hidden pointer-events-none" aria-hidden="true">
                  <label htmlFor="mts-hp-field">Leave this field empty</label>
                  <input
                    id="mts-hp-field"
                    type="text"
                    name="mts_hp_field"
                    tabIndex={-1}
                    readOnly
                    onFocus={e => e.currentTarget.removeAttribute('readonly')}
                    autoComplete="off"
                    data-1p-ignore="true"
                    data-lpignore="true"
                    data-bwignore="true"
                    data-dashlane-ignore="true"
                    data-form-type="other"
                    value={honeypot}
                    onChange={e => setHoneypot(e.target.value)}
                  />
                </div>

                {serverError && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="p-3.5 sm:p-4 rounded-xl bg-[var(--bad-soft)] border border-[var(--bad)]/35 text-[var(--ink)] text-xs sm:text-sm space-y-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 text-[var(--bad)] shrink-0 mt-0.5" />
                      <span className="min-w-0 font-medium leading-relaxed">{serverError}</span>
                    </div>
                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-[var(--bad)]/25">
                      <span className="text-[11px] text-[var(--ink-2)]">Need immediate help? Reach us directly on WhatsApp:</span>
                      <a
                        href={getWhatsAppUrl(formData)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#15803d] hover:bg-[#166534] text-white text-xs font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bad-soft)]"
                      >
                        <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>Send on WhatsApp</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Name & Phone in 2 cols on tablet/desktop */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Name */}
                  <div className="space-y-1.5 min-w-0">
                    <label htmlFor="contact-name" className="block text-xs font-semibold text-[var(--ink)]">
                      Full Name <span className="text-[var(--bad)]" aria-hidden="true">*</span>
                    </label>
                    <input
                      id="contact-name"
                      name="name"
                      type="text"
                      required
                      autoComplete="name"
                      aria-invalid={Boolean(formErrors.name)}
                      aria-describedby={formErrors.name ? 'contact-name-error' : undefined}
                      value={formData.name}
                      onChange={handleInputChange}
                      placeholder="e.g. Aashish Sharma"
                      className={`w-full text-base md:text-sm px-3.5 py-2.5 rounded-lg border bg-[var(--raised)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none focus:ring-2 transition-all ${
                        formErrors.name 
                          ? 'border-[var(--bad)] focus:ring-[var(--bad)]/20 focus:border-[var(--bad)]' 
                          : 'border-[var(--line-strong)] focus:ring-[var(--brand)]/20 focus:border-[var(--brand)]'
                      }`}
                    />
                    {formErrors.name && (
                      <p id="contact-name-error" className="text-xs text-[var(--bad)] font-medium">{formErrors.name}</p>
                    )}
                  </div>

                  {/* Phone */}
                  <div className="space-y-1.5 min-w-0">
                    <label htmlFor="contact-phone" className="block text-xs font-semibold text-[var(--ink)]">
                      Phone Number <span className="text-[var(--bad)]" aria-hidden="true">*</span>
                    </label>
                    <input
                      id="contact-phone"
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      required
                      autoComplete="tel"
                      aria-invalid={Boolean(formErrors.phone)}
                      aria-describedby={formErrors.phone ? 'contact-phone-error' : undefined}
                      value={formData.phone}
                      onChange={handleInputChange}
                      placeholder="e.g. 98XXXXXXXX"
                      className={`w-full text-base md:text-sm px-3.5 py-2.5 rounded-lg border bg-[var(--raised)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none focus:ring-2 transition-all ${
                        formErrors.phone 
                          ? 'border-[var(--bad)] focus:ring-[var(--bad)]/20 focus:border-[var(--bad)]' 
                          : 'border-[var(--line-strong)] focus:ring-[var(--brand)]/20 focus:border-[var(--brand)]'
                      }`}
                    />
                    {formErrors.phone && (
                      <p id="contact-phone-error" className="text-xs text-[var(--bad)] font-medium">{formErrors.phone}</p>
                    )}
                  </div>

                </div>

                {/* Email & Inquiry Department in 2 cols */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Email */}
                  <div className="space-y-1.5 min-w-0">
                    <label htmlFor="contact-email" className="block text-xs font-semibold text-[var(--ink)]">
                      Email Address <span className="text-[var(--ink-2)] font-normal">(Optional)</span>
                    </label>
                    <input
                      id="contact-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      aria-invalid={Boolean(formErrors.email)}
                      aria-describedby={formErrors.email ? 'contact-email-error' : undefined}
                      value={formData.email}
                      onChange={handleInputChange}
                      placeholder="name@example.com"
                      className={`w-full text-base md:text-sm px-3.5 py-2.5 rounded-lg border bg-[var(--raised)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none focus:ring-2 transition-all ${
                        formErrors.email 
                          ? 'border-[var(--bad)] focus:ring-[var(--bad)]/20 focus:border-[var(--bad)]' 
                          : 'border-[var(--line-strong)] focus:ring-[var(--brand)]/20 focus:border-[var(--brand)]'
                      }`}
                    />
                    {formErrors.email && (
                      <p id="contact-email-error" className="text-xs text-[var(--bad)] font-medium">{formErrors.email}</p>
                    )}
                  </div>

                  {/* Subject Dropdown */}
                  <div className="space-y-1.5 min-w-0">
                    <label htmlFor="contact-subject" className="block text-xs font-semibold text-[var(--ink)]">
                      Inquiry Category
                    </label>
                    <select
                      id="contact-subject"
                      name="subject"
                      value={formData.subject}
                      onChange={handleInputChange}
                      className="w-full text-base md:text-sm px-3.5 py-2.5 rounded-lg border border-[var(--line-strong)] bg-[var(--raised)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/20 focus:border-[var(--brand)] transition-all cursor-pointer"
                    >
                      <option value="Screen & Glass Refurbishing">Screen & Glass Refurbishing</option>
                      <option value="Motherboard & Micro-Soldering">Motherboard & Micro-Soldering</option>
                      <option value="Battery Replacement & Warranty">Battery Replacement & Warranty</option>
                      <option value="Courier / Outstation Drop-off">Courier / Outstation Drop-off</option>
                      <option value="Wholesale / B2B Technical Support">Wholesale / B2B Technical Support</option>
                      <option value="General Question">General Question</option>
                    </select>
                  </div>

                </div>

                {/* Message */}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="contact-message" className="block text-xs font-semibold text-[var(--ink)]">
                      Inquiry Details <span className="text-[var(--bad)]" aria-hidden="true">*</span>
                    </label>
                    <span className="text-[11px] text-[var(--ink-2)]" aria-live="off">
                      {formData.message.length}/2000
                    </span>
                  </div>
                  <textarea
                    id="contact-message"
                    name="message"
                    required
                    rows={4}
                    maxLength={2000}
                    aria-invalid={Boolean(formErrors.message)}
                    aria-describedby={formErrors.message ? 'contact-message-error' : undefined}
                    value={formData.message}
                    onChange={handleInputChange}
                    placeholder="Describe your device brand, model, and the issue you are experiencing (e.g. Samsung S23 display flickering after fall)..."
                    className={`w-full text-base md:text-sm p-3.5 rounded-lg border bg-[var(--raised)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none focus:ring-2 transition-all resize-y min-h-[100px] ${
                      formErrors.message 
                        ? 'border-[var(--bad)] focus:ring-[var(--bad)]/20 focus:border-[var(--bad)]' 
                        : 'border-[var(--line-strong)] focus:ring-[var(--brand)]/20 focus:border-[var(--brand)]'
                    }`}
                  />
                  {formErrors.message && (
                    <p id="contact-message-error" className="text-xs text-[var(--bad)] font-medium">{formErrors.message}</p>
                  )}
                </div>

                {/* Submit Action */}
                <div className="pt-2 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full sm:flex-1 h-11 px-6 rounded-lg bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-semibold text-sm transition-all shadow-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none shrink-0" />
                          <span>Sending inquiry...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4 shrink-0" />
                          <span>Submit Inquiry</span>
                        </>
                      )}
                    </Button>

                    <a
                      href={getWhatsAppUrl(formData)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Send inquiry directly via WhatsApp"
                      className="w-full sm:w-auto h-11 px-4 rounded-lg bg-[var(--ok-soft)] hover:opacity-90 text-[var(--ink)] border border-[var(--ok)]/35 font-semibold text-xs sm:text-sm transition-opacity inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
                    >
                      <MessageCircle className="h-4 w-4 text-[var(--ok)] shrink-0" />
                      <span>Send via WhatsApp</span>
                      <ExternalLink className="h-3 w-3 opacity-70 shrink-0" />
                    </a>
                  </div>

                  <p className="text-[11px] text-[var(--ink-2)] text-center sm:text-left">
                    Your inquiry will be sent to <span className="font-medium text-[var(--ink)]">support@mobiletechnologystation.com.np</span> and logged with our reception team.
                  </p>
                </div>

              </form>
            )}
          </div>

          {/* Right Column: Quick Guidance & Direct Actions (5 cols) */}
          <div className="lg:col-span-5 space-y-5 min-w-0">
            
            {/* Quick Self-Service Card */}
            <div className="bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-6 shadow-[var(--shadow)] space-y-4 min-w-0">
              <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--brand)] shrink-0" />
                <span>Looking for Your Repair Ticket?</span>
              </h3>
              <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                If your device is currently admitted at MTS Lab, you can track its live stage, diagnostic logs, and technical notes instantly using your repair number or phone.
              </p>
              <Link
                to="/track"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--brand-soft)] hover:opacity-90 text-[var(--brand)] font-semibold text-xs sm:text-sm transition-opacity border border-[var(--brand)]/25"
              >
                <span>Open Public Repair Tracker</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            </div>

            {/* Direct Messenger Support Card */}
            <div className="bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-6 shadow-[var(--shadow)] space-y-4 min-w-0">
              <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-[var(--info)] shrink-0" />
                <span>Instant Messaging</span>
              </h3>
              <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                Prefer chatting on social channels? Send photos or short videos of your damaged screen directly to our official Facebook page for quick preliminary quotes.
              </p>
              <a
                href="https://www.facebook.com/MTSmobilescreenrefurblab"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--info-soft)] hover:opacity-90 text-[var(--info)] font-semibold text-xs sm:text-sm transition-opacity border border-[var(--info)]/25"
              >
                <span>Message on Facebook</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            </div>

            {/* Logistics for Customers Outside Valley */}
            <div className="bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-6 shadow-[var(--shadow)] space-y-3 min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--ok)] shrink-0" />
                <h3 className="text-sm font-bold text-[var(--ink)]">Courier Intake from All 7 Provinces</h3>
              </div>
              <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                Clients outside the Kathmandu Valley can safely dispatch phones through reputable couriers such as Nepal Can Move (NCM) and Pathao Parcel. Inside the Kathmandu Valley, you can also send your phone with Yango Delivery. Include your full name and phone number inside the parcel.
              </p>
              <p className="text-[11px] text-[var(--ink-2)] font-medium">
                Parcel destination: MTS Lab Reception, Pakosadak, Newroad, Kathmandu.
              </p>
            </div>

          </div>

        </section>

        {/* 3. Location, Directions & Responsive Map Section */}
        <section aria-labelledby="location-heading" className="w-full min-w-0 bg-[var(--surface)] rounded-2xl border border-[var(--line)] p-5 sm:p-7 shadow-[var(--shadow)] space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--line)] pb-5 min-w-0">
            <div className="space-y-1 min-w-0">
              <h2 id="location-heading" className="text-xl sm:text-2xl font-bold text-[var(--ink)] tracking-tight flex items-center gap-2">
                <MapPin className="h-5 w-5 text-[var(--bad)] shrink-0" />
                <span>Visit Our Central Laboratory</span>
              </h2>
              <p className="text-xs sm:text-sm text-[var(--ink-2)]">
                Pakosadak, Newroad, Kathmandu, Nepal &bull; Opposite People's Plaza back gate
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="https://maps.app.goo.gl/baP5yg6qgcgBT7neA"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] text-xs sm:text-sm font-semibold transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
              >
                <Navigation className="h-3.5 w-3.5 shrink-0" />
                <span>Open Google Maps</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
              <a
                href="https://www.openstreetmap.org/?mlat=27.7020321&mlon=85.3096027#map=19/27.7020321/85.3096027"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open MTS mobile screen refurb lab in OpenStreetMap"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink)] text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>Open in OpenStreetMap</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
              <a
                href="tel:+9779869276668"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink)] text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]"
              >
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span>Call Hotline</span>
              </a>
            </div>
          </div>

          {/* Embedded Responsive Map */}
          <div className="w-full rounded-xl overflow-hidden border border-[var(--line)] bg-[var(--raised)] relative min-w-0">
            <div className="w-full h-72 sm:h-80 md:h-96 relative">
              <iframe
                title="MTS mobile screen refurb lab Location Map - Pakosadak, Newroad, Kathmandu"
                src="https://www.openstreetmap.org/export/embed.html?bbox=85.3056%2C27.6995%2C85.3136%2C27.7045&layer=mapnik&marker=27.7020321%2C85.3096027"
                className="w-full h-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>

          {/* Practical Transit & Navigation Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 text-xs text-[var(--ink-2)]">
            <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-1 min-w-0">
              <span className="font-bold text-[var(--ink)] block">Walking Proximity</span>
              <p className="text-[var(--ink-2)]">50 meters inside Pakosadak directly from the New Road gate entrance.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-1 min-w-0">
              <span className="font-bold text-[var(--ink)] block">Vehicle Parking</span>
              <p className="text-[var(--ink-2)]">Free parking is available at Dharahara only. Paid parking is available at RB Complex.</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-1 min-w-0">
              <span className="font-bold text-[var(--ink)] block">Identifiable Landmark</span>
              <p className="text-[var(--ink-2)]">Directly on the opposite side of People's Plaza rear exit in Pakosadak.</p>
            </div>
          </div>
        </section>

        {/* 4. Frequently Asked Questions */}
        <section aria-labelledby="faq-heading" className="space-y-4">
          <div className="space-y-1">
            <h2 id="faq-heading" className="text-lg sm:text-xl font-bold text-[var(--ink)] tracking-tight">
              Frequently Asked Questions
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-2)]">
              Common questions regarding our repair reception, parts quality, and turnaround timelines.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            <div className="bg-[var(--surface)] rounded-xl border border-[var(--line)] p-5 shadow-[var(--shadow)] space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[var(--brand)] shrink-0" />
                <h3 className="text-sm font-bold text-[var(--ink)]">Are walk-in diagnostics free at Pakosadak?</h3>
              </div>
              <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                Yes. Our technician team conducts an initial 15-minute diagnostic assessment free of charge. You will receive an exact quote and turnaround estimation prior to repair commencement.
              </p>
            </div>

            <div className="bg-[var(--surface)] rounded-xl border border-[var(--line)] p-5 shadow-[var(--shadow)] space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[var(--ok)] shrink-0" />
                <h3 className="text-sm font-bold text-[var(--ink)]">How long does screen refurbishment or glass repair take?</h3>
              </div>
              <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                Most OLED/AMOLED outer glass replacements and polariser laminations are completed within 2 to 4 hours on the same business day using clean-room OCA machines.
              </p>
            </div>

            <div className="bg-[var(--surface)] rounded-xl border border-[var(--line)] p-5 shadow-[var(--shadow)] space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[var(--bad)] shrink-0" />
                <h3 className="text-sm font-bold text-[var(--ink)]">Can I send my device via courier from outside Kathmandu?</h3>
              </div>
              <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                Absolutely. Clients outside the Kathmandu Valley can safely dispatch phones through reputable couriers such as Nepal Can Move (NCM) and Pathao Parcel. Inside the Kathmandu Valley, you can also send your phone with Yango Delivery. Include your full name and phone number inside the parcel, and send parcels to: MTS Lab Reception, Pakosadak, Newroad, Kathmandu.
              </p>
            </div>

            <div className="bg-[var(--surface)] rounded-xl border border-[var(--line)] p-5 shadow-[var(--shadow)] space-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[var(--warn)] shrink-0" />
                <h3 className="text-sm font-bold text-[var(--ink)]">What warranty or quality verification is provided on repairs?</h3>
              </div>
              <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed">
                Original replacement batteries carry our verifiable 6-month or 1-year battery warranty card with serial registration. All other hardware repairs (including displays, screens, motherboards, and charging flex) undergo thorough multi-point laboratory diagnostic testing and quality verification before handover.
              </p>
            </div>
          </div>
        </section>

      </main>

      <Footer />
    </div>
  );
}
