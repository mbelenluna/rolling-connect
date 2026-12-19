import AssessmentDetailClient from './AssessmentDetailClient';

export const dynamic = 'force-dynamic';

export default async function AdminAssessmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AssessmentDetailClient id={id} />;
}
