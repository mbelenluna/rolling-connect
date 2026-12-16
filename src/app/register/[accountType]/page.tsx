import { notFound } from 'next/navigation';
import AuthForm from '@/components/AuthForm';

export default async function RegistrationPage({
  params,
}: { params: Promise<{ accountType: string }> }) {
  const { accountType } = await params;
  if (accountType !== 'client' && accountType !== 'interpreter') notFound();
  return <AuthForm key={accountType} registrationRole={accountType} />;
}
