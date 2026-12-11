import { redirect } from 'next/navigation';
import { getCurrentUserSafe } from '@/lib/session';
import SignupForm from '@/components/SignUpForm';

export default async function SignupPage() {
  const auth = await getCurrentUserSafe();
  if (auth.status === 'authenticated') {
    redirect('/billing');
  }

  return <SignupForm />;
}