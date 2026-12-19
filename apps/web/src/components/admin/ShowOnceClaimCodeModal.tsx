import React, { useState } from 'react';
import { formatClaimCode, formatDeviceId, getEmqxRuleRows } from '../../lib/adminUtils';
import { DeviceLabelModal } from './DeviceLabelModal';
import { Button } from '../ui/Button';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Printer,
  ShieldAlert,
  Terminal,
  X,
  Zap,
} from 'lucide-react';

interface ShowOnceClaimCodeModalProps {
  deviceId: string;
  claimCode: string;
  customName: string;
  title?: string;
  onClose: () => void;
}

export function ShowOnceClaimCodeModal({
  deviceId,
  claimCode,
  customName,
  title = 'Device Provisioned Successfully',
  onClose,
}: ShowOnceClaimCodeModalProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [copiedUser, setCopiedUser] = useState(false);
  const [showPrintLabel, setShowPrintLabel] = useState(false);

  const formattedId = formatDeviceId(deviceId);
  const formattedCode = formatClaimCode(claimCode);
  const emqxUsername = `meter-${deviceId.toLowerCase()}`;
  const emqxRules = getEmqxRuleRows(deviceId);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(formattedCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyUser = () => {
    navigator.clipboard.writeText(emqxUsername);
    setCopiedUser(true);
    setTimeout(() => setCopiedUser(false), 2000);
  };

  const handleCopyAllRules = () => {
    const text = emqxRules
      .map(
        (r) =>
          `Action: ${r.type.toUpperCase()} | Permission: ${r.action.toUpperCase()} | Topic: ${r.topic}`
      )
      .join('\n');
    navigator.clipboard.writeText(text);
    setCopiedRules(true);
    setTimeout(() => setCopiedRules(false), 2000);
  };

  if (showPrintLabel) {
    return (
      <DeviceLabelModal
        deviceId={deviceId}
        claimCode={claimCode}
        customName={customName}
        onClose={() => setShowPrintLabel(false)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/40 dark:bg-scrim/70 overflow-y-auto">
      <div className="bg-surface border border-border rounded-dialog w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface-elevated/50">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-emerald-neon/20 border border-emerald-neon/40 flex items-center justify-center text-emerald-neon">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">{title}</h2>
              <p className="text-xs text-muted-foreground">
                Socket: <span className="text-foreground font-medium">{customName}</span> ({formattedId})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-surface-elevated transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          {/* Critical Show-Once Warning Alert */}
          <div className="p-4 rounded-xl bg-crimson-alert/10 border border-crimson-alert/30 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-crimson-alert shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <span className="font-bold text-crimson-alert uppercase tracking-wider block">
                Show-Once Security Warning
              </span>
              <p className="text-muted-foreground leading-relaxed">
                This claim code is displayed <strong className="text-foreground font-semibold">strictly once</strong>.
                The server stores only a one-way salted cryptographic hash. When you close this dialog, the plaintext code is wiped from application state and cannot be recovered.
              </p>
            </div>
          </div>

          {/* Claim Code Box */}
          <div className="p-5 rounded-xl bg-surface-elevated border border-primary/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Physical Claim Code
              </span>
              <span className="text-[11px] font-mono text-primary font-bold">
                10 CHARACTERS
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 bg-background/80 p-3 rounded-lg border border-border">
              <span
                data-testid="show-once-claim-code"
                className="font-mono text-2xl font-black tracking-widest text-primary tabular-nums"
              >
                {formattedCode}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyCode}
                  className="text-xs gap-1.5"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-neon" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCode ? 'Copied' : 'Copy Code'}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => setShowPrintLabel(true)}
                  className="text-xs gap-1.5 shadow-md"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Label
                </Button>
              </div>
            </div>
          </div>

          {/* Next Steps: EMQX Configuration Checklist */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-emerald-neon" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Next Steps: EMQX Broker Configuration
                </h3>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCopyAllRules}
                className="text-xs gap-1.5 text-muted-foreground hover:text-foreground"
              >
                {copiedRules ? <Check className="h-3 w-3 text-emerald-neon" /> : <Copy className="h-3 w-3" />}
                {copiedRules ? 'Rules Copied' : 'Copy All 6 Rules'}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              To provision this ESP32 meter on the EMQX Cloud Serverless broker, add a dedicated client user and the six topic ACL rules below.
              <strong className="text-foreground ml-1">
                Note: In EMQX ACLs evaluate top-down (first match wins). Enter the Deny rules first so they end up at the bottom (last)!
              </strong>
            </p>

            {/* Step A: User Credentials */}
            <div className="p-3 bg-surface-elevated/70 rounded-lg border border-border text-xs flex items-center justify-between">
              <div>
                <span className="text-muted-foreground">Broker Username: </span>
                <code className="text-foreground font-mono font-bold ml-1">{emqxUsername}</code>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyUser}
                className="text-[11px] h-7 px-2"
              >
                {copiedUser ? 'Copied' : 'Copy User'}
              </Button>
            </div>

            {/* Step B: Topic ACL Rules Table */}
            <div className="rounded-lg border border-border overflow-hidden">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-surface-elevated text-muted-foreground uppercase font-mono text-[10px] border-b border-border">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Action</th>
                    <th className="py-2 px-3">Permission</th>
                    <th className="py-2 px-3">Topic</th>
                    <th className="py-2 px-3">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono">
                  {emqxRules.map((rule, idx) => {
                    const isDeny = rule.action === 'deny';
                    return (
                      <tr key={idx} className="hover:bg-surface-elevated/40">
                        <td className="py-1.5 px-3 text-muted-foreground">{idx + 1}</td>
                        <td className="py-1.5 px-3 uppercase text-foreground">{rule.type}</td>
                        <td className="py-1.5 px-3">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              isDeny
                                ? 'bg-crimson-alert/15 text-crimson-alert'
                                : 'bg-emerald-neon/15 text-emerald-neon'
                            }`}
                          >
                            {rule.action}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-primary font-bold">{rule.topic}</td>
                        <td className="py-1.5 px-3 text-muted-foreground font-sans text-[11px]">
                          {rule.description}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-border bg-surface-elevated/50 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Closing will permanently purge this plaintext code from browser memory.
          </span>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={onClose}
            className="text-xs font-semibold px-5"
          >
            I Have Recorded the Code & Done
          </Button>
        </div>
      </div>
    </div>
  );
}
