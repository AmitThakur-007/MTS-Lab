import { Link } from 'react-router-dom';
import { XCircle, ArrowLeft, HelpCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { motion } from 'motion/react';
import BrandLogo from '@/components/BrandLogo';

export default function RejectedAccess() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg)] text-[var(--ink)] px-4 selection:bg-[var(--brand-fill)] selection:text-[var(--on-brand)] transition-colors">
      <motion.div 
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-[440px]"
      >
        <div className="flex flex-col items-center mb-6 text-center">
          <BrandLogo
            variant="icon"
            size="xl"
            linkTo="/"
            imgClassName="w-16 h-16 drop-shadow-lg mb-3"
          />
          <div className="relative mb-3">
            <div className="w-12 h-12 bg-[var(--bad-soft)] border border-[var(--bad)]/35 rounded-2xl flex items-center justify-center text-[var(--bad)] shadow-sm">
              <XCircle className="h-6 w-6" />
            </div>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--ink)] mb-0.5">
            MTS<span className="text-[var(--brand)] font-bold ml-0.5">Lab</span>
          </h1>
          <p className="text-[var(--ink-2)] text-xs sm:text-sm font-medium">Repair Management OS v2.0</p>
        </div>

        <Card className="border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] rounded-[24px] text-center overflow-hidden">
          <CardHeader className="pt-8 pb-3">
            <CardTitle className="text-xl font-bold text-[var(--bad)]">Access Denied</CardTitle>
            <CardDescription className="font-medium text-[var(--ink-2)]">
              Request Refused by Security Policy
            </CardDescription>
          </CardHeader>
          <CardContent className="px-8 py-4 space-y-4">
            <p className="text-[var(--ink-2)] text-[15px] leading-relaxed">
              Access request rejected. Please contact MTS Lab administration.
            </p>

            {/* Request Attempts Display */}
            <div className="py-2.5 px-4 bg-[var(--raised)] border border-[var(--line)] rounded-2xl flex flex-col items-center justify-center">
              <span className="text-[11px] font-bold text-[var(--ink-3)] tracking-wider uppercase mb-1">Request Attempts</span>
              <span className="text-xl font-black text-[var(--ink)] tracking-tight">
                {parseInt(localStorage.getItem('google_request_count') || '1', 10)} / 3
              </span>
            </div>

            {/* Warning or Alert card on limit reached */}
            {(localStorage.getItem('google_request_limit_reached') === 'true' || parseInt(localStorage.getItem('google_request_count') || '0', 10) >= 3) ? (
              <div className="p-4 bg-[var(--bad-soft)] rounded-2xl border border-[var(--bad)]/35 flex flex-col items-center gap-2 text-center">
                <XCircle className="h-6 w-6 text-[var(--bad)] shrink-0" />
                <span className="text-xs font-black text-[var(--bad)] uppercase tracking-wide">Maximum request limit reached.</span>
                <p className="text-[11px] text-[var(--ink)] font-bold leading-relaxed">
                  Access request limit exceeded. You have already submitted the maximum number of requests allowed. Please contact the Super Administrator.
                </p>
              </div>
            ) : (
              <div className="p-4 bg-[var(--warn-soft)] rounded-2xl border border-[var(--warn)]/35 flex items-start gap-3 text-left">
                <HelpCircle className="h-5 w-5 text-[var(--warn)] shrink-0 mt-0.5" />
                <p className="text-xs text-[var(--ink)] font-semibold leading-relaxed">
                  If you believe this is an error or need your role configured differently, reach out directly to your assigned depot administrator. You still have further attempts remaining.
                </p>
              </div>
            )}
          </CardContent>
          <CardFooter className="px-8 pb-8 pt-2">
            <Link to="/login" className="w-full">
              <Button variant="outline" className="w-full h-12 rounded-xl border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] font-bold text-[14px] flex items-center justify-center gap-2 hover:bg-[var(--raised)] cursor-pointer">
                <ArrowLeft className="h-4 w-4" />
                Return to Login
              </Button>
            </Link>
          </CardFooter>
        </Card>
      </motion.div>
    </div>
  );
}
