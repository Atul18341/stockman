import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUserSafe } from '@/lib/session';
import SignupForm from '@/components/SignUpForm';

async function SignupContent() {
  const auth = await getCurrentUserSafe();
  if (auth.status === 'authenticated') {
    redirect('/billing');
  }

  return <SignupForm />;
}

export default function SignupPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <SignupContent />
    </Suspense>
  );
}