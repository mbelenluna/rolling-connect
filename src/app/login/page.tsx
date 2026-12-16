import { redirect } from 'next/navigation';
import AuthForm from '@/components/AuthForm';

export default async function LoginPage({
  searchParams,
}: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if ((await searchParams).register === '1') redirect('/register');
  return <AuthForm />;
}
