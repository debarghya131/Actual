"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import useFetch from "@/hooks/use-fetch";
import { scanReceipt } from "@/app/actions/transaction";

type ScannedReceipt = {
  amount: number;
  date: Date | string;
  description?: string;
  category?: string;
  merchantName?: string;
};

type ReceiptScannerProps = {
  onScanComplete: (data: ScannedReceipt) => void;
};

export function ReceiptScanner({ onScanComplete }: ReceiptScannerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ name: string; url: string } | null>(null);

  const {
    loading: scanReceiptLoading,
    fn: scanReceiptFn,
    data: scannedData,
    error: scanReceiptError,
  } = useFetch(scanReceipt);

  const handleReceiptScan = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size should be less than 5MB");
      return;
    }

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }

    const url = URL.createObjectURL(file);
    setPreview({ name: file.name, url });

    try {
      await scanReceiptFn(file);
    } catch {
      // useFetch exposes the normalized error for the toast below.
    }
  };

  const handleScanComplete = useCallback(
    (data: ScannedReceipt) => {
      onScanComplete(data);
    },
    [onScanComplete]
  );

  useEffect(() => {
    if (scannedData && !scanReceiptLoading) {
      handleScanComplete(scannedData);
    }
  }, [handleScanComplete, scanReceiptLoading, scannedData]);

  useEffect(() => {
    if (scanReceiptError) {
      toast.error(scanReceiptError.message);
    }
  }, [scanReceiptError]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview],
  );

  return (
      <div className="space-y-2">
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void handleReceiptScan(file);
            }
            e.currentTarget.value = "";
          }}
        />
        <div className="w-full">
          <Button
            type="button"
            variant="outline"
            className="min-h-12 w-full whitespace-normal rounded-xl border-0 bg-linear-to-r from-yellow-400 via-amber-400 to-yellow-500 px-3 py-2 text-center leading-5 text-slate-950 shadow-[0_18px_40px_-22px_rgba(245,158,11,0.56)] transition duration-300 hover:text-slate-950 hover:shadow-[0_24px_52px_-20px_rgba(234,179,8,0.62)] sm:min-h-10"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanReceiptLoading}
          >
            {scanReceiptLoading ? (
              <>
                <Loader2 className="mr-2 animate-spin" />
                <span>Scanning Receipt...</span>
              </>
            ) : (
              <>
                <Camera className="mr-2" />
                <span>Scan Receipt with AI</span>
              </>
            )}
          </Button>
        </div>
        {preview ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-950">
            <div className="h-10 w-10 overflow-hidden rounded-lg border border-amber-200 bg-white">
              {/* Local-only preview; transaction images are never uploaded with the form. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview.url} alt="Receipt preview" className="h-full w-full object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 font-medium"><ImageIcon className="h-3.5 w-3.5" />Receipt ready for scan</p>
              <p className="truncate text-[11px] text-amber-800/80">{preview.name}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-amber-900 hover:bg-amber-100"
              onClick={() => setPreview(null)}
              disabled={scanReceiptLoading}
              aria-label="Remove receipt preview"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null}
      </div>
  );
}
