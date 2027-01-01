"use client";

import { useState, useEffect, useCallback } from "react";

export type PrinterMediaMode = "receipt" | "label";

const STORAGE_KEY = "stockman_printer_media_mode";

// Caysn P58H50 / POSiFLOW PSF-58H hex commands
const CMD_ENABLE_LABEL = new Uint8Array([0x1f, 0x1b, 0x1f, 0x66, 0x01]);
const CMD_DISABLE_LABEL = new Uint8Array([0x1f, 0x1b, 0x1f, 0x66, 0x00]);
const CMD_FORM_FEED = new Uint8Array([0x0c]);

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function sendRawBytes(bytes: Uint8Array) {
  const payload = `rawbt:base64,${uint8ToBase64(bytes)}`;
  const isAndroid = /Android/i.test(navigator.userAgent);

  if (isAndroid) {
    window.location.href = payload;
  } else {
    const res = await fetch("http://localhost:8080/", {
      method: "POST",
      body: payload,
    });
    if (!res.ok) {
      throw new Error(`WinRawBT returned HTTP ${res.status}`);
    }
  }
}

export function usePrinterMode() {
  const [mode, setMode] = useState<PrinterMediaMode>("receipt");
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hydrate from localStorage on client mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as PrinterMediaMode | null;
      if (saved === "receipt" || saved === "label") {
        setMode(saved);
      }
    } catch {
      // Ignore storage access errors in restricted modes
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const switchMode = useCallback(
    async (targetMode: PrinterMediaMode) => {
      if (targetMode === mode) return; // Avoid redundant EEPROM writes
      setIsSwitching(true);
      setError(null);

      try {
        await sendRawBytes(
          targetMode === "label" ? CMD_ENABLE_LABEL : CMD_DISABLE_LABEL
        );

        // Wait briefly for EEPROM save, then align gap if switching to labels
        await new Promise((r) => setTimeout(r, 250));
        if (targetMode === "label") {
          await sendRawBytes(CMD_FORM_FEED);
        }

        localStorage.setItem(STORAGE_KEY, targetMode);
        setMode(targetMode);
      } catch (err) {
        setError(
          err instanceof Error
            ? `Failed to switch printer mode: ${err.message}. Check that WinRawBT/RawBT is running.`
            : "Could not reach the printer bridge."
        );
      } finally {
        setIsSwitching(false);
      }
    },
    [mode]
  );

  return { mode, isLoaded, isSwitching, error, switchMode };
}
