import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ShortlistPhase } from "@/lib/shortlist-queries";
import { shareLinkFor } from "@/shortlists/shortlist-display";

/** The QR code as an SVG image, so it needs no canvas. */
function useQrCodeUrl(text: string, isEnabled: boolean) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isEnabled) return;
    let isCurrent = true;
    QRCode.toString(text, { type: "svg", margin: 1, width: 224 })
      .then((svg) => {
        if (isCurrent) setUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      })
      .catch(() => {
        if (isCurrent) setUrl(null);
      });
    return () => {
      isCurrent = false;
    };
  }, [text, isEnabled]);
  return url;
}

export function ShareDialog({
  shareToken,
  phase,
  onClose,
}: {
  shareToken: string;
  phase: ShortlistPhase;
  onClose: () => void;
}) {
  const link = shareLinkFor(shareToken);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const qrUrl = useQrCodeUrl(link, phase === "open");

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyMessage("Link copied.");
    } catch {
      setCopyMessage("Could not copy. Select the link and copy it.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Share</DialogTitle>
          <DialogDescription>
            {phase === "open" && "Send this link, or show the QR code. People join with a name."}
            {phase === "draft" &&
              "People who open this link see “Not open yet” until you open the shortlist."}
            {phase === "past" &&
              "People who open this link can see the shortlist. They cannot change it."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly aria-label="Share link" value={link} onFocus={(e) => e.target.select()} />
          <Button type="button" onClick={copy}>
            Copy
          </Button>
        </div>
        {copyMessage && (
          <p role="status" className="text-sm text-muted-foreground">
            {copyMessage}
          </p>
        )}
        {phase === "open" && qrUrl && (
          <img
            src={qrUrl}
            alt="QR code of the share link"
            className="mx-auto size-56 rounded-lg bg-white"
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
