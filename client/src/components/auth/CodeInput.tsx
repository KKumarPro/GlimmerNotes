import { useEffect, useState } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

interface CodeInputProps {
  email: string;
  /** For when nobody may find out whether the address has an account. */
  discreet?: boolean;
  value: string;
  onChange: (code: string) => void;
  onComplete?: () => void;
  onResend: () => Promise<unknown>;
}

const WAIT_SECONDS = 60;

/** Six boxes for the code from the email, and a way to get another one. */
export function CodeInput({ email, discreet, value, onChange, onComplete, onResend }: CodeInputProps) {
  const [wait, setWait] = useState(WAIT_SECONDS);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  return (
    <div className="space-y-4 text-center">
      <p className="text-sm text-muted-foreground">
        {discreet ? "If this address has an account, 6 numbers are on their way to " : "We sent 6 numbers to "}
        <span className="text-foreground font-medium break-all">{email}</span>. They work for 15 minutes. Look in your spam folder too.
      </p>
      <InputOTP
        maxLength={6} pattern={REGEXP_ONLY_DIGITS} value={value} onChange={onChange} onComplete={onComplete}
        autoFocus autoComplete="one-time-code" aria-label="Code from the email" containerClassName="justify-center" data-testid="input-code"
      >
        <InputOTPGroup>
          {Array.from({ length: 6 }, (_, i) => <InputOTPSlot key={i} index={i} className="w-11 h-12 text-lg text-foreground bg-input border-border" />)}
        </InputOTPGroup>
      </InputOTP>
      <Button
        type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={wait > 0}
        onClick={() => void onResend().then(() => { setWait(WAIT_SECONDS); onChange(""); }, () => {})}
        data-testid="button-resend"
      >
        {wait > 0 ? `Send another code in ${wait}s` : "Send another code"}
      </Button>
    </div>
  );
}
