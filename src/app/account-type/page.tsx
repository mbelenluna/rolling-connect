import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { getAccountTypeStatus } from '@/lib/account-type';
import AccountTypeForm from './AccountTypeForm';

export default async function AccountTypePage() {
  const session = await getServerSession(authOptions);
  if (!session?.user.id) redirect('/login?callbackUrl=%2Faccount-type');
  const status = await getAccountTypeStatus(session.user.id);
  if (!status) redirect('/login');
  return <AccountTypeForm {...status} />;
}
