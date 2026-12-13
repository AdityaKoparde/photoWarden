import { redirect } from 'next/navigation';
import LoginForm from '@/components/LoginForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Sign in' };

export default function LoginPage() {
  if (!process.env.APP_PASSWORD) redirect('/');
  return <LoginForm />;
}
