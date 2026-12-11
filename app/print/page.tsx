import { Suspense } from 'react';
import UnifiedPrintClient from '@/components/UnifiedPrintClient';

export default function UnifiedPrintPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-100 text-sm font-medium text-slate-500">
          Loading receipt...
        </div>
      }
    >
      <UnifiedPrintClient />
    </Suspense>
  );
}